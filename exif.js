// Minimal EXIF writer: injects an APP1/EXIF segment (time + GPS) into a JPEG
// WITHOUT re-encoding pixels. Big-endian ("MM") TIFF structure.
import { exifDate, offsetISO, fmtFull } from './core.js';

const asciiBytes = (s) => { const b = new Uint8Array(s.length + 1); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 0x7f; return b; };
const ascii = (s) => { const b = asciiBytes(s); return { type: 2, count: b.length, bytes: b }; };
const u16 = (v) => { const b = new Uint8Array(2); new DataView(b.buffer).setUint16(0, v); return { type: 3, count: 1, bytes: b }; };
const u32 = (v) => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, v); return { type: 4, count: 1, bytes: b }; };
const bytes1 = (arr) => ({ type: 1, count: arr.length, bytes: Uint8Array.from(arr) });
const undef = (arr) => ({ type: 7, count: arr.length, bytes: Uint8Array.from(arr) });
const rationals = (pairs) => {
  const b = new Uint8Array(8 * pairs.length); const dv = new DataView(b.buffer);
  pairs.forEach(([n, d], i) => { dv.setUint32(i * 8, n); dv.setUint32(i * 8 + 4, d); });
  return { type: 5, count: pairs.length, bytes: b };
};
const entry = (tag, v) => ({ tag, ...v });

function ifdSize(entries) {
  let s = 2 + 12 * entries.length + 4;
  for (const e of entries) if (e.bytes.length > 4) s += e.bytes.length + (e.bytes.length & 1);
  return s;
}

function buildIFD(entries, offset) {
  entries.sort((a, b) => a.tag - b.tag);
  const n = entries.length;
  const buf = new Uint8Array(ifdSize(entries));
  const dv = new DataView(buf.buffer);
  dv.setUint16(0, n);
  let dataPtr = 2 + 12 * n + 4;
  entries.forEach((e, i) => {
    const p = 2 + 12 * i;
    dv.setUint16(p, e.tag); dv.setUint16(p + 2, e.type); dv.setUint32(p + 4, e.count);
    if (e.bytes.length <= 4) buf.set(e.bytes, p + 8);
    else { dv.setUint32(p + 8, offset + dataPtr); buf.set(e.bytes, dataPtr); dataPtr += e.bytes.length + (e.bytes.length & 1); }
  });
  dv.setUint32(2 + 12 * n, 0);
  return buf;
}

function dms(value) {
  const a = Math.abs(value);
  const d = Math.floor(a);
  const mFull = (a - d) * 60;
  const m = Math.floor(mFull);
  const s = (mFull - m) * 60;
  return [[d, 1], [m, 1], [Math.round(s * 10000), 10000]];
}

function summary(rec) {
  let s = `TimestampCameraPWA captured=${fmtFull(rec.capturedAt, rec.utcOffsetMin)}`;
  if (rec.location) s += `; gps=${rec.location.latitude.toFixed(6)},${rec.location.longitude.toFixed(6)}; gpsAccuracyMeters=${Math.round(rec.location.accuracy)}`;
  else s += '; gps=not recorded';
  return s;
}

