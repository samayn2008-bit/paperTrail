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

## Research budgets

The website exposes `/research` on the existing loopback web server only.
The mobile proxy does not expose model calls. GET returns the enablement
flag. POST requires same-origin JSON with the PaperTrail header and streams
newline-delimited activity events and a final report. The local service
accepts one investigation at a time and up to five starts per minute.
Keep it local. Public hosting would require authentication, per-user quotas
and a deployment-specific origin policy before enabling paid requests.

| Optional environment override | Analysis | Deep | Maximum |
| --- | ---: | ---: | ---: |
| RESEARCH_ROUNDS | 3 | 6 | 8 |
| RESEARCH_TOOLS | 8 | 15 | 24 |
| RESEARCH_DEPTH | 2 | 4 | 5 |
| RESEARCH_PAPERS | 24 | 48 | 72 |
| RESEARCH_SECONDS | 95 | 175 | 240 |
| RESEARCH_TOKENS | 110000 | 220000 | 320000 |

Overrides apply to both modes. Out-of-range low values use defaults.
The model adapter reserves UTF-8 input bytes plus output allowance and
overhead before every attempt, then reconciles provider-reported tokens.
Providers can count tokens differently. Set a billing cap with your provider.
Aborting cannot reverse charges for work already processed.

The academic client caches up to 60 responses for five minutes. Research
requests have a separate cap of twice the tool limit plus two. The evidence
store retains up to eight sessions, three turns per session and up to half
the next turn's paper budget in carried evidence. Expired entries are
discarded on the next investigation. No session database is written.

Run `node --test backend/research.test.mjs web/exploration.test.mjs` for
the controlled evaluation. It uses synthetic studies and scripted model
responses. The diagnostics measure orchestration and evidence checks.
They do not measure real provider quality, costs or network latency.
