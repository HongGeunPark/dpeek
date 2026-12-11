// Small value converters shared by the renderer. No DOM layout here.
export const XNS = 'http://schemas.microsoft.com/winfx/2009/xaml';

export type Binding = { binding: string };
export type Val = string | null | undefined | Binding | { setters: Record<string, string> } | number;

export const isBinding = (v: unknown): v is Binding => !!v && typeof v === 'object' && 'binding' in (v as object);
export const isText = (v: unknown): v is string => typeof v === 'string';

export const num = (v: unknown): number | null => {
  if (v == null || typeof v === 'object') return null;
  const n = parseFloat(String(v));
  return isNaN(n) ? null : n;
};
export const bool = (v: unknown) => String(v).trim().toLowerCase() === 'true';

/** Xamarin colors: #RGB, #ARGB, #RRGGBB, #AARRGGBB (alpha first), names, Accent. Returns a CSS color or null. */
export function color(v: unknown): string | null {
  if (v == null || typeof v === 'object') return null;
  let s = String(v).trim();
  if (!s || s === 'Default') return null;
  if (s[0] === '#') {
    let h = s.slice(1);
    if (h.length === 3 || h.length === 4) h = h.split('').map(c => c + c).join('');
    if (!/^[0-9a-f]+$/i.test(h)) return null;
    if (h.length === 6) return '#' + h.toLowerCase();
    if (h.length === 8) {
      const a = parseInt(h.slice(0, 2), 16) / 255;
      return `rgba(${parseInt(h.slice(2, 4), 16)},${parseInt(h.slice(4, 6), 16)},${parseInt(h.slice(6, 8), 16)},${a.toFixed(3)})`;
    }
    return null;
  }
  if (s === 'Accent') return '#2196F3';
  if (!/^[a-z]+$/i.test(s)) return null;
  if (typeof CSS === 'undefined' || !CSS.supports) return s.toLowerCase(); // letters only, so safe without a check
  return CSS.supports('color', s) ? s.toLowerCase() : null;
}

/** Thickness "l,t,r,b" | "h,v" | "u" → [l,t,r,b] */
export function thick(v: unknown): [number, number, number, number] | null {
  if (v == null || typeof v === 'object') return null;
  const p = String(v).split(',').map(s => parseFloat(s)).map(n => (isNaN(n) ? 0 : n));
  if (p.length === 1) return [p[0], p[0], p[0], p[0]];
  if (p.length === 2) return [p[0], p[1], p[0], p[1]];
  if (p.length === 4) return [p[0], p[1], p[2], p[3]];
  return null;
}
export const px4 = (t: number[]) => `${t[1]}px ${t[2]}px ${t[3]}px ${t[0]}px`;

export function opts(v: unknown) {
  const s = String(v || 'Fill');
  const base = s.replace('AndExpand', '');
  const css = ({ Start: 'start', Center: 'center', End: 'end', Fill: 'stretch' } as Record<string, string>)[base] || 'stretch';
  return { css, fill: css === 'stretch', expand: /AndExpand/.test(s) };
}
export const H_ALIGN: Record<string, string> = { Start: 'flex-start', Center: 'center', End: 'flex-end' };
export const T_ALIGN: Record<string, string> = { Start: 'left', Center: 'center', End: 'right' };

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string): HTMLElementTagNameMap[K] {
  const d = document.createElement(tag);
  if (cls) d.className = cls;
  return d;
}

export function fmtDate(dt: Date, f?: string) {
  if (!f || f === 'd') f = 'M/d/yyyy';
  if (f === 'D') f = 'dddd, MMMM d, yyyy';
  const p = (n: number) => String(n).padStart(2, '0');
  const days = ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일'];
  const map: Record<string, string | number> = {
    yyyy: dt.getFullYear(), yy: p(dt.getFullYear() % 100), MMMM: dt.getMonth() + 1 + '월', MMM: dt.getMonth() + 1 + '월',
    MM: p(dt.getMonth() + 1), M: dt.getMonth() + 1, dddd: days[dt.getDay()], ddd: days[dt.getDay()][0], dd: p(dt.getDate()), d: dt.getDate(),
    HH: p(dt.getHours()), H: dt.getHours(), hh: p(dt.getHours() % 12 || 12), h: dt.getHours() % 12 || 12, mm: p(dt.getMinutes()), ss: p(dt.getSeconds()),
    tt: dt.getHours() < 12 ? '오전' : '오후',
  };
  return f.replace(/yyyy|yy|MMMM|MMM|MM|M|dddd|ddd|dd|d|HH|H|hh|h|mm|ss|tt/g, t => String(map[t]));
}

export const xName = (x: Element) => x.getAttributeNS(XNS, 'Name') || x.getAttribute('x:Name');
