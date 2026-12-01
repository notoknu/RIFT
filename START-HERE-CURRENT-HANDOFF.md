# RIFT — source, APK, GitHub and go-live guide

## Read first

- Target repository: https://github.com/notoknu/RIFT
- Existing backend: https://rift-q6qs.onrender.com
- This handoff contains the current application source, Android project, tests and deployment configuration. It excludes private environment files, databases, backups, signing keys, dependency/toolchain directories and historical evidence folders. This is application software, NOT a copy of production/private user data.
- No GitHub push or Render configuration change was performed by this handoff. A source ZIP is not a Git push. Authenticate in your own account to follow the commands below; do not paste access tokens into chat.
- The live service returned HTTP 200 for `/healthz`. Its release endpoint reported preview status, `productionApproved: false`, provider-dependent discovery, configured-but-not-accepted profiles, and disabled uploads/exchange. This does not certify the service or prove it runs this source snapshot.
- All features cannot safely be made active just by deploying. Unaccepted financial, wallet, storage, upload and device functionality remains gated. Never bypass a gate to make the interface appear active.
- There is no top-level LICENSE in this source. Do not describe it as open-source licensed. Confirm your rights and third-party obligations; choose a license only if authorized. Included third-party notices must remain.

## 1. Save and verify the downloads

Download `RIFT-whole-app.zip`, `RIFT-source-github-ready.zip`, `RIFT-v28-preview-debug.apk`, this guide and `SHA256SUMS.txt`. The whole-app ZIP contains the other app artifacts and guide; its own hash is in the external checksum file. Filebin is temporary, not a backup or app host. Save independent local copies now and observe the expiry reported by Filebin.

Verify on Linux: `sha256sum -c SHA256SUMS.txt` in the download directory. On macOS use `shasum -a 256 FILE`; on Windows use `Get-FileHash FILE -Algorithm SHA256` and compare the listed hash. Download all named files before checking the entire checksum list.

## 2. Put the update into GitHub without destroying history

Use GitHub Desktop if you prefer a GUI: sign in, clone `notoknu/RIFT`, create branch `handoff-179`, copy the contents of the source ZIP's `RIFT/` folder into the repository root, review every changed file, commit, publish the branch and open a pull request. Keep `package.json` and `render.yaml` at the root, not inside an extra `RIFT/` folder. Do not copy APKs or `dist` into source control. Existing files absent from the export are not automatically deleted; review obsolete tracked runtime/private files independently.

Equivalent terminal steps (Git and authenticated GitHub access required):

```sh
git clone https://github.com/notoknu/RIFT.git RIFT-live
cd RIFT-live
git switch -c handoff-179
# Extract RIFT-source-github-ready.zip outside this clone.
# Copy the CONTENTS of its RIFT directory into this repository root.
# macOS/Linux example; replace the source path with your extraction folder:
rsync -a /path/to/extracted/RIFT/ ./
git status --short
```

Do not use `--delete` with rsync. Do not initialize a new unrelated history or force-push over the existing repository. First review `.github/workflows`, `.gitignore`, all changes and the tracked file list:

```sh
git ls-files
npm ci --include=dev
npm run test:local-engineering
npm run test:project-defi
npm run build
node scripts/source-audit.js
git diff --check
git diff --stat
```

The audit writes `checks/source-publication-audit.json`. It is heuristic, not a full secret/history scanner. Inspect existing Git history separately. If a real credential was ever committed, rotate it and handle history cleanup separately; adding `.gitignore` does not unpublish it.

Select only intended source paths in GitHub Desktop or with `git add PATH...`. Review staged files before pushing:

```sh
git diff --cached --stat
git diff --cached --check
git commit -m "Handoff through checkpoint 179: archive validation and whole-scan anchors"
git push -u origin handoff-179
```

Open a pull request, wait for applicable CI, inspect any failures and merge only after review. Push authorization belongs to your account; this environment has not authenticated or pushed. Never put a GitHub token in a remote URL saved in shared files.

## 3. Back up the existing service BEFORE changing it

In Render, open the existing service for `rift-q6qs.onrender.com`. Record its current Git commit, root directory, start/build commands and environment-variable NAMES (not public copies of their values). Preserve the existing domain. Take a consistent database backup using the existing database snapshot/recovery runbooks; keep encrypted backups off the web server and rehearse a restore. Do not download a live SQLite file casually while writes are in progress. A rollback of code is not a rollback of migrated data.

