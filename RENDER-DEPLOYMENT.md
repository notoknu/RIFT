# RIFT — Git → Render deployment

## Status and scope

This source now includes `render.yaml`, `npm run start:render`, `npm run deploy:render:check`, and `npm run deploy:render:all-features`.

**Nothing has been pushed to Git or deployed to Render by this change. All features are not enabled.** The supplied profile makes implemented browsing, public reads and creator/account features available with explicit external dependencies, while retaining release gates on financial and unfinished services. Source configuration is not proof of real-world acceptance.

Render tool access is not available in this session. This guide and Blueprint are deliverables to use in your own Git/Render account; no account credentials, keys or repository IDs were invented.

## 1. Prepare the Git source safely

Use the application directory as repository root so `package.json` and `render.yaml` are at the root. Do not push the surrounding `/home/user` workspace.

- Preserve historical files/backups locally. Do not use blanket cleanup to prepare publication.
- Use a reviewed source-only export/staging directory rather than `git add .` against an unaudited working tree. Existing publication/license/private-path findings remain unresolved by this deployment change.
- Never publish `.env.local`, server secrets, wallets, databases, recovery archives, private backups, APKs, dependency directories or credentials. `.gitignore` is a safety aid, not a retrospective secret scan or proof of clean tracked history.
- Inspect tracked files and Git history before publication. If a credential was previously committed, ignoring it does not remove it; rotate affected credentials and handle history separately.
- Keep `package-lock.json`; the Render build uses `npm ci --include=dev && npm run build`.
- Test locally with Node 22: `npm run test:render-deployment`, `npm run test:local-engineering`, and `npm run build`.

No Git host or repository has been selected or connected by this change. An older source ZIP does not automatically contain these updates.

## 2. Review the Render resources and costs

Import the reviewed repository as a Blueprint using `render.yaml`.

The template declares:

- One **Node web service**, not a static site. The backend APIs and account storage do not work as a standalone static deployment.
- One persistent 10 GB disk at `/var/data` for the single SQLite-backed web instance.
- One internal Key Value service for shared rate/capacity enforcement, with no external IP allowlist entries.
- Manual deploys (`autoDeployTrigger: off`) rather than automatically publishing every future commit.
- A `/healthz` liveness/Redis health check; it is not full product readiness.

**Importing/applying the Blueprint can incur charges.** Review current plans, disk pricing, location, limits and billing in your own account before applying it. Nothing has been provisioned here. Blueprint schema acceptance and resource creation have not been tested against your Render account.

Do not scale this SQLite/disk profile to multiple web instances. Do not move databases to an ephemeral filesystem or substitute a free/static service and assume persistence still holds. Use a separately reviewed multi-instance/storage architecture if needed.

## 3. Supply deployment configuration

Required dashboard values:

| Setting | Meaning |
|---|---|
| `PUBLIC_ORIGIN` | Exact final HTTPS origin, for example `https://your-real-domain.example`, without a trailing slash or path. Use your actual origin, not this example. |
| `VITE_WALLETCONNECT_PROJECT_ID` | Your public Reown/WalletConnect project ID, domain-allowlisted for this site; build-time configuration. Intentionally empty disables WalletConnect. Never supply a secret/private key here. |

Blueprint-supplied settings include Node 22.23.5, production mode, Redis service reference, explicit SQLite persistence configuration, public read RPC and disk-backed paths:

```
/var/data/rift/creator.sqlite
/var/data/rift/wallet-index.sqlite
/var/data/rift/market-index.sqlite
/var/data/rift/exchange.sqlite
/var/data/rift/collections
/var/data/rift/public-snapshots
```

`CREATOR_STORAGE_PERSISTENT=1` was previously necessary for production account availability; the Blueprint includes it. That flag is still not evidence of a mounted/durable disk.

Render supplies the listening port; the server binds `0.0.0.0`. Frontend/backend share one origin, so no localhost API origin belongs in production browser configuration. If you change any `VITE_*` value, rebuild the frontend.

Do not enable blind `trust proxy`. Review Render's current proxy/network contract and configure the application's trusted-proxy CIDRs appropriately. Until then, requests may share a proxy-IP abuse budget. Do not solve that by trusting arbitrary forwarded IP headers or disabling limits.

## 4. Feature activation matrix

