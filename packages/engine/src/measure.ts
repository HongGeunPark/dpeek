// Position and size (dp) of every drawn element, relative to the screen. Used by the inspector and tests.
import type { Meta, Renderer } from './render';
import { xName } from './util';

export interface Box { tag: string; name: string | null; file: string; line: number | null; x: number; y: number; w: number; h: number; el: HTMLElement }

/** zoom = the CSS scale applied around the screen (1 when unscaled). */
export function measure(r: Renderer, screen: HTMLElement, zoom = 1): Box[] {
  const o = screen.getBoundingClientRect();
  const out: Box[] = [];
  for (const e of Array.from(screen.querySelectorAll<HTMLElement>('.xe'))) {
    const m = r.meta.get(e);
    if (!m) continue;
    out.push(boxOf(e, m, o, zoom));
  }
  return out;
}
export function boxOf(e: HTMLElement, m: Meta, origin: DOMRect | { left: number; top: number }, zoom = 1): Box {
  const b = e.getBoundingClientRect();
  const rd = (n: number) => Math.round(n * 10) / 10;
  return {
    tag: m.x.tagName, name: xName(m.x), file: m.file, line: m.line,
    x: rd((b.left - origin.left) / zoom), y: rd((b.top - origin.top) / zoom), w: rd(b.width / zoom), h: rd(b.height / zoom), el: e,
  };
}
