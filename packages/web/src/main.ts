import '@dpeek/engine/src/preview.css';
import './app.css';
import { DEFAULT_OPTIONS, DEVICES, Profile, Project, Renderer, renderPage, XNS, type Meta, type ParsedFile, type SourceFile } from '@dpeek/engine';
import { canPickFolder, FolderWatch, pickFolder } from './folder';
import { sampleFiles, SAMPLE_FIRST } from './samples';
import { CALIB_KEYS, CalibrationSender, RANGES, type CalibKey } from './calibration';

// Every option starts fresh on each visit; nothing is stored in the browser.
const GENERIC = [
  { id: 'g-360x640', label: '360×640 (5인치 HD 계열)', w: 360, h: 640 },
  { id: 'g-360x720', label: '360×720 (18:9)', w: 360, h: 720 },
  { id: 'g-411x731', label: '411×731 (일반 스마트폰)', w: 411, h: 731 },
];
const S = {
  dev: 'po-pm351', w: 320, h: 533, land: false, zoom: '1.25',
  sbar: DEFAULT_OPTIONS.statusBar, nav: DEFAULT_OPTIONS.navBar, names: DEFAULT_OPTIONS.showNames,
  binds: DEFAULT_OPTIONS.showBindings, ghost: DEFAULT_OPTIONS.showHidden, bounds: false,
  rows: DEFAULT_OPTIONS.sampleRows, panel: true,
  file: null as string | null,
  source: 'none' as 'none' | 'folder' | 'sample',
  sel: null as HTMLElement | null, selKey: null as { file: string; line: number | null } | null,
};
const project = new Project();
const profile = new Profile();
const sender = new CalibrationSender();
let renderer: Renderer | null = null;
let watch: FolderWatch | null = null;

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) => {
  const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e;
};
const baseName = (p: string) => p.split('/').pop()!;

// ── devices ──
function presetDp(id: string): { w: number; h: number } | null {
  const d = DEVICES.find(z => z.id === id); if (d) return { w: d.dp.w, h: d.dp.h };
  const g = GENERIC.find(z => z.id === id); return g ? { w: g.w, h: g.h } : null;
}
const isRealDevice = (id: string) => DEVICES.some(d => d.id === id);
function deviceCaption() {
  const d = DEVICES.find(z => z.id === S.dev);
  const size = `${S.land ? S.h : S.w}×${S.land ? S.w : S.h} dp`;
  if (!d) return size;
  const guess = d.dp.src === 'guess' ? ' · 밀도 추정' : '';
  return `${d.brand} ${d.model} · ${d.px.w}×${d.px.h}px · ${size}${guess}`;
}

// ── drawing ──
function message(text: string, cls = '', title?: string, buttons = false) {
  const m = el('div', 'msg ' + cls);
  if (title) m.append(el('h2', '', title));
  m.append(text);
  if (buttons) {
    const b = el('div', 'btns');
    const c = el('button', 'primary', '폴더 연결'); c.onclick = connect;
    const s = el('button', '', '샘플 보기'); s.onclick = openSamples;
    if (!canPickFolder()) c.disabled = true;
    b.append(c, s); m.append(b);
  }
  $('stageInner').replaceChildren(m);
}

function draw() {
  const host = $('stageInner');
  document.body.classList.toggle('no-right', !S.panel);
  if (S.source === 'none') return welcome();
  const pf = S.file ? project.get(S.file) : undefined;
  renderSource(pf);
  if (!pf) { message('왼쪽에서 파일을 고르세요.'); showInspector(null); return; }
  const w = S.land ? S.h : S.w, h = S.land ? S.w : S.h;
  renderer = new Renderer(profile, project, {
    showBindings: S.binds, showNames: S.names, showHidden: S.ghost, sampleRows: S.rows, statusBar: S.sbar, navBar: S.nav,
  });
  const res = renderPage(renderer, pf, w, h);
  if (!res.screen) { message(res.message || '', res.kind === 'error' ? 'err' : '', res.kind === 'error' ? 'XAML을 읽을 수 없어요' : undefined); showInspector(null); return; }

  const zoom = parseFloat(S.zoom);
  const dev = el('div', 'device'); dev.style.transform = `scale(${zoom})`;
  dev.append(el('div', 'cap', res.kind === 'control' ? `${baseName(pf.path)} · 컨트롤 · 너비 ${w}dp` : deviceCaption()));
  res.screen.classList.toggle('bounds', S.bounds);
  dev.append(res.screen);
  const wrap = el('div', 'devwrap'); wrap.append(dev);
  host.replaceChildren(wrap);
  wrap.style.width = dev.offsetWidth * zoom + 'px';
  wrap.style.height = dev.offsetHeight * zoom + 'px';
  wireInspector(res.screen, zoom);

  if (S.selKey) {
    const hit = [...res.screen.querySelectorAll<HTMLElement>('.xe')].find(e => { const m = renderer!.meta.get(e); return m && m.file === S.selKey!.file && m.line === S.selKey!.line; });
    select(hit || null, false);
  } else showInspector(null);
}

