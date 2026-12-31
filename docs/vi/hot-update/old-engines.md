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
- **Remote là một script duy nhất.** Một file `.js` khác trong bản build, hay một `import()` còn lại trong script, sẽ tải code theo URL mà không được kiểm tra: CLI từ chối cả hai.
- **Mỗi loại ứng dụng cần một thư mục phát hành riêng.** Ứng dụng không có `scriptRemotes()` từ chối bản phát hành dạng script thường, và ứng dụng có nó từ chối bản phát hành ES module (`BAD_MANIFEST`), trước khi tải file nào. Phiên bản đang chạy được giữ nguyên.
- **Việc kiểm tra chữ ký dùng `crypto.subtle`**, Chrome 53 có nó trong trang `file:`. Khi trang không có, hãy truyền [`crypto: webCrypto() || jsCrypto`](/hot-update/signatures).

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

Với webOS 4, ví dụ được build bằng `preset: "webos4"` và mở từ `file:` trong Chrome headless không có các built-in mà Chrome 53 thiếu: mọi script đều phân tích được theo ES2016 (nên không có `import()` nào), phiên bản đã lưu chạy từ IndexedDB, và từ localStorage khi IndexedDB từ chối ghi, còn file bị sửa thì bị từ chối. Bản cập nhật nhận [trong lúc khởi động](/hot-update/launch#at-start) chạy ngay lần đó, hoặc ở lần sau khi CDN chậm, và `jsCrypto` kiểm tra được khi không có `crypto.subtle`. Bài kiểm tra này cũng chạy đúng trong Chromium 53 trên máy tính; nó chưa được chạy trên TV.

## Điều chỉ thiết bị thật mới xác nhận được

- nạp module `blob:` và `import()` URL `blob:` trên engine của từng nền tảng,
- `crypto.subtle` trong trang `file:` (Tizen) và trong ứng dụng webOS,
- IndexedDB còn giữ dữ liệu sau khi đóng ứng dụng, và hạn mức của nó,
- `XMLHttpRequest` đọc bản có sẵn từ gói,
- các thiết lập `config.xml`, `appinfo.json` và WebView ở trang [Nền tảng](/hot-update/platforms),
- thời gian băm và kiểm tra một bản phát hành trên một TV chậm.
