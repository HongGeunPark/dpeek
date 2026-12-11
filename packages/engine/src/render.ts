// XAML elements → HTML elements laid out with CSS Grid/Flex. Sizes are in dp (1 dp = 1 CSS px).
// Defaults come from the Profile; nothing here is persisted.
import type { ParsedFile } from './parse';
import { Profile } from './profile';
import { contentChildren, getProps, propElem, resolveValue, resourcesOf, type Origin, type Scope } from './resources';
import { bool, color, el, fmtDate, H_ALIGN, isBinding, isText, num, opts, px4, T_ALIGN, thick, xName, type Val, XNS } from './util';

export interface RenderOptions {
  showBindings: boolean;   // {Binding X} shown as faded "X"
  showNames: boolean;      // empty Label shows its x:Name, faded
  showHidden: boolean;     // IsVisible=False drawn as a ghost instead of hidden
  sampleRows: number;      // rows drawn for CollectionView/ListView
  statusBar: boolean;
  navBar: boolean;
}
export const DEFAULT_OPTIONS: RenderOptions = { showBindings: true, showNames: true, showHidden: false, sampleRows: 3, statusBar: true, navBar: false };

/** What the inspector needs for a drawn element. */
export interface Meta { x: Element; P: Record<string, Val>; O: Record<string, Origin>; file: string; line: number | null }

type Parent = 'single' | 'grid' | 'stackV' | 'stackH' | 'scrollV' | 'scrollH' | 'list' | 'none';
type Kind = 'star' | 'auto' | 'fixed';
interface Ctx {
  r: Renderer; file: string; lines: Map<Element, number>;
  parent: Parent; rowKind?: Kind; colKind?: Kind;
  inject?: { Text: Val; used: boolean } | null; depth?: number;
}

/** Files of the project the renderer may need: user controls by x:Class, app-wide resources. */
export interface ProjectView {
  byClass(cls: string): ParsedFile | undefined;
  appScope(): Scope;
}

const intrinsic = new WeakMap<HTMLElement, { w?: number; h?: number }>();
const setIntrinsic = (d: HTMLElement, w?: number, h?: number) => intrinsic.set(d, { w, h });

export class Renderer {
  readonly meta = new WeakMap<HTMLElement, Meta>();
  constructor(readonly profile: Profile, readonly project: ProjectView, readonly opt: RenderOptions) {}

  // ── text ──
  textOf(v: Val, ctx: Ctx): { t: string; ph: boolean } | null {
    if (isBinding(v)) return this.opt.showBindings ? { t: v.binding === '.' ? '(항목)' : v.binding, ph: true } : { t: '', ph: false };
    if (v != null && typeof v !== 'object' && String(v) !== '') return { t: String(v), ph: false };
    if (ctx.inject && !ctx.inject.used && ctx.inject.Text != null) {
      ctx.inject.used = true;
      return this.textOf(ctx.inject.Text, { ...ctx, inject: null });
    }
    return null;
  }
  setText(span: HTMLElement, tx: { t: string; ph: boolean } | null, x: Element, allowName: boolean) {
    if (tx && tx.t !== '') { span.textContent = tx.t; if (tx.ph) span.classList.add('ph'); return; }
    const nm = xName(x);
    if (allowName && this.opt.showNames && nm) { span.textContent = nm; span.classList.add('ph'); return; }
    span.textContent = '​'; // an empty Android TextView still takes one line
  }
  fsize(v: Val, def: number) {
    if (v == null || typeof v === 'object') return def;
    const named = this.profile.namedSize(String(v));
    if (named != null) return v === 'Default' ? def : named;
    const n = num(v);
    return n == null || n <= 0 ? def : n;
  }
  applyFont(d: HTMLElement, P: Record<string, Val>, defSize: number) {
    d.style.fontSize = this.fsize(P.FontSize, defSize) + 'px';
    const fa = String(P.FontAttributes || '');
    if (/Bold/i.test(fa)) d.style.fontWeight = 'bold';
    if (/Italic/i.test(fa)) d.style.fontStyle = 'italic';
    if (isText(P.FontFamily) && P.FontFamily) d.style.fontFamily = `"${P.FontFamily.split('#')[0].replace(/"/g, '')}", Roboto, "Noto Sans KR", sans-serif`;
    const tc = color(P.TextColor); if (tc) d.style.color = tc;
    const cs = num(P.CharacterSpacing); if (cs) d.style.letterSpacing = cs / 1000 + 'em';
  }

