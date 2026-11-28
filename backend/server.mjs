import { loadEnvFile } from 'node:process';
import { fileURLToPath } from 'node:url';
import { createProxy } from './proxy.mjs';
try { loadEnvFile(fileURLToPath(new URL('../.env', import.meta.url))); }
catch (error) { if (error.code !== 'ENOENT') throw error; }
const apiKey = process.env.OPENALEX_API_KEY?.trim();
if (!apiKey) { console.error('Missing OPENALEX_API_KEY. Add it to the project-root .env file.'); process.exit(1); }
const port = Number(process.env.PORT || 3001);
const server = createProxy({ apiKey });
server.on('error', error => { console.error(`Backend could not start (${error.code}).`); process.exitCode = 1; });
server.listen(port, '0.0.0.0', () => console.log(`PaperTrail backend running on port ${port}. Keep this terminal open.`));
