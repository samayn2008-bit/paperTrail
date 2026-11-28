# Local PaperTrail backend

Requires Node 22+ (Node 24 recommended). The app's search, details and tree
requests now go through this server. Your OpenAlex key never enters the app.

1. Set `OPENALEX_API_KEY=your_key` in the existing project-root `.env` (ignored by Git).
2. In a terminal at the project root: `npm run backend`.
3. In a second terminal: `npx expo start --clear`.
4. Use the same Wi-Fi on the Mac and phone. Keep both terminals running.

Expo Go normally discovers the Mac address from Metro. For a tunnel, custom port,
or deployed server, add `EXPO_PUBLIC_API_URL=http://YOUR_MAC_LAN_IP:3001` to `.env`
and reload Expo. This URL is public configuration, not a secret. Never use an
EXPO_PUBLIC_ variable for the OpenAlex key. localhost on a phone means the phone.
The health endpoint is `http://YOUR_MAC_LAN_IP:3001/health`.

This is a local-development server, not a deployed public service. Before public
hosting, add app authentication, per-user quotas, an HTTPS endpoint, and restricted
browser origins. A global request limit and bounded one-minute response cache
reduce accidental local API usage. Only works endpoints are forwarded. Upstream
errors are mapped to safe messages and never returned verbatim with credentials.

Run tests with `npm run test:backend`. Restart the backend after changing its key.