function welcome() {
  renderSource(undefined); showInspector(null);
  if (!canPickFolder())
    message('지금 브라우저는 폴더 연결을 지원하지 않아요.\nPC의 Chrome이나 Edge에서 열어 주세요.\n샘플 화면은 여기서도 볼 수 있어요.', '', 'dpeek', true);
  else
    message('Xamarin.Forms 프로젝트 폴더를 연결하면 .xaml 화면을 PDA 크기로 바로 보여줘요.\n저장할 때마다 자동으로 다시 그려요.\n\n파일은 이 컴퓨터의 브라우저 안에서만 읽고, 어디에도 올리지 않아요.\n연결할 때 Chrome이 \'사본을 만들 수 있다\'고 안내하는데, 화면을 그리려고 읽는다는 뜻이에요. 따로 저장하지 않아요.\n페이지를 닫으면 연결도 끝나요.', '', 'XAML 화면을 빌드 없이 미리보기', true);
}

// ── inspector ──
function metaOf(e: HTMLElement | null): Meta | undefined { return e && renderer ? renderer.meta.get(e) : undefined; }
function wireInspector(screen: HTMLElement, zoom: number) {
  let hov: HTMLElement | null = null;
  screen.addEventListener('mousemove', e => {
    const t = (e.target as HTMLElement).closest<HTMLElement>('.xe');
    if (t === hov) return;
    hov?.classList.remove('hov');
    hov = t; if (!t) { setStatus(); return; }
    t.classList.add('hov');
    const m = metaOf(t)!; const r = t.getBoundingClientRect(); const nm = m.x.getAttributeNS(XNS, 'Name');
    setStatus(`${m.x.tagName}${nm ? ' #' + nm : ''}  ·  ${Math.round(r.width / zoom)}×${Math.round(r.height / zoom)} dp${m.line ? '  ·  ' + m.line + '번째 줄' : ''}`);
  });
  screen.addEventListener('mouseleave', () => { hov?.classList.remove('hov'); hov = null; setStatus(); });
  screen.addEventListener('click', e => select((e.target as HTMLElement).closest<HTMLElement>('.xe'), true));
}
function select(t: HTMLElement | null, scroll: boolean) {
  S.sel?.classList.remove('sel');
  S.sel = t;
  const m = metaOf(t);
  S.selKey = m ? { file: m.file, line: m.line } : null;
  t?.classList.add('sel');
  showInspector(t);
  const pf = m && m.file === S.file ? project.get(m.file) : undefined;
  highlightLine(pf ? m!.line : null, scroll, pf?.ranges.get(m!.x));
}
function showInspector(t: HTMLElement | null) {
  const box = $('insp');
  const m = metaOf(t);
  if (!t || !m) { box.replaceChildren(el('span', 'hint', '미리보기에서 요소를 클릭하면 속성과 XAML 위치가 나와요. 소스 줄을 클릭해도 그 요소가 선택돼요.')); return; }
  const zoom = parseFloat(S.zoom); const r = t.getBoundingClientRect();
  const nm = m.x.getAttributeNS(XNS, 'Name');
  const h2 = el('h2', '', `<${m.x.tagName}>`); if (nm) h2.append(' ', el('span', 'nm', '#' + nm));
  const info = el('div', 'hint', `${Math.round(r.width / zoom)} × ${Math.round(r.height / zoom)} dp · ${baseName(m.file)}${m.line ? ' ' + m.line + '번째 줄' : ''}`);
  const show = (v: unknown) => v == null ? '' : typeof v === 'object' ? ((v as any).binding ? `{Binding ${(v as any).binding}}` : (v as any).setters ? '(Style)' : JSON.stringify(v)) : String(v);
  const tb = el('table');
  for (const k of Object.keys(m.P)) {
    const tr = el('tr'); tr.append(el('td', '', k), el('td', '', show(m.P[k])), el('td', 'o', m.O[k] || '')); tb.append(tr);
  }
  box.replaceChildren(h2, info, tb);
}
function setStatus(t?: string) {
  const s = $('stxt');
  if (t) { s.textContent = t; return; }
  if (S.source === 'folder' && watch) s.textContent = `${watch.name} 연결됨${S.file ? '  ·  ' + S.file : ''}  —  저장하면 자동으로 다시 그려요.`;
  else if (S.source === 'sample') s.textContent = `샘플 화면${S.file ? '  ·  ' + S.file : ''}`;
  else s.textContent = '연결된 폴더 없음';
}

