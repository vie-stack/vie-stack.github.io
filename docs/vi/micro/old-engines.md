---
title: Chạy trên TV và engine cũ
description: "Preset TV: microFederation({ preset: \"tv\" }) build cho Chromium 68 kèm polyfill và các singleton của TV. CI kiểm tra gì, và điều gì chỉ thiết bị thật mới xác nhận được."
order: 8
---

Ứng dụng TV (webOS, Tizen và các thiết bị tương tự) chạy trên engine web cũ: **Chromium 68** trở lên với TV những năm gần đây. [Preset build](/micro/build-preset) mặc định là chung cho mọi ứng dụng; hãy bật preset TV của nó trong config Vite của host và của từng mini app:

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

## `preset: "tv"` đặt những gì {#tv-preset}

- `build.target: "chrome68"` (`TV_TARGET`), trừ khi config Vite đã đặt, và hạ các script riêng của plugin federation xuống target đó.
- `LEGACY_POLYFILLS` là script đầu tiên của `index.html`. Nó định nghĩa những gì Solid 2 và runtime federation gọi mà Chromium 68 thiếu, mỗi thứ chỉ khi chưa có (bảng bên dưới). Mini app chạy trên trang của host và không cần thêm gì; `index.html` riêng của nó cũng có polyfill, để chạy nó một mình.
- Các singleton của TV, thêm vào các singleton của framework: `TV_SINGLETONS`, gồm `@solidtv/solid`, `@solidtv/renderer` và `@tv-ui/*`.

| Built-in | Có trong Chromium từ |
| --- | --- |
| `globalThis` | 71 |
| `queueMicrotask` | 71 |
| `Array.prototype.flat`, `flatMap` | 69 |
| `Object.fromEntries` | 73 |

Mỗi phần có thể đổi riêng. `buildTarget`, `polyfills` và `singletons` thắng preset, và khi không có preset, mỗi tuỳ chọn tự bật phần của nó:

```js
// The TV preset with a newer target
microFederation({ name: "shell", preset: "tv", buildTarget: "chrome79" });
// Only the polyfills, no preset
microFederation({ name: "shell", polyfills: true });
```

## webOS 4 (Chrome 53) {#webos-4}

webOS 4 không có ES module và không có `import()`, và ứng dụng đóng gói của nó mở từ `file:`. Build host và từng mini app với `preset: "webos4"` và `base: "./"`:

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

Nó là `preset: "tv"` với các điểm khác sau:

- `build.target: "chrome53"` (`WEBOS4_TARGET`), nên async function và object spread cũng được hạ xuống.
- `WEBOS4_POLYFILLS` sau `LEGACY_POLYFILLS`: `Object.values`, `Object.entries`, `Object.getOwnPropertyDescriptors`, `padStart`, `padEnd`, `Promise.prototype.finally` và `Symbol.asyncIterator`. Những gì khác mà code của bạn gọi và Chrome 53 thiếu thì bạn tự thêm polyfill (`Element.append`, `AbortController`, ...).
- `classic: true`: các ES module của bản build được đóng gói lại thành script thường. `remoteEntry.js` của mini app là một script đặt biến global `name` (`remoteEntry.type` là `"global"` trong `mf-manifest.json`). `index.html` của host tải một script.

