# Subway Transit · Curved lines and missed stops

**Draft for design review** · Academic Citation Lite and Online

A good subway map answers three questions at a glance. Where did I board? Where am I now? Where can I change trains? In Subway Transit, the papers a player actually visits should form a winding rail line. When the trip runs longer than the challenge’s advertised shortest route, the track should carry on beyond the planned stop and give the player a chance to change lines.

## A four-hop trip

Imagine a trip from **Canal** to **Museum**, with a four-hop minimum. The names below stand in for papers. This example assumes every hop shown is a legal citation.

| Moment | What the rider sees |
| --- | --- |
| Boarding | A filled **Canal** marker, the **Museum** terminus sign and a faint itinerary with four stop intervals. The line leaves Canal on a diagonal and rounds a corner into the next station. Only the current paper’s legal choices have selectable station labels. |
| Hop 4, arriving at Museum | The terminus fills in and the race ends immediately. |
| Hop 4, arriving at Market instead | **Market · You are here.** The rider has used four hops. Museum still has an open terminus marker. The map has not recorded a visit to Museum. |
| Hop 5, arriving at Docks | The travelled line sweeps past the planned terminus into **Docks**. A double-ring station marks the detour. The status reads **“One stop past the plan.”** Among the normal paper choices is a legal link to **Exchange**, drawn on a branch labelled **“Transfer · Citing paper.”** |
| Hops 6 and 7 | Selecting Exchange takes one ordinary hop. Its branch bends back toward the terminus on the diagram. If Museum is a legal choice from Exchange and the rider selects it, the trip ends at Museum in seven hops. |

Keep riding the original line if it has a legal continuation. A transfer is an invitation, and a curve toward the terminus is a visual convention. Only reaching the destination paper ends the race. A player who first reaches Museum on hop 5 also finishes immediately.

## Visual walkthrough

The first four frames follow one fictional trip. The fifth shows what happens if the rider loops back at Exchange. **Canal**, **Docks** and the other short station names are reading aids for this example. In the game, a station takes its name from the paper. A map label can shorten a title to fit, while the paper card and its accessible name retain the full title. The example uses Standard rules with the final-paper hint enabled.

### Boarding · hop 0

![Boarding at Canal. A dotted itinerary leads through three anonymous intermediate markers to Museum. The legal choices are Lock and Quay.](mockups/subway-transit/01-boarding.svg)

The open square identifies Museum from the outset. The three intermediate markers divide the dotted route into four intervals without identifying a solution. The filled dot identifies Canal as the current station. **Lock** is a paper that Canal cites. **Quay** is a paper that cites Canal. Selecting either card records one hop after the game accepts it. The travelled portion then fills in and the cards show the new current paper’s choices.

### Missing the stop · hop 5

![The travelled line bends past the empty Museum terminus to Docks. At Docks the player can transfer to Exchange or stay on the line to Yard.](mockups/subway-transit/02-missed-stop.svg)

On hop 4 the rider was at Market, level with the planned terminus. The line bends outward on hop 5, when the rider reaches Docks. The green stroke through Market and Docks is history. The faint stroke to Museum is the original plan. A double ring at Docks marks the place where the rider can switch lines. The two short dotted branches are **available next hops**. Neither belongs to the rider’s history yet.

The two cards have equal prominence. Selecting **Exchange** follows a paper that cites Docks and turns the burgundy branch solid. Selecting **Yard** follows a reference from Docks, extends the green line and replaces the Exchange choice with Yard’s legal connections. The missed-stop announcement fires once on entering the detour. The next station always offers the choices its paper actually has, even if none will lead back to Museum.

### A transfer and an arrival · 320 px phone

| After selecting Exchange · hop 6 | After selecting Museum · hop 7 |
| --- | --- |
| ![Phone at hop six. The branch from Docks to Exchange is solid. Museum is a selectable citing paper, with its full title wrapped in the card.](mockups/subway-transit/03-transfer-mobile.svg) | ![Phone at hop seven. The branch into Museum is solid and its square contains a checkmark. The result gives seven actual hops, a four-hop shortest route and a Review my route action.](mockups/subway-transit/04-arrival-mobile.svg) |

