# Repository style guide

Research Race has two editions. A player should recognize the same citation, destination and game rule in either one. Start by identifying who owns the behavior and what the player is trying to do.

## Choose the owner

| If the change concerns | Edit here |
| --- | --- |
| Rules, graph operations, common citation views, theme tokens or public datasets used by both editions | `shared/play/` |
| Local saves, the Lite menu, guided practice or static browser entry points | `lite/` |
| Identity, authoritative race state, rooms, SQLite or Online screens | `online/` |
| Static assembly and validation, offline catalogue preparation, or VPS routing and release | `tools/lite/`, `tools/catalog/` or `deploy/vps/`, respectively |

Edit the source and preview the assembled site. Keep shared rules callable without a DOM, server or storage adapter. Share presentation code when both editions use the same interaction. Keep persistence and authority with the edition that owns them. Preserve public URLs, invitation fragments, versioned dataset IDs and existing saves when moving code. [Directory map and preview commands](../README.md#where-to-make-a-change)

## Write code for the next change

- Follow the surrounding ES module, Python or shell conventions. Name functions after actions and use the domain’s nouns, such as paper, citation, hop, race and room. Match the names of existing API fields at the wire boundary.
- Prefer readable steps for branching, database writes and DOM updates. Format the code you touch. When splitting a file, move one responsibility and its focused tests together. Keep the existing entry point until its callers have moved.
- Keep deterministic rule calculations separate from DOM, HTTP and SQLite work. Inject the clock where deadlines or expiry need testing. Preserve server validation of player, race ID, sequence and legal move. Keep multi-row state changes atomic.
- Use the narrowest existing read that answers the screen’s question. A menu needs the resume destination. A player taking a turn needs legal choices. Keep payloads, query results, caches and polling bounded. Materialize only the playable edition on the VPS and build the full catalogue off-host. [Online architecture](../online/README.md) · [Catalogue design](CATALOG_SQLITE.md)

## Design for the first visit

- Give the screen one clear primary action. Use verbs and outcomes that make sense before a player knows the rules. “Start a five-minute race” explains more than “Quick Play · ranked.” Place ranking or timing details beside the action when they matter.
- Keep the main menu at `/play/`. The Research Race Online banner returns there. Online Play opens `/online/`, with three links to dedicated pages for Solo Race, Multiplayer Room and Custom Races. Keep its introduction to four sentences or fewer and link to How to Play Online. Label a handoff to Lite explicitly. [Edition navigation](ONLINE_LITE_HANDOFFS.md)
- In an active race, bring the destination, current paper and next citation into reach. Keep the long route history and graph in review or exploration. Make practice optional. After an error, explain what happened and give the player one specific recovery action. Preserve valid input, the original deadline and the active race when retrying.
- Use native links for navigation, buttons for actions and labels for inputs. Preserve keyboard focus when a room refreshes. Announce a changed status once. Use visible text as well as color for success, warnings and selection.
- Reuse the shared Reading Room and After Hours theme tokens. Keep the walkthrough’s green shade and readable highlighted control in both themes. Check narrow screens with long paper titles, 44 px touch targets, text zoom, visible focus and reduced motion. [Shared game styles](../shared/play/style.css) · [Mobile requirements](MOBILE_REQUIREMENTS.md)

## Review a change

1. Describe the affected player action or server operation and how to reproduce it. Use relative links in repository docs. When a route or public behavior changes, update the matching guide and changelog.
2. Run the relevant checks in [AGENTS.md](../AGENTS.md#validation). For a UI change, exercise the normal entry point with a fresh browser and a returning player. Check keyboard navigation, a narrow viewport and error recovery for the interaction you changed.
3. For an optimization, compare the same fixture, concurrency and hardware limits before and after. Report the measure that reflects the change, such as requests before the first citation, bytes per room poll, p95 response time or peak process memory. Use disposable fixtures for load. Keep private state and guest identifiers out of reports. [Performance QA](PERFORMANCE_QA.md) · [One-CPU test harness](../deploy/vps/test.sh)
