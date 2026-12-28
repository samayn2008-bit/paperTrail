import { readFileSync } from 'node:fs';

// Only these public resources are reachable, even when running from the project root.
const resources = new Map([
  ['/services/work.mjs', 'services/work.mjs'],
  ['/web/investigation.mjs', 'web/investigation.mjs'],
  ['/web/navigator.mjs', 'web/navigator.mjs'],
  ['/web/intent.mjs', 'web/intent.mjs'],
  ['/web/discovery.mjs', 'web/discovery.mjs'],
  ['/web/relevance.mjs', 'web/relevance.mjs'],

  ['/', 'web/index.html'],
  ['/style.css', 'web/style.css'],
  ['/web/app.mjs', 'web/app.mjs'],
  ['/services/api', 'web/api.mjs'],
  ['/services/openalex.js', 'services/openalex.js'],
  ['/web/tree.mjs', 'web/tree.mjs'],
  ['/web/botany.mjs', 'web/botany.mjs'],
  ['/web/foliage.mjs', 'web/foliage.mjs'],
  ['/web/limbs.mjs', 'web/limbs.mjs'],
  ['/web/network.mjs', 'web/network.mjs'],
  ['/web/camera.mjs', 'web/camera.mjs'],
  ['/web/celestial.mjs', 'web/celestial.mjs'],
  ['/web/captions.mjs', 'web/captions.mjs'],
  ['/web/scene.mjs', 'web/scene.mjs'],
  ['/web/vendor/three.module.min.js', 'web/vendor/three.module.min.js'],
  ['/web/vendor/three.core.min.js', 'web/vendor/three.core.min.js'],
  ['/web/tree.css', 'web/tree.css'],

  ['/landscape.png', 'assets/Background.png'],
]);
const types = { html:'text/html', css:'text/css', png:'image/png', js:'text/javascript', mjs:'text/javascript' };

export function loadSite() {
  const files = new Map();
  for (const [path, file] of resources) {
    const data = readFileSync(new URL('../' + file, import.meta.url));
    files.set(path, { data, type: types[file.split('.').pop()] });
  }
  return (path, res) => {
    const file = files.get(path);
    if (!file) return false;
    res.writeHead(200, {
      'Content-Type': file.type,
      'Content-Length': file.data.length,
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
      'Cache-Control': file.type === 'image/png' ? 'max-age=3600' : 'no-cache',
    });
    res.end(file.data);
    return true;
  };
}
