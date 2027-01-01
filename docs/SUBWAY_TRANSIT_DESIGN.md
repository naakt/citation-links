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

## Draw the plan once, reveal the journey as it happens

- **Lay out the itinerary at race setup.** Anchor the origin and destination to opposite ends of a compact schematic. Use the published minimum as the number of planned intervals. Reserve space for bends, an interchange and an overshoot beyond the terminus. Intermediate planned stops stay anonymous. The actual history gains a named station only after an accepted move.
- **Give each challenge a recognizable shape.** Derive a repeatable layout seed from the public edition and challenge identifier, or from the visible route identity when the challenge identifier is unavailable. Use it to choose bend direction, corner radius and branch side from a small set of hand-designed combinations. Derive a detour’s shape from that seed and the travelled hop. Reloading, switching views, searching and paging should never reroll a station. A different sequence of moves can form a different trip.
- **Use curves to explain movement.** Give the main line straight approaches to station markers, rounded turns between stations and a sweeping fork at a transfer. Keep labels horizontal. A crossing without an interchange has a gap in one track. A double ring always marks the station where the rider can change lines. Use original line names and schematics inspired by urban transit wayfinding.
- **Keep the three citation relationships readable.** References, citing papers and mutual citations retain their names and directional meaning. At a detour, use a legal choice from a different relationship group as a transfer when one exists. If all choices share one relationship, show them as a continuation. A transfer label never claims to identify the shortest way home.
- **Give the rider one action per hop.** The existing paper card and its station are one control. Its label includes the paper title and citation relationship. Tapping the card or pressing Enter commits the same move. The line changes after the game accepts it.

## Rules and constraints

| Situation | Proposed behavior |
| --- | --- |
| When to overshoot | Compare accepted hops with the challenge’s visible minimum, independent of the player’s prediction. Enter the detour on the first hop **greater than** that minimum while the race is still running. Announce it once. Later hops extend the detour. |
| Hidden information | In Blind Navigation, show the travelled line and available choices. Omit the interval count, planned-stop geometry tied to that count, and missed-stop announcement. With the final-paper hint off, a terminus sign may repeat the objective already shown to the player. Its styling never singles out a matching choice. |
| Returns and dead ends | Show an allowed backtrack as a return along the travelled track. Keep repeated visits in chronological order. At a dead end, show the actions provided by the game. A decorative transfer cannot create an edge, reverse a directed citation, or bypass No Repeats, Limited Hops or Hardcore. |
| Race outcomes | Destination, timeout and exhausted hop budget take precedence over detour feedback. Every accepted hop keeps its ordinary scoring and timing consequences. Friends playing the same challenge get the same base schematic and their own travelled histories. |
| Small screens and accessibility | Stack the next stations vertically on a phone. Keep rail strokes in a separate gutter so curves never cross titles or intercept taps. Distinguish current station, terminus and transfer with shape and text as well as color. Keep keyboard order, visible focus, the chronological text list and earlier-stops disclosure. Reduced-motion mode shows the finished curve immediately. |

## Fit with the existing game

The shared Subway renderer already groups legal choices by relationship, pages them six at a time and shows recent travelled stops. Lite can supply its challenge minimum. Online already sends the permitted minimum, the visited trail and legal choices. Its client projection would need to carry the visible minimum into the shared view while preserving a hidden value. The proposed schematic can be generated in the browser from those inputs. It needs no new graph traversal, polling, per-room map storage or precomputed solution sent to a player. Limit drawing to the visible choices and recent stops, and update geometry on layout changes or accepted hops rather than timer ticks. [Shared renderer](../shared/play/citation-views.mjs) · [Online projection](../online/ui/projection.mjs) · [Online race view](../online/races.mjs)

## Acceptance examples for a future implementation

1. Play the four-hop example both ways. An on-time arrival ends at four. A fifth non-winning hop shows one missed-stop announcement. Selecting a transfer consumes exactly one hop. A fifth-hop arrival ends normally.
2. Reload in the detour, switch from Subway to Classic and back, and page through a station with more than six legal choices. Previously drawn curves, paper identities and recorded hops remain stable.
3. Compare Subway’s selectable papers with Classic for the same race state. Exercise a one-way citation, a station with one relationship group, a return, a dead end and a Limited Hops loss.
4. Compare Blind Navigation and hint-off races across both editions. Check the visible map, keyboard labels and screen-reader status for accidental route clues.
5. At a 320 px viewport with long titles and reduced motion, reach a transfer with keyboard and touch, identify the current paper and destination, and finish without horizontal page scrolling.
