import Constants from 'expo-constants';

function backendUrl() {
  const configured = process.env.EXPO_PUBLIC_API_URL;
  if (configured) return configured.replace(/\/$/, '');
  // Expo Go advertises the development computer, not the phone's localhost.
  const host = Constants.expoConfig?.hostUri?.split(':')[0];
  if (__DEV__ && host && !host.endsWith('exp.direct')) return `http://${host}:3001`;
  throw new Error('Set EXPO_PUBLIC_API_URL to your backend address.');
}
export async function fetchOpenAlex(path, signal) {
  let response;
  try {
    response = await fetch(`${backendUrl()}/openalex${path}`, { signal });
  } catch (error) {
    if (signal?.aborted || error.name === 'AbortError') throw error;
    if (error instanceof TypeError) throw new Error('Cannot reach the PaperTrail backend. Run npm run backend and connect your phone and Mac to the same Wi-Fi.');
    throw error;
  }
  if (!response.ok) {
    let body;
    try { body = await response.json(); } catch { /* Non-JSON gateway response. */ }
    throw new Error(body?.error || `PaperTrail backend returned an error (${response.status}).`);
  }
  return response;
}
