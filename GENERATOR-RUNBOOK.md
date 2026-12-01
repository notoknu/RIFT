# Deterministic artwork generation and exports

## Current implementation
The NFT generator supports recipe v1 with 1–8 ordered layers, 1–16 named variants per layer, a fixed seed, declarative allowlisted SVG shapes and 1–2,000 generated items. Trait combinations use a deterministic bijection, not retry-based random selection. Weights and unknown recipe/layer/variant fields now reject explicitly rather than silently suggesting weighted rarity support.

`generateArtAsync` snapshots its recipe before yielding, preserves the prior synchronous output bytes/IDs/traits/hashes, yields initially and between groups of eight, reports progress and checks cancellation before returning. The synchronous helper remains available for bounded callers/tests. Generation retains the 32 MiB aggregate SVG safety cap.

The UI cancels and discards work on edits, relevant collection context changes, navigation/expanded-context changes and unmount. Import completion is generation-bound. Once a file is handed to the save dialog it cannot be recalled. Recipe import/UI export is capped at 160 KB UTF-8; the standalone recipe grammar has its own shape/count limits.

## Integrity and edition statistics
The preview shows exact SVG-byte duplicate counts and observed per-trait counts. Different trait combinations can produce identical artwork; this now raises an explicit warning. Different SVG markup with identical visual appearance is not detected. Counts are for the generated edition only, not weighted rarity, mint-time randomness, authenticity, rights or financial value.

`contentHash` is **Keccak-256 of UTF-8 SVG bytes**, not SHA-256 or an IPFS CID. Artwork ZIP `art-manifest.json` is now a version-2 object with explicit hash algorithm, summary and `items` array (the previous export used a bare array). This change is intentional; adapt external consumers that expected the old array. No app consumer silently imports that old export shape.

## ZIP/export behavior
Exports use incremental stored ZIP entries, not synchronous whole-archive compression. Assembly yields between groups, supports cancellation and has a 40 MiB output cap. ZIP metadata timestamps are fixed for deterministic bytes. On cancellation no truncated ZIP is handed to the save surface. These are memory safety ceilings, not maximal-payload physical-device acceptance. The existing Android save cap remains 8 MiB, which can be lower than browser export limits.

Artwork exports include recipe, exact SVGs, integrity/trait summary and guidance. Metadata exports bind token IDs and attributes to the selected IPFS image directory and include contract.json. Neither path uploads or pins anything or proves remote retrieval. Use Metadata studio for the separate byte-pairing/recovery/readback workflow.

## Tests
- `npm run test:creator-integrity`
- `npm run test:creator-integrity-browser`
- Existing `checks/generative-art.test.mjs`

Coverage includes synchronous/cooperative byte equivalence, 2,000-item deterministic trait-space generation, recipe mutation during a yield, cancellation, byte-budget rejection, ZIP integrity/reproducibility and generated metadata pairing. Browser tests use four widths and do not write review screenshot/ZIP bundles. Native memory, storage, external-wallet return and physical-device testing remain separate acceptance work.
