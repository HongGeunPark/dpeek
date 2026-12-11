// Platform profile: every default the renderer uses comes from here, never from a number in the code.
// A user's calibration is a set of overrides layered on top, kept in memory only.
import xfAndroid from '../profiles/xf-android.json';
import devicesFile from '../devices/devices.json';

export type Src = 'doc' | 'measured' | 'prototype' | 'guess' | 'community' | 'user';
export interface ProfileValue { v: number | string | boolean; src: Src; note?: string }
export interface ProfileFile {
  id: string; name: string; colorFormat: 'ARGB' | 'RGBA';
  defaults: Record<string, ProfileValue>;
  namedSize: Record<string, number>;
  rules: Record<string, ProfileValue>;
}
export interface Device {
  id: string; brand: string; model: string; inch: number;
  px: { w: number; h: number };
  density: { v: number; src: Src };
  dp: { w: number; h: number; src: Src };
  navBar: number | null;
  spec: { src: Src; url: string; note: string };
}

export const PROFILES: Record<string, ProfileFile> = { 'xf-android': xfAndroid as ProfileFile };
export const DEVICES: Device[] = (devicesFile as { devices: Device[] }).devices;

/** Values the renderer reads, with calibration overrides applied. */
export class Profile {
  readonly file: ProfileFile;
  private over = new Map<string, number | string>();
  constructor(file: ProfileFile = PROFILES['xf-android']) { this.file = file; }

  num(key: string): number {
    if (this.over.has(key)) return Number(this.over.get(key));
    const d = this.file.defaults[key];
    if (!d) throw new Error(`profile ${this.file.id}: no default for ${key}`);
    return Number(d.v);
  }
  str(key: string): string {
    if (this.over.has(key)) return String(this.over.get(key));
    return String(this.file.defaults[key]?.v ?? '');
  }
  rule(key: string): boolean | string { return this.file.rules[key]?.v as boolean | string; }
  namedSize(name: string): number | undefined { return this.file.namedSize[name]; }
  /** Where a default came from, for the inspector ("prototype", "measured" …), or "user" when calibrated. */
  source(key: string): Src | undefined { return this.over.has(key) ? 'user' : this.file.defaults[key]?.src; }

  set(key: string, v: number | string) { this.over.set(key, v); }
  reset(key?: string) { if (key) this.over.delete(key); else this.over.clear(); }
  overrides(): Record<string, number | string> { return Object.fromEntries(this.over); }
  base(key: string): number | string | boolean | undefined { return this.file.defaults[key]?.v; }
}
