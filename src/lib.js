'use strict';

const PROTOCOL_VERSION = '2025-06-18';
const USER_AGENT = 'opendata-best-action/1.0.0';
const FORMATS = new Set(['json', 'jsonl', 'csv']);

class OpenDataError extends Error {
  constructor(message, code, { retryable = false, charged = false, details } = {}) {
    super(message);
    this.code = code;
    this.retryable = retryable;
    this.charged = charged;
    this.details = details;
  }
}

function parseDataset(dataset, endpoint) {
  const raw = String(dataset || '').trim();
  if (!raw) throw new OpenDataError('dataset is required, for example amazon-com or catalog.', 'invalid_input');
  if (raw.toLowerCase() === 'catalog') return { catalog: true, site: '', endpoint: '' };
  const [site, ep] = raw.split('/', 2).map((s) => s.trim());
  if (!/^[a-z0-9][a-z0-9-]*$/.test(site)) {
    throw new OpenDataError(`dataset "${raw}" is not a valid site slug (lowercase letters, digits and dashes).`, 'invalid_input');
  }
  const finalEp = (ep || String(endpoint || '').trim() || 'search');
  if (!/^[a-z0-9_-]+$/i.test(finalEp)) throw new OpenDataError(`endpoint "${finalEp}" is not valid.`, 'invalid_input');
  return { catalog: false, site, endpoint: finalEp };
}

function parseQuery(text) {
  const raw = String(text ?? '').trim();
  if (!raw) return {};
  let value;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new OpenDataError('query_json must be a JSON object, for example {"keyword":"nurse","location":"Austin, TX"}.', 'invalid_input');
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new OpenDataError('query_json must be a JSON object, not a list or a single value.', 'invalid_input');
  }
  return value;
}

function parsePositiveInt(text, name, fallback) {
  const raw = String(text ?? '').trim();
  if (!raw) return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) throw new OpenDataError(`${name} must be a whole number of at least 1.`, 'invalid_input');
  return n;
}

function parseFormat(text) {
  const f = String(text || 'json').trim().toLowerCase();
  if (!FORMATS.has(f)) throw new OpenDataError('output_format must be json, jsonl or csv.', 'invalid_input');
  return f;
}

function parseBool(text) {
  return ['true', '1', 'yes', 'on'].includes(String(text || '').trim().toLowerCase());
}

function defaultOutputPath(ds, format) {
  const name = ds.catalog ? 'catalog' : `${ds.site}-${ds.endpoint}`;
  return `opendata/${name}.${format}`;
}

function parseRpcBody(text, contentType) {
  if ((contentType || '').toLowerCase().includes('text/event-stream')) {
    let last = null;
    for (const line of text.split(/\r?\n/)) {
      if (!line.startsWith('data:')) continue;
      const chunk = line.slice(5).trim();
      if (!chunk) continue;
      try {
        const msg = JSON.parse(chunk);
        if (msg && (msg.result || msg.error)) last = msg;
      } catch {
        // ignore keep-alive or partial lines
      }
    }
    if (!last) throw new OpenDataError('The service returned an empty event stream.', 'bad_response', { retryable: true });
    return last;
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new OpenDataError('The service returned a response that is not JSON.', 'bad_response', { retryable: true });
  }
}

function toolPayload(result) {
  if (result.structuredContent !== undefined && result.structuredContent !== null) return result.structuredContent;
  for (const block of result.content || []) {
    if (block && block.type === 'text') {
      try {
        return JSON.parse(block.text || '');
      } catch {
        return { text: block.text };
      }
    }
  }
  return {};
}