  // ── tree ──
  render(x: Element, scope: Scope, ctx: Ctx): HTMLElement | null {
    if (x.localName.includes('.')) return null;
    scope = scope.concat(resourcesOf(x));
    const { P, O } = getProps(x, scope);
    let d: HTMLElement | null;
    if (x.namespaceURI && x.namespaceURI.startsWith('clr-namespace:')) d = this.custom(x, P, ctx);
    else d = (CONTROLS[x.localName] || CONTROLS._unknown)(this, x, P, scope, ctx);
    if (!d) return null;
    this.decorate(d, x, P, O, ctx);
    return d;
  }
  child(c: Element, scope: Scope, ctx: Ctx, parent: Parent, extra: Partial<Ctx> = {}) {
    return this.render(c, scope, { ...ctx, parent, ...extra });
  }

  decorate(d: HTMLElement, x: Element, P: Record<string, Val>, O: Record<string, Origin>, ctx: Ctx) {
    d.classList.add('xe');
    this.meta.set(d, { x, P, O, file: ctx.file, line: ctx.lines.get(x) ?? null });
    const bg = color(P.BackgroundColor); if (bg) d.style.background = bg;
    const m = thick(P.Margin); if (m) d.style.margin = px4(m);
    const op = num(P.Opacity); if (op != null) d.style.opacity = String(op);
    if (P.IsVisible != null && typeof P.IsVisible !== 'object' && !bool(P.IsVisible)) {
      if (this.opt.showHidden) d.classList.add('ghost'); else d.style.display = 'none';
    }
    if (P.IsEnabled != null && typeof P.IsEnabled !== 'object' && !bool(P.IsEnabled)) d.classList.add('disabled');

    const H = opts(P.HorizontalOptions), V = opts(P.VerticalOptions);
    const wr = num(P.WidthRequest), hr = num(P.HeightRequest);
    const intr = intrinsic.get(d) || {};
    const iw = wr != null && wr >= 0 ? wr : intr.w ?? null;
    const ih = hr != null && hr >= 0 ? hr : intr.h ?? null;
    const fillBeats = this.profile.rule('gridFillBeatsRequest') !== false;
    const sizeAxis = (prop: 'width' | 'height', v: number | null, fill: boolean, kind: Kind) => {
      if (v == null) return;
      if (!fill || kind === 'auto' || !fillBeats) d.style[prop] = v + 'px';
      else if (kind === 'star') d.style[prop === 'width' ? 'minWidth' : 'minHeight'] = v + 'px';
      // fixed track + Fill → the cell size wins (Xamarin behaviour)
    };
    const par = ctx.parent;
    if (par === 'grid' || par === 'single') {
      if (par === 'grid') {
        const r = Math.max(0, num(P['Grid.Row']) || 0), c = Math.max(0, num(P['Grid.Column']) || 0);
        const rs = Math.max(1, num(P['Grid.RowSpan']) || 1), cs = Math.max(1, num(P['Grid.ColumnSpan']) || 1);
        d.style.gridRow = `${r + 1} / span ${rs}`;
        d.style.gridColumn = `${c + 1} / span ${cs}`;
      } else d.style.gridArea = '1 / 1';
      d.style.justifySelf = H.css; d.style.alignSelf = V.css;
      sizeAxis('width', iw, H.fill, ctx.colKind || 'star');
      sizeAxis('height', ih, V.fill, ctx.rowKind || 'star');
    } else if (par === 'stackV' || par === 'scrollV' || par === 'list') {
      d.style.flexShrink = '0';
      d.style.alignSelf = H.css;
      sizeAxis('width', iw, H.fill, 'star');
      if (ih != null) d.style.height = ih + 'px';
      if (V.expand && par === 'stackV') d.style.flexGrow = '1';
      if (par === 'scrollV' && V.fill && ih == null) d.style.minHeight = '100%';
    } else if (par === 'stackH' || par === 'scrollH') {
      d.style.flexShrink = '0';
      d.style.alignSelf = V.css;
      sizeAxis('height', ih, V.fill, 'star');
      if (iw != null) d.style.width = iw + 'px';
      if (H.expand && par === 'stackH') d.style.flexGrow = '1';
      if (par === 'scrollH' && H.fill && iw == null) d.style.minWidth = '100%';
    } else {
      if (iw != null) d.style.width = iw + 'px';
      if (ih != null) d.style.height = ih + 'px';
    }
  }

