# Publishing an official mobile download

The public page is **/download**. A null platform entry means no public installer; website and help links remain available without an account. Never use a local developer build, CI artifact or unverified release. Signing and automated tests establish neither physical-device compatibility nor exam readiness.

## Choose the Android release channel

| Channel | Public GitHub release | Version-specific tag | Exact APK filename |
| --- | --- | --- | --- |
| `beta` | Published, marked **prerelease** | `android-v<VERSION>-<BUILD>-beta` | `NeuroClass-<VERSION>-<BUILD>-beta-release.apk` |
| `stable` | Published, **not** a prerelease | `android-v<VERSION>-<BUILD>` | `NeuroClass-<VERSION>-<BUILD>-release.apk` |

VERSION and BUILD are the actual numeric Android versionName and versionCode. For example, version 2.0.0, build 20 on beta uses `android-v2.0.0-20-beta`. The channel is separate from the APK's embedded version. Both channels use a **non-debuggable, release-signed APK**. A prerelease is never an alias for the mutable latest release or a debug build.

1. Build from a reviewed Flutter commit using the owner's approved release keystore. Do not store private keys, passwords, signing configuration or service tokens in this web repository.
2. Inspect the final APK using Android SDK tools: verify package `com.app.neuroclassmobile`, version name, version code and a **non-debuggable** manifest. Run `apksigner verify --verbose --print-certs <apk>` and compare the signing certificate SHA-256 to the approved public signer fingerprint from an independent source. File SHA-256 and signer SHA-256 are different values. Filename or build mode alone does not establish that the release is correctly signed.
3. For **beta**, record whether physical-device QA has actually passed; if not, use `deviceQaPassed: false`. This page labels beta as early access, for practice only, not for graded/protected exams. Before **stable**, document successful installation, launch, sign-in, ordinary classroom workflows, accessibility and the intended update path on supported physical devices; verify any separately advertised exam workflows before recommending them. Do not mark physical QA passed based on CI/emulation or signing alone.
4. Check an older install's signer before claiming it can be updated. A different signing key without a supported rotation prevents an in-place update. Never instruct users to bypass system warnings or uninstall without safeguarding local work. A failed upgrade can be handled by continuing on the website.
5. Publish the correctly named immutable asset in a public, non-draft release in **chinmaystudio/neuroclass_app** with its channel as above. No `latest`, old `apk-v1`, shorteners, CI artifacts, private URLs, branch URLs or external mirrors. Do not replace a published asset; use a new version/build.
6. Retrieve the public asset **without credentials**. Check size, SHA-256, signature, package and non-debuggable flag on those bytes. Verify GitHub's release status, tag, filename and source commit. Only then should an authorized maintainer populate `android` in `frontend/config/mobileReleases.ts` with:
   - `channel: 'beta' | 'stable'`, `verified: true`, `nonDebuggable: true`, `deviceQaPassed: boolean` (stable requires true)
   - `packageName`, `version`, positive integer `build`, positive integer `bytes`, actual 64-hex `sha256`, actual 64-hex `signerSha256`, 40-hex `sourceCommit`, `tag`, `asset`
   - No URL field; the site constructs the exact official asset URL. These fields record the maintainer's checks, not a live signature scanner.

## iOS and checks

For iOS, independently verify the official publisher, app identity, version and availability on Apple's public App Store. Only then set `ios` with `verified: true`, the actual numeric `appStoreId` and `version`. Android beta or stable availability does not make iOS available.

Run `npm run lint`, `npm run build`, `node scripts/verify-search.mjs`, `node scripts/verify-privacy.mjs` and `npm exec -- tsx scripts/verify-mobile-download.ts`. Check the built page and mobile navigation after deployment; test the exact public download, its channel and warnings again. If an artifact is missing, revoked or fails verification, clear its entry and redeploy rather than leaving a misleading link.
