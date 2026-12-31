---
title: Engine TV cũ
description: hot-update cần gì từ Chromium 68, CI kiểm tra gì, và điều gì chỉ thiết bị thật mới xác nhận được.
order: 13
---

Mục tiêu là Chromium 68 trở lên, giống [`@js-stack/micro`](/micro/old-engines). webOS 4 (Chrome 53) cũng chạy được, với [script thường](/hot-update/old-engines#webos-4).

- Package dùng cú pháp Chromium 68 chạy được và không gọi built-in nào mới hơn (`pnpm legacy`).
- Module script `blob:`, `import()` một URL `blob:`, `getAllKeys` của IndexedDB, `TextDecoder` và ECDSA của WebCrypto đều có trong Chromium 68. `jsCrypto` không cần đến WebCrypto, cũng không cần `BigInt`.
- [`createAppUpdate` và `appIndexedDb`](/hot-update/apps#indexeddb) cũng chạy trong ứng dụng build xuống Chrome 53 (webOS 4): localStorage thay cho IndexedDB không đủ chỗ cho một gói, và `crypto.subtle`, hoặc `jsCrypto` khi không có nó.

## webOS 4: script thường {#webos-4}

webOS 4 là Chrome 53: không có ES module và không có `import()`, và ứng dụng đóng gói ở đó chạy từ `file:`. Build host và từng mini app với [`preset: "webos4"`](/micro/old-engines#webos-4), preset này ghi ra script thường:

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

Sau đó bật hai phần trong shell:

```ts
import { scriptRemotes } from "@js-stack/hot-update/script";
import { localStorageFallback } from "@js-stack/hot-update/local-storage";

const updates = createHotUpdate({
  // ...the usual options
  moduleEnv: scriptRemotes(),
  store: localStorageFallback({ name: "com.example.tv" }),
});
```

- **CLI không cần tuỳ chọn nào.** `hot-update build` đọc loại của remote entry từ `mf-manifest.json` (`"global"`, `"var"`, `"window"` hoặc `"self"`) và ghi vào manifest đã ký: `remoteType: "script"`, và `globalName`, biến global mà script đặt. Remote dạng SystemJS bị từ chối: Vite không build được dạng này.
- **Các bước kiểm tra vẫn như cũ.** Chữ ký của manifest, rồi kích thước và SHA-256 của từng file, sau đó thẻ script mới chạy remote entry, từ URL `blob:` của các byte đã kiểm tra. CSP của trang cần `script-src blob:`, như với ES module.
- **Remote là một script, hoặc nhiều script** với [`split: true`](/micro/old-engines#split). Mọi file đều có trong manifest đã ký, được lưu đủ trước khi phiên bản được dùng, và được kiểm tra trước khi bất kỳ code nào chạy; phần tải lười chạy từ các byte đã kiểm tra, không cần mạng. Một bản cập nhật chỉ tải những file đã đổi, nên không tải lại thư viện khi chỉ code của bạn đổi. `scriptRemotes()` chạy cả hai loại, và ứng dụng chuyển từ loại này sang loại kia bằng một bản cập nhật.
- **CLI từ chối:** file `.js` không có trong danh sách của remote entry, file có trong danh sách mà thiếu hoặc không do `split` ghi ra, liên kết tới file mà bản phát hành không có, và `import()` còn lại trong script, vì nó sẽ tải code theo URL mà không được kiểm tra.
- **Phần tải lười ném lỗi** làm `import()` của nó bị reject: ứng dụng hiển thị lỗi. Phiên bản không bị đánh dấu hỏng vì lỗi đó. File ném lỗi trong lúc mini app đang tải thì được tính là tải thất bại, như với một script.
- **Mỗi loại ứng dụng cần một thư mục phát hành riêng.** Ứng dụng không có `scriptRemotes()` từ chối bản phát hành dạng script thường, và ứng dụng có nó từ chối bản phát hành ES module (`BAD_MANIFEST`), trước khi tải file nào. Phiên bản đang chạy được giữ nguyên.
- **Việc kiểm tra chữ ký dùng `crypto.subtle`**, Chrome 53 có nó trong trang `file:`. Khi trang không có, hãy truyền [`crypto: webCrypto() || jsCrypto`](/hot-update/signatures).

### Giữ mã đã biên dịch giữa các lần mở {#cached-scripts}

Chromium lưu mã đã biên dịch của một script bên cạnh mục của nó trong HTTP cache. Script từ URL `blob:` hoặc `file:`, `eval` hay nội dung viết thẳng trong thẻ script không có mục nào như vậy, nên bị biên dịch lại ở mỗi lần mở. `cachedScripts()` chạy remote entry từ URL của nó trên CDN, lấy từ HTTP cache:

```ts
import { cachedScripts } from "@js-stack/hot-update/cached-script";

const url = "https://cdn.example.com/news/";
const updates = createHotUpdate({
  // ...as above, without `moduleEnv: scriptRemotes()`
  url,
  ...cachedScripts({ url }),
});
```

Trong Chromium 53 trên máy tính, với remote entry 1,27 MB, việc biên dịch mất 127 ms ở mỗi lần mở từ `blob:`, và 10 ms từ lần mở thứ ba với `cachedScripts()` (trung vị của 9 lần mở). Màn hình đầu tiên hiện sau 1406 ms thay vì 1456 ms: phần còn lại của lần mở không đổi, nên hãy đo trên ứng dụng của bạn. Nó chưa được chạy trên TV: mức lợi tuỳ vào việc ứng dụng đóng gói ở đó có giữ HTTP cache hay không.

- **Các bước kiểm tra vẫn như cũ.** Chữ ký, và bản đã lưu của từng file, được kiểm tra như trước. Thẻ script mang SHA-256 đã ký trong `integrity`: engine chỉ chạy đúng các byte đó, hoặc không chạy gì.
- **Lúc mở không cần mạng.** Lần tải về đã đặt file vào HTTP cache. Khi engine đã bỏ file, có các byte khác, hoặc không đưa script kịp, bản đã lưu chạy trong lần mở đó, và file được đặt lại vào cache sau đó. Bản có sẵn cũng được lợi khi phiên bản của nó có trên CDN.
- **CDN** phải phục vụ `files/` với `Access-Control-Allow-Origin` và `max-age` từ một ngày trở lên (`Cache-Control: public, max-age=31536000, immutable`). Ít hơn thì bản đã lưu chạy.
- **CSP** cần CDN trong `script-src`: `hot-update csp --cdn <origin> --cached-scripts`.
- **Nó dành cho một script.** Với mini app build bằng `split`, chỉ `remoteEntry.js` nhỏ chạy từ URL của nó, các file khác bị biên dịch lại ở mỗi lần mở. Chọn `split` khi phần lớn ứng dụng tải lười, chọn `cachedScripts()` khi phần đó ít và TV của bạn giữ HTTP cache.
- **Build mini app với phiên bản `@js-stack/micro` này hoặc mới hơn.** Bản build cũ hơn chạy từ bản đã lưu.
- Engine lưu mã đã biên dịch ở lần mở thứ hai của một phiên bản, nếu lần đó cách lần đầu không quá ba ngày, và dùng nó từ lần kế tiếp.

| Tuỳ chọn | Mặc định | Tác dụng |
| --- | --- | --- |
| `url` | (bắt buộc) | Thư mục phát hành trên CDN: `url` của `createHotUpdate`. |
| `filesDir` | `"files"` | Tên thư mục chứa file của nó: `filesDir` của `createHotUpdate`. |
| `timeout` | `500` | Số mili giây script có để tới từ HTTP cache; sau đó bản đã lưu chạy. |
| `warmAfter` | `10000` | Số mili giây sau khi bản đã lưu chạy thì file của nó được đặt vào HTTP cache. |

### Khi IndexedDB không đủ chỗ {#local-storage}

Ứng dụng đóng gói trên webOS 4 từ chối các lần ghi IndexedDB vượt một kích thước thay đổi theo từng lần chạy. `localStorageFallback()` giữ các phiên bản trong cùng database với `indexedDbStore()` cho đến khi một lần ghi thất bại hoặc không được trả lời kịp. Từ đó nó dùng hẳn localStorage. Các phiên bản đang dùng được chép sang và đọc lại trước khi IndexedDB bị xoá, nên phiên bản đang chạy không bị mất.

- **localStorage chứa tổng cộng 8 MB file:** phiên bản đang chạy và phiên bản kế tiếp, mỗi bản 4 MB. Bản cập nhật không đủ chỗ bị từ chối (`STORE_FAILED`).
- Khi IndexedDB không trả lời lần đọc nào, lần mở đó chạy bản có sẵn và không lưu gì. Từ lần mở thứ ba liên tiếp như vậy, localStorage được dùng.

| Tuỳ chọn | Mặc định | Tác dụng |
| --- | --- | --- |
| `name` | `"js-stack-hot-update"` | Tên database, và phần đầu của các key. Các ứng dụng đóng gói trên webOS 4 dùng chung một vùng lưu trữ: hãy đặt tên riêng cho từng ứng dụng. |
| `indexedDB` | của trang | Factory của IndexedDB. |
| `localStorage` | của trang | Nơi lưu khi IndexedDB không đủ chỗ; `null` để không dùng. |
| `storageTimeout` | `2000` | Số mili giây IndexedDB có để trả lời một lần gọi; việc ghi một file có gấp năm lần. |

## CI kiểm tra gì

Unit test (Vitest, IndexedDB giả) cho việc kiểm tra manifest, chữ ký (WebCrypto và bản dự phòng JavaScript, đối chiếu với chữ ký của Node), chọn phiên bản, tỷ lệ triển khai, quay lại, từ chối do không tương thích, CLI và việc viết lại liên kết.

Ví dụ trong Chrome headless (phiên bản hiện tại):

- bản có sẵn, việc tải về, và mở lại trên phiên bản đã lưu từ các module `blob:` mà không tải file nào,
- mở khi không có mạng,
- manifest và file bị sửa đều bị từ chối,
- quay lại một phiên bản không bao giờ gọi `markReady()`,
- "cần cập nhật store", công tắc ngắt,
- crypto bằng JavaScript,
- cả hai phiên bản dưới CSP của `hot-update csp`.

Với webOS 4, ví dụ được build bằng `preset: "webos4"` và mở từ `file:` trong Chrome headless không có các built-in mà Chrome 53 thiếu: mọi script đều phân tích được theo ES2016 (nên không có `import()` nào), phiên bản đã lưu chạy từ IndexedDB, và từ localStorage khi IndexedDB từ chối ghi, còn file bị sửa thì bị từ chối. Phiên bản có script ném lỗi, bản có sẵn mới hơn khi không có mạng, đường quay về bản đó, và script lấy từ HTTP cache cũng được kiểm tra. Bản cập nhật nhận [trong lúc khởi động](/hot-update/launch#at-start) chạy ngay lần đó, hoặc ở lần sau khi CDN chậm, và `jsCrypto` kiểm tra được khi không có `crypto.subtle`. Bài kiểm tra này cũng chạy đúng trong Chromium 53 trên máy tính.

Một ứng dụng đóng gói trên TV webOS 4.10 đã chạy qua: tải về, bản cập nhật trong lúc khởi động, mở lần sau, không có mạng, sai khoá, một byte bị sửa, remote ném lỗi và remote không bao giờ hiện màn hình đầu tiên. Ở đó, kiểm tra chữ ký bằng `crypto.subtle` mất 13 ms, rồi 5 đến 6 ms, và SHA-256 của 989 KB mất 7 đến 9 ms. Với `jsCrypto` là 158 ms, rồi 68 đến 105 ms, và 313 đến 368 ms.

## Điều chỉ thiết bị thật mới xác nhận được

- nạp module `blob:` và `import()` URL `blob:` trên engine của từng nền tảng,
- `crypto.subtle` trong trang `file:` (Tizen) và trong ứng dụng webOS,
- IndexedDB còn giữ dữ liệu sau khi đóng ứng dụng, và hạn mức của nó,
- `XMLHttpRequest` đọc bản có sẵn từ gói,
- các thiết lập `config.xml`, `appinfo.json` và WebView ở trang [Nền tảng](/hot-update/platforms),
- thời gian băm và kiểm tra một bản phát hành trên một TV chậm.
