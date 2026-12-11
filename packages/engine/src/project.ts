// The set of .xaml files currently loaded. Knows user controls by x:Class and Application resources.
// Holds files in memory only; nothing is written anywhere.
import { parseXaml, type ParsedFile } from './parse';
import { resourcesOf, type Scope } from './resources';
import { XNS } from './util';
import type { ProjectView } from './render';

export interface SourceFile { path: string; text: string; mtime: number }

export class Project implements ProjectView {
  private parsed = new Map<string, ParsedFile>();
  private classes = new Map<string, ParsedFile>();
  private app: Scope = [];
  paths: string[] = [];

  /** Replace the whole file set. Unchanged files (same mtime and text) keep their parse. */
  load(files: SourceFile[]) {
    const next = new Map<string, ParsedFile>();
    for (const f of files) {
      const old = this.parsed.get(f.path);
      next.set(f.path, old && old.mtime === f.mtime && old.text === f.text.replace(/^﻿/, '') ? old : parseXaml(f.path, f.text, f.mtime));
    }
    this.parsed = next;
    this.paths = [...next.keys()].sort((a, b) => a.localeCompare(b));
    this.classes.clear(); this.app = [];
    for (const pf of next.values()) {
      if (pf.err) continue;
      const r = pf.doc.documentElement;
      const cls = r.getAttributeNS(XNS, 'Class') || r.getAttribute('x:Class');
      if (cls) this.classes.set(cls, pf);
      if (r.localName === 'Application') this.app.push(...resourcesOf(r));
    }
  }
  get(path: string) { return this.parsed.get(path); }
  byClass(cls: string) { return this.classes.get(cls); }
  appScope() { return this.app; }
  /** A sensible first file: MainPage, else the first page. */
  firstPage(): string | null {
    const main = this.paths.find(p => /(^|\/)MainPage\.xaml$/i.test(p));
    if (main) return main;
    const page = this.paths.find(p => this.parsed.get(p)?.doc.documentElement?.localName === 'ContentPage');
    return page || this.paths[0] || null;
  }
}
