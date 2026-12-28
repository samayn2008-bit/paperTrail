# Knowledge Tree design

The website serves native ES modules through backend/site.mjs. The mobile app
has its own SVG layout. Keep the web route and shared OpenAlex service, and
mount a disposable viewer on #tree/W… . Ship the MIT-licensed Three.js ES
modules locally so the existing server needs no build, CDN or new framework.

Use one canonical work record per OpenAlex ID. A first-discovery spanning tree
owns stable 3D positions and branch visibility. A separate directed edge index
stores citing → cited, including cycles and cross-links. Citing branches rise above
the central plane and references descend beneath it. A change in traversal
direction can cross the plane. Known direct central relationships take
priority when assigning a new work, with references first in a mutual cycle. Geometry junctions are
never inserted as works or edges. Pagination belongs to a work and a direction, independent of visibility.

Use an instanced sphere mesh, a single indexed mesh of tapered tubes, and a projected
canvas overlay for readable labels, arrowheads and selection. Use the same
perspective camera for a canvas fallback. Throttle background illumination at rest. Keep metadata and keyboard controls in HTML. Abort requests and dispose
scene resources on route exit.

## Implementation notes

- The router lazy-loads tree.mjs, which owns the inspector, filters, branch
  request queue and per-direction pagination. The route AbortSignal owns
  event listeners, pending HTTP requests and scene cleanup.
- services/openalex.js caches graph requests by exact query for five minutes
  (250 entries). The proxy independently caches up to 200 responses for
  one minute. Collapsing a branch only changes visibility. The network stays
  in memory for the route lifetime. No research records ship with the UI.
- network.mjs uses stable OpenAlex work IDs, a parent pointer and a reverse
  index of reference IDs. A repeated work can supply another directed edge
  without receiving another position.
- botany.mjs allocates one leader per direction on the initial crown, with
  Catmull–Rom tangents at successive forks and cubic Bézier tips. Later
  pages rotate around the vertical axis. Deeper growth follows local headings,
  using deterministic candidate sites for separation. Each child retains its
  own sequence of shared stem objects, ending at its fixed position.
- limbs.mjs schedules the shared segments once, opens child paths after their
  parent appears and retracts segments only when their final visible users
  disappear. Cached cross-sections form an indexed tube mesh. A vertex shader
  narrows the advancing tip and the fragment shader clips beyond it. Reduced
  quality and larger graphs use fewer sides per ring. Shading adds luminous
  veins without extra meshes.
- foliage.mjs instances decorative sprays and root filaments at terminal
  paths. Their density drops with graph size and close inspection. They
  are excluded from picking, the edge index and all paper counts.
- The timeline filters by known publication year after traversal. Hidden
  ancestors cannot contribute connecting geometry or a selection wave.
  The viewer stays mounted while settings or paper details overlay it.
- scene.mjs uses instanced paper spheres and a WebGL 2 branch mesh. It projects
  arrows, labels, halos and optional secondary edges onto canvas layers. The
  fallback strokes the same sampled spatial curves when WebGL 2 is unavailable.
  camera.mjs fits the projected extent of the canopy with caption margins.
  Reduced motion freezes the sky and skips interpolation. Projected
  overlaps are possible in a large canopy. Orbit or select from the paper list.
- celestial.mjs renders a deterministic three-dimensional star shell in one
  points draw. Orb shading and branch lighting share the same view-space key
  light. The selected path has a cumulative length attribute, so the gold
  front runs only on a change in selection. Illumination uses local halos
  without an additional full-screen bloom pass. Idle updates run at most
  12 times per second, or six on narrow screens and larger views.
- captions.mjs measures labels and reserves the projected orbs, adjacent
  controls, brand, inspector and legend. Labels without a safe position
  are skipped. The inspector holds the full title. During root-page insertion,
  two works sharing an OpenAlex primary topic can share a fork. Field matches
  are considered after topic matches. No papers are reparented or moved.
- The two minified files in web/vendor are the matching Three.js r171 release
  builds. Keep them, their license and the development @types/three version
  together when updating. The server exposes only the two browser modules.

## Research Navigator

- `intent.mjs` translates phrases into editable, validated constraints.
  A future interpreter must pass the same schema. No generated text supplies
  endpoint URLs, citation evidence or paper metadata.
- `navigatorPage` in the OpenAlex service uses the existing five-minute
  cache and proxy. The only extra upstream resource is an author name
  lookup with a fixed ID and display name projection. The API key stays on
  the server. Each search allows 14 page attempts including retries, a
  nine-second page timeout and a roughly 28-second request budget.
- `discovery.mjs` snapshots loaded nodes and directed links, indexes
  reference lists on retrieved works and searches shortest verified paths.
  A citing step walks an edge backwards. A reference step walks it forwards.
  A shared-reference path goes forwards then backwards. Shared citers use
  the reverse sequence. Intermediates are fetched without endpoint filters.
  Only the final ranked paths are merged, leaving branch cursors untouched.
- `relevance.mjs` checks hard filters and computes metadata coverage with a
  small set of related terms. Relevance ordering weights text by 68%, log
  citations by 15%, recency by 8% and proximity by 9%. Explicit sorting
  applies after eligibility checks. Comparison uses literal abstract terms.
- `navigator.mjs` owns the search lifecycle, cancellation, recent searches
  and comparisons. `tree.mjs` forwards ranked nodes, visible paths and
  verified extra edges to `scene.mjs`. Search uses the existing camera,
  animation loop and selection system. Clearing removes temporary highlights
  and leaves canonical papers and verified edges intact.

## Research Analysis and Deep Research

`investigation.mjs` selects modes and reads the research event stream.
`backend/investigations.mjs` owns request validation, session lifetimes,
concurrency and cancellation. `backend/provider.mjs` translates bounded
JSON decisions to the configured protocol. Neither provider settings nor
server modules are in the website's static resource allowlist.

`backend/research.mjs` requests a plan, validates tool calls, feeds observed
results back for revision and requests a structured synthesis. Each support
must quote a contiguous passage supplied to synthesis. A separate support
review can veto claims. No raw model response is rendered as HTML.
`backend/literature.mjs` limits requests to OpenAlex and Europe PMC. It
shares `services/work.mjs` normalization with the graph, ranks known paths
by hop count and topic overlap and retains provenance. The limited evidence
window favors recently requested records and their selected passages.

The browser independently recomputes routes from actual reference lists
and existing edges. `evidenceRows` translates them to the same row format
as Quick Search. The existing batched reveal operation adds sources and
intermediate nodes without consuming manual pagination cursors. Camera
focus is user initiated. Unlinked papers remain separate.