  single(x: Element, P: Record<string, Val>, scope: Scope, ctx: Ctx, cls = '') {
    const d = el('div', ('x-single ' + cls).trim());
    padding(d, P);
    const kid = contentChildren(x)[0];
    if (kid) { const k = this.child(kid, scope, ctx, 'single', { rowKind: 'star', colKind: 'star' }); if (k) d.append(k); }
    return d;
  }

  custom(x: Element, P: Record<string, Val>, ctx: Ctx): HTMLElement {
    const ns = x.namespaceURI!.replace(/^clr-namespace:/, '').split(';')[0];
    const f = this.project.byClass(ns + '.' + x.localName);
    const d = el('div', 'x-single x-custom');
    if (!f || f.err || (ctx.depth || 0) > 6) { d.classList.add('x-unknown'); d.textContent = `${x.localName} (정의를 찾지 못함)`; return d; }
    const root = f.doc.documentElement;
    const rscope = this.project.appScope().concat(resourcesOf(root));
    const kid = contentChildren(root)[0];
    if (kid) {
      const k = this.render(kid, rscope, { r: this, parent: 'single', rowKind: 'star', colKind: 'star', file: f.path, lines: f.lines, inject: { Text: P.Text, used: false }, depth: (ctx.depth || 0) + 1 });
      if (k) d.append(k);
    }
    return d;
  }

  list(x: Element, P: Record<string, Val>, scope: Scope, ctx: Ctx, isListView: boolean, forceCount?: number) {
    const d = el('div', 'x-list');
    const hz = P.ItemsLayout === 'HorizontalList';
    if (hz) { d.style.flexDirection = 'row'; d.style.overflowX = 'auto'; d.style.overflowY = 'hidden'; }
    const sub: Parent = hz ? 'stackH' : 'list';
    const addPart = (name: string) => {
      const pe = propElem(x, name);
      if (pe && pe.firstElementChild) { const k = this.child(pe.firstElementChild, scope, ctx, sub); if (k) d.append(k); }
      else if (isText(P[name]) && P[name]) { const l = el('div', 'x-label'); l.style.padding = '8px'; l.textContent = P[name] as string; d.append(l); }
    };
    addPart('Header');
    const n = forceCount ?? this.opt.sampleRows;
    let tmpl: Element | undefined = propElem(x, 'ItemTemplate');
    if (tmpl && tmpl.firstElementChild?.localName === 'DataTemplate') tmpl = tmpl.firstElementChild;
    let item: Element | null | undefined = tmpl && tmpl.firstElementChild;
    if (item && /Cell$/.test(item.localName)) {
      if (item.localName === 'ViewCell') item = contentChildren(item)[0];
      else { tmpl = item; item = null; }
    }
    const rh = num(P.RowHeight);
    if (n === 0) {
      const ev = propElem(x, 'EmptyView');
      if (ev && ev.firstElementChild) { const k = this.child(ev.firstElementChild, scope, ctx, sub); if (k) d.append(k); }
      else if (isText(P.EmptyView)) { const l = el('div', 'x-label'); l.style.padding = '8px'; l.textContent = P.EmptyView; d.append(l); }
    } else for (let i = 0; i < n; i++) {
      let k: HTMLElement | null = null;
      if (item) k = this.child(item, scope, ctx, sub);
      else if (tmpl && /Cell$/.test(tmpl.localName)) {
        const cp = getProps(tmpl, scope).P;
        k = el('div', 'x-label'); k.style.flexDirection = 'column'; k.style.padding = '8px 16px';
        const a = el('span'); a.style.color = '#000'; a.style.fontSize = '16px'; this.setText(a, this.textOf(cp.Text, ctx), tmpl, false);
        k.append(a);
        if (cp.Detail) { const b = el('span'); this.setText(b, this.textOf(cp.Detail, ctx), tmpl, false); k.append(b); }
        k.classList.add('xe'); this.meta.set(k, { x: tmpl, P: cp, O: {}, file: ctx.file, line: ctx.lines.get(tmpl) ?? null });
      } else { k = el('div', 'x-label'); k.style.padding = '8px'; k.textContent = isListView ? '(ItemTemplate 없음)' : `항목 ${i + 1}`; }
      if (!k) continue;
      // first sample row shows the VisualState "Selected" background, if any
      if (i === 0 && item && P.SelectionMode && P.SelectionMode !== 'None') {
        const st = Array.from(item.getElementsByTagName('*')).find(z => z.localName === 'VisualState' && (z.getAttribute('Name') || z.getAttributeNS(XNS, 'Name')) === 'Selected');
        const sb = st && Array.from(st.getElementsByTagName('*')).find(z => z.localName === 'Setter' && z.getAttribute('Property') === 'BackgroundColor');
        const sc = sb && color(sb.getAttribute('Value'));
        if (sc) { k.style.background = sc; k.title = '선택된 행 (미리보기)'; }
      }
      if (rh && isListView) k.style.height = rh + 'px';
      if (isListView && P.SeparatorVisibility !== 'None') k.style.borderBottom = `1px solid ${color(P.SeparatorColor) || '#e0e0e0'}`;
      d.append(k);
    }
    addPart('Footer');
    return d;
  }
}

