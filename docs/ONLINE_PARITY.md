# Lite and online game parity

The comparison starts at main `9f0f060`, after the online game gained dedicated mode pages. It covers the static Lite client, the online screens and browser projections, the race and exploration APIs, ranked storage and retention, shared renderers, the VPS image file lists and browser tests. The table distinguishes features a player can use in the online game from features reached through the same site's Lite client.

## Friction on the way to a race

Count from the online lobby with a fresh, idle browser unless the row names a different starting page. Opening a URL, choosing a recipient in the operating system and waiting for another player are outside these counts.

| Task | Earlier flow | Flow with these changes |
| --- | --- | --- |
| Start ranked solo | Solo Race → Quick Play | Same two clicks. A bookmark to Solo Race puts Quick Play one click away. The dedicated page also offers the daily race. |
| Start after the online guide or explorer | Return to the online lobby → Solo Race → Quick Play | Select Start a five-minute solo race on the page you are reading. The timer starts on that explicit action. |
| Host a room | Multiplayer Room → Create private room → manually select and send code | Two clicks to create, then Share invitation. Use the device share sheet, copy the link, or select the invitation address when clipboard access is unavailable. |
| Accept a friend's invitation | Find Multiplayer Room, enter the 16-character code and submit | Open the invitation and select Join. A guest can see what they are joining before membership changes. The host can start as soon as the second player joins. |
| Repeat someone's custom race | Recreate their challenge and rules | Open the pinned link and select Start custom race. Opening a link gives the recipient time to read the objective before the clock runs. |
| Browse citations | Open hubs, then request them. Open the paper picker, then search to see initial choices. | Each view loads an initial page. Open a bookmarked paper directly with its incoming and outgoing links. |
| Learn the moves | Try a single illustrative hop online, or navigate to Lite help for full practice | The online guide links directly to the four-hop fictional exercise. Practice starts with the same Play control and guided sequence as Lite. |

The default online lobby retains its three named modes. Leaving the host in charge of launch gives friends time to arrive. Keeping one confirmation on invite acceptance also protects players who already have a game or queue entry. The measured actions describe page behavior. They do not measure how quickly new players learn the rules or whether they enjoy a particular citation view.

## Feature review

| Player activity | Online behavior and review result |
| --- | --- |
| Find a game or friends | Solo, private rooms, anonymous pairing, same-browser resume, a shared deadline and standings already existed. Link invitations cover the missing handoff between friends. [PR 134](https://github.com/naakt/citation-links/pull/134) |
| Configure a race | Daily and shuffled challenges, time limits, view selection, link assistance, prediction and modifiers already existed. Edition-pinned sharing restores repeatable setup. The hop cap applies to shuffle, while manual selection still offers longer challenges. [PR 136](https://github.com/naakt/citation-links/pull/136) |
| Choose a citation | Classic List, Fog Atlas, Subway Transit, Retro TUI Dungeon, Knowledge Graph and Branching Tree use shared citation renderers. Fog limits the revealed graph, Tree previews a paper before a confirmed hop, and Dungeon supports keyboard navigation and paging. The online projection supplies the legal frontier. Current-paper details, a clear-filter action and a mobile shortcut improve navigation. [PR 135](https://github.com/naakt/citation-links/pull/135) |
| Understand the result | The score alone left players with little to inspect. A dedicated dossier for the latest completed or ended race adds a score breakdown when scored, hop timings, a zoomable route, an edition-scoped reading list and a JSON download. Opening a mode again still presents clean setup. [PR 135](https://github.com/naakt/citation-links/pull/135) |
| Measure improvement | Recent scores, a server leaderboard, XP and achievements already existed. Private retained records show finishes, best score and fastest and slowest ranked times by challenge. Custom play can compare hop pace with the player's own eligible previous finish. [PR 137](https://github.com/naakt/citation-links/pull/137) |
| Explore the graph | Hub, paper and between-papers views already supported directional edges, equivalent lists, paging and zoom. This change loads the initial selection automatically and gives inspected papers a link pinned to their edition. The online explorer uses the bounded active race edition. |
| Practice and manage a personal library | Online help retains its short example and now opens the full guided practice. Account settings link to the browser's bibliography, local export and deletion, and Lite ghost controls. These actions use the existing browser profile on the same origin. |
| Appearance and accessibility | Lite and online share palette, system/light/dark preferences, automatic/mobile/desktop layout, and keyboard-operable controls. Browser checks exercised all six citation views and phone-width and desktop layouts in Chromium, Firefox and WebKit. Physical-device and screen-reader testing remains outstanding. |

## Boundaries players will encounter

- Lite lets players switch between published snapshots and play with a local bibliography. Online races and exploration use the operator's active edition so opponents see the same graph. A rotated edition can make old challenge or paper links unavailable.
- The online server owns the clock, legal moves and rankings. Private custom scores stay outside the ranked leaderboard. Opponents receive standings and never receive another player's route or ghost. Ranked setup does not offer a personal pace overlay.
- The dossier covers the latest available route. Personal records summarize retained ranked finishes, so an expired record can disappear. Lite's saved reports, cursor recordings, longer-lived local records and personal papers remain tied to the browser that saved them. A link to those controls does not transfer their contents to a different device.
- The dedicated online race screen keeps the destination and current choices in view. Historical graphs and result review open separately after the race. Lite still offers its in-race history and practice tools. The server explorer is unavailable during an active race or waiting room.
- The online browser smoke exercises the invitation URL in two browser profiles and checks the native-share payload, clipboard payload and manual selection using browser API test doubles. Device-specific share sheets, delivery through an actual messaging app and real-world time-to-first-hop still require device or user observation.
