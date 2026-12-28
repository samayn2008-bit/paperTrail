import { researchEndpoint } from './investigations.mjs';
import { execFile } from 'node:child_process';
import { loadSite } from './site.mjs';
import { loadEnvFile } from 'node:process';
import { fileURLToPath } from 'node:url';
import { createProxy } from './proxy.mjs';
try { loadEnvFile(fileURLToPath(new URL('../.env', import.meta.url))); }
catch (error) { if (error.code !== 'ENOENT') throw error; }
const apiKey = process.env.OPENALEX_API_KEY?.trim();
if (!apiKey) { console.error('Missing OPENALEX_API_KEY. Add it to the project-root .env file.'); process.exit(1); }
const web = process.argv.includes('--web');
const host = web ? '127.0.0.1' : '0.0.0.0';
const port = Number(process.env.PORT || (web ? 3000 : 3001));
const server = createProxy({ apiKey, research:web ? researchEndpoint(apiKey) : undefined, site: web ? loadSite() : undefined });
server.on('error', error => { console.error(`Backend could not start (${"code" in error ? error.code : error.message}).`); process.exitCode = 1; });
server.listen(port, host, () => {
  const address = server.address();
  if (!address || typeof address === "string") return;
  const url = `http://${host}:${address.port}/`;
  if (web && process.platform === 'darwin' && process.argv.includes('--open')) {
    execFile('open', [url], error => { if (error) console.warn('Open the address above in your browser.'); });
  }
  console.log(web ? `PaperTrail is running at ${url}` : `PaperTrail backend running on port ${port}.`);
});
