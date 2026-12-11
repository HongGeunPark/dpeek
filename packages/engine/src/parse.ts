// XAML text → XML document, plus the source line where each element's start tag begins.
export interface ParsedFile {
  path: string;
  mtime: number;
  text: string;
  doc: Document;
  err: string | null;
  lines: Map<Element, number>;
}

/** Line number of every start tag, in document order (comments, CDATA, PIs and end tags skipped). */
export function startTagLines(src: string): number[] {
  const out: number[] = [];
  let i = 0, line = 1;
  const n = src.length;
  const adv = (from: number, to: number) => { for (let k = from; k < to; k++) if (src.charCodeAt(k) === 10) line++; };
  while (i < n) {
    const c = src[i];
    if (c === '\n') { line++; i++; continue; }
    if (c !== '<') { i++; continue; }
    let end = -1;
    if (src.startsWith('<!--', i)) end = (src.indexOf('-->', i + 4) + 1 || n - 2) + 2;
    else if (src.startsWith('<![CDATA[', i)) end = (src.indexOf(']]>', i) + 1 || n - 2) + 2;
    else if (src[i + 1] === '?' || src[i + 1] === '!' || src[i + 1] === '/') end = src.indexOf('>', i) + 1 || n;
    if (end >= 0) { adv(i, end); i = end; continue; }
    out.push(line);
    let j = i + 1, q: string | null = null;
    for (; j < n; j++) {
      const d = src[j];
      if (d === '\n') line++;
      if (q) { if (d === q) q = null; } else if (d === '"' || d === "'") q = d; else if (d === '>') break;
    }
    i = j + 1;
  }
  return out;
}

export function parseXaml(path: string, text: string, mtime = 0): ParsedFile {
  text = text.replace(/^﻿/, '');
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  const pe = doc.getElementsByTagName('parsererror')[0];
  const r: ParsedFile = { path, mtime, text, doc, err: pe ? pe.textContent || 'XML 오류' : null, lines: new Map() };
  if (!r.err) {
    const all = doc.getElementsByTagName('*');
    const ls = startTagLines(text);
    if (all.length === ls.length) for (let k = 0; k < all.length; k++) r.lines.set(all[k], ls[k]);
  }
  return r;
}
