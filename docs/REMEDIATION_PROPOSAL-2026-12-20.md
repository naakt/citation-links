# Research Race Lite — prioritized security, privacy, performance and UX remediation proposal

**Date:** 2026-12-20  
**Status:** Proposed; owner review required before implementation.  
**Scope:** Public GitHub Pages Lite application and its dataset, dashboard and release pipeline.  
**Audited baseline:** `dc8d6e81965366d95ffa77956ad212e65c37248d82671621af2b01171f8205e1` (main, after PR #2).  
**Related:** [PR #1 — initial release](https://github.com/naakt/citation-links/pull/1), [PR #2 — SHA-256 checkout fix](https://github.com/naakt/citation-links/pull/2), [PR #3 — guided practice fix and Santa-hat cues](https://github.com/naakt/citation-links/pull/3).  
**Concurrent-update reconciliation:** PR #3 merged during proposal preparation; latest reviewed main is `513814267ad2890d735c6eb2c4fadb96390f68e5b15ac36b32545008d97011eb`. The original audit baseline is retained for historical evidence, with U-04, P-02, U-03, U-05 and U-07 reconciled against the new implementation.

## 1. Executive summary

The static architecture is appropriate for the game. Keep the Lite application browser-only and keep all private databases, ingestion, credentials and account handling outside this repository. No existing credential leak or critical exploitable defect was established during the audit. The greatest identified risk is accidental future disclosure through allowed dataset/statistics fields, followed by inadequate enforcement of release checks before merging.

The release contained 24 added files, two immutable starter snapshots (21 real papers, 31 real citation edges, 120 real challenges; plus 14 fictional papers), and an empty public statistics snapshot. The audit scanned those files, seven available commit diffs and available Actions logs for common token/private-key/email patterns; none matched. This is a limited pattern-based review, not a proof that every secret or personal identifier is absent. Raw commit author email metadata was not independently available. Public academic bibliographic metadata is intentionally included; private player identity, account details, credentials and raw ingestion data are not.

PR #1 was merged despite a failed checkout; its automated validation did not run. PR #2 corrected the SHA-1/SHA-256 object-format mismatch. Its PR checks, production validation, Chromium smoke test and Pages deployment succeeded. The deployed page was not independently retrieved by the audit; the local Chromium executable could not launch, so UI observations are based on source analysis, graph analysis and the recorded CI smoke test rather than a full visual audit.

PR #3 removed the exact-keyword and delayed-disable gating, added a six-step pop-up with dimming, actionable highlighted controls, Santa-hat marker, Escape/Exit walkthrough, keyboard traversal and additional mobile/filter tests. Its PR checks and production deployment succeeded. The refreshed unchanged application copy passed 7/7 JS tests, 6/6 Python tests, graph/public-tree checks and JS syntax checks. The new source copy also yielded no common credential/email-pattern hits in the 24 reviewed text files. Existing tutorial fixes must be preserved, not reimplemented. The remaining U-04 work is prior-configuration restoration on exit and regression coverage.

No implementation is included in this proposal. No production settings, data, workflow or application code is changed.

## 2. Severity and implementation order

Severity is based on impact, exposure and likelihood; it is not a CVSS score. Within one tier, security/privacy controls precede performance and UX changes. A lower-tier task may be developed earlier if it does not bypass a higher-tier release gate. All acceptance criteria refer to future implementation, not completed work.

| Order | ID | Severity | Proposed change | Status/evidence |
|---:|---|---|---|---|
| 1 | S-01 | High | Validate statistics/dataset values and privacy thresholds | Reproduced using synthetic data; published stats empty |
| 2 | S-02 | High | Enforce successful checks before merging | Initial merge occurred after failed validation |
| 3 | S-03 | Medium | Repository-wide secret and private-file protection | Dedicated scanning gate absent from audited workflow |
| 4 | S-04 | Medium | Pin workflow dependencies; maintain them safely | Mutable action tags observed |
| 5 | S-05 | Medium | Consistent CSP, referrer policy and link hardening | Dashboard lacks equivalent game CSP |
| 6 | P-01 | Medium | Direct adjacency validation and cached neighbor ordering | Repeated sorting observed and benchmarked |
| 7 | P-02 | Medium | Efficient citation filtering and incremental rendering | Full filtering and rebuilding on input |
| 8 | P-03 | Medium | Bound dataset loading and large-graph responsiveness | Main-thread loading/indexing observed; future scale risk |
| 9 | P-04 | Medium | Batch and profile read-only SQLite exports | Repeated queries per paper/neighbor observed |
| 10 | U-01 | Medium | Directed-route dead-end handling and restart | Irreversible detours in all 24 real directed challenges |
| 11 | U-02 | Medium | Sticky mobile race header and responsive layout | Potential scrolling issue; visual retest required |
| 12 | U-03 | Medium | Touch-aware focus and search behavior | Forced focus after moves; keyboard may reopen |
| 13 | U-04 | Medium | Restore pre-tutorial setup on exit; preserve guided practice regression fixes | Partially addressed in #3; exit exists, prior configuration restoration remains |
| 14 | U-05 | Medium | Screen transitions and accessible race feedback | Inconsistent keyboard focus management |
| 15 | S-06 | Low | Optional/limited browser-local score persistence | Scores retained by origin, not isolated by path |
| 16 | P-05 | Low | Reduce redundant timer updates | 200 ms interval updates second-resolution clock |
| 17 | P-06 | Low | Avoid quadratic move-history copying | Full history cloned on each hop |
| 18 | P-07 | Low | Paginate lengthy result histories | All result rows/cards rendered together |
| 19 | U-06 | Low | Durable personal bests independent of recent history | Best can be evicted with 50-entry cap |
| 20 | U-07 | Low | Expand functional/browser regression coverage | #3 expanded guided overlay, search, mobile and exit coverage; remaining gaps below |
| 21 | M-01 | Low | Formatting, linting and maintainability | Dense files and inconsistent readability |

No critical finding was confirmed. **Do not publish populated VPS statistics or activate unattended dataset publication until the two high findings and publication-related controls S-03–S-05 have been completed and verified.** Existing intentionally public starter data and empty statistics can remain unchanged.

## 3. High severity — publication and release safeguards

### S-01 — Fail closed on private content, invalid statistics and small cohorts

**Affected:** `tools/lite/validate_pages.py`, `tools/lite/dataset.py`, `public-dashboard/data/stats.json`, offline VPS statistics export/review procedure, dataset tests, dashboard renderer.

**Evidence and impact:** The current validator checks allowed object keys but does not sufficiently validate their contents. An audit fixture with a non-public email-like player value and a one-room aggregation passed validation; an email-like author field in a graph also passed. All fixture data was synthetic, and the shipped dashboard is empty. A future exporter could accidentally place private player information or provider credentials inside otherwise permitted text fields. A low-count aggregate may disclose information about individual races. A valid checksum establishes consistency, not permission to publish.

**Proposed implementation:**

- Strictly validate the dashboard's version, timestamp, collection types, scalar types, value ranges, finite numeric values, string bounds and record counts. Reject unknown keys, nested objects where scalar values are expected, booleans substituted for integer counts and JSON non-finite numeric values.
- Enforce the documented privacy thresholds in the public validator, not merely in UI copy: at least five distinct qualifying rooms for popular/hardest targets, and at least ten qualifying participant attempts for hardest targets. Do not silently lower thresholds; owner approval and documented threat-model review are required for changes. Reject contradictory statistics (negative timings, impossible wins/finishes or completion rates, inconsistent counts).
- For player-specific rankings, require verified explicit opt-in and a reviewed public display pseudonym at the private exporter/review boundary. Do not publish consent records, stable internal account IDs, room codes, emails, IPs, access tokens, raw moves, session IDs or unreleased player data. If opt-in cannot be verified, omit the record and keep rankings empty. Do not treat the mere presence of a permitted field as proof of consent.
- Validate canonical public paper URLs and DOI formats, plain-text metadata, dates and rights-reviewed excerpt/source text. Preserve legitimate published author names, titles and identifiers; avoid overbroad filters that strip public scholarly attribution. Scan text values for known credential patterns and obvious private identifiers, with carefully reviewed false-positive handling; never print matched secret values in CI.
- Preserve the existing strict public asset tree allowlist, immutable snapshot filenames, hash/byte checks and no-symlink rule. Do not copy entire private provider responses into public artifacts.
- Add a manual publication checklist for new datasets and nonempty dashboard snapshots. Review exact diff and staged artifact before committing; keep a private review record outside this repository. Clearly state retention and reidentification limitations of small cohorts.

**Acceptance criteria:**

- [ ] Synthetic negative tests reject an email-like player identifier, an unexpected/private field, invalid types, nested content, under-threshold aggregate, inconsistent counts, non-finite values and oversized records. Tests use obviously artificial placeholders, not actual credentials.
- [ ] A legitimate reviewed aggregate and ordinary scholarly bibliographic metadata validate successfully.
- [ ] Minimum cohort and attempts thresholds cannot be bypassed by changing published metadata alone.
- [ ] The current empty dashboard and both existing immutable datasets still validate without modification.
- [ ] Tests cover only the safe public output; opt-in and distinct-room counts are separately validated against the private exporter before publication.
- [ ] Document procedures for stopping publication, revoking any exposed credential, reviewing history/artifacts and remediation. A deletion commit alone cannot remove a disclosed secret from history.

### S-02 — Required validation before merge

**Affected:** Repository rulesets/branch protection, `.github/workflows/pages.yml`, `AGENTS.md`, release instructions.

**Evidence and impact:** PR #1 was merged even though checkout failed and validation never ran. PR #2 repaired the checkout; successful production deployment is not proof that future branch protections are enforced. The connector reported auto-merge disabled at this baseline; current ruleset and bypass configuration have not been independently inspected.

**Proposed implementation:**

- Owner reviews and configures a ruleset targeting `main`: require a pull request, successful applicable CI/secret/privacy/graph validation checks, resolved conversations where applicable and current base state or equivalent merge-queue enforcement. Disallow force pushes and branch deletion; restrict bypass actors including administrators as appropriate.
- Require an owner/reviewer decision for security settings, workflow changes, public dataset/statistics publication and risky architecture changes. For a solo maintainer, choose a workable review policy without blocking all releases; do not silently bypass protection to make CI pass.
- Design an always-reported required check for every PR, including documentation-only changes. Current path-filtered Pages workflow may not run on documentation edits; avoid mandatory checks that remain pending forever. Keep actual Pages deployment conditional on trusted main commits and relevant changes, not PR branches.
- Fetch and verify the exact proposed and production commit while retaining compatibility with SHA-256 repositories (PR #2). Avoid mutable branch races; if immutable SHA retrieval is unavailable, fail closed when the fetched ref no longer matches. Validate the merge result/base freshness in addition to the proposed head.
- Preserve read-only validation permissions and separate deploy-only privileges; no long-lived deployment token. Configure optional auto-merge only for routine approved changes after required checks pass.
- Owner authorizes settings changes separately; record resulting rules and any intentionally permitted bypasses without exposing internal identities or secrets.

**Acceptance criteria:**

- [ ] A deliberately failing test branch cannot merge normally; a subsequent successful run can proceed under the chosen policy.
- [ ] A documentation-only PR receives a terminal required-check result without triggering an unnecessary production deployment.
- [ ] A concurrent base/head update cannot lead to deployment of an unvalidated revision.
- [ ] SHA-1 and SHA-256 checkout paths verify the actual expected commit; deploy only from the verified trusted main revision.
- [ ] Ruleset, branch protection, review and auto-merge behavior is independently verified in GitHub settings by the owner.

## 4. Medium severity — remaining security hardening

### S-03 — Repository-wide secret and private-file checks

**Affected:** `.gitignore`, a new all-PR CI/secret-scanning workflow or equivalent ruleset check, private export documentation.

The Pages workflow primarily checks website and tool changes; the public asset allowlist does not prevent leaks elsewhere in the public repository. Enable GitHub secret scanning/push protection where available, and add an established scanner (for example, Gitleaks) pinned to reviewed versions. Scan all proposed repository changes, including scripts, docs, config and fixtures; baseline historical scans should be run privately. Scanner output must redact matched values. Extend ignore rules for private keys, logs, local environment/credential files, database variants, compressed backups and private export output without hiding legitimate public assets. Ignore rules are not security boundaries. Use a staged-file review and keep private sources outside the checkout.

**Acceptance:** [ ] Known synthetic leak fixtures cause a failed gate without revealing values in public logs. [ ] Non-site changes are covered. [ ] Legitimate starter snapshots and docs pass. [ ] GitHub push protection and author-email privacy are checked by the repository owner. [ ] Any actual finding is handled privately with revocation and remediation before public discussion.

### S-04 — Pin and maintain workflow dependencies

**Affected:** `.github/workflows/pages.yml`, dependency update configuration and test tooling.

Mutable action tags can resolve to different code later. Pin GitHub Actions to reviewed immutable full commit hashes from upstream repositories, or adopt GitHub workflow dependency lockfiles where supported; record readable release/version notes. Pin and periodically review Playwright and related build tooling. Use dependency automation or scheduled manual reviews to propose updates, not blind auto-merging of privileged deployment actions. Keep permissions at the job level.

**Acceptance:** [ ] All privileged actions use verified immutable references or an enforced lockfile. [ ] Updates appear as reviewable diffs with passing validation and smoke tests. [ ] SHA-256 checkout and Pages deployment still work. [ ] No changes widen permissions or store workflow credentials.

### S-05 — Consistent browser policy and external navigation

**Affected:** `public-dashboard/index.html`, `public-dashboard/play/index.html`, `public-dashboard/dashboard.js`, `public-dashboard/play/app.mjs`.

The game has a restrictive meta CSP; the dashboard lacks an equivalent policy. Maintain same-origin scripts/styles/data, safe text DOM rendering, and strict HTTPS/canonical paper links with no opener/referrer leakage. Apply consistent meta CSP and referrer policy to both pages, keeping only required resource allowances. Test the GitHub project subpath; do not add third-party runtime analytics, fonts or scripts merely for convenience. True anti-framing policies such as CSP frame-ancestors require response headers; do not claim a meta tag supplies that protection. If headers are needed later, seek owner approval for a compatible hosting/proxy change.

**Acceptance:** [ ] Both pages function under tested CSP without inline/eval allowances or cross-origin data calls. [ ] Synthetic hostile text remains inert. [ ] Invalid/external non-allowlisted paper URLs cannot become active links. [ ] Open-paper navigation is explicitly initiated and does not expose gameplay data in referrers. [ ] CSP/security-policy limitations are documented.

## 5. Medium severity — game engine and data performance

The audited release site was approximately 83 KiB uncompressed; after PR #3 the unchanged site copy is 90,349 bytes (approximately 88 KiB). The immutable snapshots still total 32,732 bytes. A synthetic Node.js benchmark at 10,000 papers and 91,989 edges measured graph setup at 93.43 ms, median hub lookup plus filtering at 7.10 ms, and current move validation at 6.22 ms. A direct adjacency membership check was under 0.001 ms median. These are measurements from one local engine environment, not production mobile rendering metrics or service-level guarantees.

### P-01 — Direct adjacency validation and memoized neighbor ordering

**Affected:** `public-dashboard/play/core.mjs` (`linked`, `move`, `shortest`), engine tests.

Use the existing outgoing/incoming sets to determine legal moves directly, respecting references-only versus both-directions rules. Cache derived sorted neighbor lists lazily for the immutable graph/version and direction, invalidate by model replacement, and avoid constructing lists only to check membership. Preserve deterministic title/ID ordering and relation labels. Keep shortest-path correctness and graph limits.

**Acceptance:** [ ] Every existing challenge retains its shortest path. [ ] References-only rejects inverse traversal; two-way permits verified inverse edges. [ ] Illegal moves and expired timers remain rejected. [ ] Add sparse and high-degree synthetic benchmarks comparing before/after without requiring fragile absolute timing thresholds in CI.

### P-02 — Search and link rendering

**Affected:** `public-dashboard/play/app.mjs` (`renderLinks`, input and Show more handlers), `core.mjs`.

PR #3 introduced a centralized filterLinks helper and tests for partial/full-title matching; preserve and build on that helper. Precompute normalized title/author/year search strings per paper, reuse sorted neighbors, debounce user input minimally (do not impede time-sensitive racing), append bounded pages of new results rather than rebuilding all previously visible buttons, delegate click events where safe. Cancel stale filter work on a hop/version/view change. Preserve keyboard access, tutorial gating, deterministic ordering, search counts and target styling.

**Acceptance:** [ ] Filtering is correct for title, author and year; clearing a search restores the list. [ ] Show more adds results without duplicates or losing keyboard focus. [ ] High-degree nodes remain responsive on representative mobile/desktop tests; capture p50/p95 input-to-render latency and DOM count. [ ] No race timer or tutorial regressions.

### P-03 — Dataset loading and main-thread pressure

**Affected:** Manifest/version loading, `graphModel`, dataset documentation.

Keep immutable, content-addressed snapshots and SHA-256 checks. Currently the client downloads the full snapshot, buffers it, hashes, parses and indexes it on the main thread. Retain the 10 MiB/file and 50 MiB total retention caps; aim for substantially smaller active snapshots and profile before increasing limits. Enforce bounded downloads (including oversize responses) and validated manifest/schema bounds before excessive allocation. Abort superseded requests, preserve checksum verification, and show retryable loading/error states. Consider partitioning by corpus/smaller connected snapshots or a worker for parsing/indexing only if benchmarks justify the added complexity; do not adopt a large frontend framework.

**Acceptance:** [ ] No new server dependency. [ ] Corrupt/oversized/missing snapshots fail closed; stale fetches never replace newer selections. [ ] Published shared links still resolve archived versions while retained. [ ] Test throttled network and CPU, near-limit synthetic datasets and memory/long tasks; report measured size and latency before/after.

### P-04 — Offline SQLite export efficiency and consistency

**Affected:** `tools/lite/dataset.py` (`from_db`), `tools/lite/tests/test_dataset.py`, private VPS export docs.

Profile representative private database copies using EXPLAIN QUERY PLAN; indexes for both edge traversal directions and paper source/ID may be important, but do not modify private schema without owner approval. Replace repeated per-paper metadata and optional abstract reads with bounded parameterized batches where beneficial, and avoid repeated neighbor queries via bounded caching or bulk traversal when appropriate. Keep corpus separation, deterministic order, connected graph/edge limits and rights-reviewed excerpt opt-in. Maintain read-only transaction semantics and avoid exporting private fields.

**Acceptance:** [ ] The exporter remains read-only against a backup and can run without network credentials. [ ] Schema compatibility and privacy/graph tests pass. [ ] Compare query count, wall time and peak memory using synthetic or privately authorized sample data; do not upload private benchmark details or sources. [ ] Identical input/options produce deterministic valid output where applicable.

## 6. Medium severity — gameplay UX and accessibility

### U-01 — Unreachable target after directed detours

**Affected:** `core.mjs`, `app.mjs`, `play/index.html`, engine/browser tests.

Graph analysis found possible irreversible detours in 24 of 24 real reference-only challenges and 22 of 27 fictional reference-only challenges. This is an intentional consequence of directed traversal, not necessarily a rules defect. Players can, however, unknowingly continue when completion is impossible.

Precompute or lazily cache target reachability using reverse traversal per selected direction. When a hop enters a state with no legal path to the target, explain that the race cannot be completed by further legal hops and offer a retry/restart or quit option. Do not reveal the optimal next edge or automatically grant backtracking in competitive mode; keep shortest-path difficulty intact. Casual backtracking, if desired, should be separately approved and clearly marked as a different ruleset.

**Acceptance:** [ ] All directed challenges remain solvable from configured starts. [ ] Reaching an irreversible detour produces a clear, non-spoiling status and accessible restart. [ ] Valid paths continue normally; two-way graphs are not falsely flagged. [ ] Restart resets time and moves and preserves challenge/duration; abandoned runs never count as completed.

### U-02 — Mobile race information and layout

**Affected:** `play/index.html`, `play/style.css`, `app.mjs`.

On narrow layouts, users may scroll away from the clock, destination and hop count while choosing among citations. Prototype a compact sticky race header or equivalent accessible layout, retaining the target identity and timer without obscuring controls. Keep the Lite styling consistent; wrap long paper titles, respect viewport safe area, ensure adequate touch targets and avoid horizontal overflow.

**Acceptance:** [ ] Visual verification on narrow mobile, landscape and desktop for setup, racing, tutorial and results. [ ] Timer and target are accessible while scrolling long citation lists. [ ] Sticky content does not cover focused inputs, controls or instructions. [ ] No overflow at common narrow widths or browser zoom; test touch and keyboard.

### U-03 — Touch-aware focus during citation navigation

**Affected:** `app.mjs` (`startRace`, `follow`, `renderLinks`).

The game still focuses its filter after normal hops following PR #3. The tutorial now intentionally manages focus for guided steps; preserve those specific cues. On touch browsers this may reopen the virtual keyboard and obscure the list; this behavior requires device-level confirmation. Keep intentional search and accessible keyboard flow, but do not force focus onto text fields after touch interaction. Choose a stable next focus target for keyboard users, such as the current-paper heading or citation list controls, without unexpectedly scrolling.

**Acceptance:** [ ] Touch navigation does not repeatedly trigger the keyboard. [ ] Keyboard and assistive-technology navigation remains predictable. [ ] Intentional filter focus in guided instructions still works. [ ] Focus stays within the visible current view after moves.

### U-04 — Restore pre-tutorial configuration and preserve the fixed guided steps

**Affected:** `app.mjs` (practice/tutorial state), `play/index.html`, `style.css`, browser tests.

**Progress since original audit:** PR #3 implements Exit walkthrough and Escape, actionable highlighted cards, partial/full-title filter matching, step pop-up, dimmed backdrop, Santa-hat marker, direct clicks and keyboard traversal. The updated browser tests check highlighted-control hit targets, invalid/corrected search, full direct-click mobile route, exit and result review. Do not duplicate these changes. The remaining gap is that practiceStart selects the fictional demo and 900-second duration, while returnHome clears the walkthrough without restoring the previous dataset, selected challenge and duration. Save prior configuration on entering practice, restore it on exit (including mid-race) with race-safe asynchronous loading and appropriate focus, and verify state cleanup on failures or cancellation. Preserve all intentionally public fictional labeling, no score recording, existing overlay design, and the requirement that the intended step remains interactive by pointer and keyboard.

**Acceptance:** [ ] Enter/cancel from setup restores original configuration. [ ] Cancel mid-practice clears pending feedback/timers without creating a score. [ ] The intended filter and citation controls can be activated in the expected guided sequence, including the first Demo Bee Navigation filter-and-hop. [ ] Full practice route completes and results can be reviewed. [ ] Touch/keyboard work, non-target controls remain appropriately gated, and a user can restart practice.

### U-05 — Screen transition focus and assistive feedback

**Affected:** `play/index.html`, `app.mjs` (`display`, `finish`), CSS and accessibility tests.

Preserve PR #3's guided focus traversal, Escape exit and target descriptions. Move focus to the appropriate visible heading/control when transitioning between setup, race and result views, announce meaningful events (race started/completed/expired/dead end and tutorial step changes) with non-disruptive live regions, and ensure the countdown is understandable without continuous announcements. Make manual-copy fallback, errors and cancellation accessible; avoid relying on color alone for warnings/highlights. Maintain visible focus indicators and reduced-motion behavior.

**Acceptance:** [ ] Complete setup, race, results, sharing and tutorial with keyboard only. [ ] A screen-reader check confirms heading/focus changes and important status messages. [ ] Timer urgency does not produce an announcement flood. [ ] Automated accessibility checks and manual focus/contrast review pass; verify at narrow viewport and zoom.

## 7. Low severity — privacy, efficiency and usability

### S-06 — Browser-local score privacy

**Affected:** `core.mjs` (`SCORE_KEY`, score IO), `app.mjs`, privacy documentation.

Scores contain dates, target and challenge information, duration, hops and elapsed time. They are browser-local, but localStorage is origin-scoped and persists; a different project on the same GitHub Pages origin may access it. This is not a current backend leak. Offer opt-out/clear controls, document data storage and retention, use a project-specific storage key (namespacing prevents accidental collisions, not malicious same-origin access), store only necessary fields and set a bounded retention policy approved by the owner. Never include a player identity or account token. If strong isolation is ever required, evaluate a separate origin with owner approval.

**Acceptance:** [ ] Opt-out races still function, storage failures are handled, clearing removes recent/best records, namespaced migration preserves permitted scores without unnecessary data, and no score is sent over the network. [ ] Privacy notice accurately describes local persistence and limitations.

### P-05 — Countdown/timer efficiency

Use the monotonic deadline for race correctness; update clock text/urgency only when displayed values change, stop unnecessary work outside a race, and check actual deadline on return from background tabs. Test time boundaries and delayed rendering with fake timers; no extra per-tick network or layout work.

**Acceptance:** [ ] No drift or extra allowed time after tab suspension; text updates only when needed; timer cancels/reset appropriately on restart and exit.

### P-06 — Move-history overhead

Currently every move copies the complete array. Use a bounded efficient representation or controlled append strategy while preserving engine correctness and preventing callers from mutating prior state unexpectedly. Avoid sacrificing immutable reasoning/tests for optimization without data. Benchmark long runs and preserve chronological transitions, hops, timings and reading-list order.

**Acceptance:** [ ] Engine tests compare report correctness, backtracking and timeouts for short and long synthetic races. [ ] No quadratic growth in normal move processing as move count increases.

### P-07 — Bounded result rendering

Render initial pages of lengthy timeline/reading-list entries, allow Show more or a browsable export, preserve all recorded valid transitions and first-seen paper order; explain if the live route only displays its most recent hops. Accessible tables must retain headers and navigation.

**Acceptance:** [ ] Short results unchanged; large synthetic races remain responsive and all result data remains reachable; no data loss due to pagination.

### U-06 — Separate personal best from recent finishes

Persist the best result per dataset version, challenge and duration independently from the recent-finish list; use existing fastest-time/then-hop ordering and a bounded retention strategy coordinated with S-06. Do not treat locally measured results as verified competitive rankings. Keep archival version keys distinct.

**Acceptance:** [ ] A best result is not lost solely because 50 newer finishes have been recorded; ties and scope work as documented; Clear and opt-out cover all related storage.

### U-07 — Cross-browser and regression test coverage

PR #3 added full-title query, wrong-query recovery, overlay hit-target checks, narrow-screen direct clicks, review and exit tests. Preserve these regressions, and extend the current Playwright and unit tests into a balanced suite: Chromium, Firefox/WebKit where supported, narrow race/results views, keyboard-only, reduced motion, disabled storage, clipboard denial/manual fallback, failed or delayed network, corrupted/oversized manifests, malformed/archived shared links, directed dead ends, timer suspension, tutorial state and synthetic high-degree/large graphs. Run fast deterministic tests for each PR; use a separately controlled scheduled browser matrix when broad cross-browser execution is expensive. Do not make external live research services a CI dependency.

**Acceptance:** [ ] Defects reproduce in a failing regression test before each fix where feasible, then pass. [ ] CI artifacts/logs do not include private data. [ ] Browser and network fixtures are deterministic. [ ] Record unsupported environments honestly rather than mark skipped tests as passed.

### M-01 — Readability and maintainability

Introduce consistent formatting/linting (for example, Prettier/ESLint for JavaScript/CSS and Ruff for Python), readable source formatting and targeted module boundaries. Pin development-only tooling; do not increase the deployed runtime bundle or disrupt static Pages. Avoid mixing mechanical global formatting with functional patches so reviews remain small and clear.

**Acceptance:** [ ] Formatting/lint checks run predictably, docs explain commands, and generated immutable datasets remain byte-identical unless intentionally versioned; unit and smoke tests pass. [ ] Code changes remain reviewable and do not weaken privacy or validation.

## 8. Implementation, review and deployment plan

1. **Owner review:** Approve this proposed scope, priority and privacy thresholds. Confirm current rulesets, security features and review requirements in settings; no change to permissions, workflow protection or retention policy is authorized by merging this documentation alone.
2. **High-severity PRs:** Implement S-01 and S-02 in small isolated changes, with negative privacy fixtures and a verified required-check configuration. Keep real dashboard output empty; do not schedule ingestion.
3. **Medium security PRs:** Complete S-03 through S-05; test both dashboards under the policy and verify secrets scan coverage. Owner reviews workflow and repository settings.
4. **Medium performance/gameplay PRs:** P-01–P-04, U-01–U-05, in listed order unless related changes should be grouped for a coherent regression test. Measure first, avoid speculative rewrites, coordinate parallel tutorial work.
5. **Low-severity polish:** S-06, P-05–P-07, U-06–U-07, M-01. Integrate regression testing throughout rather than deferring all testing to the final phase.
6. **Production gate:** Before each merge, retrieve current main and inspect concurrent PRs, run tests at the exact candidate revision, review public asset/dataset diff, require successful checks and any required approval, then merge through a dedicated branch/PR. Do not use blanket auto-merge for security or architecture changes. Verify Actions deployment and the actual project URL before declaring a release live.
7. **Rollback:** Revert the affected change with a reviewed commit; for data, restore a known-good manifest and corresponding immutable files. Never edit existing snapshot bytes in place. If private information or credentials are actually exposed, stop publication, revoke/rotate affected credentials immediately, investigate history/artifacts/mirrors and plan safe cleanup. Do not assume a revert removes public history.

### Baseline / future QA commands

From the repository root:

```sh
python3 tools/lite/validate_pages.py
node --test tools/lite/tests/core.test.mjs
python3 -m unittest discover -s tools/lite/tests -p 'test_*.py'
node --check public-dashboard/play/app.mjs
node --check public-dashboard/dashboard.js
```

Install Playwright + Chromium in an isolated local test environment, then run `python3 tools/lite/tests/browser_smoke.py`. Existing CI runs the Chromium smoke test before deployment. For manual UI work serve `public-dashboard` locally over localhost and verify the game under a nested project path; test the actual deployed URL after successful release. Do not run network ingestion or use private databases in public CI.

**Definition of done for each change:** implementation remains within approved scope, regression test(s) demonstrate acceptance, public privacy/secret and graph checks pass, applicable browser/QA tests pass or a blocker is explicitly recorded, docs/changelog are updated, and the PR records exact revision, test evidence, review decision and deployment status. No actual user/private data is needed in public tests.

## 9. External guidance

- [GitHub: Available rules for rulesets](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets)
- [GitHub: Enable push protection](https://docs.github.com/en/code-security/how-tos/secure-your-secrets/prevent-future-leaks/enable-push-protection)
- [GitHub: Secure use of Actions](https://docs.github.com/en/actions/reference/security/secure-use)
- [GitHub: Workflow dependency lockfiles](https://docs.github.com/en/actions/concepts/security/workflow-dependency-lockfiles)
- [GitHub: Email addresses and commit email privacy](https://docs.github.com/en/account-and-profile/concepts/email-addresses)
- [MDN: localStorage](https://developer.mozilla.org/en-US/docs/Web/API/Window/localStorage)
- [MDN: CSP frame-ancestors and header requirement](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/frame-ancestors)

This proposal is a prioritized implementation backlog rather than a security certification. Recheck all observations before implementation if main moves; retain the static Lite architecture and intentionally public academic metadata.
