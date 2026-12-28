import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createProxy } from './proxy.mjs';
import { loadSite } from './site.mjs';

function request(server, url) {
  return new Promise(resolve => server.emit('request', { method: 'GET', url }, {
    writeHead(status, headers) { this.status = status; this.headers = headers; },
    end(body) { resolve({ status: this.status, headers: this.headers, body: String(body) }); },
  }));
}

test('web server serves the complete module graph and keeps private files inaccessible', async () => {
  const server = createProxy({ site: loadSite(), apiKey: 'private-test-key' });
  const page = await request(server, '/');
  assert.equal(page.status, 200);
  assert.match(page.headers['Content-Type'], /text\/html/);
  assert.match(page.body, /PaperTrail/);
  const modules = new Set();
  async function check(path) {
    if (modules.has(path)) return;
    modules.add(path);
    const file = await request(server, path);
    assert.equal(file.status, 200, path);
    assert.match(file.headers['Content-Type'], /javascript/);
    assert.ok(!file.body.includes('private-test-key'));
    for (const [, specifier] of file.body.matchAll(/(?:from\s*|import\()['"](\.[^'"]+)['"]/g)) {
      assert.ok(specifier.startsWith('.'));
      await check(new URL(specifier, 'http://localhost' + path).pathname);
    }
  }
  await check(page.body.match(/script type="module" src="([^"]+)"/)[1]);
  assert.ok(modules.has('/services/api'));
  assert.ok(modules.has('/web/vendor/three.core.min.js'));
  assert.match((await request(server, '/web/tree.css')).headers['Content-Type'], /css/);
  assert.match((await request(server, '/style.css')).headers['Content-Type'], /css/);
  assert.equal((await request(server, '/landscape.png')).headers['Content-Type'], 'image/png');
  for (const path of ['/.env', '/web/../.env', '/backend/server.mjs', '/services/api.js', '/.git/config']) {
    assert.equal((await request(server, path)).status, 404);
  }
});

test('web requests use the same origin for search and the server supplies the credential', async () => {
  const server = createProxy({ site: loadSite(), apiKey: 'private-test-key',
    fetchImpl: async (url, options) => {
      assert.equal(options.headers.Authorization, 'Bearer private-test-key');
      assert.equal(url.searchParams.get('search'), 'plants');
      return Response.json({ results: [{ id:'W12' }] });
    },
  });
  const response = await request(server, '/openalex/works?search=plants');
  assert.equal(response.status, 200);
  assert.equal(response.headers['Access-Control-Allow-Origin'], undefined);
  assert.equal(JSON.parse(response.body).results[0].id, 'W12');
});
