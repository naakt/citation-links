# Research Race Lite — mobile-first usability requirements

**Status:** Proposed requirements; documentation only, awaiting owner review.  
**Baseline:** main at `02a539f923b7cb186f664b9c6d4f16ce7b9fed6d6d8200e37316b56c98dcd8b3`, including guided-practice PR #3 and route-graph PR #5.  
**Related:** [prioritized audit PR #4](https://github.com/naakt/citation-links/pull/4) (especially U-02–U-05, P-02/P-03). This is a more detailed mobile acceptance specification, not a duplicate implementation or a replacement for the audit backlog.

## 1. Objective and scope

Deliver a responsive, touch-friendly version of the existing browser-only game that works comfortably one-handed on phones and remains fully usable on tablets and desktop. Keep the existing citation rules, data integrity/version checks, pinned challenge links, timer semantics, fictional tutorial, route graph, reporting and local-only scores. Do not fork separate mobile application logic or require an app download, registration, backend, third-party tracking, or external runtime libraries.

Design mobile-first within the existing static GitHub Pages layout. Prefer progressive enhancement, a consistent visual language and native web navigation/controls.

## 2. Priority and decisions

| ID | Priority | Requirement | Acceptance summary |
|---|---|---|---|
| M01 | P0 release gate | Reflow and touch target sizes | No page-level horizontal overflow, clipped controls or overlapping text at supported widths |
| M02 | P0 | Race-critical header remains visible | Clock, hop count, current objective and quit/restart accessible while scrolling |
| M03 | P0 | Touch-friendly citation navigation | No accidental activation, forced keyboard reopening, unexpected scroll or duplicate hops |
| M04 | P0 | Tutorial overlays on mobile | Every highlighted control clickable, popup readable, exit accessible, no overlay trap |
| M05 | P0 | Accessibility and keyboard/assistive input | Predictable focus order, named controls, reduced motion and status announcements |
| M06 | P0 | Results, graph and sharing | Finish/timeout summary, readable point score, local-only results, copy fallback |
| M07 | P1 | Performance and network recovery | Fast starter load, responsive search, controlled large graphs, graceful failed loading |
| M08 | P1 | Device, storage and orientation resilience | No state loss on ordinary resize/orientation/backgrounding; no unsupported API crashes |
| M09 | P1 | Regression test matrix | Mobile touch + keyboard, realistic viewport and cross-browser validation |
| M10 | P2 enhancement | Install/offline exploration | Only if separately approved; no persistent private data or stale snapshot substitution |

P0 is required before labeling a release mobile-friendly. P1 should follow within the same milestone or have a documented owner-approved exception. P2 is explicitly optional. Do not change game competition rules to solve UI issues.

## 3. Layout system (M01)

**Supported targets:** 320, 360, 390, 430 CSS-pixel portrait widths, representative 667×375 and 844×390 landscape, 768 and 1024 tablet widths, and desktop ≥1280. Test actual CSS viewport; not device model branding. At 200% zoom or large system text, content remains available without clipping; long titles, author names and DOI identifiers wrap. Handle viewport resizing and mobile keyboard insets; respect safe-area insets and avoid fixed pixel heights that crop content. At 320 CSS px, primary screens should scroll vertically only. Dedicated chart/table/graph containers may scroll horizontally when necessary, with visible affordance and equivalent text data.

- Show full Start and Destination titles as wrapping bullets (18–22 px at default zoom). Keep author and year details collapsed and list settings and restrictions separately at 18 px.
- Setup: single reading column on phones, full-width labeled dataset and challenge selection, time-limit controls, start/share actions. Put secondary tips below primary task; don't force users to scroll past instructions before selecting a race. Preserve current selected state, shortest-path count and recent finishes.
- Race: one main content column; primary current-paper context and reachable citations before expanded secondary panels. Target stays accessible while browsing. Avoid duplicating headings or wasting space.
- Results: stack key metrics and actions; timeline rows wrap or scroll in their own labeled container. Reading list and graphs do not force page overflow.
- Touch controls: target at least 44×44 CSS px for primary touch controls (aim 48×48 with comfortable spacing), including icon controls, tutorial exit, close, show-more and share. Maintain visible active/disabled/focus states, labels and contrast. Avoid relying on hover or colors alone. Do not remove browser pinch zoom or set maximum-scale/user-scalable=no.
- Use responsive Grid/Flexbox, flexible min/max widths, logical spacing, `min-width:0` where children can expand, and sticky safe-area padding. Test text and long metadata extremes instead of assuming starter titles represent all papers.

**Acceptance:** [ ] Setup, race, results, sharing and tutorial work at every baseline width. [ ] `scrollWidth <= innerWidth` except contained intentional overflow. [ ] No tap target covered by sticky bars, tutorial popup, keyboard or safe-area. [ ] Valid focus remains visible.

## 4. Race information and navigation (M02/M03)

Design a compact sticky/header region that shows time remaining, hop count, target paper (shortened display with accessible full title or expandable affordance) and a clearly reachable quit/restart action. Current paper and target must not be confused visually. Ensure the header doesn't dominate landscape screens; collapse nonessential copy rather than hiding required metrics. Use a single logical timer; no duplicate intervals. Keep clock urgency recognizable without rapid motion or frequent audio/ARIA announcements.

- Render citation cards as real buttons with an obvious hit area and relation label. Prevent double-tap/ghost clicks from creating extra hops. Keep permitted direction clear, highlight target without misleading label, preserve deterministic rules and do not auto-select a search result.
- With a single legal option, hide an empty mobile filter outside guided or visual ghost practice. Keep the tap explicit and place both papers side by side on short landscape screens at least 640 pixels wide.
- Filter title/author/year; clear button and search results count. On touch, do not focus text input or reopen the keyboard on each hop. Only focus when user requests search (guided steps may deliberately request it); maintain keyboard focus for non-touch navigation. The list and sticky header remain visible/usable when soft keyboard opens.
- For high-degree nodes, bounded list pages, clear Show more behavior and preserved scroll/focus. Maintain stable labels/content on filtering; avoid jumping the entire page on each click. Keep timer correct despite scrolling or backgrounding.
- Clearly communicate empty search vs no available links vs a directed route from which destination is unreachable if the related remediation is implemented. Offer intentional retry/quit; do not silently make competition easier or grant time.
- Confirm quit/restart when a running race would be abandoned; allow cancellation. Do not prompt unnecessarily for tutorial exit where state restoration is expected.

**Acceptance:** [ ] A full real directed race is completable in portrait and landscape with taps only. [ ] Timer/current objective remain accessible during a long list. [ ] Soft keyboard opens only when intended, wrong search can be cleared, and no hop occurs with a blocked or double activation. [ ] Rules, duration, path and results match desktop for the same challenge.

## 5. Guided practice and accessibility (M04/M05)

PR #3 already provides a guided pop-up, partially dimmed background, original Santa-hat action cue, outlined actionable controls, direct citation taps, an exit button and keyboard traversal. Preserve those features and the fictional four-hop Bee Navigation route.

- At each step, the pop-up positions relative to **the visual viewport**, not merely desktop dimensions. It should choose available space around the active target; move/collapse if overlap would block the target. Dimming must not intercept taps intended for highlighted controls; the hat is decorative and does not intercept pointer events or convey the only cue.
- On small portrait/landscape or with keyboard visible, make instructions scrollable within the pop-up when necessary; keep exit and active action accessible. Handle scrolling, resizing, orientation, keyboard opening/closing and position changes without stale overlay bounds. Corrected or cleared search can recover the first hop; no exact-keyword gate.
- Maintain programmatic labels, step progress, visible focus, meaningful statuses, understandable disabled controls and predictable modal-like keyboard traversal. Escape exits on keyboard; touch exit is always visible. Restore prior setup and focus when cancellation/restoration work in audit U-04 is implemented. Announce new headings/race status without announcing every timer tick. Avoid traps; respect reduced-motion preference.
- Target WCAG 2.2 AA as an accessibility design goal, not an unverified compliance claim. Support text resizing, sufficient contrast, native semantics, meaningful action instructions and one-finger alternatives to multi-finger gestures. Test screen reader and keyboard independently from automated checks.

**Acceptance:** [ ] All six guided steps work at 320/390 px and landscape including direct clicks, partial/full-title matching, wrong query recovery and result review. [ ] Every target hit test succeeds and remains clickable with overlay/Santa hat visible. [ ] Exit before/mid-race and after completion restores usable normal navigation; no fictional score is stored. [ ] Keyboard/screen-reader traversal is usable and reduced motion respected.

## Main menu and pre-race navigation

The splash provides compact touch-friendly navigation with Quick Play emphasized, and the centered menu sits below a title with a smaller library illustration at the top right on narrow screens. Custom race opens a two-step setup, with collection, challenge and time visible first, then paper endpoints, route rules, hint and Play. Advanced options, collection details, hop prediction, personal ghosts, scoring/sharing, privacy and bibliography are native expandable sections, closed by default. Active non-default rules, shuffle caps, prediction and ghost states remain visible; invalid predictions expand before validation. Controls remain keyboard/touch accessible with at least 44 CSS-pixel tap targets. The Scores and history screen preserves setup state. Named fragments restore idle views; pinned challenges bypass the splash but never start automatically. Active race navigation prompts for quit confirmation, and guided practice restores its originating screen and settings.

## 6. Route graph, results and sharing (M06)

PR #5 adds optional toggleable route graphs with direction, repeated edges and reciprocal cycles. Mobile presentation must preserve those graphs AND the text route/timeline as the accessible alternative.

- Default to a compact collapsed or explicitly chosen graph view at narrow widths if appropriate; graph toggles do not reset race or result. Graph container may pan/scroll/zoom internally without page-level overflow; include explicit accessible zoom/reset or fit controls if needed, not pinch-only gestures. Keep current/target and edge direction legible, with a legend for dashed available links and repeated/reciprocal traversals. Avoid dense unreadable labels or excessive SVG/DOM cost; distinguish actual traversals from potential links. No third-party graph API.
- Implemented: live and completed graphs fit both viewport axes on initial open at widths up to 900 CSS pixels. Tap/click to zoom, use the +/− and Fit buttons, and pan only inside an enlarged graph. Reopening resets the overview; rotation refits it. Desktop retains its native starting scale.
- Results must communicate completion/timeout, elapsed time, total hops, shortest possible hops, reading list and transition timings. Show higher-is-better points, route and time contributions, the extra-hop deduction and comparable scoring version. After nine unsuccessful hops, eligible players can cancel or confirm Auto-resolve. Display its negative score separately from completed races. Keep VPS rankings off the game and project root.
- Share and replay controls are thumb-accessible. Copy challenge and result links via supported clipboard APIs; when permission/unavailable, provide a labeled selectable text fallback, copy/close controls with focus restoration. Preserve same dataset version, direction, challenge and time limit. Do not include identity, private data or scores in share URL fragments beyond intentional share content.
- Show a useful loading, no-results or storage-disabled message. Avoid exposing raw errors, credentials or sensitive data.

**Acceptance:** [ ] Graph toggles, cycles and labels fit or remain navigable on narrow screens; textual equivalent remains available. [ ] Completed and timed-out reports are readable; share/copy fallback works with permission denied. [ ] Replay and pinned-link reopening preserve challenge parameters. [ ] No extra network calls, identifiers or tracking.

## 7. Performance, data and resilience (M07/M08)

- Maintain static Pages hosting and version/hash checks. Choose an active dataset conservatively for mobile; retain existing 10 MiB/file and 50 MiB total retention caps rather than increasing limits without measurement. Verify corrupted/oversized/missing data fails safely; abort stale requests and show progress/retry for slow network.
- Make normal challenge/tap interaction responsive: reuse cached graph neighbor data, avoid sorting on each search input, batch bounded DOM work, and profile CPU/memory using synthetic worst-case 10,000-paper graphs. A practical target for the starter graph on a representative mid-range mobile test is p95 tap/filter response ≤100 ms (measured and reported, not an absolute CI threshold for every device); avoid long main-thread tasks where practical. Report network/CPU assumptions, first usable screen timing, p50/p95 input latency, DOM counts, and compressed/uncompressed payload size.
- Preserve deadline behavior using monotonic time, including tab suspension/background return. Do not pause or grant extra time because of orientation, layout, soft keyboard, temporary disconnect after load, or graph toggle. Avoid expensive animations and redundant timer updates. Prefer reduced motion.
- No new third-party dependencies, telemetry or remote resource requirements without review. Keep local score storage optional where supported; handle storage denied/quota/unsupported clipboard/crypto gracefully and permit clearing local history. Browser local storage is origin-scoped; not verified competitive data.
- Service worker/offline installability is optional P2: if approved, preserve HTTPS, content-addressed snapshots, explicit update/refresh behavior, no silent wrong-version substitutions, cached-data deletion and origin/privacy considerations. Maintain graceful functionality without a service worker.

**Acceptance:** [ ] Throttled starter load, retry/corrupt snapshot and storage denial handled; no unbounded downloads or stale race version. [ ] Rotation and backgrounding don't corrupt race/timer. [ ] Report performance measurements with reproducible environment and synthetic data; game remains usable on target devices.

## 8. QA and release gates (M09)

Use device emulation plus real-device/manual checks where available; do not claim a browser/device passes when skipped. No private datasets, player identifiers or tokens in public fixtures/logs. CI should run deterministic tests against local static project subpath, not external research services.

| Test group | Coverage |
|---|---|
| Responsive visual | 320, 360, 390, 430 portrait; representative landscape; tablet; desktop; 200% browser zoom, long titles |
| Touch actual/emulated | Start a race, multiple direct citation taps, filtering, wrong/cleared input, show more, quit/restart, finish, timeout |
| Tutorial | Each overlay target pointer hit-test; 6 steps with and without search; exit before/mid-race; report; resize/keyboard |
| Graph and report | Toggle both graph views, repeated and reciprocal links, isolated graph overflow, reading list, timeline, score breakdown when available |
| Sharing | Copy via clipboard, denied fallback, pinned link opened in second context, replay and archived/malformed link |
| Accessibility | Keyboard-only flow, screen-reader/voiceover or TalkBack manual check, focus visibility, contrast, status, reduced motion, automated accessibility scan |
| Resilience | Slow/offline network during initial load, malformed/hash-mismatched data, disabled local storage, background timeout, rotation, stale request |
| Browser matrix | Chromium desktop/mobile, Firefox and WebKit/iOS Safari or Safari where available; real Android Chrome/iOS Safari manual check |
| Performance | Starter and synthetic high-degree/near-limit datasets, constrained CPU/network; capture trace or metrics without private data |

Existing commands from README/AGENTS.md remain required. Add mobile-focused Playwright cases to `tools/lite/tests/browser_smoke.py` or a separately scoped test module; include geometry/hit-testing, scroll/zoom, real touch contexts and visual inspection. Automated geometry checks are not equivalent to visual QA. Preserve existing route-graph and walkthrough tests. Browser CI must pass before publishing a mobile milestone, and manual findings/blockers should be documented in the implementation PR.

## 9. Delivery sequence and non-goals

1. Owner approves this requirements document; coordinate with audit PR #4 and other active branches. Keep this PR documentation only.
2. Implement M01/M02 responsive basics and mobile header in a dedicated tested UI PR; protect desktop and graph layout.
3. Implement M03/M04/M05 touch/focus/tutorial/accessibility work and regression tests; preserve PR #3.
4. Implement M06 graph/results/share improvements; coordinate scoring PR separately, do not alter its algorithm through layout changes.
5. Profile M07/M08 and deliver measured optimization as appropriate. Complete M09 matrix and record pass/skip/blockers.
6. Verify exact merged revision, required checks and actual Pages URL before announcing a mobile release; retain reviewable commits and rollback path.

**Non-goals:** A separate native iOS/Android app, rewriting the engine, backend accounts, verified multiplayer rankings, changing academic dataset contents, collecting telemetry, or making competition easier on mobile. Such changes require separate owner approval.

This specification is prospective. No responsive UI, code, dataset, repository setting, or deployment is changed by this documentation PR.

## Layout selection and rotation

Check Settings → Appearance → Game layout on a wide screen and a phone. Confirm Mobile keeps the destination and See choices available during a normal race, Desktop restores the separate target card, and Automatic responds to viewport changes. Rotate after the first hop and verify the current paper and clock stay in the same race. Check 320-pixel reflow, touch landscape, reload, another tab, blocked writes and delete-all. The browser smoke suite covers these changes using emulated touch.

## First-race usability check

Run the README browser smoke command before Pages deployment. Check the first-race lines for 1280×920, 320×640, 390×844 and 667×375. Expect three activations with default custom settings and two for a random race, counting Local Play. At 320 × 640 the pinned single-link race must show one complete card before scrolling. Follow it, tap the bottom of the next list and check the new title clears the pinned header. Use Views and hints to change presentation without moving. Both paths must pass at every size. Timings start at a ready menu and stop at the first visible citation. They include automation overhead and exclude initial page loading. Compare repeated runs on the same runner. Do not use a fixed latency threshold.

For a separate manual check, give a new player a fresh browser and ask them to start a race, identify their destination and follow a citation without coaching. Record elapsed time to the first selection, wrong turns, scrolls and requests for help. Then ask them to find practice and explain whether practice affects scores. Alternate which path players try first, and check both Reading Room and After Hours. Record only anonymous observations outside the game. Automated timings cannot measure comprehension.
