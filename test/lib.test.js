'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const lib = require('../src/lib');

function fakeFetch(handler) {
  const calls = [];
  const fn = async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push({ url, headers: init.headers, body });
    const { status = 200, json, text, ctype = 'application/json' } = await handler(body, calls.length);
    return {
      status,
      headers: { get: (h) => (h.toLowerCase() === 'content-type' ? ctype : null) },
      text: async () => (text !== undefined ? text : JSON.stringify(json)),
    };
  };
  fn.calls = calls;
  return fn;
}

const ok = (sc) => ({ jsonrpc: '2.0', id: 1, result: { content: [{ type: 'text', text: JSON.stringify(sc) }], structuredContent: sc, isError: false } });
const toolErr = (err) => ({ jsonrpc: '2.0', id: 1, result: { content: [{ type: 'text', text: JSON.stringify(err) }], structuredContent: err, isError: true } });

test('parseDataset handles slug, slug/endpoint and catalog', () => {
  assert.deepEqual(lib.parseDataset('indeed-com', 'search'), { catalog: false, site: 'indeed-com', endpoint: 'search' });
  assert.deepEqual(lib.parseDataset('amazon-com/products', 'search'), { catalog: false, site: 'amazon-com', endpoint: 'products' });
  assert.equal(lib.parseDataset('Catalog').catalog, true);
  assert.throws(() => lib.parseDataset('Amazon.com'), /valid site slug/);
  assert.throws(() => lib.parseDataset(''), /dataset is required/);
});

test('parseQuery accepts objects only', () => {
  assert.deepEqual(lib.parseQuery('{"keyword":"nurse"}'), { keyword: 'nurse' });
  assert.deepEqual(lib.parseQuery(''), {});
  assert.throws(() => lib.parseQuery('[1]'), /JSON object/);
  assert.throws(() => lib.parseQuery('{bad'), /JSON object/);
});

test('numeric and format inputs are validated', () => {
  assert.equal(lib.parsePositiveInt('25', 'max_rows', 10), 25);
  assert.equal(lib.parsePositiveInt('', 'max_rows', 10), 10);
  assert.throws(() => lib.parsePositiveInt('0', 'max_rows', 10), /at least 1/);
  assert.throws(() => lib.parsePositiveInt('2.5', 'max_rows', 10), /whole number/);
  assert.equal(lib.parseFormat('CSV'), 'csv');
  assert.throws(() => lib.parseFormat('xml'), /json, jsonl or csv/);
  assert.equal(lib.defaultOutputPath({ catalog: false, site: 'zillow-com', endpoint: 'search' }, 'csv'), 'opendata/zillow-com-search.csv');
});

test('client sends bearer key to /mcp and parses structuredContent', async () => {
  const f = fakeFetch(() => ({ json: ok({ count: 1, matches: [{ site: 'amazon-com' }] }) }));
  const c = lib.createClient({ baseUrl: 'https://ai.opendata.best/', apiKey: 'odk_x', fetchImpl: f });
  const data = await c.callTool('search_sources', { query: 'amazon' });
  assert.equal(data.count, 1);
  assert.equal(f.calls[0].url, 'https://ai.opendata.best/mcp');
  assert.equal(f.calls[0].headers.authorization, 'Bearer odk_x');
  assert.equal(f.calls[0].body.method, 'tools/call');
});

test('client without key uses the public endpoint and no auth header', async () => {
  const f = fakeFetch(() => ({ json: ok({ count: 0, matches: [] }) }));
  const c = lib.createClient({ apiKey: '', fetchImpl: f });
  await c.callTool('search_sources', { query: '' });
  assert.equal(f.calls[0].url, 'https://ai.opendata.best/public/mcp');
  assert.equal(f.calls[0].headers.authorization, undefined);
});

test('SSE bodies are parsed', async () => {
  const f = fakeFetch(() => ({ ctype: 'text/event-stream', text: `event: message\ndata: ${JSON.stringify(ok({ count: 2 }))}\n\n` }));
  const data = await lib.createClient({ apiKey: 'k', fetchImpl: f }).callTool('search_sources', {});
  assert.equal(data.count, 2);
});

test('401 maps to authentication_required without leaking the key', async () => {
  const f = fakeFetch(() => ({ status: 401, json: {} }));
  await assert.rejects(lib.createClient({ apiKey: 'odk_secret', fetchImpl: f }).callTool('get_account_usage', {}), (e) => {
    assert.equal(e.code, 'authentication_required');
    assert.ok(!e.message.includes('odk_secret'));
    return true;
  });
});

