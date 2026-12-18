// Formatting, watermark rendering, reverse geocoding. No framework, no dependencies.

export const APP_VERSION = '2.1.0';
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

// ---------- Reverse geocoding (multi-provider, browser-side) ----------
// Photon is tried first for street-level OSM data. Nominatim is a fallback.
let lastNominatimRequestAt = 0;
// BigDataCloud is a final fallback for locality/city-level information.
async function fetchJSON(url, timeoutMs) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      signal: ctrl.signal,
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      mode: 'cors',
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

function uniqueParts(parts) {
  const seen = new Set();
  return parts.map(v => typeof v === 'string' ? v.trim() : '')
    .filter(v => v && !seen.has(v.toLocaleLowerCase('vi')) && seen.add(v.toLocaleLowerCase('vi')));
}

function addressFromPhoton(json) {
  const p = json?.features?.[0]?.properties;
  if (!p) return null;
  const streetName = p.street || p.pedestrian || p.name || null;
  const street = [p.housenumber, streetName].filter(Boolean).join(' ') || null;
  const ward = p.suburb || p.neighbourhood || p.quarter || p.locality || null;
  const district = p.district || p.county || null;
  const city = p.city || p.town || p.village || null;
  const state = p.state || null;
  const parts = uniqueParts([street, ward, district, city, state, p.country]);
  if (!parts.length) return null;
  return {
    formatted: parts.join(', '), street, ward, district, city: city || state,
    country: p.country || null, postcode: p.postcode || null,
    source: 'Photon / OpenStreetMap (địa chỉ ước lượng)',
  };
}

function addressFromNominatim(json) {
  const a = json?.address || {};
  const road = a.road || a.pedestrian || a.residential || a.footway || a.path || a.cycleway || null;
  const street = [a.house_number, road].filter(Boolean).join(' ') || null;
  const ward = a.quarter || a.neighbourhood || a.suburb || a.village || a.hamlet || a.city_block || null;
  const district = a.city_district || a.district || a.county || a.municipality || null;
  const city = a.city || a.town || a.state || null;
  const parts = uniqueParts([street, ward, district, city, a.country]);
  const formatted = parts.join(', ') || json?.display_name || '';
  if (!formatted) return null;
  return {
    formatted, street, ward, district, city,
    country: a.country || null, postcode: a.postcode || null,
    source: 'OpenStreetMap Nominatim (địa chỉ ước lượng)',
  };
}

function addressFromBigDataCloud(json) {
  if (!json) return null;
  const admin = Array.isArray(json.localityInfo?.administrative)
    ? json.localityInfo.administrative.map(x => x?.name).filter(Boolean).reverse()
    : [];
  const parts = uniqueParts([
    json.locality, json.city, json.principalSubdivision,
    ...admin, json.countryName,
  ]);
  if (!parts.length) return null;
  return {
    formatted: parts.join(', '), street: null, ward: json.locality || null,
    district: null, city: json.city || json.principalSubdivision || null,
    country: json.countryName || null, postcode: json.postcode || null,
    source: 'BigDataCloud (khu vực ước lượng, có thể không có tên đường)',
  };
}

export async function reverseGeocode(lat, lon, timeoutMs = 12000) {
  if (!navigator.onLine || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const deadline = Date.now() + timeoutMs;
  const remaining = () => Math.max(0, deadline - Date.now());
  const q = new URLSearchParams({ lat: String(lat), lon: String(lon), lang: 'vi', limit: '1' });

  // 1) Photon usually provides street and house-number fields from OSM.
  try {
    const budget = Math.min(4500, remaining());
    if (!budget) return null;
    const data = await fetchJSON(`https://photon.komoot.io/reverse?${q}`, budget);
    const result = addressFromPhoton(data);
    if (result) return result;
  } catch (error) { console.warn('Photon reverse geocoding failed:', error); }

  // 2) Nominatim fallback. Respect its public one-request-per-second policy.
  try {
    const wait = Math.max(0, 1100 - (Date.now() - lastNominatimRequestAt));
    if (wait && remaining() > wait) await new Promise(resolve => setTimeout(resolve, wait));
    const budget = Math.min(4500, remaining());
    if (!budget) return null;
    lastNominatimRequestAt = Date.now();
    const params = new URLSearchParams({
      format: 'jsonv2', lat: String(lat), lon: String(lon), zoom: '18',
      addressdetails: '1', 'accept-language': 'vi',
    });
    const data = await fetchJSON(`https://nominatim.openstreetmap.org/reverse?${params}`, budget);
    const result = addressFromNominatim(data);
    if (result) return result;
  } catch (error) { console.warn('Nominatim reverse geocoding failed:', error); }

  // 3) Free browser-only fallback. It generally returns locality/city, not street.
  try {
    const budget = Math.min(4500, remaining());
    if (!budget) return null;
    const params = new URLSearchParams({
      latitude: String(lat), longitude: String(lon), localityLanguage: 'vi',
    });
    const data = await fetchJSON(`https://api.bigdatacloud.net/data/reverse-geocode-client?${params}`, budget);
    return addressFromBigDataCloud(data);
  } catch (error) {
    console.warn('BigDataCloud reverse geocoding failed:', error);
    return null;
  }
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
