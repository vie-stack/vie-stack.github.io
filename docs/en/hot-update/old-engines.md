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
- **The remote is one script.** Another `.js` file in the build, or an `import()` left in the script, would load code by URL, unverified: the CLI refuses both.
- **Give each kind of app a release folder of its own.** An app without `scriptRemotes()` refuses a plain script release, and one with it refuses an ES module release (`BAD_MANIFEST`), before a file is downloaded. The version that runs stays.
- **The signature check uses `crypto.subtle`**, which Chrome 53 has in `file:` pages. Where a page has none, pass [`crypto: webCrypto() || jsCrypto`](/hot-update/signatures).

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

For webOS 4, the example built with `preset: "webos4"` and opened from `file:` in headless Chrome without the built-ins Chrome 53 lacks: every script parses as ES2016 (so none has an `import()`), a stored version runs from IndexedDB, and from localStorage where IndexedDB refuses the writes, and a changed file is refused. An update taken [during the start](/hot-update/launch#at-start) runs in that start, or in the next one when the CDN is slow, and `jsCrypto` verifies without `crypto.subtle`. The same check passes in a desktop Chromium 53; it has not run on a TV yet.

## What only a real device can confirm

- `blob:` module loading and `import()` of `blob:` URLs on each platform's engine,
- `crypto.subtle` in `file:` pages (Tizen) and in webOS apps,
- IndexedDB persistence across app closes, and its quota,
- `XMLHttpRequest` of the built-in copy from the package,
- the `config.xml`, `appinfo.json` and WebView settings of [Platforms](/hot-update/platforms),
- the time to hash and verify a release on a slow TV.
