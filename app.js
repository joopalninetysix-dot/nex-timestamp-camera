import {
  APP_VERSION, fmtDate, fmtTime, fmtTimeTZ, fmtFull, fileStamp, offsetLabel, coordString, accuracyString,
  appleMapsURL, sidecar, reverseGeocode, renderWatermark,
} from './core.js';
import { GPS } from './gps.js';
import { injectExif } from './exif.js';
import * as db from './db.js';

const $ = (id) => document.getElementById(id);
const gps = new GPS();

// ======================= Settings =======================
const DEFAULTS = {
  wm: { position: 'bottomLeft', style: 'dark', fontScale: 1, date: true, time: true, address: true, gps: true, accuracy: true },
  review: true, resolution: 'max', screenFlash: false, lookupAddress: true, poorThreshold: 50,
};
function loadSettings() {
  try {
    const s = JSON.parse(localStorage.getItem('tscam.settings') || '{}');
    return { ...DEFAULTS, ...s, wm: { ...DEFAULTS.wm, ...(s.wm || {}) } };
  } catch { return structuredClone(DEFAULTS); }
}
let settings = loadSettings();
const saveSettings = () => { try { localStorage.setItem('tscam.settings', JSON.stringify(settings)); } catch {} };
const getPath = (o, p) => p.split('.').reduce((a, k) => a?.[k], o);
function setPath(o, p, v) { const ks = p.split('.'); const last = ks.pop(); ks.reduce((a, k) => a[k], o)[last] = v; }

function bindSettings() {
  document.querySelectorAll('[data-set]').forEach((el) => {
    const path = el.dataset.set;
    const val = getPath(settings, path);
    if (el.type === 'checkbox') el.checked = !!val; else el.value = val;
    el.addEventListener('input', () => {
      let v = el.type === 'checkbox' ? el.checked : el.value;
      if (el.type === 'range') v = parseFloat(v);
      setPath(settings, path, v);
      saveSettings();
      $('thLabel').textContent = settings.poorThreshold;
      renderSettingsPreview();
      updateStatus();
      updateFlashBtn();
    });
  });
  $('thLabel').textContent = settings.poorThreshold;
}

// ======================= UI helpers =======================
let toastTimer;
function toast(msg, ms = 2600) {
  const t = $('toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}
function askSheet({ title, message, actions }) {
  return new Promise((resolve) => {
    const back = $('sheet');
    $('sheetTitle').textContent = title || '';
    $('sheetMsg').textContent = message || '';
    const box = $('sheetActions'); box.innerHTML = '';
    const close = (v) => { back.classList.add('hidden'); back.onclick = null; resolve(v); };
    actions.forEach((a) => {
      const b = document.createElement('button');
      b.className = 'sheet-btn ' + (a.style || '');
      b.textContent = a.label;
      b.onclick = () => close(a.value);
      box.appendChild(b);
    });
    back.onclick = (e) => { if (e.target === back) close(null); };
    back.classList.remove('hidden');
  });
}
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10));
const canvasToBlob = (c, q = 0.95) => new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Không thể mã hóa ảnh'))), 'image/jpeg', q));
const busy = (on) => $('busy').classList.toggle('hidden', !on);

// ======================= Tabs =======================
let activeTab = 'camera';
function switchTab(name) {
  activeTab = name;
  document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.id === 'view-' + name));
  document.querySelectorAll('.tabbar button').forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
  if (name === 'camera') startCamera(); else stopCamera();
  if (name === 'gallery') renderGallery();
  if (name === 'settings') { renderSettingsPreview(); refreshStorage(); }
}
document.querySelectorAll('.tabbar button').forEach((b) => b.addEventListener('click', () => switchTab(b.dataset.tab)));

