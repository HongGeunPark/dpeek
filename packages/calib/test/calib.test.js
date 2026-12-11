import { describe, expect, it, vi } from 'vitest';
import worker, { validate } from '../src/index.js';

const ok = { v: 1, device: 'po-pm351', profile: 'xf-android', changes: { 'Entry.Height': { from: 45, to: 48 } } };

describe('validate', () => {
  it('accepts a normal report and keeps only known fields', () => {
    expect(validate({ ...ok, extra: 'x' })).toEqual({ device: 'po-pm351', profile: 'xf-android', changes: { 'Entry.Height': { from: 45, to: 48 } } });
  });
  it('rejects unknown keys, bad devices and out-of-range values', () => {
    expect(typeof validate({ ...ok, changes: { 'Evil.Key': { from: 1, to: 2 } } })).toBe('string');
    expect(typeof validate({ ...ok, device: '../x' })).toBe('string');
    expect(typeof validate({ ...ok, changes: { 'Entry.Height': { from: 45, to: 9999 } } })).toBe('string');
    expect(typeof validate({ ...ok, changes: {} })).toBe('string');
  });
});

describe('worker', () => {
  const env = { GITHUB_TOKEN: 't', GITHUB_REPO: 'o/r', ASSETS: { fetch: () => new Response('asset') } };
  it('commits a valid report without IP or user agent', async () => {
    const calls = [];
    vi.stubGlobal('fetch', async (u, init) => { calls.push([u, init]); return new Response('{}', { status: 201 }); });
    const waits = [];
    const req = new Request('https://dpeek.example/api/calibration', { method: 'POST', body: JSON.stringify(ok), headers: { 'cf-connecting-ip': '1.2.3.4', 'user-agent': 'UA' } });
    const res = await worker.fetch(req, env, { waitUntil: p => waits.push(p) });
    await Promise.all(waits);
    expect(res.status).toBe(202);
    expect(calls[0][0]).toMatch(/^https:\/\/api\.github\.com\/repos\/o\/r\/contents\/calibration\/\d{4}-\d{2}\/[0-9a-f-]{36}\.json$/);
    const saved = atob(JSON.parse(calls[0][1].body).content);
    expect(saved).not.toContain('1.2.3.4');
    expect(saved).not.toContain('UA');
    expect(JSON.parse(saved)).toMatchObject({ v: 1, device: 'po-pm351' });
    vi.unstubAllGlobals();
  });
  it('rejects other origins and serves assets for other paths', async () => {
    const bad = new Request('https://dpeek.example/api/calibration', { method: 'POST', body: JSON.stringify(ok), headers: { origin: 'https://evil.example' } });
    expect((await worker.fetch(bad, env, { waitUntil() {} })).status).toBe(403);
    expect(await (await worker.fetch(new Request('https://dpeek.example/'), env, {})).text()).toBe('asset');
  });
});
