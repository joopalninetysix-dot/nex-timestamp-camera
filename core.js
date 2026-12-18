// Formatting, watermark rendering, reverse geocoding. No framework, no dependencies.

export const APP_VERSION = '2.0.0';
export const pad = (n, l = 2) => String(n).padStart(l, '0');

export function offsetLabel(min) {
  const sign = min >= 0 ? '+' : '-';
  const a = Math.abs(min);
  const h = Math.floor(a / 60), m = a % 60;
  return m === 0 ? `GMT${sign}${h}` : `GMT${sign}${h}:${pad(m)}`;
}
export function offsetISO(min) {
  const sign = min >= 0 ? '+' : '-';
  const a = Math.abs(min);
  return `${sign}${pad(Math.floor(a / 60))}:${pad(a % 60)}`;
}
const shifted = (ts, offMin) => new Date(ts + offMin * 60000);
export function fmtDate(ts, off) {
  const d = shifted(ts, off);
  return `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
}
export function fmtTime(ts, off) {
  const d = shifted(ts, off);
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
}
export const fmtTimeTZ = (ts, off) => `${fmtTime(ts, off)} ${offsetLabel(off)}`;
export const fmtFull = (ts, off) => `${fmtDate(ts, off)} ${fmtTimeTZ(ts, off)}`;
export function exifDate(ts, off) {
  const d = shifted(ts, off);
  return `${d.getUTCFullYear()}:${pad(d.getUTCMonth() + 1)}:${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
}
export function fileStamp(ts, off) {
  const d = shifted(ts, off);
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}_${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}`;
}
export const coordString = (l) => `${l.latitude.toFixed(6)}, ${l.longitude.toFixed(6)}`;
export const accuracyString = (l) => `±${Math.round(l.accuracy)} m`;
export const appleMapsURL = (l) =>
  `https://maps.apple.com/?ll=${l.latitude},${l.longitude}&q=${encodeURIComponent('Photo location')}`;

export function sidecar(rec) {
  const { thumb, hasWatermark, ...r } = rec;
  return {
    app: 'Timestamp Camera PWA ' + APP_VERSION,
    record: {
      ...r,
      capturedAtISO: new Date(r.capturedAt).toISOString(),
      capturedAtLocal: fmtFull(r.capturedAt, r.utcOffsetMin),
      gpsFixTimeISO: r.location ? new Date(r.location.fixTimestamp).toISOString() : null,
    },
    note: 'Thời gian lấy từ đồng hồ thiết bị; GPS lấy từ dịch vụ định vị của trình duyệt. Địa chỉ (nếu có) là kết quả tra cứu trực tuyến ước lượng, không phải phép đo. Các dữ liệu này không chứng minh ảnh nguyên bản và không ngăn được chỉnh sửa.',
  };
}

// ---------- Reverse geocoding (OpenStreetMap Nominatim, needs internet) ----------
let lastNominatimRequestAt = 0;
export async function reverseGeocode(lat, lon, timeoutMs = 12000) {
  if (!navigator.onLine) return null;
  // Respect the public Nominatim service limit: at most one request per second.
  const wait = Math.max(0, 1100 - (Date.now() - lastNominatimRequestAt));
  if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
  lastNominatimRequestAt = Date.now();
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    // Ask Nominatim for Vietnamese labels and street/building-level detail.
    const params = new URLSearchParams({
      format: 'jsonv2', lat: String(lat), lon: String(lon), zoom: '18',
      addressdetails: '1', 'accept-language': 'vi',
    });
    const r = await fetch(`https://nominatim.openstreetmap.org/reverse?${params}`, {
      signal: ctrl.signal, headers: { Accept: 'application/json' }, cache: 'no-store',
    });
    if (!r.ok) return null;
    const j = await r.json();
    const a = j.address || {};
    const street = [a.house_number, a.road || a.pedestrian || a.residential || a.footway || a.path]
      .filter(Boolean).join(' ');
    const ward = a.quarter || a.neighbourhood || a.suburb || a.village || a.hamlet || a.city_block || null;
    const district = a.city_district || a.district || a.county || a.municipality || null;
    const city = a.city || a.town || a.state || null;
    const parts = [...new Set([street, ward, district, city, a.country].filter(Boolean))];
    const formatted = parts.join(', ') || j.display_name || '';
    if (!formatted) return null;
    return {
      formatted, street: street || null, ward, district, city,
      country: a.country || null,
      postcode: a.postcode || null,
      source: 'OpenStreetMap Nominatim (địa chỉ ước lượng)',
    };
  } catch { return null; } finally { clearTimeout(t); }
}

