# Local Android debug candidate — not release or device acceptance

The supported npm path requires an **explicit backend origin**. It does not silently use the inherited Gradle default. Direct Gradle invocations are outside this guarded npm path.

## Prerequisites supplied by the operator

- JDK 17 or 21, optionally selected through `JAVA_HOME`.
- Android SDK platform 35 and build-tools 35.0.0, selected through `ANDROID_SDK_ROOT` or `ANDROID_HOME`.
- Appropriate SDK licences already accepted by the operator; these scripts never accept licences or install a toolchain.
- Network access for the checksum-pinned Gradle 8.9 wrapper distribution and configured Maven dependencies. Dependency authenticity/offline availability is not certified by readiness.

## Commands

```sh
npm run android:prepare
npm run android:readiness -- --origin https://your-explicit-backend.example
npm run android:debug -- --origin https://your-explicit-backend.example
```

Use an origin only, without a trailing slash, path, credentials, fragment, query or non-default port. A deliberately non-routable `https://rift-preview.invalid` origin can be selected for offline-only debugging; it is explicitly warned about and is not connected-backend acceptance.

Preparation builds the frontend and replaces only the generated bundled web assets. Readiness is read-only and rejects missing prerequisites, stale source/build/bundle identities, missing/changed/extra web assets, asset symlinks, changed expected wrapper distribution URL/checksum properties, and invalid/out-of-bounds native snapshots. The frontend source fingerprint and native snapshot have distinct documented scopes. Native snapshots exclude signing keys, local.properties, dependencies, toolchains, tests and generated output.

Debug build calls only `assembleDebug`, with SDK auto-download disabled, rerun tasks and build cache disabled. Gradle's existing debug signing behavior is unchanged; no production signing configuration is supplied by these scripts. No device install, release task, publication or deployment is requested.

After a successful invocation only, the script checks that source/native snapshots are unchanged, bounds and hashes the resulting debug APK, and writes a unique `android-debug-build-*.json` observation under the sibling `RIFT-records` directory. A failed post-build check exits nonzero and does not emit a matched observation. An existing output file is never itself credited as a successful new build. The observation is not APK signature verification, reproducible compilation, independent security review, physical-device acceptance or release authority.

## Actual workspace probe (continuations 165–168)

Only Java 11 is installed; no Android SDK is configured. The guarded debug invocation exits before Gradle with JDK/SDK blockers. Frontend assets and separate native identity checks pass after preparation, but **no current APK or successful build observation was produced**. Desktop Chromium bundled-asset/CSP smoke tests are not Android WebView or physical-device acceptance.