## 4. Configure Render as a Node web service

This is NOT a static website. The backend, private account API and persistence cannot be hosted by uploading frontend files to Filebin, GitHub Pages or a static host.

1. Connect Render to `notoknu/RIFT` using your account and select the reviewed merged branch/commit.
2. Use repository root if `package.json` is there. If your existing repository uses a subfolder, match that actual structure.
3. Build command: `npm ci --include=dev && npm run build`.
4. Start command: `npm run start:render`.
5. Node version: `22.23.5` (supported Node 22, at least 22.13.0). Use the lockfile.
6. Health-check path: `/healthz`.
7. Keep ONE web instance for this SQLite profile. Attach the persistent disk at `/var/data`, and provision the internal Redis/Key Value service. Review billing before adding or changing paid resources. Do not create a second Blueprint service by accident if you intend to update the existing service.
8. Use `render.yaml` as the reviewed configuration reference. Importing a Blueprint may provision billable resources and does not automatically modify your existing service or retain its hostname.

Required configuration from the template:

```text
NODE_ENV=production
RIFT_DEPLOYMENT_PROFILE=render
PUBLIC_ORIGIN=https://rift-q6qs.onrender.com
CRONOS_RPC_URL=https://evm.cronos.org
CREATOR_DB_DRIVER=sqlite
CREATOR_STORAGE_PERSISTENT=1
CREATOR_DB=/var/data/rift/creator.sqlite
INDEX_DB=/var/data/rift/wallet-index.sqlite
MARKET_INDEX_DB=/var/data/rift/market-index.sqlite
TERMINAL_INDEX_DB=/var/data/rift/terminal-market.sqlite
EXCHANGE_INDEX_DB=/var/data/rift/exchange.sqlite
COLLECTION_INDEX_DIR=/var/data/rift/collections
RIFT_PUBLIC_SNAPSHOT_DIR=/var/data/rift/public-snapshots
EXCHANGE_TRADING_ENABLED=0
PROJECT_UPDATES_ENABLED=0
TOKEN_HISTORY_MODE=disabled
INDEXER_ENABLED=0
INDEX_REGISTERED_COLLECTIONS=0
PIN_SPONSORED_BYTES=0
PIN_SPONSORED_FILES=0
```

Set `REDIS_URL` to the private connection string supplied by your actual internal Redis service. Do not publish it. Review Redis persistence/capacity and `noeviction` as specified by the template. A persistence flag alone does not create a durable disk.

Set `VITE_WALLETCONNECT_PROJECT_ID` to your own PUBLIC Reown project ID and allowlist the exact web origin in its dashboard; rebuild after changes. Explicitly empty disables WalletConnect. No private key belongs in any `VITE_*` value. The private local `.env.local` was intentionally omitted, so re-enter needed public settings in your dashboard. Review proxy CIDRs; never trust arbitrary forwarded headers or turn off abuse checks to fix proxy configuration.

Review `RENDER-DEPLOYMENT.md`, `.env.example`, and the relevant operation/security runbooks before configuring additional integrations. Existing real secrets belong in Render's secret environment settings only.

## 5. Deploy, verify and keep active

1. Review costs/configuration, then manually deploy the reviewed commit. The supplied template keeps automatic deploys off.
2. Watch build/start logs. Fix preflight errors; do not disable the checks. Confirm the writable persistent mount and Redis connectivity.
3. Check these endpoints in a browser or terminal:

```sh
curl -f https://rift-q6qs.onrender.com/healthz
curl -f https://rift-q6qs.onrender.com/api/v1/release
curl -f https://rift-q6qs.onrender.com/api/v1/product/capabilities
```

4. Confirm the release/commit actually matches the deployed build. Compare fresh frontend build information; do not infer synchronization from a green health check.
5. Test browsing, token search, optional public-RPC consent, error states, account login/logout and wallet disconnect without spending funds. For private projects, use disposable test content and verify saved revisions and exports preserve exact raw amounts.
6. Restart/redeploy once and confirm test records persist. Rehearse recovery from an independent backup. Check cookies, origin checks, CSRF and rate limits at the real HTTPS origin.
7. Configure monitoring, error alerts, independent encrypted backups and restore drills. Use an appropriate non-sleeping hosting plan if continuous availability is required; verify current provider pricing/limits. Do not use fake traffic to bypass hosting-plan restrictions.
8. Keep frontend, backend and APK compatible. Backend deployments do not replace bundled APK code; distribute a new APK for frontend/native changes. Preserve rollback builds and compatible database backups.

