/**
 * Assessments API — server-side access to the `assessments` table.
 * --------------------------------------------------------------
 * The browser used to talk to Supabase directly with the anon key, which
 * meant anyone who loaded the app could read, change or delete every
 * assessment. Now the browser calls this same-origin function (behind the
 * Basic Auth gate in middleware.js) and only this function holds a key.
 *
 *   GET  /api/assessments?q=<name>  → { assessments: [...] }  (newest first)
 *   POST /api/assessments  {row}    → { ok: true }            (insert one)
 *
 * Env vars (server-only — never prefix with VITE_):
 *   SUPABASE_URL               https://nvarhrxtehuxwbmocche.supabase.co
 *   SUPABASE_SERVICE_ROLE_KEY  service-role key (bypasses RLS)
 *
 * Never log request bodies or rows here: they contain health information.
 */

export const config = { maxDuration: 30 };

const COLUMNS = [
  'client_name', 'email', 'ghl_contact_id', 'assessment_date', 'coach', 'age', 'sex',
  'goal', 'complaint', 'trx_squat', 'hip_hinge', 'trx_row', 'overhead_reach',
  'ankle_left', 'ankle_right', 'aslr_left', 'aslr_right', 'floor_access',
  'plank_movement', 'plank_time', 'farmer_carry', 'farmer_notes', 'sit_to_stand',
  'sit_to_stand_status', 'grip_left', 'grip_right', 'balance_left', 'balance_right',
  'top_limiting_factors', 'recommended_path', 'coach_notes', 'recommended_frequency',
  'recommended_price', 'movement_total', 'movement_max', 'movement_pct', 'best_grip',
  'best_balance', 'fsf_functional_strength_score', 'fsf_score_zone', 'fsf_score_label',
  'fsf_score_interpretation', 'summary_text', 'recommendation_text', 'functional_age',
];
const SELECT = ['id', 'created_at', ...COLUMNS].join(',');
const WRITABLE = new Set(COLUMNS);

function supabaseConfig() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return { url: url.replace(/\/$/, ''), key };
}

async function supabase(cfg, path, init = {}) {
  return fetch(`${cfg.url}/rest/v1${path}`, {
    ...init,
    headers: {
      apikey: cfg.key,
      Authorization: `Bearer ${cfg.key}`,
      'Content-Type': 'application/json',
      ...(init.headers || {}),
    },
  });
}

async function readJsonBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') return JSON.parse(req.body);
  const chunks = [];
  for await (const c of req) chunks.push(c);
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const cfg = supabaseConfig();
  if (!cfg) {
    return res.status(500).json({ error: 'Server misconfigured: SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY not set.' });
  }

  try {
    if (req.method === 'GET') {
      // PostgREST ilike uses * as the wildcard. Strip characters that would
      // break out of the filter value.
      const term = String(req.query?.q ?? '').trim().replace(/[*%,()\\]/g, '').slice(0, 100);
      let path = `/assessments?select=${SELECT}&order=created_at.desc&limit=1000`;
      if (term) path += `&client_name=ilike.${encodeURIComponent(`*${term}*`)}`;
      const r = await supabase(cfg, path);
      if (!r.ok) return res.status(502).json({ error: `Lookup failed (${r.status})` });
      return res.status(200).json({ assessments: await r.json() });
    }

    if (req.method === 'POST') {
      let body;
      try { body = await readJsonBody(req); } catch { return res.status(400).json({ error: 'Invalid JSON' }); }
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return res.status(400).json({ error: 'Expected one assessment object' });
      }
      const row = {};
      for (const [k, v] of Object.entries(body)) if (WRITABLE.has(k)) row[k] = v;
      if (!row.client_name) return res.status(400).json({ error: 'client_name is required' });

      const r = await supabase(cfg, '/assessments', {
        method: 'POST',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify(row),
      });
      if (!r.ok) return res.status(502).json({ error: `Save failed (${r.status})` });
      return res.status(201).json({ ok: true });
    }

    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Method not allowed' });
  } catch {
    // Deliberately no error details: they could echo row contents.
    return res.status(500).json({ error: 'Unexpected server error' });
  }
}
