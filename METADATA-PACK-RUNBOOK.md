# Local metadata byte integrity and artwork pairing

## 108 extension — recovery comparison and optional remote byte checks

A saved metadata manifest can now be selected for comparison with freshly read local metadata/artwork. Comparison regenerates the local report and checks its entire bounded semantic document, including pairing, while tolerating JSON object-key ordering changes. Changed bytes, supply, mappings, scope/acceptance claims or injected fields reject. The saved report is unsigned: matching establishes local agreement, not authenticity. The optional input can be cleared explicitly. Recovery reads cap at 8 MiB and reject malformed/excessive structures.

After a local check, **Optional public-gateway exact-byte readback** is a separate, explicitly disclosed network action. Enter the pinned metadata directory. Each click checks at most eight selected file paths, including artwork only when that artwork was locally paired. The server compares exact sizes and SHA-256 values through two distinct configured HTTPS gateway origins. Both must match. No local file bytes, wallet identity or credentials are sent; IPFS paths, expected sizes and hashes are disclosed to the RIFT server, and paths to gateways.

Node endpoint: `GET /api/v1/product/ipfs-readback?uri=...&bytes=...&sha256=...`. Only these three parameters are accepted once each. Targets are constrained to the shared IPFS grammar and configured gateway origins; safeFetch blocks private DNS/IP targets, pins validated DNS results and forbids redirects. Each raw file is capped at 8 MiB; reads have a shared 12-second deadline, with at most 6 seconds per gateway. No fallback upgrades a single successful gateway to a two-origin match.

Budget: two active checks and eight file checks/minute. In explicit single-process mode limits are local. Production instances configured with Redis share an atomic Redis-time quota and owned 30-second leases. Redis failure/stall fails closed, with no local-budget bypass. A timed-out acquire cleans up only its own late lease; release failure leaves a conservative expiry. These budgets concern this readback adapter, not all RIFT providers.

Results distinguish matched/mismatch/unavailable, record timestamps and track partial batch coverage. Failed incomplete batches are not appended. Reset/cancel/config changes discard pending results; already-started remote reads may finish until their bounded timeout. Reports can be exported. Checked coverage can be complete while matches are false; review both fields.

**Not verified:** CID-to-DAG/file-path cryptographic linkage, independent gateway operators, future availability, pin replication/retention, authenticity, rights, content safety, animations/external links and unselected artwork. Live acceptance against an owner-supplied pinned pack and independent providers remains open. The Node readback route is explicitly unsupported in Worker.

## 107 local-audit foundation (scope below applies to the local audit only)

## Scope
Checkpoint 107 adds a cancellable local audit in **Create → IPFS collection → Metadata studio**, and in the IPFS operations workflow. It validates JSON and optional image-reference pairing, then exports a recovery manifest. It does not upload, pin, retrieve remote bytes, calculate an IPFS CID, admit a launch or sign anything.

## Procedure
1. Set the collection supply and select the IPFS collection path.
2. Open Metadata studio. Select exactly `1.json` through `N.json` plus `contract.json`.
3. For metadata-only hashing, select **Validate local metadata pack**.
4. Optionally enable **Also pair local artwork bytes**, enter the exact `ipfs://.../` image directory and select every referenced image file, including the collection image and optional collection banner. Select no extras.
5. Review the successful summary, then select **Export checked metadata manifest**. Keep the original artwork and metadata separately; the report contains hashes and reference mappings, not their bytes.

Metadata filenames are consecutive canonical decimal IDs. JSON must be valid UTF-8 without a byte-order mark, include a nonempty name and valid IPFS image reference, and satisfy the existing traits/reference policy. Metadata is parsed and hashed from one byte read, not separate text-validation and hashing reads. A mismatch between declared and read byte size fails closed.

Pairing requires flat, unescaped, case-sensitive image filenames in one exact selected IPFS directory. Supported filename extensions are PNG, JPEG, WebP, GIF, SVG and AVIF. This is a filename/reference policy, **not MIME/content validation**. Artwork is not decoded, executed, rendered or certified safe by this tool. Shared references, including a collection image that reuses token artwork, are allowed. Distinct filenames with identical bytes are counted, not rejected or called visually unique.

## Limits and cancellation
- Metadata: 512 KiB per file, 16 MiB total; supply 1–100,000 subject to the byte limits.
- Selected artwork: 8 MiB per file, 128 MiB total, at most supply + 2 distinct files.
- Sequential processing; cooperative yield after every 16 files.
- Cancel, file/directory changes, configuration changes and unmount invalidate pending work and completed reports. In-flight File/WebCrypto operations may finish, but their results are discarded; no stale report is exported automatically.
- Export is a separate explicit action. A browser/native save already initiated cannot be recalled. The existing Android export surface has an 8 MiB output cap; large manifests may require the website. Physical-device and maximal-batch memory acceptance remain open.

## Commitments
The existing version-1 metadata shape is retained: sorted `{name, bytes, sha256}` rows, total bytes and `manifestSha256` over the exact JSON serialization of the rows. Metadata-only selection order does not affect the result.

Optional `pairing` contains sorted artwork rows, exact image directory, metadata-field → artwork-file/hash mappings, repeated-byte-file count and unpaired-animation count. `lineageSha256` commits to `{supply, metadataManifestSha256, pairing}`. A changed artwork byte changes lineage without falsely changing the metadata-only hash.

These are local integrity commitments, not signed authenticity, rights, remote-content, safety or availability attestations. Animation and external links are not paired. No independent gateway readback, replication, retention or provider-account acceptance is implied. Do not treat a supplied directory string as proof its CID resolves to these local files.

## Validation
```sh
npm run test:metadata-lineage
npm run test:metadata-lineage-browser
npm run test:local-engineering
npm run build
```
Browser validation defaults to port 5176; use `CHECK_BASE_URL` and `CHECK_OUTPUT` to override. It writes JSON/log evidence, not screenshots. The older creator journey/workspace browser scripts now capture screenshots only with `CHECK_CAPTURE_SCREENSHOTS=1`.

The 107 test run includes a 1,000-token sequential pack and cancellation at file, digest, progress and cooperative-yield boundaries. This is not full physical Android or maximum-size acceptance.

## 109 — local selected-path CAR proof
The metadata audit now offers an explicitly triggered **local CAR file path proof**. Select the same local metadata pack, enter its expected IPFS directory, select a CAR (maximum 32 MiB), and verify one listed path. The verifier checks every supplied block multihash, traverses supported raw/dag-pb UnixFS directories/files, reconstructs the selected bytes (maximum 8 MiB), and compares size/SHA-256 to the local selection. SHA-256/SHA-512 block hashes are supported. Unsupported HAMT, symlink, metadata extensions, ambiguous names, absent selected blocks and inconsistent lengths fail closed. Work is bounded and cancellable; changing the selection/root invalidates export.

This is a selected-path proof, **not full root closure**, provenance/authenticity, pinning, remote availability, independent custody, or retention acceptance. Unrelated siblings may be absent. It makes no network requests. Export explicitly retains `fullRootClosureVerified:false`, `authenticityVerified:false`, and `retentionVerified:false`. Android's separate 8 MiB save limit still applies; larger proof inputs do not expand native export limits. Public-gateway byte readback remains a distinct, weaker observation, not this proof.