function padding(d: HTMLElement, P: Record<string, Val>, def?: number[]) { const p = thick(P.Padding) || def; if (p) d.style.padding = px4(p); }

function trackDefs(x: Element, P: Record<string, Val>, scope: Scope, kind: 'Row' | 'Column') {
  const pe = propElem(x, kind + 'Definitions');
  const attr = kind === 'Row' ? 'Height' : 'Width';
  let vals: Val[] = [];
  if (pe) vals = Array.from(pe.children).filter(c => c.localName === kind + 'Definition').map(c => resolveValue(c.getAttribute(attr) ?? '*', scope));
  else if (isText(P[kind + 'Definitions'])) vals = (P[kind + 'Definitions'] as string).split(',');
  return vals.map(v => {
    const s = String(v ?? '*').trim();
    if (/^auto$/i.test(s)) return { css: 'auto', kind: 'auto' as Kind };
    const m = /^([\d.]*)\*$/.exec(s);
    if (m) return { css: `minmax(0,${m[1] === '' ? 1 : parseFloat(m[1])}fr)`, kind: 'star' as Kind };
    const n = parseFloat(s);
    return isNaN(n) ? { css: 'minmax(0,1fr)', kind: 'star' as Kind } : { css: n + 'px', kind: 'fixed' as Kind };
  });
}
function spanKind(defs: { kind: Kind }[], i: number, span: number): Kind {
  if (!defs.length) return 'star';
  const ks: Kind[] = [];
  for (let k = i; k < i + span; k++) ks.push(defs[k] ? defs[k].kind : 'star');
  return ks.includes('star') ? 'star' : ks.includes('auto') ? 'auto' : 'fixed';
}

/** Small DOM helper so controls never build HTML from strings. */
function box(style: Partial<CSSStyleDeclaration>, ...kids: (Node | string)[]) {
  const d = el('div');
  Object.assign(d.style, style);
  d.append(...kids);
  return d;
}

type Control = (r: Renderer, x: Element, P: Record<string, Val>, scope: Scope, ctx: Ctx, kind?: string) => HTMLElement | null;

