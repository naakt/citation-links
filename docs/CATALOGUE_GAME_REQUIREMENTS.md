# Proposed acceptance criteria for the VPS citation catalogue

The online game currently builds its race graph in Node from a bundled JSON file. The proposed importer emits a stream of works, aliases and directed citation edges. Two deliverables connect these components. They are a workstation-built SQLite release and a game reader that can verify moves without loading the graph into memory. This proposal is for implementation review. [Offline ingestion and schema in PR #104](https://github.com/naakt/citation-links/pull/104) · [Online rollout in PR #101](https://github.com/naakt/citation-links/pull/101)

## Build a versioned catalogue on a workstation

- Read the versioned NDJSON incrementally. Validate the header, record types, source release labels and end counts. Abort on malformed or incomplete input and leave the last good release usable. Bound RAM, temporary disk, records and output bytes. Record the observed high-water marks.
- Use the OpenAlex work ID as the primary identity. Resolve supplement edges through unambiguous exact DOI and OMID mappings. Resolve after all works and aliases are available so input order cannot drop valid edges. Count unresolved endpoints, conflicting aliases, duplicate works and self-links. Deduplicate directed edge pairs and retain all contributing providers.
- Index outgoing and incoming neighbours and work lookups. Keep the catalogue separate from the writable player database. Record schema version, source releases and hashes, build tool revision, work and edge counts, and the published database checksum in a manifest. Close and verify a standalone database before publishing it.
- Generate a bounded set of playable challenges off-host. Verify reachability and minimum hops under each supported traversal rule. Include challenge IDs, endpoints, rule and catalogue version. Measure coverage of disconnected papers and high-degree hubs before choosing a subject slice.

## Use the catalogue in online play

- Open the selected release read-only. Verify the manifest, supported schema and digest before declaring the online service ready. Expose bounded, paginated searches and neighbour lists with deterministic ordering. Serve one page at a time and verify submitted edges by indexed lookup. Preserve citation direction when a game rule allows reverse travel.
- Pin solo races, private rooms, queued matches and results to a catalogue and scoring version. Apply the same server-side legality, clock and scoring rules after a reconnect. Define how hints and rescue obtain bounded route evidence. Return an explicit unavailable result if the search budget is exhausted.
- Select a release policy for active races before implementation. Options include draining games before switching releases or retaining their pinned release until expiry. Test that a move accepted under one graph cannot validate against another by accident. Keep historical scores attributable to their original rules and graph.
- Serve the full catalogue through the VPS online game. Keep the static Pages edition independently playable with its bundled data. Only the server should have filesystem access to the catalogue and private player state.

## Release and verification

| Constraint | Acceptance evidence |
| --- | --- |
| 1 vCPU, 1 GiB RAM, zero swap | Build and index off-host. Exercise search, a high-degree paper, a full race, reconnect and concurrent players under the existing 448 MiB online container limit and 128 MiB Node heap limit. Record peak container memory, host available memory, p95 latency, restarts and OOM events. Use the rollout's 150 MiB host reserve. |
| 25 GB system disk and 20 GB attached volume | Require the intended mount before activation. Budget for current, incoming and rollback catalogues plus private state, WAL growth and backups. Verify the staged checksum and SQLite integrity, then activate atomically. Rehearse rollback and a missing-volume restart. |
| Correctness and recovery | Use a small fixture with duplicate citations from two sources, ambiguous aliases, missing endpoints, one-way links, disconnected papers and a hub spanning multiple pages. Check query plans, both traversal directions, challenge distances, scored finishes and failed upgrades. Repeat on a measured real-data slice. |

A workstation pilot using 1,000 DOI-bearing *Scientometrics* papers found 3,655 distinct directed links within the sample and 951 papers in its largest weakly connected component. Its 2.72 MiB normalized stream and roughly 15 MiB peak importer RSS measure ingestion only. The builder, indexes and concurrent game queries require separate measurements.

**Review decisions**

Agree on the first subject slice, catalogue size and latency budgets, active-race upgrade policy, and ownership of the builder and runtime work. Record implementation PRs here as they become available.
