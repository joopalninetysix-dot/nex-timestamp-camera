// Browser Geolocation wrapper. Never fabricates a position.
const MAX_FIX_AGE_MS = 30000;

export class GPS extends EventTarget {
  constructor() { super(); this.watchId = null; this.latest = null; this.error = null; }

  start() {
    if (this.watchId !== null) return;
    if (!('geolocation' in navigator)) {
      this.error = { code: 0, message: 'Geolocation is not supported on this device.' };
      this.dispatchEvent(new Event('update'));
      return;
    }
    this.watchId = navigator.geolocation.watchPosition(
      (pos) => { this.latest = pos; this.error = null; this.dispatchEvent(new Event('update')); },
      (err) => { this.error = { code: err.code, message: err.message }; this.dispatchEvent(new Event('update')); },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 45000 }
    );
  }

  stop() {
    if (this.watchId !== null) { navigator.geolocation.clearWatch(this.watchId); this.watchId = null; }
  }

  /** state: denied | unavailable | acquiring | stale | ok */
  status(now = Date.now()) {
    if (this.error && this.error.code === 1) return { state: 'denied' };
    if (!this.latest) return this.error && this.error.code !== 3
      ? { state: 'unavailable', message: this.error.message } : { state: 'acquiring' };
    const age = now - this.latest.timestamp;
    if (age > MAX_FIX_AGE_MS) return { state: 'stale', age };
    return { state: 'ok', accuracy: this.latest.coords.accuracy, age };
  }

  /** Fresh real fix or null. */
  snapshot(now = Date.now()) {
    const st = this.status(now);
    if (st.state !== 'ok') return null;
    const c = this.latest.coords;
    return {
      latitude: c.latitude,
      longitude: c.longitude,
      accuracy: c.accuracy,
      altitude: c.altitude ?? null,
      altitudeAccuracy: c.altitudeAccuracy ?? null,
      fixTimestamp: this.latest.timestamp,
      fixAgeMs: Math.max(0, now - this.latest.timestamp),
    };
  }
}