// ── source view (built with DOM nodes; file text is never parsed as HTML) ──
let srcFor: string | null = null;
function renderSource(pf: ParsedFile | undefined) {
  const box = $('src');
  if (!pf) { box.replaceChildren(); srcFor = null; return; }
  const key = pf.path + pf.mtime + pf.text.length;
  if (srcFor === key) return;
  srcFor = key;
  let inC = false;
  const span = (cls: string, t: string) => { const s = el('span', cls); s.textContent = t; return s; };
  const hl = (line: string) => {
    const out: (Node | string)[] = []; let i = 0, plain = '';
    const push = (n: Node) => { if (plain) { out.push(plain); plain = ''; } out.push(n); };
    while (i < line.length) {
      if (inC) { const e = line.indexOf('-->', i); const seg = e < 0 ? line.slice(i) : line.slice(i, e + 3); push(span('tk-c', seg)); i += seg.length; if (e >= 0) inC = false; continue; }
      if (line.startsWith('<!--', i)) { inC = true; continue; }
      const rest = line.slice(i); let mm: RegExpExecArray | null;
      if ((mm = /^<\/?[\w:.]+/.exec(rest))) { push(span('tk-t', mm[0])); i += mm[0].length; continue; }
      if ((mm = /^([\w:.]+)(\s*=\s*)("[^"]*")/.exec(rest))) { push(span('tk-a', mm[1])); plain += mm[2]; push(span('tk-v', mm[3])); i += mm[0].length; continue; }
      plain += line[i]; i++;
    }
    if (plain) out.push(plain);
    return out.length ? out : [' '];
  };
  const frag = document.createDocumentFragment();
  pf.text.split(/\r?\n/).forEach((l, k) => {
    const d = el('div', 'ln'); d.dataset.n = String(k + 1);
    const t = el('span', 't'); t.append(...hl(l));
    d.append(el('span', 'n', String(k + 1)), t); frag.append(d);
  });
  box.replaceChildren(frag);
}
/** Start and end tags in strong yellow; everything between them in a lighter shade. */
function highlightLine(n: number | null, scroll: boolean, range?: { s: number; se: number; es: number; e: number }) {
  const box = $('src');
  box.querySelectorAll('.ln.hl, .ln.hl-in').forEach(e => e.classList.remove('hl', 'hl-in'));
  if (!n) return;
  const r = range && range.s === n ? range : { s: n, se: n, es: n, e: n };
  let first: HTMLElement | null = null;
  for (let k = r.s; k <= r.e; k++) {
    const ln = box.querySelector<HTMLElement>(`.ln[data-n="${k}"]`);
    if (!ln) continue;
    const strong = k <= r.se || k >= r.es;
    ln.classList.add(strong ? 'hl' : 'hl-in');
    first ??= ln;
  }
  if (first && scroll) first.scrollIntoView({ block: 'center' });
}
$('src').addEventListener('click', e => {
  const ln = (e.target as HTMLElement).closest<HTMLElement>('.ln'); if (!ln || !renderer) return;
  const n = +ln.dataset.n!;
  let best: HTMLElement | null = null, bl = 0;
  for (const z of document.querySelectorAll<HTMLElement>('#stageInner .xe')) {
    const m = renderer.meta.get(z); if (!m || m.file !== S.file || m.line == null) continue;
    if (m.line <= n && m.line > bl) { best = z; bl = m.line; }
  }
  if (best) { select(best, false); best.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
});

// ── file list ──
function renderFiles() {
  const q = $<HTMLInputElement>('filter').value.trim().toLowerCase();
  const box = $('files'); box.replaceChildren();
  const groups = new Map<string, string[]>();
  for (const p of project.paths) {
    if (q && !p.toLowerCase().includes(q)) continue;
    const i = p.lastIndexOf('/'); const g = i < 0 ? '' : p.slice(0, i);
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g)!.push(p);
  }
  for (const [g, ps] of groups) {
    box.append(el('div', 'grp', g || '(루트)'));
    for (const p of ps) {
      const it = el('div', 'fi' + (p === S.file ? ' on' : ''), baseName(p).replace(/\.xaml$/i, ''));
      it.title = p;
      it.onclick = () => { S.file = p; S.selKey = null; renderFiles(); draw(); setStatus(); };
      box.append(it);
    }
  }
}
function loadFiles(files: SourceFile[], first?: string) {
  project.load(files);
  if (S.file && !project.get(S.file)) S.file = null;
  if (!S.file) S.file = first && project.get(first) ? first : project.firstPage();
  renderFiles(); draw(); setStatus();
}

// ── connecting ──
async function connect() {
  if (!canPickFolder()) { welcome(); return; }
  let dir;
  try { dir = await pickFolder(); } catch (e) { message('폴더를 열 수 없어요: ' + (e as Error).message, 'err'); return; }
  if (!dir) return;
  watch?.stop();
  S.source = 'folder'; S.file = null; S.selKey = null;
  $('live').className = 'ok';
  watch = new FolderWatch(dir, files => {
    $('live').className = 'ok';
    if (!files.length) { project.load([]); renderFiles(); message(`${dir!.name} 폴더에서 .xaml 파일을 찾지 못했어요.\n(bin, obj, packages 폴더는 건너뛰어요)`); setStatus(); return; }
    loadFiles(files);
  }, () => { $('live').className = 'err'; setStatus('폴더를 읽을 수 없어요. 다시 연결해 주세요.'); });
  updateConnBar();
  try { await watch.start(); } catch (e) { message('폴더를 읽을 수 없어요: ' + (e as Error).message, 'err'); }
}
function updateConnBar() {
  const on = S.source === 'folder' && !!watch;
  $('connbar').hidden = !on;
  if (on) $('connname').textContent = '📁 ' + watch!.name + ' 연결됨';
}
/** Drop the folder handle and every file read from it. The page keeps nothing afterwards. */
function disconnect() {
  watch?.stop(); watch = null;
  project.load([]);
  S.source = 'none'; S.file = null; S.selKey = null; S.sel = null;
  $('live').className = '';
  renderFiles(); updateConnBar(); draw(); setStatus('폴더 연결을 끊었어요. 읽어온 파일도 모두 지웠어요.');
}
function openSamples() {
  watch?.stop(); watch = null;
  S.source = 'sample'; S.file = null; S.selKey = null;
  $('live').className = '';
  updateConnBar();
  loadFiles(sampleFiles(), SAMPLE_FIRST);
}

// ── calibration panel ──
function calibValue(k: CalibKey): number {
  if (k === 'Device.Width') return S.w;
  if (k === 'Device.Height') return S.h;
  if (k === 'Grid.Spacing') return profile.num('Grid.RowSpacing');
  return profile.num(k);
}
function calibBase(k: CalibKey): number {
  const p = presetDp(S.dev);
  if (k === 'Device.Width') return p ? p.w : S.w;
  if (k === 'Device.Height') return p ? p.h : S.h;
  return Number(profile.base(k === 'Grid.Spacing' ? 'Grid.RowSpacing' : k));
}
function setCalib(k: CalibKey, v: number, record = true) {
  const r = RANGES[k];
  if (!Number.isFinite(v)) return;
  v = Math.round(Math.max(r.min, Math.min(r.max, v)) * 10) / 10;
  const before = calibValue(k);
  if (k === 'Device.Width') S.w = v;
  else if (k === 'Device.Height') S.h = v;
  else if (k === 'Grid.Spacing') { setOrReset('Grid.RowSpacing', v); setOrReset('Grid.ColumnSpacing', v); }
  else setOrReset(k, v);
  if (record && before !== v && isRealDevice(S.dev)) sender.note(S.dev, profile.file.id, k, before, v);
}
function setOrReset(key: string, v: number) { if (Number(profile.base(key)) === v) profile.reset(key); else profile.set(key, v); }

function renderCalib() {
  const box = $('calib'); box.replaceChildren();
  const d = DEVICES.find(z => z.id === S.dev);
  box.append(el('div', 'chead', d ? `기기: ${d.brand} ${d.model}` : '기기: 직접 입력 (수집 안 함)'));
  CALIB_KEYS.forEach((k, i) => {
    if (i === 2) box.append(el('div', 'chead', '컨트롤 (모든 기기 공통)'));
    const r = RANGES[k], cur = calibValue(k), base = calibBase(k);
    const row = el('div', 'crow' + (cur !== base ? ' changed' : ''));
    const inp = el('input'); inp.type = 'number'; inp.min = String(r.min); inp.max = String(r.max); inp.step = '1'; inp.value = String(cur);
    inp.onchange = () => { setCalib(k, parseFloat(inp.value)); syncToolbar(); renderCalib(); draw(); };
    const rs = el('button', 'rs', '↺'); rs.title = '기본값으로';
    rs.onclick = () => { setCalib(k, base); syncToolbar(); renderCalib(); draw(); };
    row.append(el('span', 'k', r.label), inp, el('span', 'def', `기본 ${base}${r.unit ? ' ' + r.unit : ''}`), rs);
    row.title = k;
    box.append(row);
  });
}
$('calibReset').onclick = () => {
  for (const k of CALIB_KEYS) setCalib(k, calibBase(k));
  syncToolbar(); renderCalib(); draw();
};

// ── toolbar ──
function syncToolbar() {
  $<HTMLSelectElement>('dev').value = S.dev;
  $<HTMLInputElement>('dw').value = String(S.w); $<HTMLInputElement>('dh').value = String(S.h);
  $<HTMLSelectElement>('zoom').value = S.zoom;
  for (const k of ['land', 'sbar', 'nav', 'names', 'binds', 'ghost', 'bounds', 'panel'] as const) $<HTMLInputElement>(k).checked = S[k];
  $<HTMLInputElement>('rows').value = String(S.rows);
}
function initToolbar() {
  const dv = $<HTMLSelectElement>('dev');
  const brands = [...new Set(DEVICES.map(d => d.brand))];
  for (const b of brands) {
    const g = el('optgroup'); g.label = b;
    for (const d of DEVICES.filter(z => z.brand === b)) {
      const o = el('option', '', `${d.model} · ${d.inch}" · ${d.dp.w}×${d.dp.h}`); o.value = d.id; g.append(o);
    }
    dv.append(g);
  }
  const gg = el('optgroup'); gg.label = '일반';
  for (const d of GENERIC) { const o = el('option', '', d.label); o.value = d.id; gg.append(o); }
  const cu = el('option', '', '직접 입력'); cu.value = 'custom'; gg.append(cu);
  dv.append(gg);
  syncToolbar();
  dv.onchange = () => {
    S.dev = dv.value; const p = presetDp(S.dev); if (p) { S.w = p.w; S.h = p.h; }
    syncToolbar(); renderCalib(); draw();
  };
  const onSize = (k: 'Device.Width' | 'Device.Height', id: string) => () => {
    const v = parseFloat($<HTMLInputElement>(id).value);
    if (S.dev.startsWith('g-')) S.dev = 'custom';
    setCalib(k, v); syncToolbar(); renderCalib(); draw();
  };
  $('dw').onchange = onSize('Device.Width', 'dw'); $('dh').onchange = onSize('Device.Height', 'dh');
  $('zoom').onchange = () => { S.zoom = $<HTMLSelectElement>('zoom').value; draw(); };
  $('rows').onchange = () => { S.rows = Math.max(0, Math.min(30, +$<HTMLInputElement>('rows').value || 0)); syncToolbar(); draw(); };
  for (const k of ['land', 'sbar', 'nav', 'names', 'binds', 'ghost', 'bounds', 'panel'] as const)
    $(k).onchange = () => { S[k] = $<HTMLInputElement>(k).checked; draw(); };
  $('filter').oninput = renderFiles;
  $('connect').onclick = connect;
  $('sample').onclick = openSamples;
  $('disconnect').onclick = disconnect;
  if (!canPickFolder()) { $<HTMLButtonElement>('connect').disabled = true; $('connect').title = 'Chrome 또는 Edge(PC)에서 쓸 수 있어요'; }
  document.addEventListener('keydown', e => { if (e.key === 'Escape') select(null, false); });
  for (const b of document.querySelectorAll<HTMLButtonElement>('.tabs button')) b.onclick = () => {
    document.querySelectorAll('.tabs button').forEach(z => z.classList.toggle('on', z === b));
    $('tab-insp').hidden = b.dataset.tab !== 'insp'; $('tab-calib').hidden = b.dataset.tab !== 'calib';
  };
}

initToolbar();
renderCalib();
setStatus();
if (new URLSearchParams(location.search).has('sample')) openSamples(); else draw();
