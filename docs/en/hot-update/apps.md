---
title: Desktop and phone apps
description: Updates of the whole web bundle of the macOS, Windows, Linux, Android and iOS apps that tvs builds, checked at launch, signed and rolled back on failure.
order: 16
---

`@js-stack/hot-update/tauri` updates the **whole web bundle** of an app that [`tvs`](/cli/) builds for macOS, Windows, Linux, Android and iOS (Tauri 2), between store releases. The mini apps of a TV app use the [shell](/hot-update/shell) instead; both share the keys, the signatures, the channels, the rollout and the kill switch.

It is opt-in: `hotUpdate` in `tvs.config.ts` adds a small native plugin to the app, and the page imports `@js-stack/hot-update/tauri` (about 4.3 KB min+gzip). An app without them has none of its code.

## How a launch runs {#launch}

<ol class="steps">
<li><strong>The check comes first.</strong> Before the app starts, <code>boot()</code> reads the channel's signed manifest (<code>&lt;url&gt;&lt;channel&gt;.json</code>), checks its signature and decides what to run.</li>
<li><strong>A new bundle runs this launch.</strong> When the channel names another version, its files are downloaded, each one checked against its size and SHA-256, and written to the app's data folder. The page then reloads on the new bundle before the app has drawn anything. All of it within <code>bootTimeout</code> (default 5 s).</li>
<li><strong>Slow network: the next launch.</strong> A check or download that takes longer goes on in the background while the app starts on the bundle it has; the new one runs from the next launch (or at <code>applyNow()</code>).</li>
<li><strong>Offline.</strong> The check fails at once and the app starts on the newest bundle it kept, else on the one built into it.</li>
<li><strong>The new bundle proves it starts.</strong> It calls <code>markReady()</code> once it has drawn. Without it within <code>readyTimeout</code> (15 s), or after <code>maxStarts</code> (2) launches without it, the native side marks it bad and goes back to the previous bundle, else the built-in one. A bundle marked bad is never taken again on that device.</li>
</ol>

Which version runs: the one the channel names, newer or older than the running one (a rollback), but never older than the bundle built into the app (a store update is never undone), never one that needs a newer app than it is (`minShell`), never one that failed on this device, and only within the rollout percent. The kill switch goes back to the built-in bundle. A manifest with a lower `seq` than one seen before is refused (`STALE`). A store update of the app drops every downloaded bundle: the built-in one of the new app runs, and the next check takes a newer bundle only if the channel has one.

## Set it up {#setup}

