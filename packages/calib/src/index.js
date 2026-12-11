// Cloudflare Worker: serves the built web app and accepts calibration reports.
// POST /api/calibration → validated, then committed to GitHub as calibration/YYYY-MM/<uuid>.json.
// Stored: date (day only), device id, profile id, changed values. Not stored: IP, user agent, XAML, file names.
//
// Env:  GITHUB_TOKEN  (secret) fine-grained token, Contents: Read and write, only on the calibration repo
//       GITHUB_REPO   "owner/repo"
//       GITHUB_BRANCH optional, default "main"
import RANGES from './ranges.json';

const PROFILES = new Set(['xf-android']);
const DEVICE_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;
const MAX_BODY = 4096;

const json = (status, obj) => new Response(obj ? JSON.stringify(obj) : null, {
  status, headers: obj ? { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } : { 'cache-control': 'no-store' },
});

export function validate(body) {
  if (!body || typeof body !== 'object' || body.v !== 1) return 'bad version';
  if (typeof body.device !== 'string' || !DEVICE_RE.test(body.device)) return 'bad device';
  if (!PROFILES.has(body.profile)) return 'bad profile';
  const ch = body.changes;
  if (!ch || typeof ch !== 'object' || Array.isArray(ch)) return 'bad changes';
  const keys = Object.keys(ch);
  if (!keys.length || keys.length > Object.keys(RANGES).length) return 'bad changes';
  const out = {};
  for (const k of keys) {
    const r = RANGES[k];
    if (!r) return 'unknown key ' + k;
    const { from, to } = ch[k] || {};
    for (const v of [from, to]) if (typeof v !== 'number' || !Number.isFinite(v) || v < r.min || v > r.max) return 'out of range ' + k;
    out[k] = { from, to };
  }
  return { device: body.device, profile: body.profile, changes: out };
}

const b64 = s => btoa(String.fromCharCode(...new TextEncoder().encode(s)));

async function commit(env, rec) {
  const now = new Date();
  const month = now.toISOString().slice(0, 7);
  const id = crypto.randomUUID();
  const record = { v: 1, date: now.toISOString().slice(0, 10), ...rec };
  const path = `calibration/${month}/${id}.json`;
  const res = await fetch(`https://api.github.com/repos/${env.GITHUB_REPO}/contents/${path}`, {
    method: 'PUT',
    headers: {
      authorization: `Bearer ${env.GITHUB_TOKEN}`,
      accept: 'application/vnd.github+json',
      'x-github-api-version': '2022-11-28',
      'user-agent': 'dpeek-calibration',
      'content-type': 'application/json',
    },
    body: JSON.stringify({ message: `calibration ${rec.device}`, content: b64(JSON.stringify(record, null, 2) + '\n'), branch: env.GITHUB_BRANCH || 'main' }),
  });
  return res.ok;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === '/api/calibration') {
      if (request.method !== 'POST') return json(405, { error: 'POST only' });
      if (!env.GITHUB_TOKEN || !env.GITHUB_REPO) return json(503, { error: 'not configured' });
      const origin = request.headers.get('origin');
      if (origin && origin !== url.origin) return json(403, { error: 'origin' });
      const len = Number(request.headers.get('content-length') || 0);
      if (len > MAX_BODY) return json(413, { error: 'too large' });
      let body;
      try { const t = await request.text(); if (t.length > MAX_BODY) return json(413, { error: 'too large' }); body = JSON.parse(t); }
      catch { return json(400, { error: 'bad json' }); }
      const v = validate(body);
      if (typeof v === 'string') return json(400, { error: v });
      ctx.waitUntil(commit(env, v).catch(() => false));
      return json(202);
    }
    if (url.pathname.startsWith('/api/')) return json(404, { error: 'not found' });
    return env.ASSETS.fetch(request);
  },
};