// ======================= GPS status chip =======================
function statusInfo(now = Date.now()) {
  const st = gps.status(now);
  const th = settings.poorThreshold;
  switch (st.state) {
    case 'denied': return { st, text: 'Chưa cấp quyền vị trí – chạm để xem hướng dẫn', cls: 'red' };
    case 'unavailable': return { st, text: 'GPS không khả dụng', cls: 'red' };
    case 'acquiring': return { st, text: 'Đang tìm tín hiệu GPS…', cls: 'orange' };
    case 'stale': return { st, text: 'Mất tín hiệu GPS', cls: 'orange' };
    default: {
      const a = Math.round(st.accuracy);
      const cls = st.accuracy <= 20 ? 'green' : st.accuracy <= th ? 'yellow' : 'red';
      const age = st.age > 10000 ? ` · cách đây ${Math.round(st.age / 1000)} giây` : '';
      return { st, text: `GPS ±${a} m${age}`, cls };
    }
  }
}
const needsWarning = (st) => st.state !== 'ok' || st.accuracy > settings.poorThreshold;
function warningText(st) {
  switch (st.state) {
    case 'ok': return `Độ chính xác GPS hiện là ±${Math.round(st.accuracy)} m. Vị trí ghi nhận có thể sai lệch khoảng mức này.`;
    case 'acquiring': return 'GPS vẫn đang xác định vị trí. Nếu chụp ngay, ảnh có thể không ghi nhận tọa độ.';
    case 'stale': return 'Đã mất tín hiệu GPS. Nếu chụp ngay, ảnh sẽ không ghi nhận tọa độ.';
    case 'denied': return 'Chưa cấp quyền vị trí. Ảnh chỉ lưu thời gian, không có thông tin GPS.';
    default: return 'GPS không khả dụng. Ảnh sẽ không ghi nhận vị trí.';
  }
}
function updateStatus() {
  const now = Date.now();
  const off = -new Date(now).getTimezoneOffset();
  $('clock').textContent = fmtFull(now, off);
  const info = statusInfo(now);
  $('gpsText').textContent = info.text;
  $('gpsChip').className = 'chip ' + info.cls;
}
gps.addEventListener('update', updateStatus);
setInterval(() => { if (!document.hidden && activeTab === 'camera') updateStatus(); }, 1000);

$('gpsChip').addEventListener('click', async () => {
  const { st } = statusInfo();
  if (st.state === 'denied') {
    await askSheet({
      title: 'Chưa cấp quyền vị trí',
      message: 'Mở Cài đặt iPhone → Quyền riêng tư & Bảo mật → Dịch vụ định vị → Trang web Safari (hoặc ứng dụng này), chọn Khi dùng ứng dụng và bật Vị trí chính xác. Sau đó mở lại ứng dụng.',
      actions: [{ label: 'OK', value: null, style: 'cancel' }],
    });
  } else if (st.state === 'ok') {
    toast(`GPS ±${Math.round(st.accuracy)} m · cập nhật ${Math.round(st.age / 1000)} giây trước`);
  } else {
    toast(st.state === 'acquiring' ? 'Đang chờ GPS… hãy ra ngoài trời hoặc đứng gần cửa sổ.' : 'Chưa có tín hiệu GPS mới.');
  }
});

// ======================= Camera =======================
let stream = null, facing = 'environment', startToken = 0;
const video = $('video');

function showCamMsg(title, text, withRetry) {
  const m = $('camMsg');
  m.innerHTML = `<b>${esc(title)}</b><div>${esc(text)}</div>` + (withRetry ? '<button class="btn" id="retryCam" style="flex:none;padding:10px 22px">Thử lại</button>' : '');
  m.classList.remove('hidden');
  const r = $('retryCam'); if (r) r.onclick = startCamera;
}
const hideCamMsg = () => $('camMsg').classList.add('hidden');

function stopCamera() {
  startToken++;
  if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; }
  video.srcObject = null;
}