function createClient({ baseUrl, apiKey, fetchImpl = globalThis.fetch, timeoutMs = 240000 }) {
  const base = String(baseUrl || 'https://ai.opendata.best').replace(/\/+$/, '');
  const key = String(apiKey || '').trim();
  const url = key ? `${base}/mcp` : `${base}/public/mcp`;

  async function callTool(name, args) {
    const headers = {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      'mcp-protocol-version': PROTOCOL_VERSION,
      'user-agent': USER_AGENT,
    };
    if (key) headers.authorization = `Bearer ${key}`;
    const body = JSON.stringify({ jsonrpc: '2.0', id: Date.now(), method: 'tools/call', params: { name, arguments: args } });
    let resp;
    try {
      resp = await fetchImpl(url, { method: 'POST', headers, body, redirect: 'error', signal: AbortSignal.timeout(timeoutMs) });
    } catch (err) {
      const timedOut = err && (err.name === 'TimeoutError' || err.name === 'AbortError');
      throw new OpenDataError(
        timedOut ? 'The request timed out. Nothing was charged.' : `Could not reach the OpenData Best API (${err && err.name}).`,
        timedOut ? 'timeout' : 'network_error',
        { retryable: true },
      );
    }
    if (resp.status === 401 || resp.status === 403) {
      throw new OpenDataError(
        key
          ? `The API key was rejected (HTTP ${resp.status}). Check the api_key secret or create a new key at https://shop.opendata.best.`
          : 'This call needs an API key. Set the api_key input from a secret (create one at https://shop.opendata.best).',
        'authentication_required',
      );
    }
    if (resp.status === 429) throw new OpenDataError('Rate limit reached. Retry later.', 'rate_limited', { retryable: true });
    if (resp.status >= 400) throw new OpenDataError(`The service returned HTTP ${resp.status}.`, 'http_error', { retryable: resp.status >= 500 });
    const msg = parseRpcBody(await resp.text(), resp.headers.get('content-type'));
    if (msg.error) throw new OpenDataError(String(msg.error.message || 'Request failed.'), String(msg.error.code || 'rpc_error'));
    const result = msg.result || {};
    const data = toolPayload(result);
    if (result.isError) {
      const err = (data && typeof data === 'object' && data.error) || { message: JSON.stringify(data) };
      throw new OpenDataError(String(err.message || 'The tool call failed.'), String(err.code || 'tool_error'), {
        retryable: Boolean(err.retryable),
        charged: Boolean(err.charged),
        details: data,
      });
    }
    return data;
  }

  return { callTool, url };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function collect({ client, ds, query, maxRows, waitSeconds, log = () => {}, sleepImpl = sleep, now = Date.now }) {
  if (ds.catalog) {
    const args = { query: typeof query.query === 'string' ? query.query : '', limit: Math.min(maxRows, 50) };
    if (typeof query.category === 'string' && query.category) args.category = query.category;
    const data = await client.callTool('search_sources', args);
    const rows = Array.isArray(data.matches) ? data.matches.slice(0, maxRows) : [];
    return { rows, jobId: '', status: 'succeeded', done: true };
  }
  const deadline = now() + waitSeconds * 1000;
  let first;
  try {
    first = await client.callTool('run_extraction', { site: ds.site, endpoint: ds.endpoint, arguments: query, maxResults: maxRows });
  } catch (err) {
    if (err instanceof OpenDataError && err.code === 'no_results') {
      return { rows: [], jobId: (err.details && err.details.jobId) || '', status: 'no_results', done: true };
    }
    throw err;
  }
  const rows = Array.isArray(first.rows) ? first.rows.slice() : [];
  const jobId = first.jobId || '';
  let status = first.status || '';
  let done = first.done !== false && status !== 'running';
  let offset = Number.isInteger(first.nextOffset) ? first.nextOffset : rows.length;
  let idle = 0;
  while (!done && jobId && rows.length < maxRows && now() < deadline) {
    await sleepImpl(idle > 0 ? 5000 : 2000);
    let page;
    try {
      page = await client.callTool('get_job_results', { jobId, offset });
    } catch (err) {
      if (err instanceof OpenDataError && err.code === 'offset_ahead' && err.details && Number.isInteger(err.details.nextOffset)) {
        offset = err.details.nextOffset;
        continue;
      }
      throw err;
    }
    const got = Array.isArray(page.rows) ? page.rows : [];
    rows.push(...got.slice(0, maxRows - rows.length));
    offset = Number.isInteger(page.nextOffset) ? page.nextOffset : offset + got.length;
    status = page.status || status;
    done = page.done === true || ['succeeded', 'failed', 'canceled', 'cancelled', 'timed_out'].includes(status);
    idle = got.length ? 0 : idle + 1;
    log(`read ${got.length} more row(s), ${rows.length} total, status ${status || 'unknown'}`);
  }
  return { rows: rows.slice(0, maxRows), jobId, status: status || (done ? 'succeeded' : 'running'), done };
}

function flatten(value, prefix = '', out = {}) {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const keys = Object.keys(value);
    if (!keys.length && prefix) out[prefix] = '';
    for (const k of keys) flatten(value[k], prefix ? `${prefix}.${k}` : k, out);
  } else if (Array.isArray(value)) {
    out[prefix] = JSON.stringify(value);
  } else {
    out[prefix || 'value'] = value === null || value === undefined ? '' : value;
  }
  return out;
}

function csvCell(v) {
  const s = typeof v === 'string' ? v : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function toCsv(rows) {
  const flat = rows.map((r) => flatten(r));
  const cols = [];
  const seen = new Set();
  for (const r of flat) for (const k of Object.keys(r)) if (!seen.has(k)) { seen.add(k); cols.push(k); }
  const lines = [cols.map(csvCell).join(',')];
  for (const r of flat) lines.push(cols.map((c) => csvCell(c in r ? r[c] : '')).join(','));
  return rows.length ? `${lines.join('\n')}\n` : '';
}

function serialize(rows, format) {
  if (format === 'csv') return toCsv(rows);
  if (format === 'jsonl') return rows.map((r) => JSON.stringify(r)).join('\n') + (rows.length ? '\n' : '');
  return `${JSON.stringify(rows, null, 2)}\n`;
}

module.exports = {
  OpenDataError,
  parseDataset,
  parseQuery,
  parsePositiveInt,
  parseFormat,
  parseBool,
  defaultOutputPath,
  parseRpcBody,
  createClient,
  collect,
  flatten,
  toCsv,
  serialize,
};
