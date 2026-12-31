---
title: Running on TVs and old engines
description: "The TV preset: microFederation({ preset: \"tv\" }) builds for Chromium 68 with the polyfills and the TV singletons. What CI checks, and what only a device can confirm."
order: 8
---

TV apps (webOS, Tizen and similar devices) run on old web engines: **Chromium 68** and newer for the TVs of recent years. The [build preset](/micro/build-preset) is generic by default; turn on its TV preset in the host's and every mini app's Vite config:

```js
// vite.config.js of the host
plugins: [microFederation({ name: "shell", preset: "tv" })],

// vite.config.js of a mini app
plugins: [
  microFederation({
    name: "news",
    preset: "tv",
    exposes: { "./entry": "./src/entry.tsx" },
  }),
],
```

## What `preset: "tv"` sets {#tv-preset}

- `build.target: "chrome68"` (`TV_TARGET`), unless the Vite config sets one, and the federation plugin's own scripts lowered to it.
- `LEGACY_POLYFILLS` as the first script of `index.html`. It defines what Solid 2 and the federation runtime call and Chromium 68 lacks, each only when missing (table below). A mini app runs on the host's page and needs nothing more; its own `index.html` gets them too, for running it alone.
- The TV singletons on top of the framework ones: `TV_SINGLETONS`, which are `@solidtv/solid`, `@solidtv/renderer` and `@tv-ui/*`.

| Built-in | In Chromium since |
| --- | --- |
| `globalThis` | 71 |
| `queueMicrotask` | 71 |
| `Array.prototype.flat`, `flatMap` | 69 |
| `Object.fromEntries` | 73 |

Each part can be changed on its own. `buildTarget`, `polyfills` and `singletons` win over the preset, and without the preset each of them turns its part on alone:

```js
// The TV preset with a newer target
microFederation({ name: "shell", preset: "tv", buildTarget: "chrome79" });
// Only the polyfills, no preset
microFederation({ name: "shell", polyfills: true });
```

## webOS 4 (Chrome 53) {#webos-4}

webOS 4 has no ES modules and no `import()`, and its packaged apps open from `file:`. Build the host and every mini app with `preset: "webos4"` and `base: "./"`:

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

It is `preset: "tv"` with these differences:

- `build.target: "chrome53"` (`WEBOS4_TARGET`), so async functions and object spread are lowered too.
- `WEBOS4_POLYFILLS` after `LEGACY_POLYFILLS`: `Object.values`, `Object.entries`, `Object.getOwnPropertyDescriptors`, `padStart`, `padEnd`, `Promise.prototype.finally` and `Symbol.asyncIterator`. What else your own code calls that Chrome 53 lacks is yours to polyfill (`Element.append`, `AbortController`, ...).
- `classic: true`: the ES modules of the build are bundled again into plain scripts. A mini app's `remoteEntry.js` is one script that sets the global `name` (`remoteEntry.type` is `"global"` in `mf-manifest.json`). A host's `index.html` loads one script.

What it costs: nothing is loaded lazily unless you [split](#split) the mini app, and an `import()` of any URL outside the build rejects, so such a host loads plain script mini apps only. `vite dev` still serves ES modules: use a current browser there. No source maps are kept.

Hot updates of such a mini app: [hot-update on webOS 4](/hot-update/old-engines#webos-4).

### Several files {#split}

`split: true` keeps the chunks of a mini app as files of their own, each a plain script:

```js
microFederation({
  name: "news",
  preset: "webos4",
  split: true,
  exposes: { "./entry": "./src/entry.tsx" },
});
```

- **`remoteEntry.js` is small** (about 30 KB, 9 KB gzip) and only starts the rest. An `import()` in your code loads its file when it is called, not at the start.
- **Libraries are apart from your code.** What `node_modules` holds is in `assets/libs-<hash>.js`, and what only lazy parts use of it in `assets/libs-lazy-<hash>.js`. An update of your own code leaves both files as they are, so a TV with hot updates does not download them again. They do change when your code starts to use another export of a library: unused exports are left out.
- **`split: { libraries: ["/src/vendor/"] }`** adds code that is not in `node_modules` to those files: a part of its path, or a pattern.
- **File names have the hash of what is in them**, and files name each other without it: a change in one file changes no other but `remoteEntry.js`.
- **Choose other files** with Vite's `build.rolldownOptions.output.codeSplitting.groups`, which go before the libraries'. Aim for 20 files or fewer; the build warns above that. A few of them are the federation plugin's, and the copies of shared packages (Solid) that run only when the host has none.
- **A plugin that lowers the output** (Babel, for syntax an old engine runs slowly) works with it and needs no code of yours. It may change the chunks or the written scripts, up to `writeBundle`: helpers it adds around a script are moved into the script's own call, and the file is named by what is in it then. A plugin that asks for one classic script (`output.format: "iife"`) fails the build: turn that part of it off, the scripts are made here.
- **A lazy part that does not load, or throws, rejects its `import()`** with an error that names the file. Show it; the next `import()` asks again.
- **No `eval`**, and no global but `name`: a page needs no `'unsafe-eval'`, and two versions do not mix.
- **The host needs nothing:** the loader is in `remoteEntry.js`. One host runs mini apps of either kind.

In a desktop Chromium 53, a stored mini app of 1.4 MB, 0.55 MB of it lazy, showed its first screen after 1296 ms in several files and 1464 ms in one script; compiling took 46 ms in place of 125 ms (medians of 11 starts). It has not run on a TV yet. A mini app with little lazy code gains little: measure yours.

## The polyfills subpath {#polyfills}

The polyfills' source is its own subpath, `@js-stack/micro/polyfills`: `LEGACY_POLYFILLS`, a string for a classic script. The Vite preset loads it only when the polyfills are on, and an app that does not import it carries none of it (about 380 B min+gzip when it does). Import it to put the script on a page another way.

The package itself ships syntax Chromium 68 runs (built with `transform.target: "chrome68"`), with or without the preset. ES module remotes need `<script type="module">` and dynamic `import()`: Chromium 63 and newer; older engines need the [webOS 4 preset](/micro/old-engines#webos-4).

## What CI tests

The example host and mini app of the repository use `preset: "tv"`.

- `pnpm legacy` parses every built file of the package and of the example host and mini app (federation runtime and shared chunks included) as ES2020 without optional chaining and `??` (so no top-level await, class fields or logical assignment either), scans them for built-ins newer than Chromium 68 beyond the polyfilled ones, and checks that every built `index.html` starts with the polyfills.
- `pnpm example:check` runs the built example in headless Chrome (current version): load, render, mount, unmount, fallback, shared singletons loaded once, compat refusal.
- `pnpm webos4:check` runs the example built with `preset: "webos4"` from `file:`, in headless Chrome without the built-ins Chrome 53 lacks. It passes in a desktop Chromium 53 too; it has not run on a TV yet.

## What is not tested

Running on a real Chromium 68 or on webOS or Tizen devices. The legacy check is static: a built-in it does not list, or a call it cannot see in the text, would pass it. Try a new release on the oldest device you support.