async function startCamera() {
  if (activeTab !== 'camera' || document.hidden) return;
  stopCamera();
  const token = startToken;
  hideCamMsg();
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
    showCamMsg('Camera không khả dụng', 'Camera cần trang HTTPS. Hãy mở bằng Safari hoặc ứng dụng đã cài.', false);
    return;
  }
  const ladder = settings.resolution === 'max'
    ? [{ width: { ideal: 4032 }, height: { ideal: 3024 } }, { width: { ideal: 1920 }, height: { ideal: 1080 } }, {}]
    : [{ width: { ideal: 1920 }, height: { ideal: 1080 } }, {}];
  let s = null, lastErr = null;
  for (const dims of ladder) {
    try {
      s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: facing }, ...dims } });
      break;
    } catch (e) { lastErr = e; if (e.name === 'NotAllowedError' || e.name === 'SecurityError') break; }
  }
  if (token !== startToken) { if (s) s.getTracks().forEach((t) => t.stop()); return; } // superseded
  if (!s) {
    const n = lastErr?.name;
    if (n === 'NotAllowedError') showCamMsg('Chưa cấp quyền camera', 'Khi được hỏi, hãy cho phép camera. Hoặc mở Cài đặt iPhone → Ứng dụng → Safari → Camera và cấp quyền truy cập.', true);
    else if (n === 'NotFoundError') showCamMsg('Không tìm thấy camera', 'Thiết bị không có camera khả dụng.', true);
    else if (n === 'NotReadableError') showCamMsg('Camera đang bận', 'Ứng dụng khác đang dùng camera. Hãy đóng ứng dụng đó rồi thử lại.', true);
    else showCamMsg('Lỗi camera', lastErr?.message || 'Lỗi không xác định.', true);
    return;
  }
  stream = s;
  const actual = s.getVideoTracks()[0]?.getSettings?.().facingMode;
  video.classList.toggle('mirror', (actual || facing) === 'user');
  video.srcObject = s;
  try { await video.play(); } catch {}
  updateRes();
  updateFlashBtn();
}
function updateRes() { $('resLabel').innerHTML = video.videoWidth ? `${video.videoWidth}<br>×${video.videoHeight}` : ''; }
video.addEventListener('loadedmetadata', updateRes);
video.addEventListener('resize', updateRes);

$('flipBtn').addEventListener('click', () => { facing = facing === 'environment' ? 'user' : 'environment'; startCamera(); });
function updateFlashBtn() {
  const b = $('flashBtn');
  b.disabled = facing !== 'user';
  b.classList.toggle('on', facing === 'user' && settings.screenFlash);
}
$('flashBtn').addEventListener('click', () => {
  settings.screenFlash = !settings.screenFlash; saveSettings();
  document.querySelector('[data-set="screenFlash"]').checked = settings.screenFlash;
  updateFlashBtn();
  toast(settings.screenFlash ? 'Đã bật đèn màn hình (camera trước)' : 'Đã tắt đèn màn hình');
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden) { stopCamera(); }
  else if (activeTab === 'camera') { startCamera(); gps.stop(); gps.start(); }
});

// ----- shutter -----
let capturing = false;
$('shutter').addEventListener('click', async () => {
  if (capturing || !stream) return;
  const st = gps.status();
  if (needsWarning(st)) {
    const c = await askSheet({
      title: 'Cảnh báo độ chính xác GPS', message: warningText(st),
      actions: [{ label: 'Vẫn chụp ảnh', value: 'go' }, { label: 'Chờ thêm', value: null, style: 'cancel' }],
    });
    if (c !== 'go') return;
  }
  await takePhoto();
});

