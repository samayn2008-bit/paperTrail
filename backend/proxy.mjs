// createServer makes a basic Node HTTP server
// backendProtocol allows for health/version checks
import { createServer } from 'node:http';
import { backendProtocol } from './protocol.mjs';

// Local-development proxy. Only works and constrained author lookup and app query parameters
// are accepted; credentials and arbitrary upstream URLs cannot be supplied.

// Accepts OpenAlex API key and Node's fetch
export function createProxy({ apiKey, fetchImpl = fetch, site, research = undefined }) {
  // Variables to track rate limits and caching
  let windowStart = Date.now();
  let requests = 0;
  const cors = site ? {} : { 'Access-Control-Allow-Origin': '*' };
  const cache = new Map(); // Store recent OpenAlex responses

  // Set HTTP status code, JSON content type, CORS permission for backend access, and resets cache
  function send(res, status, body, headers = {}) {
    res.writeHead(status, { 'Content-Type': 'application/json', ...cors, 'Cache-Control': 'no-store', ...headers });
    res.end(JSON.stringify(body));
  }

  
  return createServer(async (req, res) => {
    if (site && research && req.url==='/research') return research(req,res,send);
    if (req.method === 'OPTIONS') { res.writeHead(204, { ...cors, 'Access-Control-Allow-Methods': 'GET, OPTIONS' }); res.end(); return; }
    if (req.method !== 'GET') return send(res, 405, { error: 'Only GET requests are supported.' });
    let url;
    try { url = new URL(req.url, 'http://localhost'); }
    catch { return send(res, 400, { error: 'Invalid URL.' }); }
    if (site?.(url.pathname, res)) return;
    if (url.pathname === '/health') return send(res, 200, { ok: true, configured: Boolean(apiKey), ...backendProtocol });
    const authors = url.pathname === '/openalex/authors';
    if (authors && (!url.searchParams.get('search') || url.searchParams.get('select')!=='id,display_name' ||
      [...url.searchParams.keys()].some(k=>!['search','select','per_page'].includes(k)))) return send(res,404,{error:'Not found.'});
    if (!authors && !/^\/openalex\/works(?:\/W\d+)?$/i.test(url.pathname)) return send(res, 404, { error: 'Not found.' });
    if (!apiKey) return send(res, 503, { error: 'Add OPENALEX_API_KEY to the backend .env file, then restart the backend.' });
    const allowed = new Set(['search', 'select', 'per_page', 'page', 'filter', 'sort', 'cursor']);
    
    for (const [name, value] of url.searchParams) {
      if (!allowed.has(name)) return send(res, 400, { error: 'Unsupported query parameter.', code: 'UNSUPPORTED_QUERY_PARAMETER' });
      if (value.length > 2000) return send(res, 400, { error: 'Query parameter exceeds the supported length.', code: 'QUERY_PARAMETER_TOO_LONG' });
    }
    
    for (const [name, max] of Object.entries({ per_page: 20, page: 100 })) {
      const value = url.searchParams.get(name);
      if (value && (!/^\d+$/.test(value) || Number(value) < 1 || Number(value) > max)) return send(res, 400, { error: `Invalid ${name}.` });
    }
    
    const key = url.pathname + url.search;
    const stored = cache.get(key);
    
    if (stored && stored.until > Date.now()) return send(res, 200, stored.body);
    if (Date.now() - windowStart > 60000) { requests = 0; windowStart = Date.now(); }
    if (++requests > 90) return send(res, 429, { error: 'Too many requests. Please wait a minute.' }, { 'Retry-After': '60' });
    
    const upstream = new URL(url.pathname.replace('/openalex', ''), 'https://api.openalex.org');
    upstream.search = url.search;
    try {
      const response = await fetchImpl(upstream, { headers: { Authorization: `Bearer ${apiKey}` }, signal: AbortSignal.timeout(12000), redirect: 'error' });
      if (!response.ok) {
        const messages = { 401: 'OpenAlex rejected the backend API key. Check your key and restart the backend.', 403: 'OpenAlex denied access. Verify your API key is activated.', 404: 'Paper not found.', 429: 'OpenAlex usage limit reached. Please try again later.', 503: 'OpenAlex is temporarily unavailable. Please try again shortly.' };
        const retry = response.headers.get('retry-after');
        return send(res, response.status, { error: messages[response.status] || 'OpenAlex could not complete the request.' }, retry ? { 'Retry-After': retry } : {});
      }
      const body = await response.json();
      if (cache.size >= 200) cache.delete(cache.keys().next().value);
      cache.set(key, { until: Date.now() + 60000, body });
      send(res, 200, body);
    } catch {
      send(res, 502, { error: 'The backend could not reach OpenAlex. Please try again.' });
    }
  });
}
