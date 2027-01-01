---
title: Releases and the CLI
description: Build, sign, verify and publish releases with the hot-update CLI, and what the release folder holds.
order: 4
---

## A release, step by step

```bash
# Once: a key pair (keep the private key out of git; give it to CI as a secret).
pnpm exec hot-update keygen --out ~/keys --key-id 2026-01

# Each release, in CI: build the mini app, then build, sign and publish it on a channel.
vite build
HOT_UPDATE_PRIVATE_KEY="$(cat ~/keys/2026-01.private.pem)" HOT_UPDATE_KEY_ID=2026-01 \
  pnpm exec hot-update build --dir dist --out release/news --version 1.5.0 --channel beta
pnpm exec hot-update verify --out release/news --channel beta --public-key ~/keys/2026-01.public.json
# Upload release/news/ to the CDN (keep the files already there).

# Later: promote to production for 10% of devices, then everyone.
pnpm exec hot-update publish --out release/news --channel production --version 1.5.0 --rollout 10
pnpm exec hot-update publish --out release/news --channel production --version 1.5.0
```

<ol class="steps">
<li><div class="box"><b><code>vite build</code></b><span>the mini app, with the <a href="/hot-update/mini-app-build">release settings</a>.</span></div></li>
<li><div class="box"><b><code>hot-update build</code></b><span>hashes every file, records the links between them, writes the version and, with <code>--channel</code>, signs that channel's manifest.</span></div></li>
<li><div class="box"><b><code>hot-update verify</code></b><span>checks the channel's signature and every file against it, with the public key.</span></div></li>
<li><div class="box"><b>Upload</b><span>the release folder to the CDN, keeping the files already there.</span></div></li>
<li><div class="box"><b><code>hot-update publish</code></b><span>points a channel at a built version, with a rollout percent or the kill switch, and signs it.</span></div></li>
</ol>

## The built-in copy

The **built-in copy** is a release folder too, published on the channel `builtin` and shipped in the store package (for example in Vite's `public/builtin/news/`):

```bash
pnpm exec hot-update build --dir dist --out public/builtin/news --version 1.4.0 --channel builtin
```

The shell's `builtin` option points at it (`"./builtin/news/"`).

## The CLI

```text
hot-update keygen  --out <dir> [--key-id <id>]
hot-update build   --dir <built mini app> --out <release folder> --version <v>
                   [--channel <name>] [--rollout <0-100>] [--kill-switch] [--min-shell <v>]
                   [--app <name>] [--files-dir <name>] [--readable-names] [--channel-in-files]
                   [--key-id <id>] [--key-file <file>]
hot-update publish --out <release folder> --channel <name> --version <v>
                   [--rollout <0-100>] [--kill-switch] [--key-id <id>] [--key-file <file>]
                   [--files-dir <name>] [--channel-in-files]
hot-update verify  --out <release folder> --channel <name> --public-key <file>
                   [--files-dir <name>] [--channel-in-files]
hot-update csp     --cdn <origin> [--html <built index.html>]
```

| Command | What it does |
| --- | --- |
| `keygen` | Writes a P-256 key pair: `<id>.private.pem` (mode 600) and `<id>.public.json`. See [Keys](/hot-update/keys). |
| `build` | Turns a built mini app into a version of the release folder; with `--channel`, also signs that channel. `--min-shell` sets the oldest shell that may run it; `--app` defaults to the federation name in the build. |
| `publish` | Signs a channel manifest for a version already built, with `--rollout` and `--kill-switch` (see [Channels](/hot-update/channels)). |
| `verify` | Checks a channel's signature and every file it lists, as a device would. |
| `csp` | Prints the Content-Security-Policy the store package needs (see [Platforms](/hot-update/platforms)). |

The private key comes from `HOT_UPDATE_PRIVATE_KEY` (the PEM text, or its base64), or a file (`--key-file`, `HOT_UPDATE_PRIVATE_KEY_FILE`); the key id from `--key-id` or `HOT_UPDATE_KEY_ID`.

## The release folder

Upload it as it is; keep old `files/`, devices may still need them.

```text
<out>/files/<sha256>.<ext>      every file by content: cache forever (immutable)
<out>/versions/<version>.json   each built version, unsigned (publish signs it for a channel)
<out>/<channel>.json            the signed channel manifests: short cache (no-cache)
```

**Another name for `files/`:** build with `--files-dir <name>` (`filesDir` of `buildRelease`), the CDN's releases and the built-in copy alike, and give the same name to `createHotUpdate({ filesDir })`, to `cachedScripts({ filesDir })` and to `hot-update verify --files-dir`. It is one folder name of letters, digits, `.`, `_` and `-`. The name is not in the manifest: to an app with another one the files are missing (`DOWNLOAD_FAILED`), so the version it has runs on, and the new one is not marked bad. Whole-bundle releases (`build-app`) always use `files/`.

**Readable file names:** build with `--readable-names` (`readableNames: true` of `buildRelease`), and each file keeps the last part of the path the build gave it: `files/hls-3aY0_cgp.js`. A file with no content hash in its name gets the first 8 characters of its SHA-256 (`remoteEntry-1f0c2a9b.js`); so does one whose hash could be a word or a number, and one whose name another content has in the folder already. The name is in the signed manifest. The CLI does not build or sign, and an app refuses (`BAD_MANIFEST`), a name that is not one plain file name (a slash, a backslash, `..`, a query, a scheme, an empty one) and one that two contents share, upper and lower case taken as the same.

Every check still goes by the whole SHA-256, and so does the store of the device: the same content under another name is not downloaded again. It works with one script and with `split`, with `filesDir`, with `cachedScripts` and for the built-in copy, and `verify` needs no option for it. **An installed app reads the names only from the version of this package that has them on**: an older one looks for `files/<sha256>.<ext>`, stays on the version it has (`DOWNLOAD_FAILED`), and does not mark the new one bad. Ship the app first, then build with the option. Releases without names work as before. Whole-bundle releases (`build-app`) have no such option.

**The channel manifest inside the files folder:** with `--channel-in-files` (`channelInFiles`), `build`, `publish` and `verify` have it at `<out>/<files folder>/<channel>.json` (`static/production.json` with `--files-dir static`), for a host that serves that folder alone. `createHotUpdate` still reads `<url><channel>.json`, beside that folder: the host has to map that address to the file. Cache it for a short time only, unlike the files around it.

Serve it with **CORS** (`Access-Control-Allow-Origin`) for the shell's origin. `file://` pages and packaged apps send `Origin: null`; `*` is simplest, the files are public.

## From your own scripts

The same functions are in `@js-stack/hot-update/node`: `buildRelease`, `publishChannel`, `signPayload`, `generateKeys`, `writeKeys`, `loadPrivateKey`, `findLinks`, `contentSecurityPolicy`, `main`.

```js
import { buildRelease, loadPrivateKey, publishChannel } from "@js-stack/hot-update/node";

const privateKey = loadPrivateKey("keys/2026-01.private.pem", {});
buildRelease({ dir: "dist", out: "release/news", version: "1.5.0" });
publishChannel({
  out: "release/news",
  channel: "production",
  version: "1.5.0",
  rollout: 10,
  privateKey,
  keyId: "2026-01",
});
```

The repository's example publishes its releases this way (`examples/host/scripts/release.mjs`).