The phone schematic crops the older journey and keeps the last interchange, current stop and destination in view. **Docks → Exchange** is solid on both screens. **Exchange → Museum** changes from dotted to solid only when the last move succeeds. The destination label on the card follows the existing hint setting. The rider makes that move by tapping the paper title or activating the focused card. The results action opens the existing route review.

### Waiting for the reverse train

![Hop seven at Docks. The rider has stepped off after visiting Docks twice. The solid arrow traces the ride from Exchange. The dotted arrow and boarding card offer a train back to Exchange. Yard is another departure.](mockups/subway-transit/05-opposite-platform.svg)

Suppose the rider reaches Docks on hop 5, reaches Exchange on hop 6, then chooses Docks again on hop 7. As soon as that move is accepted, the rider steps off at Docks and waits on the opposite platform. **“Ready to board at Docks”** names the current paper. **“Back to Exchange · 1 hop”** names the paper they just left. On the map, the solid arrival and dotted return follow the same bend with arrows pointing in opposite directions.

| What the rider does | What happens |
| --- | --- |
| Steps off at Docks | The game shows the platform automatically. The history still ends at **7 · Docks**. Waiting adds zero hops and the race clock follows its usual rules. Both departures are ready immediately. Animation adds no delay. |
| Selects **Back to Exchange · 1 hop** | In this two-way challenge Exchange cites Docks, so one tap selects that existing citing-paper move. Once accepted, the dotted return becomes solid, the rider arrives at **8 · Exchange**, and Exchange’s departures appear. The completed return does not immediately send the rider to the opposite platform again. |
| Selects **Continue to Yard · 1 hop** | One accepted hop takes the rider to **8 · Yard**. The proposed reverse track disappears. The visits to Docks at hops 5 and 7 remain in the journey list. |

**Which train goes back?** Compare paper IDs in the accepted trail, including the origin. A revisit can happen before or after a missed stop. The reverse destination is the paper immediately before the revisit. For a longer loop **A → B → C → A**, the rider steps off at **A** and waits for the train to **C**. Use an ordinary allowed citation when available, or the game’s existing Backtrack action when its confirmed target is that same paper. If neither permits the return, replace the boarding action with **“No reverse service to [paper]”** and show the usual legal departures or dead-end actions. A challenge that forbids revisits cannot enter the platform state through a rejected move.

**When does the wait end?** Keep the platform visible until the game accepts a departure or the race ends. An accepted move to the named previous paper resolves the return regardless of which view or control submitted it. Draw the new arrival once and resume normal departures there. For another destination, evaluate the new arrival normally. Reconstruct the platform from accepted moves on reload or view change, without replaying the announcement. If the race ends, show its result immediately.

At 320 px, keep the current station and running clock in view. Give the return and onward cards the same weight, size and placement in the usual legal order. Keep the player’s search and page selection. The boarding card occupies the existing paper choice’s place and exposes the full paper title, relationship or Backtrack action, and a visible keyboard focus. Announce **“Hop 7. Back at Docks. Reverse train to Exchange.”** once when the platform opens. Reduced motion uses the same labelled arrows in a single frame.

### How to read the lines

| Mark | Meaning |
| --- | --- |
| Neutral dotted track, hollow interval markers | Published trip length. Only the endpoints have names on the initial plan. |
| Solid track, numbered stops | Accepted travel in order. A genuine return or revisit gets another hop entry even when two visits share a station label. |
| Colored dotted branch, paper card | A legal choice at the current station. The letter and text identify the citation relationship. References use **R**, citing papers **C**, and mutual citations **M**. |
| Double ring around the current stop | A transfer is available here. The station is one stop even when several lines meet. |
| Paired tracks with opposing arrows | The solid arrow shows the accepted arrival. The dotted arrow points back to the paper just left while a reverse service is available. |
| Open square, then checked square | The named destination, followed by confirmed arrival. An overshoot leaves the square open. |

## Draw the plan once, reveal the journey as it happens