function entry(r: Renderer, x: Element, P: Record<string, Val>, _s: Scope, ctx: Ctx, kind?: string) {
  const d = el('div', 'x-input'), sp = el('span');
  const baseFs = r.profile.num('Entry.FontSize');
  const fs = r.fsize(P.FontSize, baseFs);
  r.applyFont(d, P, baseFs);
  if (!color(P.BackgroundColor) || r.profile.rule('entryUnderlineUnlessBg') === false) d.classList.add('ul');
  d.style.justifyContent = H_ALIGN[P.HorizontalTextAlignment as string] || 'flex-start';
  setIntrinsic(d, undefined, Math.round(r.profile.num('Entry.Height') + (fs - baseFs) * 1.17));
  let tx = isBinding(P.Text) ? null : r.textOf(P.Text, ctx);
  const hint = P.Placeholder ?? P.Title;
  if (kind === 'date') tx = { t: fmtDate(new Date(), isText(P.Format) ? P.Format : 'd'), ph: false };
  if (kind === 'time') tx = { t: fmtDate(new Date(), isText(P.Format) ? P.Format : 'HH:mm'), ph: false };
  if (kind === 'picker') {
    const items = propElem(x, 'Items'); const si = num(P.SelectedIndex);
    if (items && si != null && si >= 0 && items.children[si]) tx = { t: (items.children[si].textContent || '').trim(), ph: false };
  }
  if (tx && tx.t) {
    sp.textContent = P.IsPassword && bool(P.IsPassword) ? '•'.repeat(Math.min(tx.t.length, 12)) : tx.t;
    if (tx.ph) sp.classList.add('ph');
  } else if (isText(hint) && hint !== '') {
    sp.textContent = hint; sp.className = 'hint';
    const pc = color(P.PlaceholderColor || P.TitleColor); if (pc) sp.style.color = pc;
  } else if (isBinding(P.Text) && r.opt.showBindings) {
    sp.textContent = P.Text.binding; sp.classList.add('ph');
  } else sp.textContent = '​';
  d.append(sp);
  return d;
}

