import { spawn } from 'node:child_process';
import { isCompatibleBackend } from '../backend/protocol.mjs';

const port = Number(process.env.PORT || 3001);
const healthUrl = `http://127.0.0.1:${port}/health`;
let backend;
let expo;
let stopping = false;

async function backendHealth() {
  try {
    const response = await fetch(healthUrl, { signal: AbortSignal.timeout(500) });
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}

function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  if (expo && expo.exitCode === null) expo.kill('SIGTERM');
  if (backend && backend.exitCode === null) backend.kill('SIGTERM');
  process.exitCode = code;
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => stop(0));
}

const existingHealth = await backendHealth();
if (existingHealth && !isCompatibleBackend(existingHealth)) {
  console.error(`An older or incompatible backend is using port ${port}. Stop that backend and run npm start again; it cannot serve citation pagination.`);
  stop(1);
} else if (!existingHealth) {
  console.log('Starting PaperTrail backend…');
  backend = spawn(process.execPath, ['backend/server.mjs'], { stdio: 'inherit' });
  backend.on('error', (error) => {
    console.error('Could not start PaperTrail backend:', error.message);
    stop(1);
  });

  let ready = false;
  for (let attempt = 0; attempt < 40; attempt += 1) {
    if (stopping || backend.exitCode !== null) break;
    if (isCompatibleBackend(await backendHealth())) {
      ready = true;
      break;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  if (!ready) {
    console.error('PaperTrail backend did not become ready. Check .env and port 3001.');
    stop(1);
  }
} else {
  console.log('Using the PaperTrail backend already running on port', port);
}

if (!stopping) {
  expo = spawn(process.execPath, ['node_modules/expo/bin/cli', 'start', ...process.argv.slice(2)], { stdio: 'inherit' });
  expo.on('error', (error) => {
    console.error('Could not start Expo:', error.message);
    stop(1);
  });
  expo.on('exit', (code) => stop(code || 0));
  backend?.on('exit', (code) => {
    if (!stopping && code !== 0) {
      console.error('PaperTrail backend stopped.');
      stop(code || 1);
    }
  });
}