let pending = null, pendingUrls = [];
async function takePhoto() {
  capturing = true; $('shutter').disabled = true;
  try {
    if (facing === 'user' && settings.screenFlash) { $('screenFlash').classList.add('on'); await sleep(280); }
    // Freeze time + GPS at the instant the frame is grabbed.
    const at = Date.now();
    const snap = gps.snapshot(at);
    const w = video.videoWidth, h = video.videoHeight;
    if (!w || !h) throw new Error('Camera chưa sẵn sàng.');
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    canvas.getContext('2d').drawImage(video, 0, 0, w, h);
    $('screenFlash').classList.remove('on');
    const sf = $('shutterFlash'); sf.classList.remove('go'); void sf.offsetWidth; sf.classList.add('go');
    busy(true);

    const offMin = -new Date(at).getTimezoneOffset();
    const id = uuid();
    const record = {
      id, capturedAt: at, utcOffsetMin: offMin,
      timeZoneID: Intl.DateTimeFormat().resolvedOptions().timeZone || '',
      camera: facing === 'user' ? 'front' : 'rear', width: w, height: h,
      location: snap, address: null,
      baseName: `TS_${fileStamp(at, offMin)}_${id.slice(0, 4)}`,
    };
    const addrP = snap && settings.lookupAddress ? reverseGeocode(snap.latitude, snap.longitude) : Promise.resolve(null);
    const rawBlob = await canvasToBlob(canvas);
    record.address = await addrP;

    const original = new Blob([injectExif(new Uint8Array(await rawBlob.arrayBuffer()), record)], { type: 'image/jpeg' });
    let watermarked = null;
    const wmCanvas = renderWatermark(canvas, record, settings.wm);
    if (wmCanvas) {
      const wb = await canvasToBlob(wmCanvas);
      watermarked = new Blob([injectExif(new Uint8Array(await wb.arrayBuffer()), record)], { type: 'image/jpeg' });
      wmCanvas.width = wmCanvas.height = 0;
    }
    // thumbnail (from the watermarked or original frame)
    const t = document.createElement('canvas');
    const sc = 360 / Math.max(w, h); t.width = Math.round(w * sc); t.height = Math.round(h * sc);
    t.getContext('2d').drawImage(canvas, 0, 0, t.width, t.height);
    const thumb = await canvasToBlob(t, 0.8);
    canvas.width = canvas.height = 0;

    pending = { record, original, watermarked, thumb };
    busy(false);
    if (settings.review) openReview(); else await savePending();
  } catch (e) {
    busy(false);
    $('screenFlash').classList.remove('on');
    toast('Chụp ảnh thất bại: ' + (e.message || e), 4000);
  } finally {
    capturing = false; $('shutter').disabled = false;
  }
}

// ----- review -----
let reviewView = 'wm';
function setReviewImg() {
  pendingUrls.forEach((u) => URL.revokeObjectURL(u)); pendingUrls = [];
  const blob = reviewView === 'wm' && pending.watermarked ? pending.watermarked : pending.original;
  const u = URL.createObjectURL(blob); pendingUrls.push(u);
  $('reviewImg').src = u;
  document.querySelectorAll('#reviewSeg button').forEach((b) => b.classList.toggle('on', b.dataset.v === reviewView));
}
function openReview() {
  const r = pending.record;
  reviewView = pending.watermarked ? 'wm' : 'orig';
  $('reviewSeg').classList.toggle('hidden', !pending.watermarked);
  $('reviewTime').textContent = fmtFull(r.capturedAt, r.utcOffsetMin);
  $('reviewGps').textContent = r.location ? `GPS ${coordString(r.location)} · ${accuracyString(r.location)}` : 'Chưa ghi nhận vị trí';
  setReviewImg();
  $('review').classList.remove('hidden');
}
document.querySelectorAll('#reviewSeg button').forEach((b) => b.addEventListener('click', () => { reviewView = b.dataset.v; setReviewImg(); }));
function closeReview() {
  $('review').classList.add('hidden');
  pendingUrls.forEach((u) => URL.revokeObjectURL(u)); pendingUrls = [];
  $('reviewImg').removeAttribute('src');
}
$('reviewDiscard').addEventListener('click', () => { pending = null; closeReview(); });
$('reviewSave').addEventListener('click', async () => { closeReview(); await savePending(); });

async function savePending() {
  if (!pending) return;
  const p = pending; pending = null;
  try {
    await db.putPhoto(p.record, p.thumb, p.original, p.watermarked);
    toast('Đã lưu vào thư viện');
    if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
  } catch (e) {
    toast('Không thể lưu ảnh (có thể bộ nhớ đã đầy): ' + (e.message || e), 5000);
  }
}