- **Lay out the itinerary at race setup.** Anchor the origin and destination to opposite ends of a compact schematic. Use the published minimum as the number of planned intervals. Reserve space for bends, an interchange and an overshoot beyond the terminus. Intermediate planned stops stay anonymous. The actual history gains a named station only after an accepted move. Legal next papers can appear as choices before the rider visits them.
- **Give each challenge a recognizable shape.** Derive a repeatable layout seed from the public edition and challenge identifier, or from the visible route identity when the challenge identifier is unavailable. Use it to choose bend direction, corner radius and branch side from a small set of hand-designed combinations. Derive a detour’s shape from that seed and the travelled hop. Reloading, switching views, searching and paging should never reroll a station. A different sequence of moves can form a different trip. Never use remaining graph distance, a solution path or the identity of a hidden goal to pick a bend, branch order or accessible label.
- **Use curves to explain movement.** Give the main line straight approaches to station markers, rounded turns between stations and a sweeping fork at a transfer. Keep labels horizontal. A crossing without an interchange has a gap in one track. A double ring always marks the station where the rider can change lines. Use original line names and schematics inspired by urban transit wayfinding.
- **Keep the three citation relationships readable.** References, citing papers and mutual citations retain their names and directional meaning. At a detour, use a legal choice from a different relationship group as a transfer when one exists. If all choices share one relationship, show them as a continuation. A transfer label never claims to identify the shortest way home.
- **Give the rider one action per hop.** The existing paper card and its station are one control. Its label includes the paper title and citation relationship. Tapping the card or pressing Enter commits the same move. The line changes after the game accepts it.

### Layout and interaction details

1. **Keep the rider’s bearings.** Choose the base bends once for the challenge. Derive each displayed visit’s anchor from its hop index and the layout seed so the recent segment can be drawn again after a reload. On a smaller display the viewport may show fewer past stops, but the order of bends and the station that owns each interchange stay stable. Search and paging change the visible choices without rewriting the travelled line.
2. **Handle several ways onward.** Use the relationship of the incoming accepted edge to distinguish a continuation from a transfer. At the origin, offer ordinary departures. When the incoming edge was mutual or its relationship is unavailable on reconnect, show plainly labelled choices and omit a speculative transfer label. If three or more lines compete for space, group card choices by relationship and draw one branch per visible group. Keep the existing six-choice page size.
3. **Make the threshold legible.** The shortest route belongs to the challenge; a player’s optional hop prediction is a separate value. Hitting the minimum away from the destination leaves the trip active. Going one hop beyond it without arriving changes the schematic once. A second extra hop extends the detour without replaying the missed-stop announcement. An allowed return to a previous paper counts as another accepted hop.
4. **Preserve focus and timing.** While an Online move is awaiting confirmation, keep the current station and track in place. On acceptance, update the current paper and announce its title, hop count and any newly available transfer. On rejection, keep the old track and the selected card available for the game’s normal recovery. In reduced motion, show the new stroke in one frame. In either mode the rider can act as soon as the game permits the next move.
5. **Leave space for real paper titles.** Use the map gutter for bends and markers. When labels collide, retain the current and destination labels, then shorten or omit older labels on the schematic. Keep the full titles and travel order in the existing journey list. A focused card needs a visible outline and enough space for its wrapped title at 320 px.

## Rules and constraints

| Situation | Proposed behavior |
| --- | --- |
| When to overshoot | Compare accepted hops with the challenge’s visible minimum, independent of the player’s prediction. Enter the detour on the first hop **greater than** that minimum while the race is still running. Announce it once. Later hops extend the detour. |
| Hidden information | In Blind Navigation, show the travelled line and available choices. Omit the interval count, planned-stop geometry tied to that count, and missed-stop announcement. With the final-paper hint off, a terminus sign may repeat the objective already shown to the player. Its styling never singles out a matching choice. |
| Returns and dead ends | Show an allowed backtrack as a return along the travelled track. Keep repeated visits in chronological order. At a dead end, show the actions provided by the game. A decorative transfer cannot create an edge, reverse a directed citation, or bypass No Repeats, Limited Hops or Hardcore. |
| Race outcomes | Destination, timeout and exhausted hop budget take precedence over detour feedback. Every accepted hop keeps its ordinary scoring and timing consequences. Friends playing the same challenge get the same base schematic and their own travelled histories. |
| Small screens and accessibility | Stack the next stations vertically on a phone. Keep rail strokes in a separate gutter so curves never cross titles or intercept taps. Distinguish current station, terminus and transfer with shape and text as well as color. Keep keyboard order, visible focus, the chronological text list and earlier-stops disclosure. Reduced-motion mode shows the finished curve immediately. |

