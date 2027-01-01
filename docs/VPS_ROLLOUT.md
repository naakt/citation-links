# Academic Citation: VPS rollout and Lite parity

## Baseline and review order

This integration aligns the pending VPS series (#79, #84, #86, #87, #89, #90, #91) with the latest published Lite source, including Fog Atlas compass and all alternative views. It retains the static Pages artifact and the existing server-authoritative SQLite implementation; no account creation, public opponent discovery, chat, user-supplied aliases, or uploaded bibliography API. Existing private invite rooms are bounded and not publicly discoverable.

The integration is an alternative to merging the older VPS stack separately. Review it against main, not in addition to the older chain. Leave unrelated SSH/Cloudflare proposals (#85/#88) and experimental 3D library prototype (#98) separate; the latter is not part of the current production Lite and needs independent mobile/performance review.

| Feature | VPS Lite /play/ | Verified /online/ at baseline |
| --- | --- | --- |
| Classic + Fog Atlas, Subway, Tree, Retro, Knowledge Graph | Present | Classic list only |
| Reading Room, After Hours, System, layout preference | Present | Single theme |
| Quick Play, settings, custom cap/length, prediction, modifiers | Present | Fixed 5-minute standard rules |
| Guided practice, paper/hub/path exploration | Present | Use local Lite on same host |
| Route graph, results, histories, ghost and achievements | Local | Five recent scores and server leaderboard |
| Own bibliography and client evidence | Local only | Not accepted as ranked evidence |
| Anonymous waiting room / private invitation | Not available | Server-owned bounded sessions |

Target rental: 1 vCPU, 1 GiB RAM, 25 GB system disk + 20 GB attached disk. Keep Caddy and one Node/SQLite process, existing 448 MiB online container ceiling, 128 MiB Node old-space ceiling, and no new service. Use reviewed off-host images, production compose limits and backup/restore procedures. The attached disk can hold state/backup under the documented storage override; confirm mount persistence and disk space before starting. Backups must also be copied off-host.

Each subsequent feature PR is stacked against the preceding review branch so its diff is focused. Review and land in dependency order, retargeting the next PR as needed. Do not deploy a draft or merge both this integration and the old stack. CI runs Pages validation independently and exercises the combined container stack with resource caps; real VPS network/TLS, disk and sustained load must still be verified by the operator.

### Phase 2 — themed online menu

The full game uses the same published Lite palette and responsive CSS, with Reading Room, After Hours and System plus layout preferences. Online race/queue controls remain distinct; tutorial and the three explorers link to the same-origin Lite site without transmitting play data. The anonymous title is never editable.

### Phase 3 — verified custom races

Quick Play and the waiting/private rooms keep the fixed five-minute Standard two-way rules. The server samples a feasible hop-length bucket uniformly, then a pair. Custom solo setup uses the active public arXiv collection; choose a modifier, feasible maximum shuffle hops, challenge, 3/5/10/15-minute clock, hint settings and optional total-hop prediction. The server independently validates the selected challenge and settings and applies the shared v6 cost formula (faster finishes earn a larger time reward, exact guesses get at most 25 points, each missed hop costs 25 up to 150). It rejects oversized guesses and client-submitted points. Custom results are visible only in the player's recent history; legacy verified standard results are preserved by the additive SQLite migration. Take a consistent backup before upgrading; an older binary expects the pre-migration schema, so restore the backup for rollback instead of running the old binary on migrated state.

### Phase 4 — search, history and graph

Online race responses project the authenticated player’s actual trail and legal one-hop frontier only. The client shares Lite’s route-graph renderer: repeat visits aggregate, reciprocal travel has curved opposing arrows, and legal choices are dashed. The history is paginated, graph is opt-in and fits the mobile viewport with zoom and fit controls. Current title/author/year filtering and legal-link pagination do not alter the server rules. A hidden goal marker is not reintroduced by the graph. The public dataset is still available in Lite; this is presentation privacy, not a claim that the graph is secret.

### Phase 5 — four presentation modes and gallery

Reuse the same Lite citation views module and library theme stylesheet for Fog Atlas (eight compass exits, keyboard/touch, legal return pinned opposite travel), Subway Transit (reference/citing/mutual lines), Retro TUI Dungeon (arrow-key doors), and Knowledge Graph (labelled nodes and visited trail). Quick Play starts Classic; the three cosmetic modes can be switched on any running non-Fog race. Fog is a custom solo configuration persisted by the server, defaults the destination hint off, prohibits title filtering and the live route graph, and cannot switch views mid-run. When reloading, the server restores Fog and the legal return defaults west until the next compass travel; the browser does not persist movement direction. The public dataset remains available through Lite; Fog is not an anti-cheat guarantee. Branching Tree’s additional prospective disclosure is a separate security-sensitive review.

### Phase 6 — Branching Tree, explicitly unranked

Choose Branching Tree in custom setup. The shared renderer requests a read-only preview from the authenticated server, which validates the exact race ID, sequence, active clock, legal candidate and custom Tree configuration. It returns at most six projected legal onward titles (and a total) without advancing the hop, clock, score or sequence. Blind/Hardcore, active hints/rescue, impending rescue, ranked solo and multiplayer cannot preview. Commit is a separate verified move. The existing per-player/IP/global limits apply; no new public graph API or storage.

### Phase 7 — daily challenge and private progression

The server selects the same UTC daily challenge as Lite, under fixed five-minute Standard custom rules. Daily scores stay separate from the standard ranked board. Research XP, career ranks and the same seven achievements are computed using shared Lite rules from verified completions, not submitted by the browser. A bounded current-dataset progress row belongs to each anonymous cookie identity; repeat challenge wins cannot farm XP, progress resets on dataset changes or identity expiry, and Tree-assisted races are excluded. The rank title is private career progress, not the public generated pseudonym. There is no public profile or user data submission.

### Phase 8 — catalogue compatibility bridge

Concurrent #104/#109 add offline OpenAlex/OpenCitations normalization and one immutable, indexed SQLite edition on the attached SSD. This alternative integration includes their code and reconciles the overlapping race loader, health scope and load driver with the feature stack. Review the catalogue proposals and #107 requirements before selecting the integration route; do not land the original catalogue stack separately as well. The server uses one digest-pinned edition at a time; all challenge, projection, score, preview and progression rules operate on that same edition. A hidden target ID is not included in the live route projection. The public Lite research graph and local explorers remain bundled; the full catalogue is not published to Pages or exposed via arbitrary search. Catalogue-wide exploration is deliberately outside this bounded rollout.

### Phase 9 — active-edition citation explorer

The separate same-origin online explorer offers citation hubs, individual-paper incoming/outgoing citations, and shortest paths with the one-hop neighbors of each path node. It reuses the Lite graph traversal and responsive layouts, including paginated neighbors and four-hop path segments, and starts fitted to the viewport with optional zoom. The backed edition is the same immutable dataset used for verified races; no arbitrary query of the private/full catalogue is exposed. The read-only endpoint requires an anonymous cookie, validates a small exact request schema and enforces both per-identity and global rate limits. It rejects active races and active waiting/private rooms; this reduces assistance but is not an anti-cheat guarantee, as public papers remain accessible elsewhere. The previous phase's limitation to bundled explorers is superseded for the active edition only.

Synthetic catalogue baseline (not a production VPS measurement): a 100,000-paper / 1,000,000-edge indexed SQLite catalogue occupied 37,797,888 bytes; the bounded active edition used 5,000 papers / 35,000 edges and 496 challenges. With one CPU affinity and a 128 MiB Node old-space limit, three 45-second 5/10/20-player race/queue stages had API p95 latencies of 95.63/53.02/87.42 ms and completed 10/16/31 races. Peak sampled API RSS was 82.7 MiB; peak sampled API CPU was 10.06%. This measures the API process on the test host, not total VPS memory, Caddy, actual network or sustained production traffic. Retest the actual edition and server before public rollout.