// ======================= Gallery =======================
let galleryUrls = [];
async function renderGallery() {
  galleryUrls.forEach((u) => URL.revokeObjectURL(u)); galleryUrls = [];
  const grid = $('grid'); grid.innerHTML = '';
  let list = [];
  try { list = await db.listRecords(); } catch (e) { toast('Không thể đọc dữ liệu: ' + e.message, 4000); }
  $('galleryCount').textContent = list.length ? `${list.length} ảnh` : '';
  $('emptyGallery').classList.toggle('hidden', list.length > 0);
  grid.classList.toggle('hidden', list.length === 0);
  for (const r of list) {
    const cell = document.createElement('button');
    cell.className = 'cell';
    const img = document.createElement('img');
    const u = URL.createObjectURL(r.thumb); galleryUrls.push(u);
    img.src = u; img.alt = fmtFull(r.capturedAt, r.utcOffsetMin);
    cell.appendChild(img);
    if (!r.location) { const b = document.createElement('span'); b.className = 'badge'; b.textContent = 'Không có GPS'; cell.appendChild(b); }
    cell.addEventListener('click', () => openDetail(r.id));
    grid.appendChild(cell);
  }
}

// ======================= Detail =======================
let cur = null, curView = 'wm', curUrl = null;
async function openDetail(id) {
  const records = await db.listRecords();
  const rec = records.find((r) => r.id === id);
  const blobs = await db.getBlobs(id);
  if (!rec || !blobs) { toast('Không tìm thấy ảnh'); return; }
  cur = { rec, blobs };
  curView = blobs.watermarked ? 'wm' : 'orig';
  $('detail').classList.remove('hidden');
  $('detailSegWrap').classList.toggle('hidden', !blobs.watermarked);
  renderDetail();
}
function renderDetail() {
  const { rec: r, blobs } = cur;
  if (curUrl) URL.revokeObjectURL(curUrl);
  curUrl = URL.createObjectURL(curView === 'wm' && blobs.watermarked ? blobs.watermarked : blobs.original);
  $('detailImg').src = curUrl;
  document.querySelectorAll('#detailSeg button').forEach((b) => b.classList.toggle('on', b.dataset.v === curView));

  const row = (k, v) => `<div class="row"><span class="muted">${esc(k)}</span><span style="text-align:right">${esc(v)}</span></div>`;
  let h = '<h2>Thời gian (theo đồng hồ thiết bị)</h2><div class="group">'
    + row('Ngày', fmtDate(r.capturedAt, r.utcOffsetMin))
    + row('Giờ', fmtTimeTZ(r.capturedAt, r.utcOffsetMin))
    + row('Múi giờ', r.timeZoneID || offsetLabel(r.utcOffsetMin))
    + row('Camera', r.camera === 'front' ? 'Trước' : 'Sau')
    + row('Kích thước', `${r.width}×${r.height}`) + '</div>';
  if (r.location) {
    const l = r.location;
    h += '<h2>GPS (đo từ thiết bị)</h2><div class="group">'
      + row('Tọa độ', coordString(l)) + row('Độ chính xác', accuracyString(l))
      + (l.altitude != null ? row('Độ cao', `${l.altitude.toFixed(1)} m` + (l.altitudeAccuracy != null ? ` (±${Math.round(l.altitudeAccuracy)} m)` : '')) : '')
      + row('Thời điểm lấy GPS', fmtTime(l.fixTimestamp, r.utcOffsetMin) + ` (trước lúc chụp ${(l.fixAgeMs / 1000).toFixed(1)} giây)`) + '</div>';
    h += '<h2>Địa chỉ (tra cứu trực tuyến, ước lượng)</h2><div class="group"><div class="pad">'
      + (r.address ? esc(r.address.formatted) : '<span class="muted">Chưa tra cứu được địa chỉ</span>') + '</div></div>';
    h += `<div class="detail-actions"><a class="btn" href="${appleMapsURL(l)}" target="_blank" rel="noopener">Mở Bản đồ</a><button class="btn" id="copyGps">Sao chép tọa độ GPS</button></div>`;
    if (!r.address) h += '<div class="detail-actions"><button class="btn" id="lookupAddr">Tra cứu địa chỉ ngay</button></div>';
  } else {
    h += '<h2>GPS</h2><div class="group"><div class="pad" style="color:var(--orange)">Ảnh này chưa ghi nhận vị trí.</div></div>';
  }
  h += '<div class="detail-actions"><button class="btn danger" id="delPhoto">Xóa ảnh</button></div>';
  h += '<p class="foot">Thời gian và GPS lấy từ thiết bị. Địa chỉ là kết quả tra cứu ước lượng, không phải phép đo. Các thông tin này không chứng minh ảnh nguyên bản và không ngăn được chỉnh sửa.</p>';
  $('detailBody').innerHTML = h;

  const copy = $('copyGps');
  if (copy) copy.onclick = async () => {
    const text = coordString(r.location);
    try { await navigator.clipboard.writeText(text); toast('Đã sao chép ' + text); } catch { prompt('Sao chép tọa độ:', text); }
  };
  const look = $('lookupAddr');
  if (look) look.onclick = async () => {
    busy(true);
    const a = await reverseGeocode(r.location.latitude, r.location.longitude, 12000);
    busy(false);
    if (!a) { toast('Chưa tra cứu được địa chỉ. Kiểm tra kết nối Internet rồi thử lại.'); return; }
    cur.rec = await db.updateRecord(r.id, { address: a });
    toast('Đã cập nhật địa chỉ vào thông tin ảnh. Muốn đóng dấu địa chỉ lên ảnh, hãy chụp lại.');
    renderDetail();
  };
  $('delPhoto').onclick = async () => {
    const c = await askSheet({
      title: 'Xóa ảnh này?', message: 'Ảnh gốc, ảnh có đóng dấu và thông tin liên quan sẽ bị xóa khỏi ứng dụng. Các bản sao đã lưu ở nơi khác không bị ảnh hưởng.',
      actions: [{ label: 'Xóa', value: 'del', style: 'destructive' }, { label: 'Hủy', value: null, style: 'cancel' }],
    });
    if (c === 'del') { await db.deletePhoto(r.id); closeDetail(); renderGallery(); toast('Đã xóa ảnh'); }
  };
}
document.querySelectorAll('#detailSeg button').forEach((b) => b.addEventListener('click', () => { curView = b.dataset.v; renderDetail(); }));
function closeDetail() {
  $('detail').classList.add('hidden');
  if (curUrl) { URL.revokeObjectURL(curUrl); curUrl = null; }
  $('detailImg').removeAttribute('src');
  cur = null;
}
$('detailClose').addEventListener('click', closeDetail);

