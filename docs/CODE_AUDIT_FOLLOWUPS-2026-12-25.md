# Code audit follow-up plan — 2026-12-25

Status: original proposal retained below; see implementation status at the end. Companion to the December code audit (#32) and the career, achievement and ghost feature reviews (#31, #33, #34). Priorities are descending; a verification item is not evidence of an actual vulnerability. Preserve static GitHub Pages, no backend or new network transmission of user data, and existing pinned challenge / Race Cost compatibility.

## P1 — Repository and publication security verification (owner action)
- Verify branch protection/rulesets require the exact proposed-merge `validate` workflow, limit bypasses, and require review for higher-risk data, CI and deployment changes. No accessible rulesets were returned during this audit; classic branch settings could not be verified. Do not equate inaccessible settings with missing protection.
- Confirm GitHub secret scanning/push protection where available. The tracked checkout scanner passed; run a restricted historical scan, triage privately, and revoke/rotate any confirmed secrets. Do not paste credentials, private paths, or raw scan results into public issues.
- Preserve the strict tracked/public asset allowlists and empty public aggregate publication gate. Enable real dashboard data only after reviewing the separate private exporter, consent and field allowlisting. Do not commit the underlying private dataset.
- Meta CSP is useful but cannot deliver all response-header protections (notably frame-ancestors). Review hosting/embedding threat model before changing hosting or adding a proxy; do not make a breaking infrastructure migration casually.

Acceptance: owner documents effective controls, exact required checks, and remediation process; all existing validation jobs remain mandatory. No change to public datasets or deployment secrets.

## P2 — Local data lifecycle and atomic multi-tab writes
- Current local bibliography conflict detection is best effort; career, milestones, score and ghost records use localStorage read/modify/write. Concurrent saves may lose updates or resurrect reset data. Add transactional persistence, e.g. IndexedDB with explicit versioning or Web Locks with a tested unsupported-browser fallback. Use transactions rather than timestamps to resolve concurrent writes and resets.
- Preserve local-only storage and independent clear actions; provide a single privacy/settings view listing categories, approximate sizes, retention caps, and deliberate export/deletion. Clearly explain that ghost timestamps are automatically saved and only comparison is opt-in. Provide a stop-saving toggle; define what happens to private-collection ghost/score keys when a collection is removed. Never send local records to an external service.
- Preserve version-scoped records and migration; consider strict invalid-record/capacity tests for XP, achievements and ghosts, including storage failures and revoked data in another tab.

Acceptance: deterministic two-tab tests prove simultaneous completions do not lose updates; reset cannot resurrect data; migration retains valid old records and rejects malformed records; storage failure leaves play functional.

## P2 — Large graphs and mobile performance
- Profile production arXiv/computer graphs plus synthetic graphs up to the supported size limits on desktop and a throttled mobile CPU. Distinguish initial indexing, cache-warm route lookup, timing ticks, long report rendering and graph layout.
- Window/paginate long transition timelines and reading dossiers; defer collapsed split tables and graph layout until opened. Preserve the full logical route, hop ordinals, backtracks, and accessible chronological export. Cap graph viewport rendering based on measured budget, not by removing recorded transitions.
- Record baseline and after-change cold/warm timing, memory and DOM count. Consider a worker only if measured work cannot be scheduled smoothly on the main thread.

Acceptance: no missing transitions, UI remains responsive for long histories, timers use monotonic elapsed time (not callback counts), and benchmark commands/fixtures are reproducible.

## P2 — Mobile, keyboard and accessibility
- Test challenge selection, local catalogue editing, rank/achievement panels, ghost opt-in and full win/timeout report at 320px, 360px, 390px, landscape, zoom and keyboard-only navigation. Retain the walnut and light reading-room palettes; check actual text/controls contrast and visible focus.
- Ensure graph and transition sequence have a keyboard-accessible textual equivalent; verify labels, focus on navigation, no overlapping targets, scroll restoration, and reduced-motion behavior. Add explicit mobile-regression checks for the new features.
- Improve lending-log scope selection directly on that screen, label Race Cost versions and ghost timing vs route efficiency, and explain fictional XP and browser-local unverifiable scores. Make navigation clear without introducing more configuration overload.

Acceptance: responsive browser smoke plus manual screen-reader/keyboard checklist; no horizontal page overflow except intentionally scrollable graph/table; settings remain separated from challenge preview.

## P3 — Navigation and game semantics
- Idle navigation currently uses a named hash and replaceState. Evaluate real browser history for idle screens with guarded popstate; never reset an active timer, erase moves or bypass a quit confirmation.
- Keep XP, achievements and ghosts cosmetic and independent of Race Cost. Test speed badge with detours, assistance flags, backtracking and UTC midnight boundary. Decide whether the daily badge should require explicit daily selection or simply matching the daily challenge, and document the choice. Add discipline badges only after audited subject tags exist.
- Consider a small research dossier summary for longer races; no new competitive scoring formula or cross-device leaderboard without a separate design and privacy review.

Acceptance: route and score regression tests plus documented game rules; no new private inputs or telemetry.

## P3 — Reproducible validation
- Review dependency and CI supply-chain pinning; prefer reviewed explicit dependency versions and deterministic install where compatible with currently pinned actions and Gitleaks. Establish a repeatable performance test with representative fixtures and avoid timing-based CI flakes.
- Keep README, Lite documentation, CHANGELOG, dataset rules and test instructions consistent with each accepted feature.

Suggested order: owner controls verification; local data lifecycle and transactional storage; performance measurements; mobile/a11y improvements; navigation/game semantics and CI reproducibility. Split into small independently tested PRs, and re-check concurrent main changes before each merge. Do not implement speculative infrastructure or scoring changes solely because they appear in this proposal.


## Implementation status — 2026-12-25

The proposed runtime and documentation phases were implemented separately, reconciled with merged anti-cheat PRs #38, #41, #42 and #45, tested on their exact proposed merge revisions, and merged into main. The production Pages workflow [51758185708](https://github.com/naakt/citation-links/actions/runs/51758185708) passed validation and deployment for commit `980d707cf31007a72da27725b4f72eb4ca7de4883e81faab2dc45dd3632e086e`.

| Priority | Feature | Implementation |
|---|---|---|
| P1 | Repository owner security verification checklist | [#37](https://github.com/naakt/citation-links/pull/37) — documentation merged, owner settings/historical scan remain unverified |
| Requested scoring correction | Higher reward for faster finishes, versioned historical evidence | [#39](https://github.com/naakt/citation-links/pull/39) — merged |
| P2 | Serialized local saves, reset epochs, privacy and private collection deletion | [#40](https://github.com/naakt/citation-links/pull/40) — merged |
| P2 | Pagination, deferred splits, benchmark and full dossier export | [#43](https://github.com/naakt/citation-links/pull/43) — merged |
| P2 | Keyboard graph alternative, focus, contrast and mobile reflow | [#44](https://github.com/naakt/citation-links/pull/44) — merged |
| P3 | Guarded history and milestone boundary tests | [#46](https://github.com/naakt/citation-links/pull/46) — merged |
| P3 | Pinned validation environment and descriptive measurements | [#47](https://github.com/naakt/citation-links/pull/47) — merged |
| Supplemental QA | Memory/DOM measurements and privacy fallback/browser regression | [#49](https://github.com/naakt/citation-links/pull/49) — merged QA-only follow-up |

Remaining sign-off: the owner must verify GitHub branch/ruleset and secret-scanning settings and perform the private historical scan ([checklist](SECURITY_OWNER_CHECKLIST.md)); browser emulation is not hardware or screen-reader certification, so manually verify real devices and assistive technology. Discipline achievements await verified subject tags. No speculative backend, new public data or telemetry was enabled. Race Cost v5 was an explicit user-requested change; v4 evidence keeps its original hash and historical formula.

### Citation exploration integration

The later [citation exploration PR #48](https://github.com/naakt/citation-links/pull/48) incorporates the audit requirements: read-only public data verification, no changes to local race state, bounded graph pages, responsive fit/zoom controls, keyboard list and interaction, mobile/200% text checks, and the same strict Pages validation. See [exploration documentation](EXPLORATION.md).
