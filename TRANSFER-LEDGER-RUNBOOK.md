# Receipt-backed token Transfer range ledger

## Current 106 extension — conditional checkpoint monitoring

`GET /api/v1/product/transfer-observation/{address}` is a short, read-only Node endpoint. It takes **no query parameters**, never creates a stream, never scans events and never triggers ingestion or chain RPC. It returns a transactionally consistent checkpoint and worker/unpublished-stage summary, not Transfer rows or a claim of full history. Unknown tokens have `status: null`.

The checkpoint binds token, immutable configured start, revision, head number and head hash. A rollback, changed restore boundary or changed hash invalidates the loaded snapshot even if a numeric height is reused. Matching restored bytes are the same observed checkpoint, not proof that the chain was freshly checked. SHA-256 ETags also bind heartbeat/staging changes. Send the last exact `If-None-Match` validator to receive an empty 304 when the entire observation is unchanged. No in-memory sequence or event journal must survive a web-server restart.

Terminal → Transfers → **Watch Transfer updates** explicitly enables same-origin conditional polling. Per page, subscribers to one token share a request/timer, with at most four token resources. Normal cadence is 10–11 seconds. Hidden/offline views pause and abort pending reads. Requests have an 8-second timeout and 16 KiB response limit. Failures retain a labelled stale snapshot and exponentially back off to 120 seconds; bounded Retry-After may extend this to 300 seconds. Stopping/final unmount aborts and removes the resource. Existing HTTP/IP/concurrency limits still apply; no long-lived SSE/long-poll connection reserves a slot.

A checkpoint mismatch labels loaded rows as an older snapshot and disables further paging and historical balance comparison until the user refreshes. It never silently merges events across revisions. Stopping monitoring does not clear an already-known mismatch. The ingestion panel remains the explicitly loaded archive snapshot; monitoring does not silently refresh that panel or certify worker health.

Delivery is **coalesced snapshot invalidation, not a lossless event stream or cursor replay**. Multiple commits between polls may collapse into one notification. No wallet address is sent, and no signing or financial operation is triggered. This closes a bounded Node/browser monitoring slice; shared cross-tab/multi-host quotas, sustained hosted load/provider acceptance, other live market sources and Worker product parity remain separate work.

Validation: `npm run test:transfer-observation` and `npm run test:transfer-observation-browser`. The browser script writes JSON only; default target is port 5176, with `CHECK_BASE_URL` / `CHECK_OUTPUT` overrides.

## 104 extension — durable compared ingestion

The103 legacy scanner remains available below; the current stronger daemon is `server/transfer-ingestion-worker.js`. It requires an explicit `TRANSFER_INDEX_STREAMS` JSON array of1–10 objects containing exactly `token` (lowercase address) and `startBlock` (nonnegative integer). For example:

```sh
TRANSFER_INDEX_STREAMS='[{"token":"0xbda25adb44124b9cbb1b747ceb788ef594750e6f","startBlock":108742897}]' npm run terminal:ingestion
```

Use `--once` for one bounded cycle. The start block above is the historic acceptance boundary, not the token deployment or complete wallet history. Do not infer whole-chain coverage from it.

- Default declared endpoints are Cronos public RPC and PublicNode, each isolated in its own read-only transport. Optional `TRANSFER_READ_PROVIDERS` JSON must specify2–3 `{id,failureDomain,url}` objects with distinct IDs, declared domains and HTTPS hostnames. All configured endpoints must return matching normalized block transaction enumerations and complete receipt/log contents. The source identity digest also binds endpoint URLs. No silent single-endpoint fallback is allowed. Declared failure domains are not independently audited operators.
- Uses the minimum observed tip, rejects head differences over24blocks, and retains12confirmations. Missing/malformed/disagreeing responses block advancement. These are response-comparison safeguards, not receipt-trie/consensus proof.
- A block can contain up to8192transactions. Each cycle reads at most16receipts by default under a20s receipt-loop deadline, with individual transport timeouts; initial/final anchor checks can add time. Progress and selected events are durably staged. Up to10000selected Transfer logs per block are supported. Larger enumerations/event counts stop explicitly, not silently truncate.
- Unpublished staging is excluded from public coverage, events and range reconciliation. Finalization inserts the entire block/events/evidence and removes its stage in one SQLite transaction, with both ledger and stage revision checks.
- On resume, the agreed transaction enumeration, source identity and published anchor must still match. Changed unpublished blocks are discarded without changing published coverage. Observed published reorgs seek a bounded common ancestor and remove orphan descendants atomically. Deep/start-anchor changes still require explicit rebuild.
- Worker intervals are30s by default (`TRANSFER_INDEX_INTERVAL_MS`,10000–300000ms). A120s blocked cooldown is stored and survives service restarts. Per-token leases reduce overlapping workers; revision checks remain the publication concurrency guard. There is no financial retry/broadcast path.
- Public API fields now include comparison counts, worker heartbeat/error code and unpublished stage progress. Old single-reader blocks remain explicitly un-upgraded. The ingestion panel labels these as snapshots; refresh is required to load newer archive rows. The optional 106 checkpoint monitor above does not turn a stale worker snapshot into proof of a running worker.
- Historical balance comparison now aborts its read transport when the selected wallet/range or component changes.

### Local recovery

```sh
npm run terminal:recovery -- audit data/transfer-ledger.sqlite
npm run terminal:recovery -- backup data/transfer-ledger.sqlite FRESH_SNAPSHOT.sqlite
npm run terminal:recovery -- restore FRESH_SNAPSHOT.sqlite FRESH_CANDIDATE.sqlite --services-stopped
```

