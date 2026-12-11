// Reads .xaml files from a folder the user picks, and notices when they change.
// The folder handle lives in memory only: every visit asks for the folder again.
import type { SourceFile } from '@dpeek/engine';

const SKIP = new Set(['bin', 'obj', 'packages', '.vs', '.git', 'node_modules', '.idea']);
const MAX_FILES = 2000;

type FileHandle = FileSystemFileHandle;
type DirHandle = FileSystemDirectoryHandle & { values(): AsyncIterable<FileSystemHandle> };

export const canPickFolder = () => typeof (window as any).showDirectoryPicker === 'function';

export async function pickFolder(): Promise<DirHandle | null> {
  try { return await (window as any).showDirectoryPicker({ mode: 'read', id: 'dpeek' }); }
  catch (e: any) { if (e?.name === 'AbortError') return null; throw e; }
}

async function walk(dir: DirHandle, prefix: string, out: Map<string, FileHandle>) {
  for await (const h of dir.values()) {
    if (out.size >= MAX_FILES) return;
    if (h.kind === 'directory') {
      if (SKIP.has(h.name.toLowerCase())) continue;
      await walk(h as DirHandle, prefix + h.name + '/', out);
    } else if (/\.xaml$/i.test(h.name)) out.set(prefix + h.name, h as FileHandle);
  }
}

/** Keeps a snapshot of the folder's .xaml files and calls onChange when anything differs. */
export class FolderWatch {
  private handles = new Map<string, FileHandle>();
  private stamps = new Map<string, string>();
  private timer = 0;
  private observer: any = null;
  private busy = false;
  private tick = 0;
  stopped = false;

  constructor(readonly dir: DirHandle, private onChange: (files: SourceFile[]) => void, private onError: (e: unknown) => void) {}

  get name() { return this.dir.name; }

  async start() {
    await this.rescan(true);
    const FSO = (window as any).FileSystemObserver;
    if (FSO) {
      try {
        this.observer = new FSO(() => this.check(true));
        await this.observer.observe(this.dir, { recursive: true });
      } catch { this.observer = null; }
    }
    this.loop();
  }
  stop() {
    this.stopped = true;
    clearTimeout(this.timer);
    try { this.observer?.disconnect(); } catch { /* ignore */ }
  }
  private loop() {
    if (this.stopped) return;
    // with an observer we still poll slowly, in case an event is missed
    this.timer = window.setTimeout(async () => { await this.check(++this.tick % 5 === 0); this.loop(); }, this.observer ? 3000 : 1000);
  }
  private async check(rescan: boolean) {
    if (this.busy || this.stopped) return;
    this.busy = true;
    try { await this.rescan(rescan); } catch (e) { this.onError(e); } finally { this.busy = false; }
  }
  private async rescan(full: boolean) {
    if (full) { const m = new Map<string, FileHandle>(); await walk(this.dir, '', m); this.handles = m; }
    const files: SourceFile[] = [];
    const stamps = new Map<string, string>();
    let changed = full && this.handles.size !== this.stamps.size;
    for (const [path, h] of this.handles) {
      let f: File;
      try { f = await h.getFile(); } catch { changed = true; continue; }
      const st = f.lastModified + ':' + f.size;
      stamps.set(path, st);
      if (this.stamps.get(path) !== st) changed = true;
      files.push({ path, text: '', mtime: f.lastModified, file: f } as SourceFile & { file: File });
    }
    if (!changed && stamps.size === this.stamps.size) return;
    for (const s of files as (SourceFile & { file?: File })[]) { s.text = await s.file!.text(); delete s.file; }
    this.stamps = stamps;
    this.onChange(files);
  }
}
