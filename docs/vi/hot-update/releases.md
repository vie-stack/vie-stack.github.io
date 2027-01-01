---
title: Bản phát hành và CLI
description: Build, ký, kiểm tra và phát hành bằng CLI hot-update, và thư mục phát hành chứa gì.
order: 4
---

## Một bản phát hành, từng bước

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
<li><div class="box"><b><code>vite build</code></b><span>mini app, với <a href="/hot-update/mini-app-build">thiết lập cho bản phát hành</a>.</span></div></li>
<li><div class="box"><b><code>hot-update build</code></b><span>băm mọi file, ghi lại các liên kết giữa chúng, ghi phiên bản và, với <code>--channel</code>, ký manifest của kênh đó.</span></div></li>
<li><div class="box"><b><code>hot-update verify</code></b><span>kiểm tra chữ ký của kênh và mọi file theo nó, bằng khoá công khai.</span></div></li>
<li><div class="box"><b>Tải lên</b><span>thư mục phát hành lên CDN, giữ lại các file đã có ở đó.</span></div></li>
<li><div class="box"><b><code>hot-update publish</code></b><span>trỏ một kênh tới một phiên bản đã build, với tỷ lệ triển khai hoặc công tắc ngắt, và ký nó.</span></div></li>
</ol>

## Bản có sẵn

**Bản có sẵn** cũng là một thư mục phát hành, phát hành trên kênh `builtin` và đi kèm gói trên store (ví dụ trong `public/builtin/news/` của Vite):

```bash
pnpm exec hot-update build --dir dist --out public/builtin/news --version 1.4.0 --channel builtin
```

Tuỳ chọn `builtin` của shell trỏ tới nó (`"./builtin/news/"`).

## CLI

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

| Lệnh | Tác dụng |
| --- | --- |
| `keygen` | Ghi một cặp khoá P-256: `<id>.private.pem` (mode 600) và `<id>.public.json`. Xem [Khoá](/hot-update/keys). |
| `build` | Biến một mini app đã build thành một phiên bản trong thư mục phát hành; với `--channel`, ký luôn kênh đó. `--min-shell` đặt shell cũ nhất được chạy nó; `--app` mặc định là tên federation trong bản build. |
| `publish` | Ký manifest của kênh cho một phiên bản đã build, với `--rollout` và `--kill-switch` (xem [Kênh](/hot-update/channels)). |
| `verify` | Kiểm tra chữ ký của một kênh và mọi file nó liệt kê, như thiết bị sẽ làm. |
| `csp` | In ra Content-Security-Policy mà gói trên store cần (xem [Nền tảng](/hot-update/platforms)). |

Khoá bí mật lấy từ `HOT_UPDATE_PRIVATE_KEY` (nội dung PEM, hoặc base64 của nó), hoặc từ một file (`--key-file`, `HOT_UPDATE_PRIVATE_KEY_FILE`); id khoá từ `--key-id` hoặc `HOT_UPDATE_KEY_ID`.

## Thư mục phát hành

Tải nó lên nguyên vẹn; giữ các `files/` cũ, thiết bị có thể vẫn cần chúng.

```text
<out>/files/<sha256>.<ext>      every file by content: cache forever (immutable)
<out>/versions/<version>.json   each built version, unsigned (publish signs it for a channel)
<out>/<channel>.json            the signed channel manifests: short cache (no-cache)
```

**Tên khác cho `files/`:** build với `--files-dir <tên>` (`filesDir` của `buildRelease`), cho cả bản phát hành trên CDN lẫn bản có sẵn, và đưa cùng tên đó cho `createHotUpdate({ filesDir })`, `cachedScripts({ filesDir })` và `hot-update verify --files-dir`. Đó là một tên thư mục gồm chữ cái không dấu, chữ số, `.`, `_` và `-`. Tên này không nằm trong manifest: với ứng dụng dùng tên khác, các file coi như bị thiếu (`DOWNLOAD_FAILED`), nên phiên bản đang có vẫn chạy và phiên bản mới không bị đánh dấu hỏng. Bản phát hành cả gói (`build-app`) luôn dùng `files/`.

**Tên file dễ đọc:** build với `--readable-names` (`readableNames: true` của `buildRelease`), mỗi file giữ phần cuối của đường dẫn mà bản build đặt cho nó: `files/hls-3aY0_cgp.js`. File không có hash nội dung trong tên được thêm 8 ký tự đầu của SHA-256 (`remoteEntry-1f0c2a9b.js`); file có hash trông giống một từ hay một con số, và file có tên mà một nội dung khác đã dùng trong thư mục, cũng vậy. Tên nằm trong manifest đã ký. CLI không build hay ký, và ứng dụng từ chối (`BAD_MANIFEST`), tên không phải một tên file đơn (có dấu gạch chéo, gạch chéo ngược, `..`, query, scheme, hoặc rỗng) và tên mà hai nội dung dùng chung, không phân biệt chữ hoa chữ thường.

Mọi bước kiểm tra vẫn dựa trên toàn bộ SHA-256, và kho lưu trên thiết bị cũng vậy: cùng một nội dung dưới tên khác không bị tải lại. Nó dùng được với bản một script và bản `split`, với `filesDir`, với `cachedScripts` và cho bản có sẵn; `verify` không cần tuỳ chọn nào. **Ứng dụng đã cài chỉ đọc được các tên này từ phiên bản của package có hỗ trợ chúng**: phiên bản cũ hơn tìm `files/<sha256>.<ext>`, ở lại phiên bản đang có (`DOWNLOAD_FAILED`) và không đánh dấu phiên bản mới là hỏng. Hãy phát hành ứng dụng trước, rồi mới build với tuỳ chọn này. Bản phát hành không có tên vẫn chạy như trước. Bản phát hành cả gói (`build-app`) không có tuỳ chọn này.

**Manifest của kênh nằm trong thư mục file:** với `--channel-in-files` (`channelInFiles`), `build`, `publish` và `verify` đặt nó ở `<out>/<thư mục file>/<kênh>.json` (`static/production.json` với `--files-dir static`), cho host chỉ phục vụ riêng thư mục đó. `createHotUpdate` vẫn đọc `<url><kênh>.json`, nằm cạnh thư mục đó: host phải trỏ địa chỉ này tới file. Chỉ cache nó trong thời gian ngắn, khác với các file xung quanh.

Phục vụ nó với **CORS** (`Access-Control-Allow-Origin`) cho origin của shell. Trang `file://` và ứng dụng đóng gói gửi `Origin: null`; `*` là đơn giản nhất, các file là công khai.

## Từ script của bạn

Các hàm tương tự có trong `@js-stack/hot-update/node`: `buildRelease`, `publishChannel`, `signPayload`, `generateKeys`, `writeKeys`, `loadPrivateKey`, `findLinks`, `contentSecurityPolicy`, `main`.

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

Ví dụ trong repository phát hành các bản của nó theo cách này (`examples/host/scripts/release.mjs`).
