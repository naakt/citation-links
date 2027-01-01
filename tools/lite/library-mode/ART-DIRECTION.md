# The scholar's collection — art direction

Original stylized 3D models and procedural book art for the existing seven Library Mode rooms. The visual language blends historical English book culture with an imagined scholarly-fantasy archive: warm oak, worn calf/leather, parchment, brass, muted jewel colours, geometric stars and plants. No existing fictional franchise, historic portrait, museum photograph, book-cover scan, logo, or external texture is reproduced. These aren't verified reconstructions of the originals.

## People

| Person | Design |
| --- | --- |
| Mira, librarian | Oxblood hood, side plait, ember keys and a diamond seal |
| Theo, archivist | Indigo robes, broad curled hat, silver beard and a star atlas with a compass seal |
| Sofia, researcher | Moss-green gown, raven plumes, round spectacles and a leaf-stamped herbarium |
| Visiting scholar (player) | Slate coat, split coat tails, contrasting collar, leather satchel and boots |

The original character colours live in `lite/play/library-mode/art-data.mjs`. Layered collars, uneven hems and tarnished gold stitching give each robe a worn finish. The shader uses the unposed mesh for the grain and seals so they follow the cloth. Jewels brighten on a hint and keep a steady glow under reduced motion. The library staff use full 3D models in both camera modes. Curved brows, shaped cheeks, smooth normals and warm edge lighting give them a storybook appearance from the front and in profile. The third-person player keeps the existing travelling coat and satchel.

Each NPC has separate joints for the head, eyelids, torso, hem, arms, legs and boots, plus a floor anchor for the contact shadow. A continuous hem deforms around the advancing knee. Theo and Sofia cradle their books in the crook of the supporting arm. Each character blinks and breathes on a slightly different cycle. Asking for a hint makes them turn toward the reader and nod. Reduced motion suppresses these idle movements and the nod, turns the character immediately on the next simulation tick and retains their walking stride. Interaction distance, hint rules, collision bounds and citation edges stay the same.

## Books and libraries

- **[Bodleian Libraries: Duke Humfrey's Library](https://visit.bodleian.ox.ac.uk/plan-your-visit/our-spaces)** — historical timber interiors and chained collections informed the archival atmosphere.
- **[Bodleian Libraries: bookbindings](https://libguides.bodleian.ox.ac.uk/lmh/bookbindings)** — leather bindings, gilt and blind tooling, panel designs and decorative calfskin informed the original patterned spines.
- **[Hereford Cathedral: Chained Library](https://www.herefordcathedral.org/chained-library)** — chains attached to books and secured on rods inspired a small decorative table display (where a page edge is visible). Real chained collections historically presented fore-edges facing out; the game's independently pickable shelf books remain spine-facing for gameplay.
- **[Chetham's Library: Reading Room](https://library.chethams.com/about/history/the-medieval-buildings/reading-room/)** — historic oak furniture and heraldic decoration informed the reading furniture and restrained metal accents.

The atlas contains eight material palettes × six tooling treatments. Original ornaments include raised bands, Cambridge-inspired panels, compass roses, botanical tooling, brass clasps and star medallions. The selected-book canvas supplies its actual title; the shared shelf atlas deliberately contains no titles, so on-demand assignments cannot create misleading spine text. Loose/falling books use unified rigid cover/page components with brass accents and page edges. The tabletop display is scenic, not part of the citation path.

## Literary references

Selected decorative books are references to historical works, not digital editions or academic citation records:

- [*Beowulf*, Nowell Codex](https://searcharchives.bl.uk/catalog/040-001102971) (Old English).
- [*Sir Gawain and the Green Knight* and *Pearl*](https://searcharchives.bl.uk/catalog/040-003316720) (Middle English).
- [Chaucer, *The Canterbury Tales*](https://searcharchives.bl.uk/catalog/040-002078368) (Middle English).
- [Shakespeare, First Folio](https://www.folger.edu/explore/shakespeare-in-print/first-folio/) (1623).
- [Robert Hooke, *Micrographia*](https://pictures.royalsociety.org/image-rs-6108) (1665).
- Spenser, *The Faerie Queene*; Milton, *Paradise Lost*.

The remaining decorative titles are invented for this game, such as *The Lantern Index*, *The Ashen Bestiary* and *Atlas of the Unwritten Stars*. All displayed covers are newly designed fantasy bindings, not replicas of these manuscripts or early printed editions. No text from these works is included. The inspector explicitly identifies historical references, fictional decorative books, or actual indexed academic papers; decorative books cannot advance the route.

## Authoring and performance

- `art-data.mjs`: add an original decorative title, update the binding material or ornament family, or revise actor palette/role data. Keep the eight-by-six atlas layout synchronized with the texture constants if adding material families.
- `art-textures.mjs`: deterministic Canvas 2D atlas and title-specific inspection cover. One 512×512 RGBA texture with mipmaps (~1.33 MiB uncompressed) per renderer for Balanced/High, one batched UV buffer per scene (120 bytes/spine). Low skips this texture and UV batch entirely. Canvas covers render only when focus changes.
- `scholars.mjs` builds the three NPCs from shared rings, shaped ellipsoids and tapered curves. Each role has three detail levels. Tests bound each mesh to 1,650 / 3,800 / 5,000 indexed vertices and 2,600 / 6,000 / 8,500 triangles on Low / Balanced / High. Smooth normals and shared vertices reduce visible facets. The additional triangles and shading increase GPU work.
- `scholar-motion.mjs` uploads each mesh once per role and detail level, then passes 15 joint matrices and a step value to WebGL each frame. Each visible NPC takes one indexed draw including its shadow. The graphics preset and camera distance set the detail level. Preset changes and renderer disposal release the cached buffers. Context restoration creates a fresh renderer.
- `character-art.mjs` retains the separate third-person player and loose-book geometry. The low profile retains individual book picking and the cover inspector.
- No new network assets, runtime packages, content manifest entries, level files or third-party asset licenses are required. No changes to the verified citation graph, production Lite game or deployment allowlist.
