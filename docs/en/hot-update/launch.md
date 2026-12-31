---
title: Choosing the version at launch
description: How each launch picks the built-in, pending, active or last good version, and when a version is rolled back.
order: 7
---

At each launch, before the mini app loads, `decideLaunch` (exported and pure) picks what runs:

<ol class="steps">
<li><div class="box"><b>Stored versions that are not newer than the built-in one are dropped</b><span>with their files: a store update brought the newer copy. It needs no network.</span></div></li>
<li><div class="box"><b>Kill switch on</b><span>(seen in the last manifest): the built-in version.</span></div></li>
<li><div class="box"><b>A pending version</b><span>(downloaded in an earlier launch) becomes the active one, with 0 failed starts.</span></div></li>
<li><div class="box"><b>The active version failed</b><span>it missed its <code>readyTimeout</code> in the last launch, or was launched <code>maxFailedStarts</code> times (2) in a row without <code>markReady()</code>: the app crashed, hung or was closed before it worked. It is marked bad, and the last good version runs if it is still stored, else the built-in one.</span></div></li>
<li><div class="box"><b>Otherwise</b><span>the active stored version, or the built-in copy when nothing is stored. The launch of a stored version is counted until <code>markReady()</code>.</span></div></li>
</ol>

At load, the stored version's manifest signature and every file's SHA-256 are checked again (`verifyOnLaunch`, on by default). If that fails (a changed or damaged copy), the version is marked bad and the built-in copy runs in the same launch.

The same happens when the version's code throws while it loads: when the remote entry runs, in its `init()`, or when the `./entry` module does. No reload is needed. A version that loads and fails later (it never shows its first screen) is what `markReady()` is for.

### A store that does not answer {#store-failed}

When the store does not give the version (IndexedDB does not answer, a file is missing), that says nothing about the version. The built-in copy runs in that launch only (`rolledBack.reason: "store-failed"`), the version is not marked bad, and the next launch tries it again. After 3 such launches in a row it is dropped, and the next check downloads it again.

## The built-in version is the floor

A device never runs a version older than the one in its store package: neither one it kept from before a store update, nor one a channel names. Versions are compared as numbers (`3` is newer than `2.1.0`, a pre-release is older than its release). Two that are not numbers, such as a commit's hash, have no order: only the same one is dropped.

## Bad versions

A version marked bad is never activated or downloaded again on that device (a later check reports `rejected`). Publish a fixed build under a new version.

## Going back to the built-in version {#go-back}

When your server says that there is no update any more, go back to the version in the store package:

```ts
import { goBackToBuiltin } from "@js-stack/hot-update/builtin";

if (!(await goBackToBuiltin(updates))) location.reload(); // or leave it to the next launch
```

It waits for a running check, forgets the stored versions of this mini app and deletes the files only they use. Other mini apps keep theirs.

- It resolves `true` when the built-in version is what runs in this launch: it runs already, or nothing was loaded yet. Call it before the mini app loads and no reload is needed.
- It resolves `false` when a stored version runs now: it goes on from memory, and the built-in one runs from the next launch or after a reload.

The versions are not marked bad, so a later check takes what the channel names. Stop checking (`checkOnStart: false`), or publish the built-in version on the channel.

## What `launch()` says

`updates.launch()` (and the promise of `start()`) gives what runs now:

```ts
interface Launch {
  version: string;
  source: "builtin" | "stored";
  // Set when this launch went back from a stored version: which one and why
  // (to is null when the built-in copy runs).
  rolledBack?: {
    from: string;
    to: string | null;
    reason: "not-ready" | "failed-starts" | "load-failed" | "store-failed" | "killed";
  };
  // Set when a downloaded version became active at this launch.
  applied?: string;
  // createHotUpdateAtStart only: how the check during the start ended.
  atStart?: "applied" | "no-update" | "late" | "failed";
}
```

## The ready timer

A stored version has `readyTimeout` milliseconds (default 30000) to call `markReady()`. When it misses it, the status becomes `not-ready` and the next launch rolls back. `readyTimeout: 0` turns the timer off; `maxFailedStarts` still catches a version that never gets that far.

## An update during the start {#at-start}

`createHotUpdate` never makes the user wait: a new version runs from the next launch. To run it in the launch that finds it, use `createHotUpdateAtStart`, with a time limit:

```ts
import { createHotUpdateAtStart } from "@js-stack/hot-update/at-start";

const updates = createHotUpdateAtStart({
  // ...the options of createHotUpdate, but checkOnStart
  startTimeout: 5000, // how long the start may wait for an update
  onStatus(status) {
    if (status.state === "downloading") splash.progress(status.done / status.total);
  },
});
```

`start()`, which the plugin calls at the mini app's first load, then waits for the check. A version that is stored in time runs in this launch, **with no reload**, before any code of the mini app ran. Else the version the device has runs, and an update still on its way is kept for the next launch. The kill switch and a rollback on the channel act in this launch too.

| Option | Default | What it does |
| --- | --- | --- |
| `startTimeout` | `5000` | Milliseconds `start()` waits, from its call, for the manifest and the new version's files. |
| `checkTimeout` | `1500` | Milliseconds of it the manifest has. When it is late (a slow or missing network) the mini app starts at once; only a download makes it wait on. |

- **Status:** `checking`, `downloading`, then `applying` and `up-to-date` when it runs in this launch, or `ready` when it came too late.
- **`launch().atStart`** says how it ended: `"applied"`, `"no-update"`, `"late"` (a limit passed) or `"failed"` (the check failed: `status().error` says why).
- **The checks and the rollback are the same.** The version is on trial until `markReady()`. `readyTimeout` counts after the wait: `startTimeout` is added to it when no new version was applied.
- An app closed while it waits does not count as a failed start of the version it has.
- Show something from the first moment (a splash screen): the mini app is not there yet. `start()` runs `shared`, so call it after `createMicroHost`.

## Timeline of an update

| Launch | Runs | Meanwhile |
| --- | --- | --- |
| 1 | built-in 1.0.0 | 2.0.0 is downloaded and verified: `ready` |
| 2 | 2.0.0 (pending → active) | it calls `markReady()`: 2.0.0 is the last good version |
| 3 | 2.0.0 | 2.1.0 is downloaded |
| 4 | 2.1.0 | it never calls `markReady()`: `not-ready` |
| 5 | 2.0.0 (rolled back from 2.1.0) | 2.1.0 is bad: `rejected` if the channel still points at it |
