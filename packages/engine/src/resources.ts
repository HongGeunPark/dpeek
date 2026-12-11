// Resource dictionaries, styles and property values, with the origin of each value for the inspector.
import { XNS, type Val } from './util';

export interface Style { target: string; basedOn: string | null; setters: Record<string, string> }
export interface ResDict { keyed: Map<string, Style | { value: string; type: string }>; implicit: Map<string, Style> }
export type Scope = ResDict[];

export const stripPrefix = (s: string | null) => (s || '').replace(/^.*:/, '');
const keyOf = (c: Element) => c.getAttributeNS(XNS, 'Key') || c.getAttribute('x:Key');

export function parseResDict(container: Element): ResDict {
  const d: ResDict = { keyed: new Map(), implicit: new Map() };
  const add = (node: Element) => {
    for (const c of Array.from(node.children)) {
      const ln = c.localName;
      if (ln === 'ResourceDictionary' || ln === 'ResourceDictionary.MergedDictionaries') { add(c); continue; }
      const key = keyOf(c);
      if (ln === 'Style') {
        const st: Style = { target: stripPrefix(c.getAttribute('TargetType')), basedOn: c.getAttribute('BasedOn'), setters: {} };
        for (const s of Array.from(c.children)) if (s.localName === 'Setter') {
          let v = s.getAttribute('Value');
          if (v == null) { const sv = Array.from(s.children).find(x => x.localName === 'Setter.Value'); v = sv ? (sv.textContent || '').trim() : ''; }
          const prop = s.getAttribute('Property');
          if (prop) st.setters[prop] = v;
        }
        if (key) d.keyed.set(key, st); else if (st.target) d.implicit.set(st.target, st);
      } else if (key) {
        d.keyed.set(key, { value: (c.textContent || '').trim(), type: ln });
      }
    }
  };
  add(container);
  return d;
}

export function lookupKey(scope: Scope, key: string) {
  for (let i = scope.length - 1; i >= 0; i--) if (scope[i].keyed.has(key)) return scope[i].keyed.get(key)!;
  return null;
}
function lookupImplicit(scope: Scope, t: string) {
  for (let i = scope.length - 1; i >= 0; i--) if (scope[i].implicit.has(t)) return scope[i].implicit.get(t)!;
  return null;
}
const isStyle = (v: unknown): v is Style => !!v && typeof v === 'object' && 'setters' in (v as object);

export function styleSetters(st: Style, scope: Scope, depth = 0): Record<string, string> {
  let out: Record<string, string> = {};
  if (st.basedOn && depth < 10) {
    const m = /\{(?:StaticResource|DynamicResource)\s+([^}\s]+)/.exec(st.basedOn);
    const b = m && lookupKey(scope, m[1]);
    if (isStyle(b)) out = styleSetters(b, scope, depth + 1);
  }
  return Object.assign(out, st.setters);
}

/** "{StaticResource X}" → its value, "{Binding Name}" → { binding }, "{}literal" → literal. Unknown markup → null. */
export function resolveValue(v: unknown, scope: Scope): Val {
  if (typeof v !== 'string') return v as Val;
  const t = v.trim();
  if (t.startsWith('{}')) return t.slice(2);
  if (!t.startsWith('{')) return v;
  let m = /^\{(?:StaticResource|DynamicResource)\s+([^}\s]+)\s*\}$/.exec(t);
  if (m) { const r = lookupKey(scope, m[1]); return r ? (isStyle(r) ? r : r.value) : null; }
  m = /^\{Binding(?:\s+(?:Path\s*=\s*)?([^,}=]*)(?=[,}]))?/.exec(t);
  if (m) return { binding: (m[1] || '').trim() || '.' };
  return null; // x:Static, OnPlatform … are not evaluated yet
}

export function resourcesOf(node: Element): Scope {
  const r = Array.from(node.children).find(c => c.localName === node.localName + '.Resources');
  return r ? [parseResDict(r)] : [];
}

const SIMPLE_PROP_ELEMS = ['Text', 'FontSize', 'TextColor', 'BackgroundColor', 'Margin', 'Padding', 'HeightRequest', 'WidthRequest', 'IsVisible', 'Placeholder', 'Title'];
export type Origin = '' | 'Style' | '암시적 스타일';
export interface Props { P: Record<string, Val>; O: Record<string, Origin> }

export function getProps(x: Element, scope: Scope): Props {
  const P: Record<string, Val> = {}, O: Record<string, Origin> = {};
  const imp = lookupImplicit(scope, x.localName);
  if (imp) for (const [k, v] of Object.entries(styleSetters(imp, scope))) { P[k] = v; O[k] = '암시적 스타일'; }
  const sa = x.getAttribute('Style');
  if (sa) { const st = resolveValue(sa, scope); if (isStyle(st)) for (const [k, v] of Object.entries(styleSetters(st, scope))) { P[k] = v; O[k] = 'Style'; } }
  for (const a of Array.from(x.attributes)) {
    if (a.name.startsWith('xmlns') || a.prefix === 'x' || a.name === 'Style') continue;
    P[a.name] = a.value; O[a.name] = '';
  }
  const pre = x.localName + '.';
  for (const c of Array.from(x.children)) {
    if (!c.localName.startsWith(pre)) continue;
    const pn = c.localName.slice(pre.length);
    if (pn === 'FormattedText') {
      P.Text = Array.from(c.getElementsByTagName('*')).filter(s => s.localName === 'Span').map(s => s.getAttribute('Text') || '').join('');
      O.Text = '';
    } else if (SIMPLE_PROP_ELEMS.includes(pn) && !c.children.length) { P[pn] = (c.textContent || '').trim(); O[pn] = ''; }
  }
  for (const k in P) P[k] = resolveValue(P[k], scope);
  return { P, O };
}

export function contentChildren(x: Element): Element[] {
  const out: Element[] = [];
  for (const c of Array.from(x.children)) {
    if (!c.localName.includes('.')) out.push(c);
    else if (/\.(Content|Children|View)$/.test(c.localName) && c.localName.startsWith(x.localName + '.')) out.push(...Array.from(c.children));
  }
  return out;
}
export const propElem = (x: Element, name: string) => Array.from(x.children).find(c => c.localName === x.localName + '.' + name);