## Fit with the existing game

The shared Subway renderer already groups legal choices by relationship, pages them six at a time and shows recent travelled stops. Lite can supply its challenge minimum. Online already sends the permitted minimum, the visited trail and legal choices. Its client projection would need to carry the visible minimum into the shared view while preserving a hidden value. Because the historical trail contains paper IDs and returns, it may lack the relationship of an old edge. On reconnect, a neutral historical segment is preferable to inferring a relationship from geometry. The proposed schematic can be generated in the browser from those inputs. It needs no new graph traversal, polling, per-room map storage or precomputed solution sent to a player. Limit drawing to the visible choices and recent stops, and update geometry on layout changes or accepted hops rather than timer ticks. [Shared renderer](../shared/play/citation-views.mjs) · [Online projection](../online/ui/projection.mjs) · [Online race view](../online/races.mjs)

## Return controls and map acceptance

Verify the return controls independently of drawing curves. Reconnect after **Start → A → B → A**, with the last hop recorded as a Backtrack. If B is an ordinary legal citation, its card submits a move to B. The separate Backtrack action retraces the remaining excursion to Start. Exercise each choice on its own copy of this state. Confirm one accepted hop, the intended paper ID and the correct return index.

For the Blind Navigation map, compare two challenges whose visible route is **Canal → Lock → Quay → Bridge → Market → Docks**. Give them hidden minima of four and six. At hop four both screens show Market as current, four accepted hops and Market’s legal departures. At hop five both show Docks as current, five accepted hops and Docks’s legal departures. With the visible route, choices and public layout seed held equal, geometry, marker count, status text and screen-reader announcements match on both screens. Neither trip draws a planned terminus interval or signals that a threshold was crossed.

## Acceptance examples for a future implementation

1. Play the four-hop example both ways. An on-time arrival ends at four. A fifth non-winning hop shows one missed-stop announcement. Selecting a transfer consumes exactly one hop. A fifth-hop arrival ends normally.
2. Reload in the detour, switch from Subway to Classic and back, and page through a station with more than six legal choices. Previously drawn curves, paper identities and recorded hops remain stable.
3. Compare Subway’s selectable papers with Classic for the same race state. Exercise a one-way citation, a station with one relationship group, a return, a dead end and a Limited Hops loss.
4. Compare Blind Navigation and hint-off races across both editions. Check the visible map, keyboard labels and screen-reader status for accidental route clues.
5. At a 320 px viewport with long titles and reduced motion, reach a transfer with keyboard and touch, identify the current paper and destination, and finish without horizontal page scrolling.
6. At Docks, choose Yard instead of Exchange. Verify one ordinary hop, no transfer confirmation dialog, and a fresh set of legal choices. On reconnect, confirm that the detour remains visible without a second missed-stop announcement.
7. Follow **Docks → Exchange → Docks**. Wait, refresh, then board for Exchange. Verify one platform announcement, zero hops while waiting, one hop on accepted boarding and ordinary departures at Exchange. A rejected or duplicate response must leave the accepted hop count intact. Repeat and choose Yard instead.
8. Close **A → B → C → A** before the advertised minimum. Verify the platform at A names C. Exercise a legal reverse citation, a Backtrack that targets C, and a one-way race with neither option. The last case shows no reverse boarding control. A timeout while waiting opens the normal result.

9. Replay identical accepted moves and timestamps in Classic and Subway. In a five-minute Standard race with a four-hop minimum, destination hint on, zero paid assistance and no prediction, finishing in 60 seconds earns 513 points at seven hops and 337 at nine. Finishing the nine-hop trip at 63 seconds earns 333. Exercise a prediction, automatic rescue and the last allowed hop separately. Terminal results take precedence over a platform or transfer.
10. Use a disposable six-player room and a 320 px client. Delay the move response and activate two departures before it arrives. Expect immediate pending feedback, one accepted move and an actionable next station. During a long trail, unrelated room polls and timer ticks should produce zero track rebuilds or announcements. Filtering may change visible choices while focus, scroll and travelled track stay in place. Check reduced motion and keyboard use. Capture input-to-feedback and response-to-next-choice timings on the same device as Classic before shipping the map.
