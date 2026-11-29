'use strict';

const fs = require('node:fs');
const path = require('node:path');
const lib = require('./lib');

function input(name) {
  return process.env[`INPUT_${name.replace(/ /g, '_').toUpperCase()}`] ?? '';
}

function escapeData(s) {
  return String(s).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
}

function setOutput(name, value) {
  const file = process.env.GITHUB_OUTPUT;
  const v = String(value);
  if (file) fs.appendFileSync(file, `${name}<<__OPENDATA_EOF__\n${v}\n__OPENDATA_EOF__\n`);
  else process.stdout.write(`${name}=${v}\n`);
}

function summary(lines) {
  const file = process.env.GITHUB_STEP_SUMMARY;
  if (file) fs.appendFileSync(file, `${lines.join('\n')}\n`);
}

async function run() {
  const apiKey = input('api_key').trim();
  if (apiKey) process.stdout.write(`::add-mask::${apiKey}\n`);
  const ds = lib.parseDataset(input('dataset'), input('endpoint'));
  const query = lib.parseQuery(input('query_json'));
  const maxRows = lib.parsePositiveInt(input('max_rows'), 'max_rows', 10);
  const waitSeconds = lib.parsePositiveInt(input('wait_seconds'), 'wait_seconds', 300);
  const format = lib.parseFormat(input('output_format'));
  const failOnEmpty = lib.parseBool(input('fail_on_empty'));
  if (!ds.catalog && !apiKey) {
    throw new lib.OpenDataError(
      'api_key is required to collect rows. Add your OpenData Best key as a repository secret and pass api_key: ${{ secrets.OPENDATA_API_KEY }}.',
      'authentication_required',
    );
  }
  const client = lib.createClient({ baseUrl: input('base_url'), apiKey: ds.catalog ? '' : apiKey });
  const label = ds.catalog ? 'catalog' : `${ds.site}/${ds.endpoint}`;
  console.log(`OpenData Best: ${label}, up to ${maxRows} row(s)`);

  const res = await lib.collect({ client, ds, query, maxRows, waitSeconds, log: (m) => console.log(m) });

  const workspace = process.env.GITHUB_WORKSPACE || process.cwd();
  const rel = input('output_path').trim() || lib.defaultOutputPath(ds, format);
  const abs = path.resolve(workspace, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, lib.serialize(res.rows, format));

  console.log(`Wrote ${res.rows.length} row(s) to ${rel} (job ${res.jobId || '-'}, status ${res.status}, done ${res.done})`);
  setOutput('row_count', res.rows.length);
  setOutput('output_path', rel);
  setOutput('job_id', res.jobId);
  setOutput('status', res.status);
  setOutput('done', res.done);
  summary([
    `### OpenData Best: ${label}`,
    '',
    `| Rows | File | Job | Status | Done |`,
    `|---|---|---|---|---|`,
    `| ${res.rows.length} | \`${rel}\` | ${res.jobId || '-'} | ${res.status} | ${res.done} |`,
  ]);
  if (!res.done) console.log(`::warning::The job was still running after ${waitSeconds}s; ${res.rows.length} row(s) were written. Raise wait_seconds to wait longer.`);
  if (!res.rows.length) {
    const msg = 'No rows matched this query. Nothing was charged.';
    if (failOnEmpty) throw new lib.OpenDataError(msg, 'no_results');
    console.log(`::warning::${msg}`);
  }
}

run().catch((err) => {
  const code = err && err.code ? ` (${err.code})` : '';
  process.stdout.write(`::error::${escapeData((err && err.message) || String(err))}${code}\n`);
  process.exitCode = 1;
});
