'use strict';
// The one server function: checks the team passcode, starts the GitHub job, reports its progress.
// It reads no event source itself. Secrets come from Vercel's settings and never leave this file.
const { createHash, timingSafeEqual } = require('node:crypto');

const WORKFLOW = 'refresh.yml';
const COOLDOWN = 30 * 60 * 1000;
const TEXTS = { url: 500, title: 200, start: 40, end: 40, when_text: 200, place: 200, address: 300, organizer: 200, registration_url: 500, price_text: 100, description: 1500 };

const hash = (s) => createHash('sha256').update(s).digest();

class Refusal extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

function settings() {
  const { TEAM_PASSCODE, RADAR_GITHUB_TOKEN, VERCEL_GIT_REPO_OWNER, VERCEL_GIT_REPO_SLUG } = process.env;
  // Not set up, or a passcode that is too short: closed to everyone.
  if ([...(TEAM_PASSCODE || '')].length < 12 || !RADAR_GITHUB_TOKEN || !VERCEL_GIT_REPO_OWNER || !VERCEL_GIT_REPO_SLUG) {
    throw new Refusal(503, 'Team tools are not set up yet.');
  }
  return { passcode: TEAM_PASSCODE, token: RADAR_GITHUB_TOKEN, repo: `${VERCEL_GIT_REPO_OWNER}/${VERCEL_GIT_REPO_SLUG}` };
}

async function github(env, path, body) {
  const res = await fetch(`https://api.github.com/repos/${env.repo}/actions/${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${env.token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2026-03-10', 'User-Agent': 'egypt-b2c-radar' },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) {
    console.error('GitHub answered', res.status, 'to', path.split('?')[0]); // status only, never the token or the event
    throw new Refusal(502, [401, 403].includes(res.status) ? 'GitHub refused the key. It may have expired.' : 'GitHub did not answer properly. Try again in a minute.');
  }
  return res.json();
}

const start = async (env, inputs) => {
  const made = await github(env, `workflows/${WORKFLOW}/dispatches`, { ref: 'main', inputs });
  return { run: made.workflow_run_id };
};

async function scrape(env) {
  const { workflow_runs: runs } = await github(env, `workflows/${WORKFLOW}/runs?per_page=30`);
  const reads = runs.filter((r) => r.display_title !== 'add');
  const active = reads.find((r) => r.status !== 'completed' && r.display_title !== 'check');
  if (active) return { run: active.id, joined: true };
  const last = reads.find((r) => r.conclusion !== 'cancelled');
  const wait = last ? Date.parse(last.created_at) + COOLDOWN - Date.now() : 0;
  if (wait > 0) {
    const minutes = Math.ceil(wait / 60000);
    throw new Refusal(429, `The sources were read less than 30 minutes ago. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`);
  }
  return start(env, { mode: 'scrape' });
}

function cleanEvent(event) {
  if (!event || typeof event !== 'object') throw new Refusal(400, 'The event is missing.');
  const out = { in_egypt: event.in_egypt === true, is_online: event.is_online === true };
  for (const [k, limit] of Object.entries(TEXTS)) {
    const v = event[k];
    if (v === undefined || v === null || v === '') continue;
    if (typeof v !== 'string' || v.length > limit) throw new Refusal(400, `Check this field: ${k.replace('_', ' ')}.`);
    out[k] = v;
  }
  if (!out.title || !out.start || !/^https:\/\//.test(out.url || '')) throw new Refusal(400, 'The event needs a title, a date and an https link.');
  return out;
}

async function progress(env, id) {
  if (!Number.isSafeInteger(id) || id <= 0) throw new Refusal(400, 'Unknown run.');
  const [run, { jobs }] = await Promise.all([github(env, `runs/${id}`), github(env, `runs/${id}/jobs`)]);
  const job = jobs.find((j) => j.name === 'refresh');
  const steps = (job && job.steps) || [];
  const failed = steps.find((s) => s.conclusion === 'failure');
  const current = steps.find((s) => s.status === 'in_progress');
  return {
    // The email job comes after publishing, so it must not hold back or spoil the answer about the data.
    done: Boolean(job && job.status === 'completed') || run.status === 'completed',
    ok: Boolean(job && job.conclusion === 'success'),
    step: (failed || current || {}).name || (run.status === 'completed' ? null : 'Waiting for a machine'),
    url: run.html_url,
  };
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method !== 'POST') throw new Refusal(405, 'Use POST.');
    const env = settings();
    let body;
    try { body = req.body; } catch (e) { /* not JSON */ }
    if (!body || typeof body !== 'object') throw new Refusal(400, 'The request is not readable.');
    if (typeof body.passcode !== 'string' || !timingSafeEqual(hash(body.passcode), hash(env.passcode))) {
      await new Promise((r) => setTimeout(r, 1000)); // slows down guessing
      throw new Refusal(401, 'Wrong passcode.');
    }
    const actions = {
      check: () => ({}),
      scrape: () => scrape(env),
      add: () => start(env, { mode: 'add', event: JSON.stringify(cleanEvent(body.event)) }),
      status: () => progress(env, body.run),
    };
    if (!Object.hasOwn(actions, body.action)) throw new Refusal(400, 'Unknown action.');
    res.status(200).json(await actions[body.action]());
  } catch (e) {
    if (!(e instanceof Refusal)) console.error('Unexpected:', e.name);
    const known = e instanceof Refusal;
    res.status(known ? e.status : 502).json({ error: known ? e.message : 'GitHub could not be reached. Try again in a minute.' });
  }
};
