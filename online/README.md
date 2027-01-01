# Optional Debian VPS online play

Only enable this service on a dedicated HTTPS origin. GitHub Pages and the default Compose file remain local-only. The online UI lives at `/online/`. Use the [Debian guide](../deploy/vps/README.md) for DNS, installation and the reviewed checkout. Use the same environment for every plan, deploy, verify and rollback.

```sh
export ONLINE=1
sh deploy/vps/release.sh plan "$DOMAIN"
sh deploy/vps/release.sh deploy "$DOMAIN"
sh deploy/vps/release.sh verify "$DOMAIN"
```

Opening /online/ automatically creates a random title and opaque 256-bit bearer cookie, with only its digest retained in SQLite. No signup, login, name entry, password, email, fingerprint or local-storage trust. The cookie is Secure, HttpOnly, SameSite=Strict and expires after 30 days of inactivity; reloading refreshes a valid identity. Clearing cookies, using a different browser or expiry creates a different identity. This is a pseudonymous device/browser identity, not proof of one human per player; users can reset it and route bots can still play. Shared profiles share a title. Do not copy tokens or database backups.

A single Node 24 process owns the SQLite database. Keep both prior images and back up the private attached-SSD state directory before upgrades; use the [native SQLite snapshot procedure](../deploy/vps/README.md#sqlite-backup-and-recovery) instead of copying a live database or its WAL files. Restore only to a compatible release. The unpublished account-proposal schema is intentionally incompatible; do not reuse a test database from that proposal. No external API or database port. Provide an operator contact for privacy and deletion requests before public launch. No import of Lite progress. Disabling ONLINE requires explicitly stopping the old online service with the two-file Compose project.

The [Lite and online parity review](../docs/ONLINE_PARITY.md) lists the available play, sharing and exploration flows and how their data is retained.

## Server-scored races

The online race uses the same citation cards and alternative view renderers as Lite. In the online explorer, switch between Citation hubs, Paper connections and Between papers. Focus or tap a node for details, then choose **Explore this paper** to follow its connections.

The online lobby at `/online/` links to Solo Race, Multiplayer Room and Custom Races. How to Play Online explains the modes and includes a practice hop. Choose Solo Race for five-minute Quick Play, or reopen a race page in the same browser to resume. The server verifies the active race-edition graph digest, selects a solvable two-way challenge and validates each move, player, race ID and sequence inside a SQLite transaction. The clock includes network delay. A graph or scoring version change invalidates unfinished races. Only one active run per anonymous player is supported.

The shared Lite engine calculates v6 points including detours and rescue. Quit and timeout are unscored. Opening **My last five scores** reads up to five results for the current player without loading their race or room. The read-only top 20 board covers solo and group races for the active graph and scoring formula. The board uses each title’s best completed score (ties ordered by elapsed time, then finish time and title); resolved, quit and expired races are not ranked. SQLite retains up to 20 recent results plus the current best result per title for at most 30 days. Expired identities and dependent data are removed by minute maintenance; the latest route is retained until replaced or identity expiry. Provide a contact for deletion before inviting users. No endpoint accepts browser scores or imports Lite progress. Legal-move verification cannot rule out route solvers or automation.

Select **Review my route** after a race, or open the latest dossier from your player account. It includes the score calculation, elapsed and per-hop timings, visited papers and a downloadable report. The next race replaces the previous dossier.

## Private multiplayer

1. On the HTTPS VPS, have 2–6 players open `/online/` in separate browser profiles.
2. Open **Multiplayer Room**, select **Create private room** and share the invitation link. Guests open it and select **Join room**. If a race in another tab blocks joining, finish or leave it and retry the same invitation. Manual room codes also work on the Multiplayer Room page. When all six seats are taken, either join method returns HTTP 429 with code `room_full`. The player sees a full-room message and a link back to multiplayer options.
3. Check the roster and choose **Start group race**. Only the host can start. Leaving as host before launch closes the room. Waiting rooms expire after 15 minutes.
4. Every player starts on the same paper with the same destination and server deadline. Standings refresh about every 3 seconds (10 seconds in a background tab), so start visibility can vary by that interval plus network delay. Reload to reconnect. Other members see your generated title, hop count, status and points, never your route.
5. The highest score wins. Equal scores tie. Unscored players appear last. After quitting or finishing, wait for the remaining players or the five-minute deadline before leaving. The final roster reflects remaining members and expires 15 minutes after launch. Personal results persist separately.

A private room expires 15 minutes after creation, launch or the latest rematch. Closing a tab does not extend that deadline. Expired rooms and membership rows are removed by the minute maintenance sweep or an earlier race mutation. Closing a waiting room as host, or leaving as the final member, releases the room immediately. Quitting a race ends that player’s participation in the round and keeps their seat for a rematch.

After a private round, players can mark themselves ready or cancel. The host can start the next round in the same room with at least two ready players including the host. Players who sit out keep their result.

This is a single-server game for small groups. There is no public matchmaking directory, rating system, public room listing or chat. To smoke-test a deployment, use two independent browser profiles, join one room, compare destinations, make a move, reload and verify that only the moving player's hop count changed. Quit both races, leave and check that Lite still opens at `/play/` without contacting the online API.


## Anonymous waiting room (no matchmaking directory)

Select **Join anonymous waiting room** on the online screen. The server pairs the next two opted-in guests in arrival order, without accepting opponent preferences, names or ratings. The multiplayer screen shows the number of unexpired queue entries when it opens and on existing queue updates. It includes you while you wait and shows no public roster. Leave the queue at any time before a match. Keep the page in the foreground: the browser renews a 20-second lease about every three seconds; hidden or closed tabs stop renewing and stale entries expire. Reloading within the lease resumes the same browser identity. If the pairing wins a race against a cancellation, the matched room is returned, rather than silently abandoning the opponent.

The server creates a private two-player room with no host action needed, shares one challenge and one five-second preparation countdown, and hides the papers until the authoritative start. Both players get the same deadline. A matched room cannot accept additional players. If a player deletes their identity, the other player keeps their room. The room slot is released when the last identity is deleted or removed by expiry maintenance. Live standings only expose the generated titles, scores and hop counts to the two participants; no open room search, public queue listing, chat, arbitrary text, invitations to strangers or custom profile. Private code-based rooms and solo play remain available. On load or reconnect the UI queries the server and resumes where appropriate. Clearing cookies loses the guest identity, and anonymous users can still intentionally create new identities or automate legal moves; the ranking is not proof of human identity.

## Small-VPS admission and retention

The initial profile is bounded to 5,000 active anonymous identities, 64 active races, 16 total rooms (private or anonymous), 32 waiting entries, and 6 members per private room including the host. These are safety ceilings, not proven concurrent-player capacity. At most 96 API connections; global 120 API requests/second, per-address 2,400/minute (shared NAT), per-title 180/minute, and 30 new identities per address/minute and 60 new identities globally/minute. Excess admission returns 429 or 503. Polling slows for background tabs; countdowns run locally, and ordinary state reads do not acquire a SQLite write lock. The leaderboard requires the anonymous cookie and is cached for up to five seconds to bound repeated database scans. Rate windows are process-local and reset on restart. The server still validates every race mutation. Caddy MUST overwrite the client-address header and the Node port MUST remain private. SQLite WAL is checkpointed automatically; its 8 MiB journal size limit is a checkpoint retention target, not a hard maximum. Monitor real memory, disk, WAL and latency before increasing caps.

## Custom solo races

Use the online menu to select a feasible challenge from the active curated arXiv collection. Custom settings are validated server-side; the authoritative clock and legal transitions determine results. Custom scores do not enter the standard leaderboard. Quick Play and anonymous/private multiplayer retain uniform rules. Backup the database before upgrading; rollback to a pre-custom-races binary requires restoring the matching pre-upgrade backup.

Copy a challenge link from Custom Races to share an edition, challenge, timer, modifier, citation view and hints. Opening it selects those settings for review. Each player starts their own timer. The maximum shuffle length only limits random draws.

## Full scholarly catalogue

Optionally configure `CITATION_CATALOG` through the production read-only catalogue overlay. The server verifies the immutable edition digest, loads only the bounded edition, and uses the existing version-scoped authoritative race engine. Without the option, the bundled Lite starter remains the test/default graph. See [catalogue storage](../docs/CATALOG_SQLITE.md).

## Active-edition exploration

Select **Explore papers and citations** on the player account page to open the active edition. The Research Race Online banner returns to the main menu at `/play/`. You can also reach the catalogue directly from **Explore Online papers** on the VPS main menu. Browse citation hubs, inspect a paper's incoming and outgoing citations, or select two papers and a citation direction to compute the shortest path and one-hop neighbors. The graph starts fitted; zoom and pages show more detail. This is a separate, untimed activity. Finish or leave your current race or waiting/private room first. The authenticated read-only POST endpoint is limited to the bounded active edition, not the full catalogue, with a 4 KiB input limit, 30 requests/minute per identity and 12/second globally. The public Lite explorer remains independent.

When exploration is paused, **Resume your race** reopens your Solo or Custom race. **Return to multiplayer** reopens your queue or room.

## Player privacy and deletion

Settings links to the online privacy page. It can delete the current cookie identity, its server scores and progress without user-supplied names or credentials; host-owned rooms close. Separate Lite browser data and older backup copies are not erased by this endpoint. Configure PUBLIC_PRIVACY_CONTACT_URL to a public HTTPS contact page (no query/credentials) and document the operator’s actual logging and backup retention before public launch.

Opening a broken or retired custom-race link leaves the challenge unselected. Choose a challenge or use Shuffle to enable Start and Copy. Opening another shared link in the same tab loads its settings.

In the paper explorer, Back restores the submitted search and results page after inspecting a paper. If a bookmarked paper disappears from the current edition, use the search form to find it again. In Between papers, after returning from an inspected paper, reload keeps the latest submitted search and selected endpoints. Changing an endpoint or citation direction clears the route until you select **Find shortest path and one-hop neighbors** again.

Under **My challenge records**, ranked finishes in the current retention window show best score and fastest and slowest time. In Custom Races, enable the optional pace comparison to see the hop count of your fastest retained finish under the same edition, challenge, timer, modifier and final-paper hint. Pace stores up to 256 split times with a completed result. Older results still count toward records. The server reads comparison splits only for a running Custom race with the comparison enabled. Blind Navigation hides the live comparison.


## Implementation map

The browser API client in [api.mjs](ui/api.mjs) can be imported without creating a guest. Game entry points call `startPage()` in [page.mjs](ui/page.mjs) to initialize the theme, guest and navigation. The privacy page uses the client directly so viewing or reloading it after deletion keeps the identity cleared.

[Race commands](races.mjs) own the SQLite transaction for a move, queue switch or rematch. [Room operations](rooms.mjs) project the roster and update rematch membership within that transaction. [Race state](race-state.mjs) decodes the versioned row, applies the deadline and computes points for both views. The Online browser suite starts in [browser_smoke.py](test/browser_smoke.py) and runs the room and explorer journeys from their adjacent modules.

### Measuring race admission

Run `node online/test/benchmark-capacity.mjs` with the bundled edition and Node 24. This uses two disposable SQLite databases with the same 5,000 races. There are 64 active races, 35 expired sessions and 4,901 completed runs. The benchmark checks the count 60 times and writes four transitions per active race. Compare the read and update distributions and WAL bytes. These timings isolate SQLite operations. Run the VPS load test separately to measure end-to-end behavior.

The index includes the edition and deadline only for running races. A deadline equal to the request time has already expired. The existing limit of 64 simultaneous races and the transaction around admission remain in force.
