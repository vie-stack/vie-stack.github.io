---
title: Ứng dụng desktop và điện thoại
description: Cập nhật toàn bộ gói web của các ứng dụng macOS, Windows, Linux, Android và iOS mà tvs build, kiểm tra khi mở, có chữ ký và tự quay lại khi lỗi.
order: 16
---

`@js-stack/hot-update/tauri` cập nhật **toàn bộ gói web** của một ứng dụng mà [`tvs`](/cli/) build cho macOS, Windows, Linux, Android và iOS (Tauri 2), giữa hai lần phát hành lên store. Các mini app của một ứng dụng TV dùng [shell](/hot-update/shell); cả hai dùng chung khóa, chữ ký, kênh, rollout và kill switch.

Nó là tùy chọn: `hotUpdate` trong `tvs.config.ts` thêm một plugin native nhỏ vào ứng dụng, và trang import `@js-stack/hot-update/tauri` (khoảng 4.3 KB min+gzip). Ứng dụng không có hai thứ đó thì không chứa chút code nào của nó.

## Một lần mở ứng dụng diễn ra thế nào {#launch}

<ol class="steps">
<li><strong>Kiểm tra trước tiên.</strong> Trước khi ứng dụng chạy, <code>boot()</code> đọc manifest có chữ ký của kênh (<code>&lt;url&gt;&lt;channel&gt;.json</code>), kiểm tra chữ ký và quyết định chạy bản nào.</li>
<li><strong>Gói mới chạy ngay lần mở này.</strong> Khi kênh chỉ tới một phiên bản khác, các file của nó được tải về, từng file được kiểm tra kích thước và SHA-256, rồi ghi vào thư mục dữ liệu của ứng dụng. Sau đó trang tải lại trên gói mới trước khi ứng dụng vẽ bất cứ thứ gì. Tất cả trong <code>bootTimeout</code> (mặc định 5 giây).</li>
<li><strong>Mạng chậm: lần mở sau.</strong> Việc kiểm tra hoặc tải lâu hơn thế vẫn tiếp tục ở nền trong khi ứng dụng chạy trên gói nó đang có; gói mới chạy từ lần mở sau (hoặc khi gọi <code>applyNow()</code>).</li>
<li><strong>Không có mạng.</strong> Việc kiểm tra thất bại ngay và ứng dụng chạy trên gói mới nhất nó đã lưu, nếu không thì gói có sẵn trong ứng dụng.</li>
<li><strong>Gói mới phải chứng minh nó chạy được.</strong> Nó gọi <code>markReady()</code> khi đã vẽ xong. Không có lệnh gọi đó trong <code>readyTimeout</code> (15 giây), hoặc sau <code>maxStarts</code> (2) lần mở mà không có nó, phía native đánh dấu gói hỏng và quay lại gói trước, nếu không thì gói có sẵn. Gói đã bị đánh dấu hỏng không bao giờ được nhận lại trên thiết bị đó.</li>
</ol>

Phiên bản nào chạy: phiên bản mà kênh chỉ tới, mới hơn hay cũ hơn bản đang chạy (một lần quay lại), nhưng không bao giờ cũ hơn gói có sẵn trong ứng dụng (một bản cập nhật từ store không bao giờ bị hoàn tác), không bao giờ là bản cần ứng dụng mới hơn nó (`minShell`), không bao giờ là bản đã lỗi trên thiết bị này, và chỉ trong phần trăm rollout. Kill switch quay về gói có sẵn. Manifest có `seq` thấp hơn một manifest đã thấy sẽ bị từ chối (`STALE`). Một bản cập nhật ứng dụng từ store xóa mọi gói đã tải: gói có sẵn của ứng dụng mới chạy, và lần kiểm tra sau chỉ nhận gói mới hơn nếu kênh có.

## Cài đặt {#setup}

