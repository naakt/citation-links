# The scholar's collection — art direction

Original stylized 3D models and procedural book art for the existing seven Library Mode rooms. The visual language blends historical English book culture with an imagined scholarly-fantasy archive: warm oak, worn calf/leather, parchment, brass, muted jewel colours, geometric stars and plants. No existing fictional franchise, historic portrait, museum photograph, book-cover scan, logo, or external texture is reproduced. These aren't verified reconstructions of the originals.

## People

| Person | Design |
| --- | --- |
| Mira, librarian | Oxblood short mantle over a split robe, braided hair, brass keys |
| Theo, archivist | Indigo long scholar's coat, velvet cap with gilt trim, silver beard, archival folio |
| Sofia, researcher | Moss-green travelling gown, soft cap, spectacles, cross-body strap and pocket journal |
| Visiting scholar (player) | Slate coat, split coat tails, contrasting collar, leather satchel and boots |

All four archetypes are original designs. The fixed, cached parts are softly posed from the existing velocity and stride phase; the reduced-motion preference disables body bob. The third-person player is shown in-world; first-person players see the other three actors. None of the art changes interaction distance, paths, hint rules, or academic citation edges.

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
- `art-textures.mjs`: deterministic Canvas 2D atlas and title-specific inspection cover. One 512×768 RGBA texture (~1.5 MiB uncompressed) per renderer for Balanced/High, one batched UV buffer per scene (120 bytes/spine). Low skips this texture and UV batch entirely. Canvas covers render only when focus changes.
- `character-art.mjs`: cached local meshes + articulated limbs, three quality levels, distance-dependent NPC/loose-book LOD. The texture and buffers are rebuilt on context restoration, and released when switching to Low or destroying the renderer. The low profile retains individual book picking and the cover inspector.
- No new network assets, runtime packages, content manifest entries, level files or third-party asset licenses are required. No changes to the verified citation graph, production Lite game or deployment allowlist.
