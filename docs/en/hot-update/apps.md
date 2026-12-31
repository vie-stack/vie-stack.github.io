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
<li><strong>Slow network: the next launch.</strong> A check or download that takes longer goes on in the background while the app starts on the bundle it has; the new one runs from the next launch (or at <code>applyNow()</code>). The manifest itself has <code>checkTimeout</code> (1.5 s) of that time, so a launch with nothing new never waits longer for a slow network.</li>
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
- **Stored on disk first.** The copy is a folder of the app's data (`<app data>/hot-update/bundles/<version>/`, the choice in `boot.json`): on Windows `%APPDATA%\<identifier>\hot-update\`, on macOS `~/Library/Application Support/<identifier>/hot-update/`, on Android and iOS the app's private storage. When that folder cannot be used, IndexedDB can keep the bundle instead (see [IndexedDB as a fallback](#indexeddb)).
- **No remote scripts.** The webview never loads code from the host, so no store rule on downloaded code is met by a remote `<script>`; check the [store policies](/hot-update/store-policies) anyway.
- **TV apps** keep the mini app flow: a new version runs from the next launch (see [Choosing the version at launch](/hot-update/launch)).

## IndexedDB as a fallback {#indexeddb}

`@js-stack/hot-update/app-indexeddb` is an opt-in second store. The app data folder comes first. IndexedDB keeps a bundle when that folder cannot: the plugin is missing or fails, the disk is full, or a write fails. It is also the whole store of a target without the native piece.

```ts
import { createAppUpdate } from "@js-stack/hot-update/tauri";
import { appIndexedDb } from "@js-stack/hot-update/app-indexeddb";

const updates = createAppUpdate({
  url: "https://cdn.example.com/updates/",
  publicKeys: { default: { kty: "EC", crv: "P-256", x: "...", y: "..." } },
  // version: the version of the bundle built into the app
  native: appIndexedDb({ app: "com.example.app", version: "1.4.0" }),
});
```

- **When it switches.** IndexedDB is used when the native side's state cannot be read (it is then the only store for that launch), or when a bundle's files or its commit fail there: the bytes, already verified, are written to IndexedDB instead. It stays in use while it holds the bundle that runs or the next one.
- **Where IndexedDB has no room for a bundle, localStorage takes its place.** In a packaged app on webOS 4 (seen on an LG 55UM7300PTA, webOS 4.10, Chrome 53, a `file:` page), IndexedDB opens and reads, but a write over some size fails with `QuotaExceededError`, and that size changes from run to run: 200 KB refused and 100 KB taken in one, one byte refused in another. So before a bundle is downloaded the store tries a write as large as the bundle (4 MB at most), and when that one or any later write fails (or the page has no IndexedDB) it goes on in localStorage, with no setting. The bundle that runs moves there too: it stays the current one, and the one a failed update goes back to. Its copy in IndexedDB is deleted only once the one in localStorage reads back as written. See [the size limit](#localstorage).
- **A slow launch has two stores in one page.** When the check answers after `boot()` stopped waiting for it, the built-in page and the stored bundle it opened both store the new bundle. Their calls run one after another, and the bundles move to localStorage once. The launch waits for the check once: the stored bundle's own `boot()` resolves at once, and its check goes on in the background.
- **IndexedDB that never answers does not hold the launch.** Every call has a time limit (`storageTimeout`), and the bundle to run is read before anything is written. A write with no answer counts as refused: the bundles move to localStorage. When a read has none, that launch runs the built-in bundle and stores nothing new, as a bundle may still be there; the next launch tries again, and from the third in a row with no answer localStorage is used. Such a launch does not count against a bundle on trial.
- **Give each app its own `name` on webOS 4.** Packaged apps share one IndexedDB area there, so two apps with the same database name would read each other's bundles.
- **How a stored bundle runs.** The native side cannot serve it, so the built-in page opens first and `boot()` puts the stored bundle in its place. Every file becomes a `blob:` URL, rewritten at the links the CLI recorded (as a mini app's chunks are), and the bundle's entry page replaces the document. Its own `boot()` then resolves in the same page.
- **Which bundles can.** Only a bundle built with every link recorded: `hot-update build-app` and `tvs release` record the links of its `.js`, `.mjs` and `.css` files and set `blob: true` in the signed bundle. A computed `import()`, an absolute URL, or a style sheet a script names by its path (Vite's preload helper adds a lazy chunk's CSS that way: set `build.cssCodeSplit: false`) is a warning there, and such a bundle is only ever kept in the app data folder. Other files the code names by a path in a string (a `fetch`, an image `src` set at run time) load from the app as installed.
- **The same rules.** The signature and every SHA-256 are checked before anything is kept. The launch choice, the trial, `markReady()`, `readyTimeout`, `maxStarts`, `minShell`, never going below the built-in version, failed bundles marked bad, and a store update dropping every stored bundle all work as they do on the native side. The page's own timer does the native watchdog's job.
- **CSP.** An app with a Content-Security-Policy needs `blob:` in `script-src`, and in `style-src` and `img-src` (or `default-src`). Nothing more.
- **Size.** About 5.6 KB gzipped on top of `./tauri`. An app that does not import it pays nothing for it.

| Option | Default | What |
| --- | --- | --- |
| `app` | required | The app id the bundles are signed for. |
| `version` | required | The built-in bundle's version (the native one is used when the plugin answers). |
| `native` | `tauriBridge()` | The native side tried first; `null` for IndexedDB only. |
| `readyTimeout` | `15000` | Milliseconds a new bundle has to call `markReady()`. |
| `maxStarts` | `2` | Launches without `markReady()` before a rollback. |
| `name` | `"js-stack-hot-update-app"` | The database name, and the start of the localStorage keys. |
| `storageTimeout` | `2000` | Milliseconds IndexedDB has to answer a call; five times that to write a file. At launch two calls can wait that long: keep `bootTimeout` over twice this. |
| `localStorage` | the page's | Keeps bundles of at most 4 MB where IndexedDB has no room for them; `null` for none. |

### The size limit in localStorage {#localstorage}

- **A bundle may have at most 4 MB of files** (4,194,304 bytes, as they are, not compressed). A larger one is refused before it is downloaded (`STORE_FAILED`), and the app stays on the bundle it has.
- **Leave it the room.** A browser gives a page 10 MB of localStorage. The running bundle and the next one are there together and take up to 9 MB of it, so keep what the app itself stores there under 1 MB.
- **Two bundles only:** the one that runs and the next one. When a new bundle is downloaded the others are deleted.
- **No room there either:** the app starts, and no bundle is kept.

## Options {#options}

| Option | Default | What |
| --- | --- | --- |
| `url` | required | The release folder: `<url><channel>.json`, `<url>files/...`. |
| `channel` | `"production"` | The channel to follow. |
| `publicKeys` | required | The public keys by key id. |
| `bootTimeout` | `5000` | How long `boot()` waits for a new bundle before the app starts. |
| `checkTimeout` | `1500` | How long of that the manifest has: a later one lets the app start at once, and the check goes on in the background. |
| `apply` | `"next-launch"` | What a later `check()` does with a new bundle: keep it for the next launch, or `"now"` (reload at once). |
| `app` | the native identifier | The app id the bundles are signed for; pass `tvs`'s `hotUpdate.app` (else its `id`) when they differ. |
| `deviceId` | random, kept | The id for staged rollouts. |
| `crypto` | `crypto.subtle` | The crypto to verify with. |
| `read` | `fetch`, `no-cache` | Reads a URL's bytes: `(url, fresh?)`, where with `fresh` no cache may answer. |
| `native` | Tauri's IPC | The store: the native side, or `appIndexedDb()` for [IndexedDB as a fallback](#indexeddb). |
| `onStatus` | none | Called with every status change. |

The object has `boot()`, `check()`, `markReady()`, `applyNow()`, `status()` and `launch()` (the version running, `"builtin"` or `"stored"`, the native version, and `rolledBack` when the native side rolled back).

## Statuses {#statuses}

`idle`, `checking`, `downloading`, `up-to-date`, `ready` (stored, runs from the next launch), `applying` (the page reloads on it), `needs-store-update`, `not-in-rollout`, `rejected` (failed on this device before), `killed`, `error` with a `HotUpdateError` (`BAD_MANIFEST`, `BAD_SIGNATURE`, `STALE`, `BAD_FILE`, `DOWNLOAD_FAILED`, `NO_CRYPTO`, `STORE_FAILED`; see [Statuses and errors](/hot-update/statuses)).

## Tested, and limits {#limits}

- Unit tests run the launch choice, the manifest checks, the release folder and its rollback, and `createAppUpdate` against a fake native side and host: a new bundle at launch, a slow one kept for the next launch, a file that does not match its hash, a bundle that needs a newer app, the built-in bundle and the kill switch, a replayed manifest, a rollback by the native side. The plugin's launch choice and rollback have Rust unit tests.
- The IndexedDB fallback has unit tests too: no plugin, a disk that cannot be written, a working native side that leaves IndexedDB empty, a bundle run from `blob:` URLs in the built-in page, the rollbacks for a missing `markReady()` and for failed starts, bundles whose links leave them or were not all recorded, and an IndexedDB that refuses every write, writes over a size, or one in the middle of a bundle (the bundle kept in localStorage and run from it, the running bundle moved with it, the size limit, a full localStorage), and a changed file among several on their way (nothing of its bundle is left), and two stores in one page, in every order of their calls, and each call of IndexedDB in a launch never answered.
- The stack repository's CI builds the renderer bench's Android and iOS apps with the plugin in.
- A bundle is downloaded whole: files already on the device are not reused across versions. After `markReady()` an app keeps the running bundle, the one before it and one waiting for the next launch, and deletes the others; a store update deletes them all.