## 6. Install and test this APK

File: `RIFT-v28-preview-debug.apk`.

- Package: `io.rift.cronos.preview`; versionCode 28.
- Version name: `0.26.0-comparison-resilience-preview-debug`.
- Android 8.0 / API 26 minimum; target API 35.
- Backend: `https://rift-q6qs.onrender.com` (exact HTTPS origin).
- Android v2 APK signature verification passed; signer is Android Debug, not your production signing identity.
- Debug certificate SHA-256: `599df4a2608b52fe0e85f4edcdf5d236aeb181b97376163d67387ad83dd0e700`.
- No physical-device test or Play Store approval is claimed. No real-money use or production secrets in this debug application.

Transfer it to a test phone, verify the checksum, open with your chosen installer and follow Android security prompts. Do not disable device-wide protections. Test launch, networking, backend error handling, exports/downloads, offline behavior, account lifecycle, WebView updates and wallet-link return behavior with disposable data. See the device-acceptance documents in the source for more checks.

An old APK signed with another debug key cannot be updated in place with this one. Export needed local data first; uninstalling deletes local data. Never share or upload signing keystores.

Rebuild on your computer with JDK 17, Android platform 35/build-tools 35.0.0, Node 22 and accepted SDK licenses:

```sh
npm ci --include=dev
npm run android:prepare
# Set JAVA_HOME and ANDROID_HOME/ANDROID_SDK_ROOT to your installed tools.
npm run android:debug -- --origin https://rift-q6qs.onrender.com
```

Output: `android/app/build/outputs/apk/debug/app-debug.apk`. A rebuild may have a different debug signing certificate and APK hash. SDK/JDK tooling and license acceptance are not bundled inside the ZIP.

## 7. Production Android release is a separate task

Use an owner-controlled long-lived release signing key, private offline backup and secure CI secret handling. Implement/review release signing configuration (do not assume `assembleRelease` is signed), use a new monotonically increasing versionCode, build/verify the signed release APK or AAB, and complete physical-device/security review. Prepare privacy/data-safety disclosures and comply with current Play target-SDK/policy requirements; target 35 here is not a promise of current store eligibility. Do not reuse or publish this disposable debug signing key. Native wallet behavior remains experimental and not production approved.

## 8. What is still needed for “all active”

| Area | Required before activation |
|---|---|
| Private profiles/projects | Durable storage, exact origin/cookie checks, redeploy retention and successful restore acceptance |
| WalletConnect | Your domain-allowlisted public Reown ID, fresh build, real-device pairing/disconnect acceptance |
| Sponsored uploads | Real pinning-provider secret, funded finite quotas, retention/abuse controls and provider acceptance |
| Exchange/trading | Reviewed real contracts and runtime hashes, real index readiness, wallet/security and financial acceptance |
| Production charts/history | Accepted data provider, capacity/freshness/coverage and operational readiness |
| Background indexing | Reviewed start blocks/workloads, persistent worker ownership and recovery |
| Creator update submissions | Moderation, retention, appeals and operational acceptance |
| Native wallet | Independent security review, recovery/device acceptance and protected release signing |
| Missing roadmap features | Implementation and tests; no environment flag can create missing behavior |

`npm run deploy:render:all-features` currently fails by design. Do not override it to claim all features work. Start with the honestly limited preview, then admit each feature only after its requirements are satisfied.

## 9. Files and support boundaries

`RIFT-source-github-ready.zip` is source for an authenticated repository update. `RIFT-web-build.zip` is a frontend build snapshot, NOT a standalone full-stack service. `RIFT-whole-app.zip` combines source ZIP, web build ZIP, debug APK and these instructions. The source includes historical reports; use this guide and `CURRENT-IMPLEMENTATION.md` for the current handoff rather than treating old APK filenames as supplied artifacts.

The source sanitization check is heuristic and does not establish copyright ownership, absence of all secrets, audit-grade security, reproducible compilation, production readiness or completeness of external data. Filebin availability and expiry are outside the application's control.

## Handoff validation result

The sanitized staged source passed all 1,967 engineering tests and a frontend production build, reusing the installed locked dependency tree. Android assembleDebug succeeded; all 42 Android JVM unit tests passed. Android v2 APK signature verified. Physical-device acceptance, production approval, GitHub push and Render redeployment were NOT performed.
