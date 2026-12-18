// Formatting, watermark rendering, reverse geocoding. No framework, no dependencies.

export const APP_VERSION = '1.0.0';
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
export const accuracyString = (l) => `±${Math.round(l.accuracy)} meters`;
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
    note: 'Time comes from the device clock and GPS from the browser Geolocation API. The address (if any) is an approximate online lookup, not a measurement. None of this proves authenticity or prevents manipulation.',
  };
}

// ---------- Reverse geocoding (OpenStreetMap Nominatim, needs internet) ----------
export async function reverseGeocode(lat, lon, timeoutMs = 4000) {
  if (!navigator.onLine) return null;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lon}&zoom=18&addressdetails=1&accept-language=${encodeURIComponent(navigator.language || 'en')}`;
    const r = await fetch(url, { signal: ctrl.signal, headers: { Accept: 'application/json' } });
    if (!r.ok) return null;
    const j = await r.json();
    if (!j.display_name) return null;
    const a = j.address || {};
    return {
      formatted: j.display_name,
      street: [a.house_number, a.road].filter(Boolean).join(' ') || null,
      district: a.suburb || a.city_district || a.quarter || a.county || null,
      city: a.city || a.town || a.village || a.state || null,
      country: a.country || null,
      source: 'OpenStreetMap Nominatim (approximate)',
    };
  } catch { return null; } finally { clearTimeout(t); }
}

// ---------- Watermark ----------
export function watermarkLines(record, s) {
  const out = [];
  const loc = record.location;
  if (s.date) out.push(`DATE: ${fmtDate(record.capturedAt, record.utcOffsetMin)}`);
  if (s.time) out.push(`TIME: ${fmtTimeTZ(record.capturedAt, record.utcOffsetMin)}`);
  if (s.address) out.push(`LOCATION: ${record.address ? record.address.formatted : (loc ? 'Address unavailable' : 'Not recorded')}`);
  if (s.gps) out.push(`GPS: ${loc ? coordString(loc) : 'Not recorded'}`);
  if (s.accuracy) out.push(`ACCURACY: ${loc ? accuracyString(loc) : 'Not recorded'}`);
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
