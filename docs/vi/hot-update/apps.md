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
<li><strong>Mạng chậm: lần mở sau.</strong> Việc kiểm tra hoặc tải lâu hơn thế vẫn tiếp tục ở nền trong khi ứng dụng chạy trên gói nó đang có; gói mới chạy từ lần mở sau (hoặc khi gọi <code>applyNow()</code>). Riêng manifest chỉ có <code>checkTimeout</code> (1,5 giây) trong thời gian đó, nên một lần mở không có gì mới không bao giờ phải chờ lâu hơn vì mạng chậm.</li>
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
- **Lưu trên đĩa trước.** Bản lưu là một thư mục trong dữ liệu của ứng dụng (`<app data>/hot-update/bundles/<version>/`, lựa chọn nằm trong `boot.json`): trên Windows là `%APPDATA%\<identifier>\hot-update\`, trên macOS là `~/Library/Application Support/<identifier>/hot-update/`, trên Android và iOS là bộ nhớ riêng của ứng dụng. Khi không dùng được thư mục đó, IndexedDB có thể giữ gói thay (xem [IndexedDB làm phương án dự phòng](#indexeddb)).
- **Không có script từ xa.** Webview không bao giờ nạp code từ host, nên không có `<script>` từ xa nào; dù vậy vẫn nên xem [chính sách của store](/hot-update/store-policies).
- **Ứng dụng TV** giữ cách làm của mini app: phiên bản mới chạy từ lần mở sau (xem [Chọn phiên bản khi mở ứng dụng](/hot-update/launch)).

## IndexedDB làm phương án dự phòng {#indexeddb}

`@js-stack/hot-update/app-indexeddb` là nơi lưu thứ hai, chỉ có khi ứng dụng tự chọn dùng. Thư mục dữ liệu của ứng dụng được dùng trước. IndexedDB giữ gói khi thư mục đó không làm được: plugin không có hoặc bị lỗi, đĩa đầy, hoặc một lần ghi bị lỗi. Nó cũng là nơi lưu duy nhất của một nền tảng không có phần native.

```ts
import { createAppUpdate } from "@js-stack/hot-update/tauri";
import { appIndexedDb } from "@js-stack/hot-update/app-indexeddb";