// ---------- Watermark ----------
export function watermarkLines(record, s) {
  const out = [];
  const loc = record.location;
  if (s.date) out.push(`NGÀY: ${fmtDate(record.capturedAt, record.utcOffsetMin)}`);
  if (s.time) out.push(`GIỜ: ${fmtTimeTZ(record.capturedAt, record.utcOffsetMin)}`);
  if (s.address) {
    const address = record.address?.formatted || (loc ? 'Chưa tra cứu được địa chỉ' : 'Chưa ghi nhận vị trí');
    out.push(`ĐỊA CHỈ: ${address}`);
  }
  if (s.gps) out.push(`GPS: ${loc ? coordString(loc) : 'Chưa ghi nhận'}`);
  if (s.accuracy) out.push(`ĐỘ CHÍNH XÁC: ${loc ? accuracyString(loc).replace('meters', 'm') : 'Không có dữ liệu'}`);
  return out;
}

function wrapText(ctx, text, maxW) {
  const words = text.split(' ');
  const lines = [];
  let cur = '';
  const pushLong = (w) => {           // hard-break a single very long word
    let chunk = '';
    for (const ch of w) {
      if (ctx.measureText(chunk + ch).width > maxW) { lines.push(chunk); chunk = ch; } else chunk += ch;
    }
    return chunk;
  };
  for (const w of words) {
    const test = cur ? cur + ' ' + w : w;
    if (ctx.measureText(test).width <= maxW) { cur = test; continue; }
    if (cur) lines.push(cur);
    cur = ctx.measureText(w).width > maxW ? pushLong(w) : w;
  }
  if (cur) lines.push(cur);
  return lines;
}

function roundRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Returns a NEW canvas with the watermark drawn; the source canvas is never modified. */
export function renderWatermark(src, record, s) {
  const lines = watermarkLines(record, s);
  if (!lines.length) return null;
  const w = src.width, h = src.height;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.drawImage(src, 0, 0);

  const base = Math.min(w, h);
  const fs = Math.max(10, Math.round(base * 0.03 * s.fontScale));
  ctx.font = `600 ${fs}px ui-monospace, "SF Mono", Menlo, Consolas, monospace`;
  ctx.textBaseline = 'top';
  const margin = base * 0.03, pad_ = fs * 0.7, lh = fs * 1.3;
  const maxW = w - margin * 2 - pad_ * 2;
  const rows = lines.flatMap((l) => wrapText(ctx, l, maxW));
  const textW = Math.min(maxW, Math.max(...rows.map((t) => ctx.measureText(t).width)));
  const pw = textW + pad_ * 2;
  const ph = rows.length * lh - (lh - fs) + pad_ * 2;

  const left = s.position === 'topLeft' || s.position === 'bottomLeft';
  const top = s.position === 'topLeft' || s.position === 'topRight';
  const x = left ? margin : w - margin - pw;
  const y = top ? margin : h - margin - ph;

  let fg = '#fff';
  if (s.style === 'dark') { ctx.fillStyle = 'rgba(0,0,0,0.55)'; roundRectPath(ctx, x, y, pw, ph, pad_ * 0.8); ctx.fill(); }
  else if (s.style === 'light') { fg = '#000'; ctx.fillStyle = 'rgba(255,255,255,0.72)'; roundRectPath(ctx, x, y, pw, ph, pad_ * 0.8); ctx.fill(); }
  else { ctx.shadowColor = 'rgba(0,0,0,0.9)'; ctx.shadowBlur = fs * 0.25; ctx.shadowOffsetY = fs * 0.06; }
  ctx.fillStyle = fg;
  rows.forEach((t, i) => ctx.fillText(t, x + pad_, y + pad_ + i * lh));
  ctx.shadowColor = 'transparent';
  return c;
}
