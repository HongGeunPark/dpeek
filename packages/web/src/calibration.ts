// Calibration: values the user adjusts to match a real device. Held in memory only.
// Changes are sent (debounced) so defaults can improve over time; failures are ignored.
import ranges from '../../calib/src/ranges.json';

export type CalibKey = keyof typeof ranges;
export const RANGES = ranges as Record<CalibKey, { min: number; max: number; label: string; unit: string }>;
export const CALIB_KEYS = Object.keys(RANGES) as CalibKey[];

const URL_ = (import.meta.env.VITE_CALIB_URL as string | undefined) ?? '/api/calibration';
const DELAY = 10_000;

interface Pending { device: string; profile: string; changes: Record<string, { from: number; to: number }> }

export class CalibrationSender {
  private pending: Pending | null = null;
  private timer = 0;
  constructor() {
    addEventListener('pagehide', () => this.flush(true));
  }
  /** Record the latest value of one key for a device; the first "from" is kept. */
  note(device: string, profile: string, key: string, from: number, to: number) {
    if (this.pending && (this.pending.device !== device || this.pending.profile !== profile)) this.flush();
    if (!this.pending) this.pending = { device, profile, changes: {} };
    const prev = this.pending.changes[key];
    this.pending.changes[key] = { from: prev ? prev.from : from, to };
    if (this.pending.changes[key].from === to) delete this.pending.changes[key];
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.flush(), DELAY);
  }
  flush(leaving = false) {
    clearTimeout(this.timer);
    const p = this.pending; this.pending = null;
    if (!p || !Object.keys(p.changes).length || !URL_) return;
    const body = JSON.stringify({ v: 1, ...p });
    try {
      if (leaving && navigator.sendBeacon) { navigator.sendBeacon(URL_, new Blob([body], { type: 'application/json' })); return; }
      fetch(URL_, { method: 'POST', headers: { 'content-type': 'application/json' }, body, keepalive: true, credentials: 'omit' }).catch(() => {});
    } catch { /* collection is best-effort */ }
  }
}