const updates = createAppUpdate({
  url: "https://cdn.example.com/updates/",
  publicKeys: { default: { kty: "EC", crv: "P-256", x: "...", y: "..." } },
  // version: phiên bản của gói có sẵn trong ứng dụng
  native: appIndexedDb({ app: "com.example.app", version: "1.4.0" }),
});
```

- **Khi nào chuyển sang.** IndexedDB được dùng khi không đọc được trạng thái của phía native (khi đó nó là nơi lưu duy nhất cho lần mở đó), hoặc khi ghi file hay commit của một gói bị lỗi ở đó: các byte, đã được xác minh, được ghi vào IndexedDB thay vào đó. Nó vẫn được dùng chừng nào còn giữ gói đang chạy hoặc gói kế tiếp.
- **Nơi IndexedDB không đủ chỗ cho một gói, localStorage thay chỗ.** Trong ứng dụng đóng gói trên webOS 4 (gặp trên LG 55UM7300PTA, webOS 4.10, Chrome 53, trang `file:`), IndexedDB mở và đọc được, nhưng một lần ghi vượt quá một kích thước nào đó sẽ lỗi `QuotaExceededError`, và kích thước đó thay đổi giữa các lần chạy: có lần từ chối 200 KB và nhận 100 KB, có lần từ chối cả một byte. Vì vậy trước khi tải một gói, nơi lưu thử ghi một lượng lớn bằng gói đó (tối đa 4 MB), và khi lần ghi đó hoặc bất kỳ lần ghi nào sau đó lỗi (hoặc trang không có IndexedDB), nó tiếp tục trong localStorage, không cần thiết lập gì. Gói đang chạy cũng được chuyển sang đó: nó vẫn là gói hiện tại, và là gói để quay về khi bản cập nhật lỗi. Bản sao trong IndexedDB chỉ bị xóa khi bản trong localStorage đọc lại đúng như đã ghi. Xem [giới hạn kích thước](#localstorage).
- **Lần mở chậm có hai nơi lưu trong một trang.** Khi lần kiểm tra trả lời sau lúc `boot()` đã thôi chờ, trang có sẵn và gói đã lưu mà nó mở ra cùng lưu gói mới. Các lời gọi của chúng chạy lần lượt, và các gói chỉ chuyển sang localStorage một lần. Lần mở chỉ chờ kiểm tra một lần: `boot()` của gói đã lưu trả về ngay, và lần kiểm tra của nó chạy tiếp ở nền.
- **IndexedDB không bao giờ trả lời cũng không giữ ứng dụng lại.** Mỗi lời gọi có giới hạn thời gian (`storageTimeout`), và gói cần chạy được đọc trước khi ghi bất cứ thứ gì. Một lần ghi không có trả lời được coi là bị từ chối: các gói chuyển sang localStorage. Khi một lần đọc không có trả lời, lần mở đó chạy gói có sẵn và không lưu gì mới, vì có thể vẫn còn một gói ở đó; lần mở sau thử lại, và từ lần thứ ba liên tiếp không có trả lời thì dùng localStorage. Lần mở như vậy không bị tính là lỗi của gói đang chạy thử.
- **Đặt `name` riêng cho từng ứng dụng trên webOS 4.** Ở đó các ứng dụng đóng gói dùng chung một vùng IndexedDB, nên hai ứng dụng có cùng tên cơ sở dữ liệu sẽ đọc gói của nhau.
- **Gói đã lưu chạy thế nào.** Phía native không phục vụ được nó, nên trang có sẵn mở trước và `boot()` đặt gói đã lưu vào chỗ đó. Mỗi file thành một URL `blob:`, được viết lại tại các liên kết mà CLI đã ghi (như các chunk của mini app), và trang vào của gói thay cho tài liệu hiện tại. Sau đó `boot()` của chính gói đó trả về trong cùng trang.
- **Gói nào chạy được.** Chỉ gói được build với mọi liên kết đã ghi: `hot-update build-app` và `tvs release` ghi các liên kết trong các file `.js`, `.mjs` và `.css` của gói và đặt `blob: true` trong gói đã ký. Một `import()` tính toán, một URL tuyệt đối, hoặc một file CSS mà script nêu bằng đường dẫn (preload helper của Vite thêm CSS của chunk lazy theo cách đó: đặt `build.cssCodeSplit: false`) là một cảnh báo ở đó, và gói như vậy chỉ được giữ trong thư mục dữ liệu của ứng dụng. Các file khác mà code nêu bằng đường dẫn trong một chuỗi (một `fetch`, `src` của ảnh đặt lúc chạy) được nạp từ ứng dụng như khi cài đặt.
- **Cùng quy tắc.** Chữ ký và từng SHA-256 được kiểm tra trước khi lưu bất cứ gì. Việc chọn bản khi mở, giai đoạn thử, `markReady()`, `readyTimeout`, `maxStarts`, `minShell`, không bao giờ xuống dưới phiên bản có sẵn, gói lỗi bị đánh dấu hỏng, và bản cập nhật từ store xóa mọi gói đã lưu đều hoạt động như ở phía native. Bộ hẹn giờ của chính trang làm việc của watchdog native.
- **CSP.** Ứng dụng có Content-Security-Policy cần `blob:` trong `script-src`, và trong `style-src` và `img-src` (hoặc `default-src`). Không cần gì thêm.
- **Kích thước.** Khoảng 5,6 KB gzip thêm vào `./tauri`. Ứng dụng không import nó thì không tốn gì cho nó.

| Tùy chọn | Mặc định | Là gì |
| --- | --- | --- |
| `app` | bắt buộc | Id ứng dụng mà gói được ký cho. |
| `version` | bắt buộc | Phiên bản của gói có sẵn (dùng phiên bản native khi plugin trả lời). |
| `native` | `tauriBridge()` | Phía native được thử trước; `null` để chỉ dùng IndexedDB. |
| `readyTimeout` | `15000` | Số mili giây một gói mới có để gọi `markReady()`. |
| `maxStarts` | `2` | Số lần mở không có `markReady()` trước khi quay lại. |
| `name` | `"js-stack-hot-update-app"` | Tên cơ sở dữ liệu, và phần đầu của các khóa localStorage. |
| `storageTimeout` | `2000` | Số mili giây IndexedDB có để trả lời một lời gọi; gấp năm lần để ghi một file. Khi mở có thể có hai lời gọi chờ lâu như vậy: hãy giữ `bootTimeout` lớn hơn hai lần giá trị này. |
| `localStorage` | của trang | Giữ các gói tối đa 4 MB khi IndexedDB không đủ chỗ cho chúng; `null` để không dùng. |

### Giới hạn kích thước trong localStorage {#localstorage}

- **Một gói có tối đa 4 MB file** (4.194.304 byte, tính nguyên file, không nén). Gói lớn hơn bị từ chối trước khi tải về (`STORE_FAILED`), và ứng dụng tiếp tục dùng gói đang có.
- **Chừa chỗ cho nó.** Trình duyệt cho mỗi trang 10 MB localStorage. Gói đang chạy và gói kế tiếp cùng nằm ở đó và chiếm tối đa 9 MB, nên hãy giữ phần ứng dụng tự lưu ở đó dưới 1 MB.
- **Chỉ hai gói:** gói đang chạy và gói kế tiếp. Khi tải một gói mới, các gói khác bị xóa.
- **Ở đó cũng hết chỗ:** ứng dụng vẫn mở, và không gói nào được giữ.

## Tùy chọn {#options}

| Tùy chọn | Mặc định | Là gì |
| --- | --- | --- |
| `url` | bắt buộc | Thư mục phát hành: `<url><channel>.json`, `<url>files/...`. |
| `channel` | `"production"` | Kênh để theo dõi. |
| `publicKeys` | bắt buộc | Các khóa công khai theo id khóa. |
| `bootTimeout` | `5000` | `boot()` chờ gói mới bao lâu trước khi ứng dụng chạy. |
| `checkTimeout` | `1500` | Manifest có bao lâu trong thời gian đó: đến muộn hơn thì ứng dụng chạy ngay, và việc kiểm tra tiếp tục ở nền. |
| `apply` | `"next-launch"` | Một lần `check()` sau đó làm gì với gói mới: giữ cho lần mở sau, hoặc `"now"` (tải lại ngay). |
| `app` | identifier native | Id ứng dụng mà gói được ký cho; truyền `hotUpdate.app` của `tvs` (nếu không thì `id` của nó) khi hai cái khác nhau. |
| `deviceId` | ngẫu nhiên, được lưu | Id dùng cho rollout theo giai đoạn. |
| `crypto` | `crypto.subtle` | Phần mã hóa dùng để xác minh. |
| `read` | `fetch`, `no-cache` | Đọc byte của một URL: `(url, fresh?)`, với `fresh` thì không cache nào được trả lời. |
| `native` | IPC của Tauri | Nơi lưu: phía native, hoặc `appIndexedDb()` cho [IndexedDB làm phương án dự phòng](#indexeddb). |
| `onStatus` | không có | Được gọi mỗi khi trạng thái đổi. |

Đối tượng trả về có `boot()`, `check()`, `markReady()`, `applyNow()`, `status()` và `launch()` (phiên bản đang chạy, `"builtin"` hoặc `"stored"`, phiên bản native, và `rolledBack` khi phía native đã quay lại).

## Trạng thái {#statuses}

`idle`, `checking`, `downloading`, `up-to-date`, `ready` (đã lưu, chạy từ lần mở sau), `applying` (trang tải lại trên nó), `needs-store-update`, `not-in-rollout`, `rejected` (đã lỗi trên thiết bị này trước đó), `killed`, `error` với một `HotUpdateError` (`BAD_MANIFEST`, `BAD_SIGNATURE`, `STALE`, `BAD_FILE`, `DOWNLOAD_FAILED`, `NO_CRYPTO`, `STORE_FAILED`; xem [Trạng thái và lỗi](/hot-update/statuses)).

## Đã kiểm thử, và giới hạn {#limits}

- Unit test chạy việc chọn bản khi mở, các bước kiểm tra manifest, thư mục phát hành và việc quay lại của nó, và `createAppUpdate` với phía native và host giả: gói mới khi mở, gói chậm được giữ cho lần mở sau, file không khớp hash, gói cần ứng dụng mới hơn, gói có sẵn và kill switch, manifest bị phát lại, việc quay lại do phía native. Việc chọn bản khi mở và quay lại của plugin có unit test Rust.
- Phương án dự phòng IndexedDB cũng có unit test: không có plugin, đĩa không ghi được, phía native hoạt động để IndexedDB trống, gói chạy từ URL `blob:` trong trang có sẵn, việc quay lại khi thiếu `markReady()` và khi mở lỗi, các gói có liên kết ra ngoài hoặc chưa ghi đủ liên kết, và một IndexedDB từ chối mọi lần ghi, các lần ghi vượt một kích thước, hoặc một lần ghi giữa chừng (gói được giữ trong localStorage và chạy từ đó, gói đang chạy được chuyển theo, giới hạn kích thước, localStorage đầy), và một file bị sửa trong khi các file khác đang tải (không còn gì của gói đó), và hai nơi lưu trong một trang, theo mọi thứ tự lời gọi của chúng, và từng lời gọi IndexedDB trong một lần mở không được trả lời.
- CI của repository stack build ứng dụng Android và iOS của renderer bench với plugin bên trong.
- Một gói được tải trọn: file đã có trên thiết bị không được dùng lại giữa các phiên bản. Sau `markReady()` ứng dụng giữ gói đang chạy, gói trước nó và một gói đang chờ lần mở sau, và xóa các gói khác; một bản cập nhật từ store xóa tất cả.