export const CONTROLS: Record<string, Control> = {
  ContentView: (r, x, P, s, c) => r.single(x, P, s, c, 'x-view'),
  RefreshView: (r, x, P, s, c) => r.single(x, P, s, c),
  Frame(r, x, P, s, c) {
    const d = r.single(x, P, s, c, 'x-frame');
    if (!thick(P.Padding)) d.style.padding = r.profile.num('Frame.Padding') + 'px';
    d.style.background = '#fff';
    const rad = num(P.CornerRadius); d.style.borderRadius = (rad == null || rad < 0 ? r.profile.num('Frame.CornerRadius') : rad) + 'px';
    const bc = color(P.BorderColor); if (bc) d.style.border = `1px solid ${bc}`;
    if (P.HasShadow != null && !bool(P.HasShadow)) d.style.boxShadow = 'none';
    if (P.IsClippedToBounds != null && bool(P.IsClippedToBounds)) d.style.overflow = 'hidden';
    return d;
  },
  Grid(r, x, P, scope, ctx) {
    const d = el('div', 'x-grid');
    const rows = trackDefs(x, P, scope, 'Row'), cols = trackDefs(x, P, scope, 'Column');
    d.style.gridTemplateRows = rows.length ? rows.map(t => t.css).join(' ') : 'minmax(0,1fr)';
    d.style.gridTemplateColumns = cols.length ? cols.map(t => t.css).join(' ') : 'minmax(0,1fr)';
    d.style.gridAutoRows = 'minmax(0,1fr)'; d.style.gridAutoColumns = 'minmax(0,1fr)';
    d.style.rowGap = (num(P.RowSpacing) ?? r.profile.num('Grid.RowSpacing')) + 'px';
    d.style.columnGap = (num(P.ColumnSpacing) ?? r.profile.num('Grid.ColumnSpacing')) + 'px';
    padding(d, P);
    for (const c of contentChildren(x)) {
      const a = (n: string) => num(resolveValue(c.getAttribute(n), scope));
      const ro = a('Grid.Row') || 0, co = a('Grid.Column') || 0, rs = a('Grid.RowSpan') || 1, cs = a('Grid.ColumnSpan') || 1;
      const k = r.child(c, scope, ctx, 'grid', { rowKind: spanKind(rows, ro, rs), colKind: spanKind(cols, co, cs) });
      if (k) d.append(k);
    }
    return d;
  },
  StackLayout(r, x, P, scope, ctx) {
    const d = el('div', 'x-stack');
    const hz = P.Orientation === 'Horizontal';
    d.style.flexDirection = hz ? 'row' : 'column';
    d.style.gap = (num(P.Spacing) ?? r.profile.num('StackLayout.Spacing')) + 'px';
    d.style.alignItems = 'stretch';
    padding(d, P);
    for (const c of contentChildren(x)) { const k = r.child(c, scope, ctx, hz ? 'stackH' : 'stackV'); if (k) d.append(k); }
    return d;
  },
  ScrollView(r, x, P, scope, ctx) {
    const d = el('div', 'x-scroll');
    const o = (P.Orientation as string) || 'Vertical';
    if (o === 'Horizontal') { d.style.flexDirection = 'row'; d.style.overflowX = 'auto'; d.style.overflowY = 'hidden'; }
    else { d.style.flexDirection = 'column'; d.style.overflowY = 'auto'; d.style.overflowX = o === 'Both' ? 'auto' : 'hidden'; }
    d.style.alignItems = 'stretch';
    padding(d, P);
    const kid = contentChildren(x)[0];
    if (kid) { const k = r.child(kid, scope, ctx, o === 'Horizontal' ? 'scrollH' : 'scrollV'); if (k) d.append(k); }
    return d;
  },
  FlexLayout(r, x, P, scope, ctx) {
    const d = CONTROLS.StackLayout(r, x, { ...P, Orientation: /Column/.test(String(P.Direction || 'Row')) ? 'Vertical' : 'Horizontal', Spacing: '0' }, scope, ctx)!;
    if (P.Wrap === 'Wrap') d.style.flexWrap = 'wrap';
    const jc = ({ Start: 'flex-start', Center: 'center', End: 'flex-end', SpaceBetween: 'space-between', SpaceAround: 'space-around', SpaceEvenly: 'space-evenly' } as Record<string, string>)[P.JustifyContent as string];
    if (jc) d.style.justifyContent = jc;
    return d;
  },
  AbsoluteLayout(r, x, P, scope, ctx) { // approximation: all children overlap in one cell
    const d = el('div', 'x-single'); padding(d, P);
    for (const c of contentChildren(x)) { const k = r.child(c, scope, ctx, 'single'); if (k) d.append(k); }
    return d;
  },
  Label(r, x, P, _scope, ctx) {
    const d = el('div', 'x-label'), sp = el('span');
    r.applyFont(d, P, r.profile.num('Label.FontSize'));
    const lb = (P.LineBreakMode as string) || 'WordWrap';
    if (/Truncation/.test(lb)) d.classList.add('trunc'); else if (lb === 'NoWrap') d.classList.add('nowrap');
    else if (lb === 'CharacterWrap') sp.style.wordBreak = 'break-all';
    d.style.justifyContent = H_ALIGN[P.HorizontalTextAlignment as string] || 'flex-start';
    sp.style.textAlign = T_ALIGN[P.HorizontalTextAlignment as string] || 'left';
    d.style.alignItems = H_ALIGN[P.VerticalTextAlignment as string] || 'flex-start';
    const lh = num(P.LineHeight); if (lh) d.style.lineHeight = String(lh * 1.2);
    const ml = num(P.MaxLines);
    if (ml && ml > 0) { sp.style.display = '-webkit-box'; sp.style.setProperty('-webkit-line-clamp', String(ml)); sp.style.setProperty('-webkit-box-orient', 'vertical'); sp.style.overflow = 'hidden'; }
    if (/Underline/.test(String(P.TextDecorations || ''))) sp.style.textDecoration = 'underline';
    if (/Strikethrough/.test(String(P.TextDecorations || ''))) sp.style.textDecoration = 'line-through';
    if (P.TextTransform === 'Uppercase') sp.style.textTransform = 'uppercase';
    padding(d, P);
    r.setText(sp, r.textOf(P.Text, ctx), x, true);
    d.append(sp);
    return d;
  },
  Entry: entry,
  Editor(r, x, P, s, c) {
    const d = entry(r, x, P, s, c); d.classList.add('x-editor');
    if (P.AutoSize === 'TextChanges') setIntrinsic(d);
    return d;
  },
  SearchBar(r, x, P, s, c) { const d = entry(r, x, P, s, c); d.firstChild!.before('🔍 '); return d; },
  Picker: (r, x, P, s, c) => entry(r, x, P, s, c, 'picker'),
  DatePicker: (r, x, P, s, c) => entry(r, x, P, s, c, 'date'),
  TimePicker: (r, x, P, s, c) => entry(r, x, P, s, c, 'time'),
  Button(r, x, P, _scope, ctx) {
    const d = el('div', 'x-button'), sp = el('span');
    r.applyFont(d, P, r.profile.num('Button.FontSize'));
    if (!color(P.TextColor)) d.style.color = 'rgba(0,0,0,.87)';
    const rad = num(P.CornerRadius); if (rad != null && rad >= 0) d.style.borderRadius = rad + 'px';
    const bc = color(P.BorderColor), bw = num(P.BorderWidth);
    if (bc && bw) d.style.border = `${bw}px solid ${bc}`;
    const tt = isText(P.TextTransform) ? P.TextTransform : r.profile.str('Button.TextTransform');
    if (tt === 'Uppercase') sp.style.textTransform = 'uppercase';
    padding(d, P);
    setIntrinsic(d, undefined, r.profile.num('Button.MinHeight'));
    r.setText(sp, r.textOf(P.Text, ctx), x, false);
    if (isText(P.ImageSource)) sp.textContent = '🖼 ' + sp.textContent;
    d.append(sp);
    return d;
  },
  ImageButton(_r, _x, P) { const d = el('div', 'x-img'); d.textContent = isText(P.Source) ? P.Source : 'ImageButton'; setIntrinsic(d, 40, 40); return d; },
  Image(_r, _x, P) { const d = el('div', 'x-img'); d.textContent = isText(P.Source) ? P.Source : 'Image'; setIntrinsic(d, 40, 40); return d; },
  BoxView(_r, _x, P) {
    const d = el('div', 'x-box');
    const c = color(P.Color); if (c) d.style.background = c;
    const t = thick(P.CornerRadius); if (t) d.style.borderRadius = `${t[0]}px ${t[1]}px ${t[3]}px ${t[2]}px`;
    setIntrinsic(d, 40, 40); return d;
  },
  Switch(_r, _x, P) {
    const on = !!P.IsToggled && bool(P.IsToggled), oc = color(P.OnColor) || '#2196F3';
    const knob = box({ position: 'absolute', top: '-3px', [on ? 'right' : 'left']: '-2px', width: '20px', height: '20px', borderRadius: '50%', background: on ? oc : '#f1f1f1', boxShadow: '0 1px 3px rgba(0,0,0,.4)' } as Partial<CSSStyleDeclaration>);
    const track = box({ position: 'relative', width: '34px', height: '14px', borderRadius: '7px', background: on ? oc : '#b9b9b9', opacity: on ? '0.9' : '1' }, knob);
    const d = box({ display: 'flex', alignItems: 'center' }, track);
    setIntrinsic(d, 52, 30); return d;
  },
  CheckBox(_r, _x, P) {
    const on = !!P.IsChecked && bool(P.IsChecked), c = color(P.Color) || '#2196F3';
    const sq = box({ width: '18px', height: '18px', border: `2px solid ${on ? c : '#757575'}`, borderRadius: '2px', background: on ? c : 'transparent', color: '#fff', fontSize: '13px', lineHeight: '14px', textAlign: 'center' }, on ? '✓' : '');
    const d = box({ display: 'flex', alignItems: 'center', justifyContent: 'center' }, sq);
    setIntrinsic(d, 32, 32); return d;
  },
  RadioButton(r, x, P, _s, c) {
    const on = !!P.IsChecked && bool(P.IsChecked);
    const dot = on ? box({ width: '8px', height: '8px', borderRadius: '50%', background: '#2196F3' }) : '';
    const ring = box({ width: '18px', height: '18px', border: `2px solid ${on ? '#2196F3' : '#757575'}`, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center' }, dot);
    const d = el('div', 'x-label'); r.applyFont(d, P, r.profile.num('Label.FontSize')); d.style.alignItems = 'center'; d.style.gap = '8px';
    const sp = el('span'); r.setText(sp, r.textOf(P.Content, c), x, false);
    d.append(ring, sp); return d;
  },
  ActivityIndicator() {
    const d = box({ display: 'flex' }, box({ width: '28px', height: '28px', margin: 'auto', border: '3px solid #2196F3', borderRightColor: 'transparent', borderRadius: '50%' }));
    setIntrinsic(d, undefined, 36); return d;
  },
  ProgressBar(_r, _x, P) {
    const p = Math.max(0, Math.min(1, num(P.Progress) || 0));
    const d = box({}, box({ height: '4px', background: '#bbdefb', marginTop: '6px' }, box({ height: '100%', width: p * 100 + '%', background: '#2196F3' })));
    setIntrinsic(d, undefined, 16); return d;
  },
  Slider() {
    const d = box({}, box({ height: '2px', background: '#90caf9', marginTop: '15px', position: 'relative' }, box({ position: 'absolute', left: '0', top: '-6px', width: '14px', height: '14px', borderRadius: '50%', background: '#2196F3' })));
    setIntrinsic(d, undefined, 32); return d;
  },
  CollectionView: (r, x, P, s, c) => r.list(x, P, s, c, false),
  ListView: (r, x, P, s, c) => r.list(x, P, s, c, true),
  CarouselView: (r, x, P, s, c) => r.list(x, P, s, c, false, 1),
  TableView() { const d = el('div', 'x-unknown'); d.textContent = 'TableView (미리보기 미지원)'; return d; },
  _unknown(r, x, _P, scope, ctx) {
    const d = el('div', 'x-unknown x-stack'); d.style.flexDirection = 'column';
    const t = el('div'); t.textContent = '<' + x.localName + '>'; d.append(t);
    for (const c of contentChildren(x)) { const k = r.child(c, scope, ctx, 'stackV'); if (k) d.append(k); }
    return d;
  },
};

// ── whole page ──
export interface PageResult {
  /** The device screen (for ContentPage) or control host (for ContentView); null with a message otherwise. */
  screen: HTMLElement | null;
  kind: 'page' | 'control' | 'none' | 'error';
  message?: string;
  title?: string;
}

/** Draw one parsed file at w×h dp. */
export function renderPage(r: Renderer, pf: ParsedFile, w: number, h: number): PageResult {
  if (pf.err) return { screen: null, kind: 'error', message: pf.err };
  const root = pf.doc.documentElement;
  const appScope = r.project.appScope();
  const scope = appScope.concat(resourcesOf(root));
  const ctx: Ctx = { r, file: pf.path, lines: pf.lines, parent: 'single', rowKind: 'star', colKind: 'star' };
  if (root.localName === 'ContentPage') {
    const { P, O } = getProps(root, scope);
    const screen = el('div', 'screen'); screen.style.width = w + 'px'; screen.style.height = h + 'px';
    if (r.opt.statusBar) {
      const sb = el('div', 'sbar'); const sh = r.profile.num('StatusBar.Height');
      sb.style.height = sb.style.flexBasis = sh + 'px';
      const a = el('span'); a.textContent = '▾ ◢ ▮'; const b = el('span'); b.textContent = fmtDate(new Date(), 'HH:mm');
      sb.append(a, b); screen.append(sb);
    }
    if (r.opt.navBar) {
      const nb = el('div', 'nbar'); const nh = r.profile.num('NavBar.Height');
      nb.style.height = nb.style.flexBasis = nh + 'px';
      nb.textContent = isText(P.Title) ? P.Title : ''; screen.append(nb);
    }
    const page = el('div', 'page x-single');
    page.style.background = color(P.BackgroundColor) || '#fff';
    padding(page, P);
    page.classList.add('xe'); r.meta.set(page, { x: root, P, O, file: pf.path, line: pf.lines.get(root) ?? null });
    const kid = contentChildren(root)[0];
    if (kid) { const k = r.render(kid, scope, ctx); if (k) page.append(k); }
    screen.append(page);
    return { screen, kind: 'page', title: isText(P.Title) ? P.Title : undefined };
  }
  if (root.localName === 'ContentView') {
    const screen = el('div', 'ctlhost'); screen.style.width = w + 'px';
    const k = r.render(root, appScope, { ...ctx, parent: 'none' });
    if (k) screen.append(k);
    return { screen, kind: 'control' };
  }
  const n = appScope.reduce((a, d) => a + d.keyed.size + d.implicit.size, 0);
  return {
    screen: null, kind: 'none',
    message: root.localName === 'Application' || root.localName === 'ResourceDictionary'
      ? `${root.localName} 파일은 화면이 없어요. (리소스 ${n}개)`
      : `<${root.localName}> 루트는 아직 지원하지 않아요.`,
  };
}