async function shareFiles(files) {
  try {
    if (navigator.canShare && navigator.canShare({ files })) { await navigator.share({ files }); return; }
  } catch (e) { if (e.name === 'AbortError') return; }
  for (const f of files) {
    const url = URL.createObjectURL(f);
    const a = document.createElement('a'); a.href = url; a.download = f.name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 15000);
  }
  toast('Đã tải xuống. Kiểm tra trong ứng dụng Tệp.');
}
$('detailShare').addEventListener('click', async () => {
  if (!cur) return;
  const { rec, blobs } = cur;
  const mk = (b, suffix) => new File([b], `${rec.baseName}_${suffix}.jpg`, { type: 'image/jpeg' });
  const json = new File([JSON.stringify(sidecar(rec), null, 2)], `${rec.baseName}_record.json`, { type: 'application/json' });
  const actions = [{ label: 'Ảnh gốc', value: 'orig' }];
  if (blobs.watermarked) actions.push({ label: 'Ảnh có đóng dấu', value: 'wm' }, { label: 'Cả hai ảnh', value: 'both' });
  actions.push({ label: 'Thông tin ảnh (JSON)', value: 'json' }, { label: 'Hủy', value: null, style: 'cancel' });
  const c = await askSheet({
    title: 'Chia sẻ / Xuất ảnh',
    message: 'Chọn Lưu hình ảnh trong bảng chia sẻ để lưu ảnh vào thư viện Ảnh. Nếu được hỏi, hãy bật Vị trí trong Tùy chọn.',
    actions,
  });
  if (!c) return;
  if (c === 'orig') await shareFiles([mk(blobs.original, 'original')]);
  if (c === 'wm') await shareFiles([mk(blobs.watermarked, 'watermarked')]);
  if (c === 'both') await shareFiles([mk(blobs.original, 'original'), mk(blobs.watermarked, 'watermarked')]);
  if (c === 'json') await shareFiles([json]);
});