Backup uses the existing SQLite backup/checksum machinery and audits the resulting exact copy. Recovery audits local block continuity, event keys, stages and evidence shapes; it does not refresh chain trust or prove historical receipt roots. Restore never overwrites an existing database/WAL/SHM. The fresh stopped candidate retains partial receipt progress, clears restored leases, marks restored worker state stopped and is never automatically activated. Recheck configured source/anchors using the reviewed read-only worker before choosing any application cutover. Independent-host and encrypted custody/retention acceptance are separate remaining work.

Additional tests: `checks/transfer-ingestion.test.mjs`, `checks/transfer-recovery.test.mjs` and cancellation cases in `checks/transfer-reconciliation.test.mjs`. They are included in the existing local-engineering and terminal-data scripts. Run full tests, browser tests and builds sequentially in this memory-limited workspace; parallel heavy runs can expire legitimate test leases or exhaust memory. Browser checks capture structured results, not screenshots.

## Historical103 legacy scanner scope

This Node-only read-only foundation is separate from the provider-indexed swap archive. It enumerates every transaction in each selected RPC-reported block and fetches every receipt, rather than inferring completeness from an empty/truncated `eth_getLogs` page. It validates receipt/log identities, ordering, parent continuity, confirmations and header stability, then commits the entire staged range atomically with a revision compare-and-swap.

It is **not** cryptographic receipt-root/consensus validation, independently agreed provider evidence, token-standard certification, complete wallet history, swap direction/cashflow proof, balance discovery or PnL. The start block is explicit and immutable in a configured database. A recent test range is never presented as deployment-origin history.

## Operator entry point

Use Node22 or newer and installed locked dependencies. From project root:

```sh
npm run terminal:transfers -- TOKEN_ADDRESS EXPLICIT_START_BLOCK 1
```

The token must be a lowercase nonzero address. One cycle scans up to two blocks, at most128 total transactions.1–20 cycles are allowed per invocation; the tool stops when no new blocks were scanned. Chain25 and12 confirmations are required by default. The database is `data/transfer-ledger.sqlite`, overridable using `TRANSFER_LEDGER_DB`. This tool has no private-key loading, wallet signing, approval or transaction broadcast code.

If a block exceeds a batch's transaction budget, the range is not partially published. The programmatic scanner supports1–8 blocks and a total budget of1–256 transactions. Smaller bounded batches may be required; blocks beyond that ceiling require additional engineering rather than a false completed cursor.

The first published block accepts its observed parent as the range boundary, not proof of earlier history. Reorgs seek a retained common anchor within32 blocks by default (maximum128); an observed common anchor is rechecked before atomic deletion of orphaned descendants. A deep or first-anchor mismatch requires a separately configured rebuild database. There is no automatic deletion of the original database, no blind resubmission and no fallback that marks an unscanned range complete. A rollback ends that scan cycle; rescan is a subsequent bounded cycle.

There is no continuously running Transfer worker in this checkpoint. The separate provider-indexed swap worker does not produce or certify this Transfer ledger. The live acceptance range was exactly BRO block108742897, containing the existing historical trade; it was read, never re-executed.

## Public read API

`GET /api/v1/product/transfer-archive/{address}` returns configured range, revision, event count, trust limitations and at most200 events (default100). Unknown/unconfigured tokens return an explicit no-range result, not a complete zero balance.

Pagination uses `?before=BLOCK:LOG_INDEX&revision=REVISION`, optionally `&limit=100`. Only these query parameters are accepted, once each. A revision change returns409 and requires first-page refresh; no mixed-reorg pagination is silently appended. There are no scan/configuration/write API routes and no wallet query parameter. Worker runtime remains explicitly unsupported for the product API.

## UI and privacy

Terminal → Transfers loads public token-only observations. Optional historical balance reconciliation is in a separate disclosure panel. It requires all stored events loaded (up to1,000), a connected wallet and a nonzero range start. Only after clicking Compare does it send the wallet/token to configured public RPC endpoints for `balanceOf` at start−1 and end. Both observed headers are checked again afterward. No signing is requested.

A matching delta is only a scoped balance comparison. It neither proves every event nor admits FIFO/accounting, opening basis or complete history. Rebasing, unusual token behaviour or missing movement can mismatch; unavailable historical state stays unavailable. Wallet/profile changes invalidate pending UI results. Calls use a separate read-only transport with bounded timeouts; unmounted/invalidation results are discarded, although an in-flight read can finish until its transport timeout.

## Indexed chart

Terminal → History archive shows provider-indexed execution-average candles with interval/window selection, previous/next/latest windows, timestamp spacing, raw quote-volume bars, pointer inspection, keyboard arrows/Home/End, accessible bucket selection and selected-window JSON export through the shared browser/Android export surface. No missing bucket or volume is filled in. This is not canonical spot OHLCV, USD history or complete volume. The current last occupied candle is not certified closed.

## Validation

```sh
npm run test:terminal-data
npm run test:terminal-data-browser
npm run test:local-engineering
npm run build
```

Browser tests require the app on5176 by default; set `CHECK_BASE_URL` for another local target. They capture structured results, **not screenshots**. Set `CHECK_OUTPUT` for the result JSON path. Historical-state fixtures include the wallet disclosure and no-signing assertion; live evidence and exact source hashes are stored outside source in `RIFT-records/103-cleanup-and-canonical-ledger/`.
