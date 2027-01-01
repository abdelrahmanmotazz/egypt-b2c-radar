'use strict';
// Run: node tests/api.test.js. GitHub is replaced by a stand-in; nothing goes online.
const assert = require('node:assert');
Object.hasOwn ??= (o, k) => Object.prototype.hasOwnProperty.call(o, k);
AbortSignal.timeout ??= () => undefined;
const radar = require('../api/radar.js');

const GOOD = 'correct-horse-battery';
const event = { title: 'T', start: '2027-02-10', url: 'https://x.test/e', in_egypt: true };
let calls, runs, answer;
global.fetch = async (url, o) => {
  calls.push({ url, body: o.body && JSON.parse(o.body) });
  if (answer) return { ok: false, status: answer };
  const json = url.includes('/dispatches') ? { workflow_run_id: 9 } : url.includes('/runs?') ? { workflow_runs: runs }
    : url.endsWith('/jobs') ? { jobs: [{ name: 'refresh', status: 'completed', conclusion: 'success', steps: [] }, { name: 'digest', status: 'queued' }] }
      : { status: 'in_progress', html_url: 'https://github.com/o/r/actions/runs/9' };
  return { ok: true, json: async () => json };
};
const run = (minutes, more) => ({ id: 5, display_title: 'schedule', status: 'completed', conclusion: 'success', created_at: new Date(Date.now() - minutes * 6e4).toISOString(), ...more });

async function call(body, method = 'POST') {
  calls = [];
  const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.code = c; return this; }, json(b) { this.body = b; } };
  await radar({ method, body }, res);
  return res;
}

(async () => {
  const errors = [];
  console.error = (...a) => errors.push(a.join(' '));
  const ask = (action, more) => call({ passcode: GOOD, action, ...more });
  const env = { RADAR_GITHUB_TOKEN: 'tok-secret', VERCEL_GIT_REPO_OWNER: 'o', VERCEL_GIT_REPO_SLUG: 'r' };
  runs = [];

  Object.assign(process.env, env, { TEAM_PASSCODE: 'short' });
  assert.equal((await call({ passcode: 'short', action: 'scrape' })).code, 503, 'a passcode under 12 characters closes the door');
  process.env.TEAM_PASSCODE = GOOD;

  for (const passcode of ['wrong', '', undefined, null, GOOD + ' ', GOOD.toUpperCase(), [GOOD], { length: 21 }]) {
    for (const action of ['scrape', 'add', 'status', 'check']) {
      if (action !== 'scrape' && passcode !== 'wrong') continue;
      const r = await call({ passcode, action, event, run: 9 });
      assert.equal(r.code, 401, `passcode ${JSON.stringify(passcode)}`);
      assert.equal(calls.length, 0, 'a wrong passcode must never reach GitHub');
    }
  }
  assert.equal((await call(null)).code, 400);
  assert.equal((await call({}, 'GET')).code, 405);
  assert.equal((await ask('check')).code, 200);
  assert.equal((await ask('constructor')).code, 400);

  let r = await ask('scrape');
  assert.deepEqual([r.code, r.body.run], [200, 9]);
  assert.deepEqual(calls[1].body, { ref: 'main', inputs: { mode: 'scrape' } });
  runs = [run(29)];
  r = await ask('scrape');
  assert.equal(r.code, 429); assert.match(r.body.error, /1 minute\./); assert.equal(calls.length, 1);
  runs = [run(31)];
  assert.equal((await ask('scrape')).code, 200);
  runs = [run(1, { display_title: 'add' }), run(2, { conclusion: 'cancelled' }), run(40)];
  assert.equal((await ask('scrape')).code, 200, 'adding an event does not start the cooldown');
  runs = [run(1, { status: 'in_progress', conclusion: null })];
  assert.deepEqual((await ask('scrape')).body, { run: 5, joined: true });

  r = await ask('add', { event: { ...event, title: '"; rm -rf / $(x) مؤتمر', fail_source: 'Meetup', mode: 'scrape' } });
  assert.equal(r.code, 200);
  assert.deepEqual(Object.keys(calls[0].body.inputs), ['mode', 'event']);
  assert.deepEqual(JSON.parse(calls[0].body.inputs.event), { ...event, is_online: false, title: '"; rm -rf / $(x) مؤتمر' });
  for (const bad of [null, {}, { ...event, title: ['x'] }, { ...event, title: 'x'.repeat(201) }, { ...event, url: 'javascript:alert(1)' }]) {
    assert.equal((await ask('add', { event: bad })).code, 400);
    assert.equal(calls.length, 0);
  }

  r = await ask('status', { run: 9 });
  assert.equal(r.body.done, true); assert.equal(r.body.ok, true);
  for (const id of ['../../x', '9', -1, 1.5, undefined]) assert.equal((await ask('status', { run: id })).code, 400);

  answer = 401;
  r = await ask('scrape');
  assert.equal(r.code, 502); assert.match(r.body.error, /expired/);
  assert.equal(r.headers['Cache-Control'], 'no-store');
  assert.ok(!JSON.stringify([errors, r.body]).includes('tok-secret') && !errors.join().includes(GOOD), 'secrets stay out of logs and answers');
  console.log('api: all checks passed');

  // site/clipper.js runs as a bookmark on pages we do not control, so it gets stand-in pages here.
  const source = require('node:fs').readFileSync(require('node:path').join(__dirname, '../site/clipper.js'), 'utf8');
  const clip = (href, blocks) => {
    const at = new URL(href);
    const page = { location: { href, hostname: at.hostname, pathname: at.pathname }, open() {}, alert() {}, getSelection: () => '',
      document: { title: 'Page', querySelector: () => null, querySelectorAll: (s) => blocks.filter(([type]) => s.includes(type)).map(([, data]) => ({ textContent: JSON.stringify(data) })) } };
    return new Function(...Object.keys(page), `${source}; return radarClip('https://radar.test/')`)(...Object.values(page));
  };
  const one = { '@type': 'Event', name: 'Fair', startDate: '2027-02-10', organizer: [{ name: 'Org' }, { name: 'Org' }] };
  const fb = [['application/json', { id: '1234567890', name: 'On Facebook', start_timestamp: 1801900800 }]];
  assert.equal(clip('https://www.facebook.com/events/1234567890/', fb).title, 'On Facebook');
  assert.equal(clip('https://www.facebook.com/events/', []), null, 'a list of events is not one event');
  r = clip('https://x.test/e?id=4&utm_source=a#b', [['ld+json', one]]);
  assert.deepEqual([r.title, r.start, r.url, r.found], ['Fair', '2027-02-10', 'https://x.test/e?id=4', 1]); assert.deepEqual(r.hosts, ['Org']);
  r = clip('https://x.test/list', [['ld+json', [one, { ...one, name: 'Other' }]]]);
  assert.deepEqual([r.start, r.found], [null, 2], 'never guesses which event on a list page');
  assert.equal(clip('https://www.instagram.com/p/abc/', []).title, null, 'a caption is not a title');
  console.log('clipper: all checks passed');
})().catch((e) => { console.log(e); process.exit(1); });
