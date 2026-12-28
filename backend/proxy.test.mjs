import test from 'node:test';
import assert from 'node:assert/strict';
import { createProxy } from './proxy.mjs';
function call(server, path, method = 'GET') {
  return new Promise(resolve => server.emit('request', { url: path, method }, {
    writeHead(status, headers) { this.status = status; this.headers = headers; },
    end(body) { resolve({ status: this.status, headers: this.headers, body: body ? JSON.parse(body) : null }); },
  }));
}
test('injects private bearer token and caches requests', async () => {
  let calls = 0;
  const server = createProxy({ apiKey: 'test-secret', fetchImpl: async (url, options) => {
    calls++; assert.equal(options.headers.Authorization, 'Bearer test-secret');
    assert.equal(url.origin, 'https://api.openalex.org'); assert.equal(url.searchParams.get('search'), 'graphs');
    assert(!url.toString().includes('test-secret'));
    return new Response(JSON.stringify({ results: [{ id: 'W1' }] }));
  } });
  const response = await call(server, '/openalex/works?search=graphs');
  assert.equal(response.status, 200); assert(!JSON.stringify(response).includes('test-secret'));
  await call(server, '/openalex/works?search=graphs'); assert.equal(calls, 1);
});
test('rejects alternate destinations, client keys, oversized pages, mutations', async () => {
  const server = createProxy({ apiKey: 'secret', fetchImpl: () => { throw Error('must not fetch'); } });
  assert.equal((await call(server, '/openalex/api-keys')).status, 404);
  assert.equal((await call(server, '/openalex/works?api_key=other')).status, 400);
  assert.equal((await call(server, '/openalex/works?per_page=100')).status, 400);
  assert.equal((await call(server, '/openalex/works', 'POST')).status, 405);
});
test('handles missing credentials and sanitizes upstream errors', async () => {
  assert.equal((await call(createProxy({}), '/openalex/works')).status, 503);
  for (const status of [401,403,429,503]) {
    const server = createProxy({ apiKey: 'secret', fetchImpl: async () => new Response('secret upstream error', { status, headers: { 'Retry-After': '60' } }) });
    const result = await call(server, '/openalex/works/W1');
    assert.equal(result.status, status); assert(!JSON.stringify(result).includes('secret'));
    assert.equal(result.headers['Retry-After'], '60');
  }
});

test('accepts first and subsequent citation cursors without altering them', async () => {
  const cursors = [];
  const nextCursor = 'a+b/c==';
  const server = createProxy({ apiKey: 'secret', fetchImpl: async url => {
    cursors.push(url.searchParams.get('cursor'));
    assert.equal(url.searchParams.get('filter'), 'cites:W1');
    assert.equal(url.searchParams.get('per_page'), '8');
    return new Response(JSON.stringify({ results: [{ id: 'https://openalex.org/W2' }], meta: { next_cursor: nextCursor } }));
  } });
  const first = await call(server, '/openalex/works?filter=cites:W1&per_page=8&cursor=*');
  assert.equal(first.status, 200);
  const second = await call(server, `/openalex/works?filter=cites:W1&per_page=8&cursor=${encodeURIComponent(first.body.meta.next_cursor)}`);
  assert.equal(second.status, 200);
  assert.deepEqual(cursors, ['*', nextCursor]);
});

test('health identifies pagination support and launcher rejects the old backend', async () => {
  const { isCompatibleBackend } = await import('./protocol.mjs');
  const result = await call(createProxy({apiKey:'secret'}), '/health');
  assert.equal(isCompatibleBackend(result.body), true);
  assert.equal(isCompatibleBackend({ok:true,configured:true}), false);
  assert.equal(isCompatibleBackend({...result.body,capabilities:[]}), false);
  assert.equal(isCompatibleBackend({...result.body,configured:false}), false);
  assert(!JSON.stringify(result.body).includes('secret'));
});
test('author lookup accepts only the restricted search projection',async()=>{
  const server=createProxy({apiKey:'test',fetchImpl:async url=>{
    assert.equal(url.pathname,'/authors');
    return Response.json({results:[]});
  }});
  const path='/openalex/authors?search=Tester&select=id,display_name&per_page=20';
  assert.equal((await call(server,path)).status,200);
  assert.equal((await call(server,path+'&filter=x')).status,404);
  assert.equal((await call(server,'/openalex/authors?search=x')).status,404);
});
