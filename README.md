# paperTrail
A full-stack mobile app to visualize academic research through interactive citation networks.

## Local website

Use Node.js 22.13+ (24 recommended). Set `OPENALEX_API_KEY` in a project-root
`.env` file or in your shell. Keep that file private. Live searches need internet
access to OpenAlex.

On macOS, double-click **Start PaperTrail.command** to start the site and open
your browser. Alternatively, run the following from this folder on any platform.

```sh
npm run web
```

Open http://127.0.0.1:3000/ and keep the terminal open. Press Ctrl+C to stop.
If the port is in use, run `PORT=8080 npm run web` on macOS or Linux and use
the printed address. Restart after editing files.

The website uses only Node built-ins and browser modules. No installation or
build is needed for the website. The server serves an explicit list of assets,
shares the mobile app's OpenAlex client, and proxies requests
on the same origin. It listens on the local machine only. Copy the project
without secrets or node_modules to another computer and configure its key there.
Static-only hosting cannot run the API proxy.

Run `npm test` for the server and graph tests. The Expo mobile workflow
remains available with `npm ci` followed by `npm start`.

## Exploring a Knowledge Tree

Search for a paper and choose **Knowledge Tree** from its result or details.
The website loads Three.js 0.171.0 on demand from `web/vendor` (MIT license
included). The Expo screens are separate. No CDN or frontend build is required.

The pearl marker anchors the central work. Cool canopy orbs represent citing
papers and warm underground orbs represent references. The initial view loads
up to eight works per direction. Only orbs represent papers. Forks, leaves
and tendrils are visual details. Height indicates direction, not publication date.

- Drag to orbit, scroll or pinch to zoom, and right-drag, Shift-drag or use
  two fingers to pan. Double-click or double-tap a paper to center it.
  With the canvas focused, use arrows to orbit, Shift with arrows to pan,
  and + or − to zoom.
- Select an orb or choose a visible paper in settings to open its details.
  Explore incoming citations or outgoing references in pages of up to eight.
  The panel distinguishes loaded neighbors from OpenAlex totals.
- Arrows point from citing to cited. Gold follows the selected path to the
  central paper. Enable cross-links for additional relationships and cycles.
  Each OpenAlex ID has one marker. Shared forks can identify matching
  OpenAlex primary topics or fields. Use settings to focus a labeled cluster.
- The bottom toolbar resets the view, fits the tree, centers the original
  work, expands visible branches, collapses the tree and opens the timeline.
  Stop cancels queued expansions while active requests finish.
- Scrub the timeline to see loaded papers published through a year.
  Undated works and later papers disappear, including the central paper
  when appropriate. Earlier works can appear alone until their parent
  becomes visible. Close the timeline to restore all dates.
- Open settings to filter, search, change depth (default 5, maximum 12),
  adjust the loaded paper budget (default 400, maximum 800), toggle either
  side of the tree or change visual quality. Collapsing preserves cached
  works. Escape closes overlays. The PaperTrail logo returns to search.

## Agentic Research Navigator

Open the magnifying glass in a Knowledge Tree. **Automatic** recommends
a mode from your question. You can override it before submitting.

- **Quick Search** runs the existing deterministic search. It never calls
  a language model. This is the only available mode without a configured provider.
- **Research Analysis** can search across OpenAlex, follow citations,
  compare papers, revise a query and check claims against evidence.
- **Deep Research** allows a larger investigation. Try “Trace the competing
  approaches that followed this paper. Which improvements were measured,
  and what evidence is missing?”

### Enable model-assisted research

Add these settings to the existing project-root `.env` alongside
`OPENALEX_API_KEY`. Substitute your provider's actual values.

```dotenv
RESEARCH_PROTOCOL=chat
RESEARCH_ENDPOINT=https://your-provider.example/v1/chat/completions
RESEARCH_MODEL=your-model-id
RESEARCH_API_KEY=your-private-provider-key
```

Use the complete POST endpoint. The `chat` adapter accepts Chat Completions
responses with `choices[0].message.content`. The `messages` adapter accepts
Messages responses with text blocks and uses an x-api-key header. Pick a
model supporting system instructions, JSON responses, `max_tokens`, and
sufficient context for research excerpts. Local services on localhost or
127.0.0.1 can use HTTP and omit the model key. Remote endpoints require
HTTPS and a key. Leave these settings out to keep Quick Search only.

Restart with `npm --prefix "$HOME/papertrail-demo" run web` on this Mac.
Open http://127.0.0.1:3000/ and check the mode notice. No new npm packages
or frontend build are needed. Model-assisted runs send the question, related
conversation context and evidence excerpts to the selected provider. Usage
may incur provider charges. Never put secrets into a question.

### Read and verify a report

Open **Research plan and activity** for public tasks and actual tool calls.
Use **Check source passages** to verify each finding. Clicking a source
focuses its visible node or locates its paper card. A separate discovery
section contains papers without a verified path. A citation path establishes
a reference relationship only. It does not establish agreement or causation.

Use **Ask follow-up** for “Compare the second approach with the first”
or “Look for contradictory results after 2020.” A new main question starts
a separate run. **Stop research** cancels the request. **Clear** detaches
the current conversation and highlights while keeping loaded nodes. Recent
investigations live in server memory for up to 30 minutes of inactivity.
Stopping the server clears them.

Most evidence comes from OpenAlex metadata and abstracts. When OpenAlex
provides a PMC ID and DOI, the text tool can sample passages from a matching
Europe PMC article with supported CC BY or CC0 permissions. Article excerpts
are labeled by section. This is selective reading, not an exhaustive review.
A second model call checks candidate claims after deterministic excerpt
and number checks. These checks can miss misinterpretations. Verify findings
against their linked sources before relying on them.

See [backend research settings](backend/README.md#research-budgets) for
limits and [the architecture notes](web/ARCHITECTURE.md) for implementation.

## Quick Search in Research Navigator

Open the magnifying glass beside Tree settings. Choose the selected paper
or the center as your starting point. Try “Show papers after 2020 that cite
this work” and review the filter chips before pressing Enter. Use **Adjust
interpretation** to edit the topic, author, field, dates, ranking or result cap.

- **Current tree** searches loaded papers, including collapsed branches.
- **Connected research** retrieves neighbors from OpenAlex. Use **paths**
  to check direct and two-hop connections. The shared references and
  shared citers modes check opposite citation directions at the second hop.
- **Discover broadly** searches OpenAlex. Results without a verified route
  appear separately. **Make central** opens a fresh tree for a result.

Pale outlines mark matches. **Focus results** frames them together. Reopen
Navigator for Next, Previous, comparison of up to four papers and the last
eight searches in this tree. Try “Only show papers after 2022” or “Sort
these by citation count” to refine the previous search. **Clear** removes
the search highlights while retaining the papers. Tree limits, filters
and the timeline can still hide matches.

Search is bounded. The default result cap is 25, adjustable to 50. Two-hop
search explores up to four intermediate works remotely. Partial results
show limits and service errors. No match does not establish absence of
a connection. Names can refer to multiple authors. Topic matching uses
titles, fields, topics, available abstracts and a small vocabulary of
related terms. It does not read full papers. Possible critique labels
flag abstract wording only and cannot establish disagreement.

Run `npm test` for isolated mock integration, graph, camera, gesture, performance
and server checks. After `npm ci`, run `npm run check:web` and `npm run lint`.
The CPU benchmark excludes graphics driver and browser drawing work.
See [the design notes](web/ARCHITECTURE.md) for implementation details.