1. Thêm package và bật nó trong `tvs.config.ts`:

   ```bash
   pnpm add @js-stack/hot-update
   ```

   ```ts
   export default defineConfig({
     // ...
     hotUpdate: { minShell: "1.0.0" },
   });
   ```

   Sau đó `tvs` build plugin vào dự án desktop và điện thoại ở mỗi lần build và chạy. Xem các tùy chọn ở [Hot update trong tvs](/cli/#hot-updates).

2. Tạo khóa một lần (xem [Khóa và xoay khóa](/hot-update/keys)): khóa bí mật vào CI dưới dạng secret, khóa công khai vào bản build của ứng dụng.

   ```bash
   pnpm exec hot-update keygen --out ~/keys
   HOT_UPDATE_PRIVATE_KEY="$(cat ~/keys/default.private.pem)" pnpm exec hot-update public-key
   ```

3. Gọi `boot()` đầu tiên trong entry của ứng dụng, và `markReady()` sau khung hình đầu tiên:

   ```ts
   import { createAppUpdate, isTauri } from "@js-stack/hot-update/tauri";

   const updates = isTauri()
     ? createAppUpdate({
         url: "https://cdn.example.com/updates/",
         channel: "production",
         publicKeys: { default: { kty: "EC", crv: "P-256", x: "...", y: "..." } },
       })
     : undefined;
   await updates?.boot(); // có thể tải lại trang trên gói mới: khi đó nó không bao giờ resolve
   startTheApp();
   onFirstFrame(() => updates?.markReady());
   ```

   Chỉ import nó trong ứng dụng desktop và điện thoại (một `import()` động sau `isTauri()` hoặc `"__TAURI_INTERNALS__" in window`), để bản build web và các gói TV không chứa gì của nó.

## Phát hành bằng tag {#releases}

Một bản phát hành là một git tag. Với tag `v1.4.2`, CI build ứng dụng web tại commit đó và ký nó:

```bash
HOT_UPDATE_PRIVATE_KEY=... pnpm exec tvs release --version v1.4.2 --channel production
```

`tvs release` chạy bản build web (trừ khi có `--skip-web`), rồi ghi thư mục phát hành (`hotUpdate.out`, mặc định `<outDir>/updates`):

| Đường dẫn | Là gì |
| --- | --- |
| `files/<sha256>.<ext>` | mọi file của bản build web, theo SHA-256 của nó (bỏ source map và file bắt đầu bằng dấu chấm) |
| `versions/1.4.2.json` | gói: phiên bản, trang mở đầu, `minShell` và các file |
| `production.json` | file JSON duy nhất của mỗi kênh mà ứng dụng đọc, có chữ ký, chỉ tới 1.4.2 |

Đăng thư mục đó nguyên vẹn lên một host tĩnh, cạnh bản build web, **giữ lại các file cũ**: ứng dụng đang ở phiên bản cũ và việc quay lại cần chúng. `hot-update build-app` làm giống `tvs release` mà không cần `tvs`. Dùng mỗi kênh cho một nhóm người dùng: kênh `test` mà chỉ các bản build thử theo dõi giữ bản phát hành thử tránh xa người dùng.

Host phải gửi header CORS cho phép origin của ứng dụng (`*` là đơn giản nhất; các file là công khai và có chữ ký). Ứng dụng có Content-Security-Policy cần thêm host vào `connect-src`. Webview không nạp gì của gói từ host: trang đọc từng file, kiểm tra nó, rồi giao cho phía native phục vụ.

## Quay lại {#rollback}

- **Do người phát hành:** ký lại kênh cho một phiên bản đã phát hành trước đó. `seq` của nó cao hơn nên ứng dụng nhận nó; ứng dụng nào vẫn còn giữ gói đó (gói trước gói hiện tại) quay lại nó mà không cần tải, các ứng dụng khác tải lại:

  ```bash
  HOT_UPDATE_PRIVATE_KEY=... pnpm exec hot-update publish --out dist-tv/updates --channel production --version 1.4.1
  ```

- **Trên thiết bị:** gói không gọi `markReady()` kịp thời bị phía native quay lại, phía này vẫn chạy được cả khi script của trang không chạy. `launch().rolledBack` cho biết quay lại từ phiên bản nào và vì sao (`not-ready`, `failed-starts`, `missing`, `native-changed`).
- **Kill switch:** `--kill-switch` trên một bản phát hành đưa mọi ứng dụng về gói có sẵn của nó cho tới một bản phát hành không có nó.

## Những gì cần cập nhật qua store {#store-update}

Hot update chỉ đổi gói web. Phía native (Rust, plugin, quyền, `tauri.conf.json`, icon và tên của ứng dụng) chỉ đổi qua một bản phát hành lên store. Gói cần phía native mới hơn thì đặt `minShell` (`hotUpdate.minShell` trong `tvs.config.ts`) bằng phiên bản ứng dụng đầu tiên có phía native đó; ứng dụng cũ hơn báo `needs-store-update` và giữ gói của nó.

## Nó hợp với từng nền tảng thế nào {#platforms}

- **Cùng origin.** Plugin phục vụ các file của gói đang dùng tại chính origin của ứng dụng (`tauri://localhost` trên macOS, iOS và Linux, `http://tauri.localhost` trên Windows và Android) thay cho các file có sẵn, trước khi bất kỳ script nào chạy. Route, bộ nhớ, cookie, IPC và worker hoạt động như cũ, và CSP của ứng dụng không đổi.
- **Lưu trên đĩa, không phải IndexedDB.** Bản lưu là một thư mục trong dữ liệu của ứng dụng (`<app data>/hot-update/bundles/<version>/`, lựa chọn nằm trong `boot.json`): trên Windows là `%APPDATA%\<identifier>\hot-update\`, trên macOS là `~/Library/Application Support/<identifier>/hot-update/`, trên Android và iOS là bộ nhớ riêng của ứng dụng. Với IndexedDB, phía native sẽ không có gì để phục vụ trước khi trang chạy.
- **Không có script từ xa.** Webview không bao giờ nạp code từ host, nên không có `<script>` từ xa nào; dù vậy vẫn nên xem [chính sách của store](/hot-update/store-policies).
- **Ứng dụng TV** giữ cách làm của mini app: phiên bản mới chạy từ lần mở sau (xem [Chọn phiên bản khi mở ứng dụng](/hot-update/launch)).

## Tùy chọn {#options}

| Tùy chọn | Mặc định | Là gì |
| --- | --- | --- |
| `url` | bắt buộc | Thư mục phát hành: `<url><channel>.json`, `<url>files/...`. |
| `channel` | `"production"` | Kênh để theo dõi. |
| `publicKeys` | bắt buộc | Các khóa công khai theo id khóa. |
| `bootTimeout` | `5000` | `boot()` chờ gói mới bao lâu trước khi ứng dụng chạy. |
| `apply` | `"next-launch"` | Một lần `check()` sau đó làm gì với gói mới: giữ cho lần mở sau, hoặc `"now"` (tải lại ngay). |
| `app` | identifier native | Id ứng dụng mà gói được ký cho; truyền `hotUpdate.app` của `tvs` (nếu không thì `id` của nó) khi hai cái khác nhau. |
| `deviceId` | ngẫu nhiên, được lưu | Id dùng cho rollout theo giai đoạn. |
| `crypto` | `crypto.subtle` | Phần mã hóa dùng để xác minh. |
| `read` | `fetch`, `no-cache` | Đọc byte của một URL. |
| `onStatus` | không có | Được gọi mỗi khi trạng thái đổi. |

Đối tượng trả về có `boot()`, `check()`, `markReady()`, `applyNow()`, `status()` và `launch()` (phiên bản đang chạy, `"builtin"` hoặc `"stored"`, phiên bản native, và `rolledBack` khi phía native đã quay lại).

## Trạng thái {#statuses}

`idle`, `checking`, `downloading`, `up-to-date`, `ready` (đã lưu, chạy từ lần mở sau), `applying` (trang tải lại trên nó), `needs-store-update`, `not-in-rollout`, `rejected` (đã lỗi trên thiết bị này trước đó), `killed`, `error` với một `HotUpdateError` (`BAD_MANIFEST`, `BAD_SIGNATURE`, `STALE`, `BAD_FILE`, `DOWNLOAD_FAILED`, `NO_CRYPTO`, `STORE_FAILED`; xem [Trạng thái và lỗi](/hot-update/statuses)).

## Đã kiểm thử, và giới hạn {#limits}

- Unit test chạy việc chọn bản khi mở, các bước kiểm tra manifest, thư mục phát hành và việc quay lại của nó, và `createAppUpdate` với phía native và host giả: gói mới khi mở, gói chậm được giữ cho lần mở sau, file không khớp hash, gói cần ứng dụng mới hơn, gói có sẵn và kill switch, manifest bị phát lại, việc quay lại do phía native. Việc chọn bản khi mở và quay lại của plugin có unit test Rust.
- CI của repository stack build ứng dụng Android và iOS của renderer bench với plugin bên trong.
- Một gói được tải trọn: file đã có trên thiết bị không được dùng lại giữa các phiên bản. Sau `markReady()` ứng dụng giữ gói đang chạy, gói trước nó và một gói đang chờ lần mở sau, và xóa các gói khác; một bản cập nhật từ store xóa tất cả.