test('collect pages through a running job until max rows', async () => {
  const f = fakeFetch((body, n) => {
    if (body.params.name === 'run_extraction') {
      assert.equal(body.params.arguments.maxResults, 5);
      return { json: ok({ jobId: 'j1', status: 'running', done: false, rows: [{ i: 1 }, { i: 2 }], nextOffset: 2 }) };
    }
    if (n === 2) return { json: ok({ jobId: 'j1', status: 'running', done: false, rows: [], nextOffset: 2 }) };
    return { json: ok({ jobId: 'j1', status: 'succeeded', done: true, rows: [{ i: 3 }, { i: 4 }, { i: 5 }, { i: 6 }], nextOffset: 6 }) };
  });
  const client = lib.createClient({ apiKey: 'k', fetchImpl: f });
  const res = await lib.collect({ client, ds: { catalog: false, site: 's', endpoint: 'search' }, query: { q: 1 }, maxRows: 5, waitSeconds: 60, sleepImpl: async () => {} });
  assert.equal(res.rows.length, 5);
  assert.equal(res.done, true);
  assert.equal(res.jobId, 'j1');
  assert.deepEqual(f.calls.slice(1).map((c) => c.body.params.arguments.offset), [2, 2]);
});

test('collect stops at the wait budget and reports done=false', async () => {
  let t = 0;
  const f = fakeFetch((body) => ({ json: ok({ jobId: 'j2', status: 'running', done: false, rows: body.params.name === 'run_extraction' ? [{ a: 1 }] : [], nextOffset: 1 }) }));
  const res = await lib.collect({
    client: lib.createClient({ apiKey: 'k', fetchImpl: f }),
    ds: { catalog: false, site: 's', endpoint: 'search' }, query: {}, maxRows: 10, waitSeconds: 10,
    sleepImpl: async () => { t += 6000; }, now: () => t,
  });
  assert.equal(res.done, false);
  assert.equal(res.rows.length, 1);
});

test('no_results is an empty, uncharged result', async () => {
  const f = fakeFetch(() => ({ json: toolErr({ error: { code: 'no_results', message: 'No results', charged: false }, jobId: 'j3' }) }));
  const res = await lib.collect({ client: lib.createClient({ apiKey: 'k', fetchImpl: f }), ds: { catalog: false, site: 's', endpoint: 'search' }, query: {}, maxRows: 3, waitSeconds: 5 });
  assert.deepEqual(res, { rows: [], jobId: 'j3', status: 'no_results', done: true });
});

test('other tool errors are raised', async () => {
  const f = fakeFetch(() => ({ json: toolErr({ error: { code: 'insufficient_balance', message: 'Top up', charged: false } }) }));
  await assert.rejects(
    lib.collect({ client: lib.createClient({ apiKey: 'k', fetchImpl: f }), ds: { catalog: false, site: 's', endpoint: 'search' }, query: {}, maxRows: 3, waitSeconds: 5 }),
    (e) => e.code === 'insufficient_balance',
  );
});

test('catalog mode uses search_sources', async () => {
  const f = fakeFetch((body) => {
    assert.equal(body.params.name, 'search_sources');
    assert.deepEqual(body.params.arguments, { query: 'jobs', limit: 2 });
    return { json: ok({ count: 3, matches: [{ site: 'a' }, { site: 'b' }, { site: 'c' }] }) };
  });
  const res = await lib.collect({ client: lib.createClient({ apiKey: '', fetchImpl: f }), ds: { catalog: true }, query: { query: 'jobs' }, maxRows: 2, waitSeconds: 5 });
  assert.equal(res.rows.length, 2);
});

test('CSV flattens nested objects, encodes arrays and escapes cells', () => {
  const csv = lib.toCsv([
    { title: 'A, "quoted"', price: { amount: 9.5, currency: 'USD' }, tags: ['x', 'y'] },
    { title: 'B', extra: null },
  ]);
  const lines = csv.trim().split('\n');
  assert.equal(lines[0], 'title,price.amount,price.currency,tags,extra');
  assert.equal(lines[1], '"A, ""quoted""",9.5,USD,"[""x"",""y""]",');
  assert.equal(lines[2], 'B,,,,');
  assert.equal(lib.toCsv([]), '');
});

test('serialize writes json, jsonl and csv', () => {
  const rows = [{ a: 1 }, { a: 2 }];
  assert.deepEqual(JSON.parse(lib.serialize(rows, 'json')), rows);
  assert.equal(lib.serialize(rows, 'jsonl'), '{"a":1}\n{"a":2}\n');
  assert.equal(lib.serialize(rows, 'csv'), 'a\n1\n2\n');
});
