---
title: "@js-stack/debug"
description: Ghi lại một lỗi trong bất kỳ ứng dụng JavaScript nào, trên web, điện thoại hay TV, và nhận một báo cáo mà AI viết code có thể dùng ngay.
order: 7
nav: "@js-stack/debug"
source: https://github.com/vie-stack/stack
---

`@js-stack/debug` ghi lại những gì đã xảy ra trong ứng dụng và biến nó thành **một báo cáo mà AI viết code có thể dùng ngay**, không phải hỏi lại chuyện gì đã xảy ra. Một người làm lại lỗi, hoặc đánh dấu lỗi vừa gặp, và báo cáo có các bước bằng lời dễ hiểu, các lỗi kèm stack, các request hỏng, dòng thời gian quanh chúng và trạng thái của ứng dụng.

Không có gì được gửi đi trừ khi ứng dụng đã đặt một địa chỉ **và** có người hoặc ứng dụng yêu cầu gửi. Gói này không gọi dịch vụ AI nào và không cần tài khoản: báo cáo là một đoạn văn bản bạn đưa cho AI bạn đang dùng.

| Import                    | Là gì                                    | Kích thước (min+gzip)               |
| ------------------------- | ---------------------------------------- | ----------------------------------- |
| `@js-stack/debug`         | bộ ghi                                   | khoảng 10.2 KB                      |
| `@js-stack/debug/report`  | báo cáo Markdown                         | thêm khoảng 4.8 KB                  |
| `@js-stack/debug/export`  | sao chép, tải về, chia sẻ, gửi           | thêm khoảng 6.1 KB, gồm cả báo cáo  |
| `@js-stack/debug/overlay` | các nút trên màn hình                    | thêm khoảng 8.5 KB, gồm cả hai      |
| `@js-stack/debug/node`    | bộ nhận và CLI của nó, chỉ chạy trên Node | không bao giờ nằm trong ứng dụng    |

## Bắt đầu nhanh {#quick-start}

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

Trên máy của bạn:

```bash
npx js-stack-debug receive
```

Làm lại lỗi, bấm nút ở góc màn hình (hoặc F9, hoặc nút xanh dương của remote), rồi chọn "Mark bug" và "Send to developer". Bộ nhận in ra đường dẫn của `report.md`: đưa nó cho AI của bạn.

## Bộ ghi {#recorder}

- `start()` và `stop()`: `stop()` trả lại nguyên trạng mọi thứ đã can thiệp. Với `keepLast: { seconds, events }` có thể để bộ ghi luôn bật, và chỉ phần cuối được giữ.
- `mark(name, data)` ghi một sự kiện của ứng dụng; `bug(note)` nói "lỗi ở đây".
- `export()` trả về bản ghi, là JSON thuần có `version`.

Nó ghi các lần bấm, phím và phím remote, cuộn, focus, điều hướng, ẩn hiện và kích thước, console, lỗi và rejection không được bắt, `fetch` và `XMLHttpRequest` (phương thức, địa chỉ, status, thời gian, lý do hỏng), và các tác vụ dài. Bộ nhớ có giới hạn (`maxEvents`, `maxChars`): sự kiện cũ nhất bị bỏ trước, và log bị bỏ trước những gì người dùng đã làm.

## Ứng dụng canvas {#canvas}

Ứng dụng vẽ trên canvas chỉ có một phần tử cho mọi thứ. Một source nói sự kiện rơi vào đâu, và đưa ra trạng thái nên đọc cùng với lỗi:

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

Bàn phím ảo vẽ trên canvas trả về `typing: "key"` cho các phím của nó, để những gì gõ bằng nó không vào bản ghi.

## Quyền riêng tư {#privacy}

- Chữ đã gõ không bao giờ được ghi: một ô nhập chỉ cho biết "typed 5 characters". Chữ cái và chữ số bấm ngoài ô nhập cũng chỉ được đếm, trừ khi bật `characterKeys`.
- Mật khẩu, token, header Authorization và các giá trị nhạy cảm trong địa chỉ thành `[masked]`. Request không có body và header.
- `data-debug-private` trên một phần tử giữ nó ngoài bản ghi.
- Hàm `redact(value, path)` của bạn chạy trên mọi thứ trước khi rời đi.

Bí mật được log mà không có tên, chữ hiện trên màn hình và nội dung của ảnh thì không thể nhận ra: hãy dùng `redact` và `data-debug-private` cho chúng.

## Báo cáo {#report}

```ts
import { createReport } from "@js-stack/debug/report";

const text = createReport(await recorder.export(), { maxChars: 16000 });
```

Báo cáo không bao giờ vượt `maxChars`. Phần ít liên quan tới lỗi nhất bị bỏ trước, và mục "Not in this report" nói đã bỏ những gì.

## Bộ nhận {#receiver}

TV không có clipboard và không có file, nên nó gửi tới máy của bạn:

```bash
npx js-stack-debug receive --lan
```

Mỗi bản ghi có một thư mục trong `.debug-reports/` với `report.md`, `recording.json` và ảnh, nếu ứng dụng có đưa.

- Không có `--lan`, nó chỉ nghe trên máy này, và chỉ nhận bản ghi từ các trang localhost (và `--allow-origin`).
- Với `--lan`, mỗi thiết bị phải đưa một mã sáu chữ số dùng một lần, hiện trong terminal; overlay hỏi mã bằng một bàn phím số dùng được với remote.
- Nó giới hạn kích thước và số bản ghi, tự chọn mọi tên file và không bao giờ trả file ra. Nó chỉ dành cho lúc phát triển, trên mạng bạn tin tưởng: bản ghi đi qua HTTP thường.

## Giới hạn {#limits}

- Chưa phát lại được; JSON giữ những gì việc đó sẽ cần.
- Trang tải lại hoặc sập thì mất bản ghi.
- Không ghi WebSocket, EventSource, worker và iframe.
- Chạy trên Chromium 68 không cần polyfill (đã thử trên máy tính); chưa chạy trên TV thật.

Mọi tùy chọn, mã lỗi và quy tắc nằm trong [README của gói](https://github.com/vie-stack/stack/blob/main/packages/debug/README.md).