Cái giá: không phần nào được tải lười, trừ khi bạn [tách](#split) mini app, và `import()` một URL ngoài bản build sẽ bị reject, nên host như vậy chỉ tải mini app dạng script thường. `vite dev` vẫn phục vụ ES module: hãy dùng trình duyệt hiện tại ở đó. Source map không được giữ lại.

Cập nhật nóng cho mini app như vậy: [hot-update trên webOS 4](/hot-update/old-engines#webos-4).

### Nhiều file {#split}

`split: true` giữ các chunk của mini app thành file riêng, mỗi file là một script thường:

```js
microFederation({
  name: "news",
  preset: "webos4",
  split: true,
  exposes: { "./entry": "./src/entry.tsx" },
});
```

- **`remoteEntry.js` nhỏ** (khoảng 30 KB, 9 KB gzip) và chỉ khởi động phần còn lại. Một `import()` trong code của bạn tải file của nó khi được gọi, không phải lúc mở.
- **Thư viện tách khỏi code của bạn.** Những gì nằm trong `node_modules` ở `assets/libs-<hash>.js`, phần mà chỉ các phần tải lười dùng ở `assets/libs-lazy-<hash>.js`. Cập nhật code của riêng bạn giữ nguyên cả hai file, nên TV dùng cập nhật nóng không tải lại chúng. Chúng vẫn đổi khi code của bạn bắt đầu dùng thêm một export khác của thư viện: export không dùng bị bỏ khỏi bản build.
- **`split: { libraries: ["/src/vendor/"] }`** đưa thêm code không nằm trong `node_modules` vào các file đó: một phần đường dẫn, hoặc một pattern.
- **Tên file mang hash của nội dung**, còn các file gọi nhau bằng tên không có hash: đổi một file thì không file nào khác đổi, ngoài `remoteEntry.js`.
- **Chọn cách chia khác** bằng `build.rolldownOptions.output.codeSplitting.groups` của Vite, được xét trước nhóm thư viện. Nên giữ từ 20 file trở xuống; quá số đó bản build sẽ cảnh báo. Vài file trong số này là của plugin federation, và là bản sao của các package dùng chung (Solid), chỉ chạy khi host không có.
- **Plugin hạ cú pháp của bản build** (Babel, cho cú pháp mà engine cũ chạy chậm) dùng được cùng tuỳ chọn này, bạn không phải viết thêm code. Nó có thể sửa các chunk hoặc các script đã ghi, muộn nhất ở `writeBundle`: các hàm phụ trợ nó thêm quanh script được đưa vào trong lời gọi của chính script đó, và file được đặt tên theo nội dung lúc ấy. Plugin đòi một script thường duy nhất (`output.format: "iife"`) làm bản build thất bại: hãy tắt phần đó của nó, vì các script được tạo ở đây.
- **Phần tải lười không tải được, hoặc ném lỗi, làm `import()` của nó bị reject** với lỗi nêu tên file. Hãy hiển thị lỗi; lần `import()` sau sẽ thử lại.
- **Không có `eval`**, và không có biến global nào ngoài `name`: trang không cần `'unsafe-eval'`, và hai phiên bản không lẫn vào nhau.
- **Host không cần thêm gì:** bộ nạp nằm trong `remoteEntry.js`. Một host chạy được cả hai loại mini app.

Trong Chromium 53 trên máy tính, một mini app đã lưu nặng 1,4 MB, trong đó 0,55 MB tải lười, hiện màn hình đầu tiên sau 1296 ms khi chia nhiều file và 1464 ms khi là một script; việc biên dịch mất 46 ms thay vì 125 ms (trung vị của 11 lần mở). Nó chưa được chạy trên TV. Mini app có ít code tải lười thì lợi ít: hãy đo trên ứng dụng của bạn.

## Subpath polyfills {#polyfills}

Mã nguồn của polyfill là một subpath riêng, `@js-stack/micro/polyfills`: `LEGACY_POLYFILLS`, một chuỗi cho script thường. Preset Vite chỉ tải nó khi polyfill được bật, và ứng dụng không import nó thì không mang theo gì của nó (khoảng 380 B min+gzip khi có). Import nó để đặt script lên trang theo cách khác.

Bản thân package dùng cú pháp mà Chromium 68 chạy được (build với `transform.target: "chrome68"`), dù có preset hay không. Remote dạng ES module cần `<script type="module">` và `import()` động: Chromium 63 trở lên; engine cũ hơn cần [preset webOS 4](/micro/old-engines#webos-4).

## CI kiểm tra gì

Host và mini app ví dụ của repository dùng `preset: "tv"`.

- `pnpm legacy` phân tích mọi file đã build của package và của host và mini app ví dụ (gồm cả runtime federation và các chunk dùng chung) như ES2020 không có optional chaining và `??` (nên cũng không có top-level await, class field hay logical assignment), quét tìm built-in mới hơn Chromium 68 ngoài những cái đã polyfill, và kiểm tra rằng mọi `index.html` đã build bắt đầu bằng polyfill.
- `pnpm example:check` chạy ví dụ đã build trong Chrome headless (phiên bản hiện tại): tải, render, mount, unmount, bản dự phòng, singleton dùng chung chỉ tải một lần, từ chối do không tương thích.
- `pnpm webos4:check` chạy ví dụ build bằng `preset: "webos4"` từ `file:`, trong Chrome headless không có các built-in mà Chrome 53 thiếu. Nó cũng chạy đúng trong Chromium 53 trên máy tính; nó chưa được chạy trên TV.

## Điều chưa được kiểm tra

Chạy trên Chromium 68 thật hoặc trên thiết bị webOS hay Tizen. Kiểm tra legacy là kiểm tra tĩnh: một built-in không có trong danh sách của nó, hoặc một lời gọi mà nó không thấy trong văn bản, sẽ lọt qua. Hãy thử mỗi bản phát hành mới trên thiết bị cũ nhất mà bạn hỗ trợ.
