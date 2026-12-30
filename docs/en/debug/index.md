---
title: "@js-stack/debug"
description: Record a bug in any JavaScript app, on the web, a phone or a TV, and get one report an AI coding agent can act on.
order: 7
nav: "@js-stack/debug"
source: https://github.com/vie-stack/stack
---

`@js-stack/debug` records what happened in an app and turns it into **one report an AI coding agent can act on** without asking what happened. A person reproduces a bug, or marks one that just happened, and the report has the steps in plain words, the errors with their stacks, the failed requests, the timeline around them and the state of the app.

Nothing is sent unless the app gave an address **and** a person or the app asked for it. It calls no AI service and needs no account: the report is a text you give to the agent you use.

| Import                    | What it is                            | Size (min+gzip)                    |
| ------------------------- | ------------------------------------- | ---------------------------------- |
| `@js-stack/debug`         | the recorder                          | about 10.2 KB                      |
| `@js-stack/debug/report`  | the Markdown report                   | about 4.8 KB more                  |
| `@js-stack/debug/export`  | copy, download, share, send           | about 6.1 KB more, with the report |
| `@js-stack/debug/overlay` | the buttons on the screen             | about 8.5 KB more, with both       |
| `@js-stack/debug/node`    | the receiver and its CLI, Node only   | never in an app                    |

## Quick start {#quick-start}

```bash
pnpm add @js-stack/debug
```

```ts
import { createRecorder } from "@js-stack/debug";
import { mountOverlay } from "@js-stack/debug/overlay";

const recorder = createRecorder({
  app: { name: "Shop", version: "2.1.0" },
  keepLast: { seconds: 60 },
});
recorder.start();
mountOverlay(recorder, { send: { url: "http://localhost:4488" } });
```

On your computer:

```bash
npx js-stack-debug receive
```

Reproduce the bug, press the button in the corner (or F9, or the blue button of a remote), then "Mark bug" and "Send to developer". The receiver prints the path of `report.md`: give it to your agent.

## The recorder {#recorder}

- `start()` and `stop()`: `stop()` puts back everything that was patched. With `keepLast: { seconds, events }` the recorder can stay on, and only the end is kept.
- `mark(name, data)` records an event of the app; `bug(note)` says "the bug is here".
- `export()` resolves with the recording, plain JSON with a `version`.

It records presses, keys and remote keys, scrolls, focus, navigation, visibility and size, the console, uncaught errors and rejections, `fetch` and `XMLHttpRequest` (method, address, status, time, failure), and long tasks. Memory is bounded (`maxEvents`, `maxChars`): the oldest events go first, and logs before what the person did.

## Canvas apps {#canvas}

An app that draws on a canvas has one element for everything. A source says what an event landed on, and gives the state worth reading next to a bug:

```ts
recorder.addSource({
  name: "app",
  describeTarget: ({ kind, x, y }) => {
    const node = kind === "key" ? focusedNode() : nodeAt(x, y);
    return node && { component: "Card", label: node.title, id: node.id };
  },
  getState: () => ({ screen: router.current }),
});
```

An on-screen keyboard drawn on a canvas returns `typing: "key"` for its keys, so that what is typed with it stays out of the recording.

## Privacy {#privacy}

- Typed text is never recorded: a field gives "typed 5 characters". Letters and digits pressed outside a field are only counted too, unless `characterKeys` is on.
- Passwords, tokens, Authorization headers and sensitive values in an address become `[masked]`. Requests have no body and no header.
- `data-debug-private` on an element keeps it out.
- Your `redact(value, path)` runs on everything before it leaves.

A secret logged without a name, text shown on the screen and what a picture shows cannot be recognised: use `redact` and `data-debug-private` for those.

## The report {#report}

```ts
import { createReport } from "@js-stack/debug/report";

const text = createReport(await recorder.export(), { maxChars: 16000 });
```

The report never passes `maxChars`. What says least about the bug is left out first, and the section "Not in this report" says what.

## The receiver {#receiver}

A TV has no clipboard and no files, so it sends to your computer:

```bash
npx js-stack-debug receive --lan
```

Each recording gets a folder in `.debug-reports/` with `report.md`, `recording.json` and, when the app gave one, a picture.

- Without `--lan` it listens on this computer only, and takes recordings only from pages of localhost (and `--allow-origin`).
- With `--lan` each device gives a one-time code of six digits, shown in the terminal; the overlay asks for it with a pad a remote can use.
- It limits the size and number of recordings, chooses every name itself and never serves a file. It is for development only, on a network you trust: recordings travel over plain HTTP.

## Limits {#limits}

- No replay yet; the JSON keeps what it would need.
- A page that reloads or crashes loses its recording.
- WebSocket, EventSource, workers and iframes are not recorded.
- It runs on Chromium 68 without a polyfill (tried on a computer); it has not been run on a real TV yet.

Every option, error code and rule is in the [package README](https://github.com/vie-stack/stack/blob/main/packages/debug/README.md).
