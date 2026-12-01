# Terminal indexed-data operations — pass101

Node22 required. This is a **third-party indexed-data archive**, not an independently complete chain index, production execution release or Worker/D1 implementation.

## Storage and migration

`TERMINAL_INDEX_DB` selects the dedicated SQLite file. Otherwise the file is `terminal-market.sqlite` beside `MARKET_INDEX_DB`, or under local `data/`. Never reuse another projection database path. Schema2 adds a separate ascending live cursor without erasing historical rows. WAL, busy timeout, transactional batches and revision compare-and-swap protect concurrent publication. Use a single admitted worker process; this is not a distributed lease/queue or multi-region service.

The Render template points to `/var/data/rift/terminal-market.sqlite` on the existing persistent disk. This template change does not provision or deploy anything. Keep database files/WALs, wallets, private backups and credentials out of source packages and Git.

## Public reads and worker commands

```sh
# Bounded public backfill,1–20 pages (up to500 rows each), durable descending id cursor.
npm run terminal:backfill -- 0xbda25adb44124b9cbb1b747ceb788ef594750e6f 4

# One read-only catch-up/reconciliation cycle; no wallet/key or real transactions.
TERMINAL_INDEX_TOKENS=0xbda25adb44124b9cbb1b747ceb788ef594750e6f npm run terminal:worker -- --once

# Continuous: one selected token every30seconds, up to10 explicitly configured tokens.
TERMINAL_INDEX_TOKENS=0xbda25adb44124b9cbb1b747ceb788ef594750e6f npm run terminal:worker

# Read-only matcher for one ALREADY EXISTING indexed direct-buy row.
npm run terminal:receipt -- 0xbda25adb44124b9cbb1b747ceb788ef594750e6f 467047186287296512
```

The matcher derives only an **untrusted candidate block hint** from the provider ID. A link is recorded only after independent transaction/calldata, historical deployment, successful receipt, registered-pair Transfer delta, block timestamp/hash and confirmation checks pass. The provider ID is never presented as a transaction hash. Matching is currently limited to the inspected direct native-buy path. Native sell cashflows, arbitrary routers and all-provider agreement are not certified.

Catch-up uses ascending `id_gt` from a separate durable head cursor. Hot latest100 observations cannot skip a burst simply by moving that cursor ahead. Descending historical pagination uses `id_lt`, not timestamp or skip. Provider pagination exhaustion is not canonical completeness. Past inserts/reorg corrections in provider datasets still require wider reconciliation; only recorded receipt anchors currently receive bounded canonical rechecks. Changed indexed row bindings clear previous receipt trust.

## Export and additive restore

```sh
npm run terminal:export -- TOKEN public-observations.json
npm run terminal:restore -- public-observations.json /absolute/path/restore-test.sqlite
```

Exports contain public indexed rows, not private keys, receipt authority or database files. Restore validates the entire bounded document before additive batches. It does not erase the destination, restore cursors or trust exported receipts. A failure after an already committed batch can leave a partial additive restore; rerun idempotently. Test restoration into a separate database first. Public export is not a full application/financial recovery backup.

## Endpoints

- `GET /api/v1/product/market-resolution/:address`: fixed-block identity/precision and pinned launch registration/lifecycle observation.
- `GET /api/v1/product/launch-market/:address`: bounded fresh third-party index snapshot; successful fetched snapshots are archived locally when storage is available.
- `GET /api/v1/product/market-archive/:address?before=ID&limit=100`: numeric keyset page, maximum200 rows. No arbitrary SQL, URL, upstream GraphQL or wallet query accepted.

Market/provider failures remain separate. Wallet matching uses loaded public rows in-browser. Wallet feasibility is a **separate opt-in public-RPC disclosure** of the wallet and exact unsigned transaction. It can call/estimate, but has no signing or broadcasting path. Sell allowance belongs to the inspected launch router, not the bonding entrypoint; the allowance router runtime/implementation is pinned before an unsigned exact-approval draft is described. No approval is sent.

## Existing financial one-shot locks

Never rerun the pass97/pass99 funded executors. Pass99 successful transaction is `0x71088bcd69b2f211bf1154134f5de229452671bea25f480488b18a11d2ea9aa4`; cro.trade was not completed. Running the matcher does not repeat that purchase. `checks/curve-local-fork.mjs` uses isolated Hardhat impersonation only and must not be converted to mainnet signing or used as a production release certificate.

## Remaining production gates

Independent canonical event reconstruction, full transfer-aware wallet accounting, fresh receipt reconciliation coverage, provider terms/SLA/load budgets, distributed operation, Worker parity, admitted wallet-signed trading, hosted restore and physical-device acceptance remain separate work. Do not describe an available chart or a successful fork sale as completion of those gates.
