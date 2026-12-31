---
title: Old TV engines
description: What hot-update needs from Chromium 68, what CI tests, and what only a real device can confirm.
order: 13
---

The target is Chromium 68 and newer, like [`@js-stack/micro`](/micro/old-engines). webOS 4 (Chrome 53) works too, with [plain scripts](/hot-update/old-engines#webos-4).

- The package ships syntax Chromium 68 runs and calls no built-in newer than it (`pnpm legacy`).
- `blob:` module scripts, `import()` of a `blob:` URL, IndexedDB `getAllKeys`, `TextDecoder` and WebCrypto ECDSA are in Chromium 68. `jsCrypto` needs none of the last, nor `BigInt`.
- [`createAppUpdate` and `appIndexedDb`](/hot-update/apps#indexeddb) also work in an app built down to Chrome 53 (webOS 4): localStorage in place of an IndexedDB with no room for a bundle, and `crypto.subtle`, or `jsCrypto` without it.

## webOS 4: plain scripts {#webos-4}

webOS 4 is Chrome 53: no ES modules and no `import()`, and a packaged app there runs from `file:`. Build the host and every mini app with [`preset: "webos4"`](/micro/old-engines#webos-4), which writes plain scripts:

```js
// vite.config.js
export default defineConfig({
  base: "./",
  plugins: [
    microFederation({
      name: "news",
      preset: "webos4",
      exposes: { "./entry": "./src/entry.tsx" },
    }),
  ],
});
```

Then opt in to two parts in the shell:

```ts
import { scriptRemotes } from "@js-stack/hot-update/script";
import { localStorageFallback } from "@js-stack/hot-update/local-storage";

const updates = createHotUpdate({
  // ...the usual options
  moduleEnv: scriptRemotes(),
  store: localStorageFallback({ name: "com.example.tv" }),
});
```

- **The CLI needs no option.** `hot-update build` reads the type of the remote entry from `mf-manifest.json` (`"global"`, `"var"`, `"window"` or `"self"`) and records it in the signed manifest: `remoteType: "script"`, and `globalName`, the global the script sets. A SystemJS remote is refused: Vite does not build one.
- **The checks are the same.** The signature of the manifest, then the size and SHA-256 of every file, and only then a script tag runs the remote entry, from a `blob:` URL of the checked bytes. The page's CSP needs `script-src blob:`, as for ES modules.
- **The remote is one script, or several** with [`split: true`](/micro/old-engines#split). Every file is in the signed manifest, stored before the version is used, and checked before any code runs; a lazy part runs from its checked bytes, with no network. An update downloads only the files that changed, so not the libraries when only your code did. `scriptRemotes()` runs both kinds, and an app goes from one to the other by an update.
- **What the CLI refuses:** a `.js` file the remote entry does not list, a listed one that is missing or was not written by `split`, a link to a file the release does not have, and an `import()` left in a script, which would load code by URL, unverified.
- **A lazy part that throws** rejects its `import()`: the app shows it. The version is not marked bad for it. One that throws while the mini app loads counts as a load that failed, as in one script.
- **Give each kind of app a release folder of its own.** An app without `scriptRemotes()` refuses a plain script release, and one with it refuses an ES module release (`BAD_MANIFEST`), before a file is downloaded. The version that runs stays.
- **The signature check uses `crypto.subtle`**, which Chrome 53 has in `file:` pages. Where a page has none, pass [`crypto: webCrypto() || jsCrypto`](/hot-update/signatures).

### Compiled code kept between launches {#cached-scripts}

Chromium stores the compiled code of a script beside its entry in the HTTP cache. A script from a `blob:` or `file:` URL, `eval` or a script's own text has no such entry, so it is compiled at every launch. `cachedScripts()` runs the remote entry from its URL on the CDN instead, out of the HTTP cache:

```ts
import { cachedScripts } from "@js-stack/hot-update/cached-script";

const url = "https://cdn.example.com/news/";
const updates = createHotUpdate({
  // ...as above, without `moduleEnv: scriptRemotes()`
  url,
  ...cachedScripts({ url }),
});
```

In a desktop Chromium 53, with a remote entry of 1.27 MB, compiling it took 127 ms at each launch from `blob:`, and 10 ms from the third launch on with `cachedScripts()` (medians of 9 launches). The first screen came after 1406 ms in place of 1456 ms: the rest of a launch does not change, so measure yours. It has not run on a TV yet: whether packaged apps there keep an HTTP cache decides the gain.

- **The checks stay.** The signature, and the stored copy of every file, are checked as before. The script tag has the signed SHA-256 as its `integrity`: the engine runs those bytes or none.
- **It needs no network at a launch.** The download puts the file in the HTTP cache. When the engine dropped it, has other bytes, or does not give the script in time, the stored copy runs in that launch, and the file is put in the cache again later. The built-in copy gains too when its version is on the CDN.
- **The CDN** must serve `files/` with `Access-Control-Allow-Origin` and a `max-age` of a day or more (`Cache-Control: public, max-age=31536000, immutable`). With less, the stored copy runs.
- **The CSP** needs the CDN in `script-src`: `hot-update csp --cdn <origin> --cached-scripts`.
- **It is for one script.** Of a mini app built with `split`, only the small `remoteEntry.js` runs from its URL, and the other files are compiled at every launch. Choose `split` when much of the app is lazy, `cachedScripts()` when little is and your TVs keep an HTTP cache.
- **Build the mini app with this version of `@js-stack/micro` or newer.** An older build runs from the stored copy.
- The engine stores the compiled code at the second launch of a version, when it comes within three days of the first, and uses it from the next one on.

| Option | Default | What it does |
| --- | --- | --- |
| `url` | (required) | The release folder on the CDN: the `url` of `createHotUpdate`. |
| `filesDir` | `"files"` | The name of its folder of files: the `filesDir` of `createHotUpdate`. |
| `timeout` | `500` | Milliseconds the script has to come from the HTTP cache; then the stored copy runs. |
| `warmAfter` | `10000` | Milliseconds after a stored copy ran at which its file is put in the HTTP cache. |

### Where IndexedDB has no room {#local-storage}

A packaged app on webOS 4 refuses IndexedDB writes over a size that changes from run to run. `localStorageFallback()` keeps versions in the same database as `indexedDbStore()` until a write fails or gets no answer in time. It then goes on in localStorage, for good. The versions in use are copied and read back before IndexedDB is emptied, so the running one is not lost.

- **localStorage takes 8 MB of files in all:** the running version and the next one, at 4 MB each. An update with no room is refused (`STORE_FAILED`).
- When IndexedDB answers no read, that launch runs the built-in copy and stores nothing. From the third such launch in a row, localStorage is used.

| Option | Default | What it does |
| --- | --- | --- |
| `name` | `"js-stack-hot-update"` | The database name, and the start of the keys. Packaged apps on webOS 4 share one storage: give each app its own. |
| `indexedDB` | the page's | The IndexedDB factory. |
| `localStorage` | the page's | The storage used where IndexedDB has no room; `null` for none. |
| `storageTimeout` | `2000` | Milliseconds IndexedDB has to answer a call; the write of a file has five times that. |

## What CI tests

Unit tests (Vitest, fake IndexedDB) for manifest verification, signatures (WebCrypto and the JavaScript fallback against Node's signatures), version selection, rollout, rollback, compat refusal, the CLI and the link rewriting.

The example in headless Chrome (current version):

- the built-in copy, the download, and a restart on the stored version from `blob:` modules with no file fetched,
- an offline start,
- a tampered manifest and a tampered file refused,
- the rollback of a version that never calls `markReady()`,
- "needs store update", the kill switch,
- the JavaScript crypto,
- both versions under the CSP of `hot-update csp`.

For webOS 4, the example built with `preset: "webos4"` and opened from `file:` in headless Chrome without the built-ins Chrome 53 lacks: every script parses as ES2016 (so none has an `import()`), a stored version runs from IndexedDB, and from localStorage where IndexedDB refuses the writes, and a changed file is refused. A version whose script throws, a newer built-in version with no network, the way back to it, and a script from the HTTP cache are checked too. An update taken [during the start](/hot-update/launch#at-start) runs in that start, or in the next one when the CDN is slow, and `jsCrypto` verifies without `crypto.subtle`. The same check passes in a desktop Chromium 53.

A packaged app on a webOS 4.10 TV ran the download, an update during the start, the next start, no network, a wrong key, a changed byte, a remote that throws and one that never shows its first screen. There, checking the signature with `crypto.subtle` took 13 ms, then 5 to 6 ms, and the SHA-256 of 989 KB 7 to 9 ms. With `jsCrypto` they took 158 ms, then 68 to 105 ms, and 313 to 368 ms.

## What only a real device can confirm

- `blob:` module loading and `import()` of `blob:` URLs on each platform's engine,
- `crypto.subtle` in `file:` pages (Tizen) and in webOS apps,
- IndexedDB persistence across app closes, and its quota,
- `XMLHttpRequest` of the built-in copy from the package,
- the `config.xml`, `appinfo.json` and WebView settings of [Platforms](/hot-update/platforms),
- the time to hash and verify a release on a slow TV.