export function buildExifSegment(rec) {
  const off = rec.utcOffsetMin;
  const dt = exifDate(rec.capturedAt, off);
  const ms = String(((rec.capturedAt % 1000) + 1000) % 1000).padStart(3, '0');
  const comment = new TextEncoder().encode('ASCII\0\0\0' + summary(rec).replace(/[^\x20-\x7e]/g, '?'));

  const gpsEntries = [];
  if (rec.location) {
    const l = rec.location;
    const fix = new Date(l.fixTimestamp);
    const p = (n) => String(n).padStart(2, '0');
    gpsEntries.push(
      entry(0x00, bytes1([2, 3, 0, 0])),
      entry(0x01, ascii(l.latitude >= 0 ? 'N' : 'S')),
      entry(0x02, rationals(dms(l.latitude))),
      entry(0x03, ascii(l.longitude >= 0 ? 'E' : 'W')),
      entry(0x04, rationals(dms(l.longitude))),
      entry(0x07, rationals([[fix.getUTCHours(), 1], [fix.getUTCMinutes(), 1], [fix.getUTCSeconds() * 100 + Math.floor(fix.getUTCMilliseconds() / 10), 100]])),
      entry(0x12, ascii('WGS-84')),
      entry(0x1d, ascii(`${fix.getUTCFullYear()}:${p(fix.getUTCMonth() + 1)}:${p(fix.getUTCDate())}`)),
      entry(0x1f, rationals([[Math.round(l.accuracy * 100), 100]])),
    );
    if (l.altitude !== null && l.altitude !== undefined && !Number.isNaN(l.altitude)) {
      gpsEntries.push(entry(0x05, bytes1([l.altitude < 0 ? 1 : 0])));
      gpsEntries.push(entry(0x06, rationals([[Math.round(Math.abs(l.altitude) * 100), 100]])));
    }
  }

  const exifEntries = [
    entry(0x9000, undef([0x30, 0x32, 0x33, 0x32])),
    entry(0x9003, ascii(dt)),
    entry(0x9004, ascii(dt)),
    entry(0x9010, ascii(offsetISO(off))),
    entry(0x9011, ascii(offsetISO(off))),
    entry(0x9012, ascii(offsetISO(off))),
    entry(0x9286, undef(comment)),
    entry(0x9291, ascii(ms)),
    entry(0x9292, ascii(ms)),
  ];
  if (rec.width && rec.height) {
    exifEntries.push(entry(0xa002, u32(rec.width)), entry(0xa003, u32(rec.height)));
  }

  const exifPtr = entry(0x8769, u32(0));
  const ifd0 = [
    entry(0x0112, u16(1)),
    entry(0x0131, ascii('Timestamp Camera PWA')),
    entry(0x0132, ascii(dt)),
    exifPtr,
  ];
  let gpsPtr = null;
  if (gpsEntries.length) { gpsPtr = entry(0x8825, u32(0)); ifd0.push(gpsPtr); }

  const ifd0Off = 8;
  const exifOff = ifd0Off + ifdSize(ifd0);
  const gpsOff = exifOff + ifdSize(exifEntries);
  new DataView(exifPtr.bytes.buffer).setUint32(0, exifOff);
  if (gpsPtr) new DataView(gpsPtr.bytes.buffer).setUint32(0, gpsOff);

  const parts = [buildIFD(ifd0, ifd0Off), buildIFD(exifEntries, exifOff)];
  if (gpsPtr) parts.push(buildIFD(gpsEntries, gpsOff));
  const body = parts.reduce((a, p) => a + p.length, 0);

  const tiffLen = 8 + body;
  const seg = new Uint8Array(2 + 2 + 6 + tiffLen);
  const dv = new DataView(seg.buffer);
  seg[0] = 0xff; seg[1] = 0xe1;
  dv.setUint16(2, 2 + 6 + tiffLen);
  seg.set([0x45, 0x78, 0x69, 0x66, 0, 0], 4);          // "Exif\0\0"
  seg.set([0x4d, 0x4d, 0x00, 0x2a], 10);               // "MM" 42
  dv.setUint32(14, 8);                                 // offset of IFD0
  let pos = 18;
  for (const p of parts) { seg.set(p, pos); pos += p.length; }
  return seg;
}

/** Returns a new Uint8Array: the original JPEG bytes plus an EXIF segment. Pixels untouched. */
export function injectExif(jpeg, rec) {
  if (jpeg.length < 4 || jpeg[0] !== 0xff || jpeg[1] !== 0xd8) return jpeg; // not a JPEG
  let pos = 2;
  // Skip JFIF APP0 so EXIF follows it; drop any existing EXIF APP1.
  const keep = [jpeg.subarray(0, 2)];
  while (pos + 4 <= jpeg.length && jpeg[pos] === 0xff && jpeg[pos + 1] >= 0xe0 && jpeg[pos + 1] <= 0xef) {
    const len = (jpeg[pos + 2] << 8) | jpeg[pos + 3];
    const isExif = jpeg[pos + 1] === 0xe1 && jpeg[pos + 4] === 0x45 && jpeg[pos + 5] === 0x78;
    if (!isExif) keep.push(jpeg.subarray(pos, pos + 2 + len));
    pos += 2 + len;
  }
  let seg;
  try { seg = buildExifSegment(rec); } catch { return jpeg; }
  // order: SOI, (APP0...), EXIF, rest
  const total = keep.reduce((a, p) => a + p.length, 0) + seg.length + (jpeg.length - pos);
  const out = new Uint8Array(total);
  let o = 0;
  out.set(keep[0], o); o += keep[0].length;
  for (let i = 1; i < keep.length; i++) { out.set(keep[i], o); o += keep[i].length; }
  out.set(seg, o); o += seg.length;
  out.set(jpeg.subarray(pos), o);
  return out;
}
