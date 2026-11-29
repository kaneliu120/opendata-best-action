'use strict';

// Runs the real entry point the way the Actions runner does (INPUT_* env vars,
// GITHUB_OUTPUT file) against the live service. Skipped unless OPENDATA_LIVE=1.
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const live = process.env.OPENDATA_LIVE === '1';

function runAction(inputs) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'odb-action-'));
  const out = path.join(dir, 'output.txt');
  const env = { PATH: process.env.PATH, GITHUB_WORKSPACE: dir, GITHUB_OUTPUT: out, GITHUB_STEP_SUMMARY: path.join(dir, 'summary.md') };
  for (const [k, v] of Object.entries(inputs)) env[`INPUT_${k.toUpperCase()}`] = v;
  const r = spawnSync(process.execPath, [path.join(__dirname, '..', 'src', 'index.js')], { env, encoding: 'utf8', timeout: 120000 });
  const outputs = {};
  if (fs.existsSync(out)) {
    const re = /^(\w+)<<__OPENDATA_EOF__\n([\s\S]*?)\n__OPENDATA_EOF__$/gm;
    for (const m of fs.readFileSync(out, 'utf8').matchAll(re)) outputs[m[1]] = m[2];
  }
  return { status: r.status, stdout: r.stdout, dir, outputs };
}

test('catalog mode writes CSV from the live public endpoint', { skip: !live }, () => {
  const r = runAction({ dataset: 'catalog', query_json: '{"query":"jobs"}', max_rows: '5', output_format: 'csv', base_url: 'https://ai.opendata.best' });
  assert.equal(r.status, 0, r.stdout);
  assert.ok(Number(r.outputs.row_count) >= 1);
  const csv = fs.readFileSync(path.join(r.dir, r.outputs.output_path), 'utf8');
  assert.match(csv.split('\n')[0], /^site,/);
  assert.match(csv, /,Jobs,jobs,/);
});

test('an invalid key fails the step with a clear error', { skip: !live }, () => {
  const r = runAction({ dataset: 'indeed-com', query_json: '{"keyword":"nurse","country":"us"}', max_rows: '1', api_key: 'odk_invalid_action_test', base_url: 'https://ai.opendata.best' });
  assert.equal(r.status, 1);
  assert.match(r.stdout, /::error::The API key was rejected \(HTTP 401\)/);
  assert.ok(!r.stdout.includes('odk_invalid_action_test') || r.stdout.includes('::add-mask::odk_invalid_action_test'));
});

test('missing key for a data source fails before any request', () => {
  const r = runAction({ dataset: 'indeed-com', max_rows: '1', base_url: 'http://127.0.0.1:9' });
  assert.equal(r.status, 1);
  assert.match(r.stdout, /api_key is required/);
});