// ======================= Settings screen =======================
async function renderSettingsPreview() {
  if (activeTab !== 'settings') return;
  const c = document.createElement('canvas'); c.width = 900; c.height = 675;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 900, 675);
  grad.addColorStop(0, '#2bb3c0'); grad.addColorStop(1, '#4b3fbf');
  g.fillStyle = grad; g.fillRect(0, 0, 900, 675);
  const now = Date.now();
  const rec = {
    capturedAt: now, utcOffsetMin: -new Date(now).getTimezoneOffset(),
    location: { latitude: 10.0, longitude: 106.0, accuracy: 3 },
    address: { formatted: '123 Nguyễn Huệ, Phường Bến Nghé, Quận 1, TP. Hồ Chí Minh' },
  };
  const out = renderWatermark(c, rec, settings.wm) || c;
  const box = $('wmPreview'); box.innerHTML = ''; box.appendChild(out);
}
async function refreshStorage() {
  try {
    const e = await navigator.storage.estimate();
    $('storageUsed').textContent = `${(e.usage / 1048576).toFixed(1)} MB`;
  } catch { $('storageUsed').textContent = 'Không rõ'; }
  try {
    const p = await navigator.storage.persisted();
    $('persistState').textContent = p ? 'Đã cấp quyền' : 'Chưa được cấp';
  } catch { $('persistState').textContent = 'Không rõ'; }
}
$('persistBtn').addEventListener('click', async () => {
  try { const ok = await navigator.storage.persist(); toast(ok ? 'Đã bật lưu trữ lâu dài' : 'iOS chưa cấp quyền. Hãy cài ứng dụng vào màn hình chính trước.'); }
  catch { toast('Thiết bị không hỗ trợ chức năng này'); }
  refreshStorage();
});
$('exportAllBtn').addEventListener('click', async () => {
  const list = await db.listRecords();
  const f = new File([JSON.stringify({ exportedAt: new Date().toISOString(), count: list.length, photos: list.map(sidecar) }, null, 2)],
    'timestamp-camera-records.json', { type: 'application/json' });
  await shareFiles([f]);
});
$('deleteAllBtn').addEventListener('click', async () => {
  const c = await askSheet({
    title: 'Xóa TẤT CẢ ảnh?', message: 'Thao tác này xóa vĩnh viễn mọi ảnh gốc, ảnh có đóng dấu và thông tin lưu trong ứng dụng.',
    actions: [{ label: 'Xóa tất cả', value: 'del', style: 'destructive' }, { label: 'Hủy', value: null, style: 'cancel' }],
  });
  if (c === 'del') { await db.clearAll(); toast('Đã xóa toàn bộ ảnh'); refreshStorage(); }
});

// ======================= Boot =======================
$('ver').textContent = 'v' + APP_VERSION;
bindSettings();
if (!window.isSecureContext) $('secureWarn').classList.remove('hidden');
if (!window.navigator.standalone && /iphone|ipad|ipod/i.test(navigator.userAgent)) $('installCard').classList.remove('hidden');
if ('serviceWorker' in navigator) {
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('./sw.js').catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController) toast('Ứng dụng đã cập nhật. Hãy đóng rồi mở lại để dùng phiên bản mới.', 5000); });
}
gps.start();
updateStatus();
updateFlashBtn();
startCamera();