1. Add the package and turn it on in `tvs.config.ts`:

   ```bash
   pnpm add @js-stack/hot-update
   ```

   ```ts
   export default defineConfig({
     // ...
     hotUpdate: { minShell: "1.0.0" },
   });
   ```

   `tvs` then builds the plugin into the desktop and phone projects on every build and run. See [Hot updates in tvs](/cli/#hot-updates) for the options.

2. Make a key once (see [Keys and rotation](/hot-update/keys)): the private key goes to your CI as a secret, the public key into the app's build.

   ```bash
   pnpm exec hot-update keygen --out ~/keys
   HOT_UPDATE_PRIVATE_KEY="$(cat ~/keys/default.private.pem)" pnpm exec hot-update public-key
   ```

3. Call `boot()` first in the app's entry, and `markReady()` after the first frame:

   ```ts
   import { createAppUpdate, isTauri } from "@js-stack/hot-update/tauri";

   const updates = isTauri()
     ? createAppUpdate({
         url: "https://cdn.example.com/updates/",
         channel: "production",
         publicKeys: { default: { kty: "EC", crv: "P-256", x: "...", y: "..." } },
       })
     : undefined;
   await updates?.boot(); // may reload the page on a new bundle: then it never resolves
   startTheApp();
   onFirstFrame(() => updates?.markReady());
   ```

   Import it only in the desktop and phone apps (a dynamic `import()` behind `isTauri()` or `"__TAURI_INTERNALS__" in window`), so the web build and the TV packages carry none of it.

## Releases by tag {#releases}

A release is a git tag. On a tag `v1.4.2`, CI builds the web app at that commit and signs it:

```bash
HOT_UPDATE_PRIVATE_KEY=... pnpm exec tvs release --version v1.4.2 --channel production
```

`tvs release` runs the web build (not with `--skip-web`), then writes the release folder (`hotUpdate.out`, default `<outDir>/updates`):

| Path | What |
| --- | --- |
| `files/<sha256>.<ext>` | every file of the web build, by its SHA-256 (source maps and dotfiles left out) |
| `versions/1.4.2.json` | the bundle: its version, entry page, `minShell` and files |
| `production.json` | the one JSON per channel the apps read, signed, naming 1.4.2 |

Publish the folder as it is on a static host, next to the web build, **keeping its old files**: an app on an older version and a rollback need them. `hot-update build-app` does the same as `tvs release` without `tvs`. Use one channel per audience: a `test` channel that only test builds follow keeps a test release away from users.

The host must send CORS headers that allow the app's origin (`*` is simplest; the files are public and signed). An app with a Content-Security-Policy needs the host in `connect-src`. Nothing of a bundle is loaded by the webview from the host: the page reads each file, checks it, and hands it to the native side, which serves it.

## Rollback {#rollback}

- **By the publisher:** sign the channel again for a version published before. Its `seq` is higher, so the apps take it; an app that still keeps that bundle (the one before its current one) goes back to it with no download, others download it again:

  ```bash
  HOT_UPDATE_PRIVATE_KEY=... pnpm exec hot-update publish --out dist-tv/updates --channel production --version 1.4.1
  ```

- **On the device:** a bundle that does not call `markReady()` in time is rolled back by the native side, which works even when the page's scripts do not. `launch().rolledBack` says from which version and why (`not-ready`, `failed-starts`, `missing`, `native-changed`).
- **Kill switch:** `--kill-switch` on a release sends every app back to its built-in bundle until a release without it.

## What needs a store update {#store-update}

A hot update changes the web bundle only. The native side (Rust, plugins, permissions, `tauri.conf.json`, the app's icons and name) changes only with a store release. A bundle that needs a newer native side sets `minShell` (`hotUpdate.minShell` in `tvs.config.ts`) to the first app version that has it; older apps report `needs-store-update` and keep their bundle.

## How it fits each platform {#platforms}

- **Same origin.** The plugin serves the files of the active bundle at the app's own origin (`tauri://localhost` on macOS, iOS and Linux, `http://tauri.localhost` on Windows and Android) in place of the built-in ones, before any script runs. Routes, storage, cookies, IPC and workers work as before, and the app's CSP does not change.
- **Stored on disk, not in IndexedDB.** The copy is a folder of the app's data (`<app data>/hot-update/bundles/<version>/`, the choice in `boot.json`): on Windows `%APPDATA%\<identifier>\hot-update\`, on macOS `~/Library/Application Support/<identifier>/hot-update/`, on Android and iOS the app's private storage. IndexedDB would leave nothing for the native side to serve before the page runs.
- **No remote scripts.** The webview never loads code from the host, so no store rule on downloaded code is met by a remote `<script>`; check the [store policies](/hot-update/store-policies) anyway.
- **TV apps** keep the mini app flow: a new version runs from the next launch (see [Choosing the version at launch](/hot-update/launch)).

## Options {#options}

| Option | Default | What |
| --- | --- | --- |
| `url` | required | The release folder: `<url><channel>.json`, `<url>files/...`. |
| `channel` | `"production"` | The channel to follow. |
| `publicKeys` | required | The public keys by key id. |
| `bootTimeout` | `5000` | How long `boot()` waits for a new bundle before the app starts. |
| `apply` | `"next-launch"` | What a later `check()` does with a new bundle: keep it for the next launch, or `"now"` (reload at once). |
| `app` | the native identifier | The app id the bundles are signed for; pass `tvs`'s `hotUpdate.app` (else its `id`) when they differ. |
| `deviceId` | random, kept | The id for staged rollouts. |
| `crypto` | `crypto.subtle` | The crypto to verify with. |
| `read` | `fetch`, `no-cache` | Reads a URL's bytes. |
| `onStatus` | none | Called with every status change. |

The object has `boot()`, `check()`, `markReady()`, `applyNow()`, `status()` and `launch()` (the version running, `"builtin"` or `"stored"`, the native version, and `rolledBack` when the native side rolled back).

## Statuses {#statuses}

`idle`, `checking`, `downloading`, `up-to-date`, `ready` (stored, runs from the next launch), `applying` (the page reloads on it), `needs-store-update`, `not-in-rollout`, `rejected` (failed on this device before), `killed`, `error` with a `HotUpdateError` (`BAD_MANIFEST`, `BAD_SIGNATURE`, `STALE`, `BAD_FILE`, `DOWNLOAD_FAILED`, `NO_CRYPTO`, `STORE_FAILED`; see [Statuses and errors](/hot-update/statuses)).

## Tested, and limits {#limits}

- Unit tests run the launch choice, the manifest checks, the release folder and its rollback, and `createAppUpdate` against a fake native side and host: a new bundle at launch, a slow one kept for the next launch, a file that does not match its hash, a bundle that needs a newer app, the built-in bundle and the kill switch, a replayed manifest, a rollback by the native side. The plugin's launch choice and rollback have Rust unit tests.
- The stack repository's CI builds the renderer bench's Android and iOS apps with the plugin in.
- A bundle is downloaded whole: files already on the device are not reused across versions. After `markReady()` an app keeps the running bundle, the one before it and one waiting for the next launch, and deletes the others; a store update deletes them all.