| Feature family | Supplied profile |
|---|---|
| Public token/collection/project discovery, token identity, prices and unsigned provider quotes | Implemented and available when their public providers respond; partial coverage and provider limits remain. |
| Independent VVS V2 comparison | Available in the UI; explicit per-session opt-in to public RPC disclosure remains. |
| Portfolio reads and loaded priced subtotal | Available subject to discovery/RPC/pricing limits; not complete wallet valuation. |
| Creator tools, local recovery, private account/project revisions, public project identities and follows/inbox | Implemented; backend account functionality needs the exact origin, disk and successful runtime initialization. Hosted restore/cookie acceptance still required. |
| Known/selected pool and position reads/plans | Implemented within their documented coverage. No universal wallet-wide position discovery. |
| Wallet interactions in existing workflows | Retain wallet confirmation, current validators, recovery and their own release constraints. Merely hosting the app does not certify them. |
| Native swaps / exchange trading | Not admitted by this initial deployment profile; requires real reviewed contracts, release evidence and end-to-end financial acceptance. |
| Production charts/history | Not admitted: implemented history mode is low-capacity keyless preview, not an accepted production data service. |
| Sponsored uploads | Not admitted: separate funded finite quotas, provider secret and retention/abuse acceptance required. Manual external pinning/creator workflows retain existing scope. |
| Creator update submissions | Not admitted: operational moderation/retention/appeals acceptance required. Public accepted/published identities remain separate. |
| Historical background ingestion / registered-collection scanning | Not admitted: real blocks, workloads, worker ownership and persistence configuration required. No unbounded scans created. |
| Missing roadmap features, rewards/curve integrations, all-in reviewed-gas MAX, full-wallet valuation | Not implemented/accepted in full. Cannot be enabled by setting a flag. |

The Render startup preflight rejects prohibited activation flags rather than silently bypassing these gates. This is an intentionally limited initial profile, not the eventual full-feature release profile. Extending it requires the missing implementation/release evidence and an updated tested profile, not fake addresses, broad booleans or copied test fixtures.

`npm run deploy:render:check` checks the supplied process environment only. It does not load private `.env` files, contact upstream services or modify the deployment. `npm run deploy:render:all-features` **currently exits unsuccessfully by design**, because all features are not ready. Both output only allowlisted observations/reason codes, not secrets.

## 5. Startup, acceptance and rollback

`npm run start:render` performs configuration checks before starting the existing production server. It checks the selected data directory exists and is writable, prepares private subdirectories, and refuses symlinked data roots/directories/database files. It does not create a fake `/var/data` mount. These filesystem checks do not establish disk durability or a successful restore.

After first deploy, verify without spending:

1. `/healthz` responds successfully; Redis failure must not become an allow-all mode.
2. `/api/v1/release` reflects configuration honestly, with no false production approval.
3. `/api/v1/product/capabilities` and actual browsing/search/token/quote flows match the feature matrix. A 200 health check is not evidence all providers work.
4. Final-domain wallet pairing/account authentication work with correct cookies/origin. Never paste a seed/private key into a website to test it.
5. On a disposable account, save a project, export recovery, redeploy and verify retention. Take an application-supported consistent SQLite backup including the required WAL-safe procedure; do not assume copying only a live `.sqlite` file is a consistent backup.
6. Independently restore the backup into an isolated environment and inspect account/project data. A disk snapshot on the same provider alone is not a proven independent restore.
7. Confirm responsive and real-device behavior. Check provider limits, source/clock alignment, quotas, errors and logs under expected traffic.
8. If acceptance fails, keep affected writes gated, stop deployment promotion and follow the existing recovery runbooks. Retain recovery exports and private data; don't delete/recreate the disk as a generic fix. A source rollback may not undo database schema changes—review schema compatibility and restore strategy first.

All wallets continue signing their own transactions. The **1 CRO total-spend ceiling**, including bounded gas where required, remains unchanged. Do not interpret the quote-input ceiling as permission to spend 1 CRO plus gas. This Blueprint does not deploy contracts or authorize funding, mainnet transactions, paid uploads or automatic market workers.

## Official reference

Blueprint schema consulted: https://render.com/docs/blueprint-spec . Plan/schema/provider behavior can change; verify the proposed Blueprint in your Render account before applying. The presence of this file is not hosted deployment certification.
