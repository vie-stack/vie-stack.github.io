---
title: Chọn phiên bản khi mở ứng dụng
description: Mỗi lần mở chọn bản có sẵn, phiên bản đang chờ, đang dùng hay tốt gần nhất thế nào, và khi nào một phiên bản bị quay lại.
order: 7
---

Ở mỗi lần mở, trước khi mini app được nạp, `decideLaunch` (thuần, được export) chọn cái sẽ chạy:

<ol class="steps">
<li><div class="box"><b>Phiên bản đã lưu không mới hơn bản có sẵn bị bỏ</b><span>cùng các file của nó: một bản cập nhật từ store đã mang tới bản mới hơn. Việc này không cần mạng.</span></div></li>
<li><div class="box"><b>Công tắc ngắt đang bật</b><span>(thấy trong manifest gần nhất): bản có sẵn.</span></div></li>
<li><div class="box"><b>Có phiên bản đang chờ</b><span>(tải về ở lần mở trước) trở thành phiên bản đang dùng, với 0 lần mở lỗi.</span></div></li>
<li><div class="box"><b>Phiên bản đang dùng bị lỗi</b><span>nó trễ <code>readyTimeout</code> ở lần mở trước, hoặc được mở <code>maxFailedStarts</code> lần (2) liên tiếp mà không có <code>markReady()</code>: ứng dụng bị crash, treo hoặc bị đóng trước khi chạy được. Nó bị đánh dấu hỏng, và phiên bản tốt gần nhất chạy nếu vẫn còn lưu, nếu không thì bản có sẵn.</span></div></li>
<li><div class="box"><b>Còn lại</b><span>phiên bản đã lưu đang dùng, hoặc bản có sẵn khi chưa lưu gì. Lần mở của một phiên bản đã lưu được đếm cho tới khi có <code>markReady()</code>.</span></div></li>
</ol>

Khi nạp, chữ ký manifest của phiên bản đã lưu và SHA-256 của mọi file được kiểm tra lại (`verifyOnLaunch`, bật mặc định). Nếu thất bại (bản lưu bị sửa hoặc bị hỏng), phiên bản bị đánh dấu hỏng và bản có sẵn chạy ngay trong lần mở đó.

Cũng như vậy khi mã của phiên bản ném lỗi lúc nạp: khi remote entry chạy, trong `init()` của nó, hoặc khi module `./entry` chạy. Không cần tải lại trang. Phiên bản nạp được rồi mới lỗi (không bao giờ hiện màn hình đầu tiên) là việc của `markReady()`.

### Khi kho lưu không trả lời {#store-failed}

Khi kho lưu không đưa ra được phiên bản (IndexedDB không trả lời, thiếu một file), điều đó không nói gì về phiên bản. Bản có sẵn chỉ chạy trong lần mở đó (`rolledBack.reason: "store-failed"`), phiên bản không bị đánh dấu hỏng, và lần mở sau thử lại. Sau 3 lần mở liên tiếp như vậy, nó bị bỏ, và lần kiểm tra kế tiếp tải lại nó.

## Bản có sẵn là mức thấp nhất

Thiết bị không bao giờ chạy phiên bản cũ hơn phiên bản trong gói store của nó: kể cả phiên bản còn lưu từ trước khi cập nhật store, hay phiên bản mà kênh chỉ tới. Phiên bản được so sánh như số (`3` mới hơn `2.1.0`, bản thử trước cũ hơn bản chính thức). Hai phiên bản không phải là số, như mã hash của commit, không có thứ tự: chỉ phiên bản giống hệt mới bị bỏ.

## Phiên bản hỏng

Phiên bản bị đánh dấu hỏng không bao giờ được dùng hay tải lại trên thiết bị đó (lần kiểm tra sau báo `rejected`). Hãy phát hành bản sửa dưới một phiên bản mới.

## Quay về bản có sẵn {#go-back}

Khi server của bạn báo không còn bản cập nhật nào, hãy quay về phiên bản trong gói store:

```ts
import { goBackToBuiltin } from "@js-stack/hot-update/builtin";

if (!(await goBackToBuiltin(updates))) location.reload(); // or leave it to the next launch
```

Lời gọi này đợi lần kiểm tra đang chạy, bỏ các phiên bản đã lưu của mini app này và xoá các file chỉ chúng dùng. Các mini app khác giữ nguyên file của mình.

- Trả về `true` khi bản có sẵn là thứ chạy trong lần mở này: nó đang chạy, hoặc chưa có gì được nạp. Gọi trước khi mini app được nạp thì không cần tải lại trang.
- Trả về `false` khi một phiên bản đã lưu đang chạy: nó chạy tiếp từ bộ nhớ, và bản có sẵn chạy từ lần mở sau hoặc sau khi tải lại trang.

Các phiên bản không bị đánh dấu hỏng, nên lần kiểm tra sau sẽ lấy thứ mà kênh chỉ tới. Hãy ngừng kiểm tra (`checkOnStart: false`), hoặc phát hành phiên bản có sẵn trên kênh.

## `launch()` cho biết gì

`updates.launch()` (và promise của `start()`) cho biết cái gì đang chạy:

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

## Bộ đếm giờ sẵn sàng

Phiên bản đã lưu có `readyTimeout` mili giây (mặc định 30000) để gọi `markReady()`. Khi nó trễ, trạng thái thành `not-ready` và lần mở sau quay lại. `readyTimeout: 0` tắt bộ đếm giờ; `maxFailedStarts` vẫn bắt được phiên bản không bao giờ chạy được tới đó.

## Cập nhật ngay trong lúc khởi động {#at-start}

`createHotUpdate` không bao giờ bắt người dùng chờ: phiên bản mới chạy từ lần mở sau. Để chạy nó ngay trong lần mở tìm thấy nó, dùng `createHotUpdateAtStart`, với giới hạn thời gian:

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

Khi đó `start()`, được plugin gọi ở lần nạp mini app đầu tiên, chờ lần kiểm tra. Phiên bản được lưu kịp sẽ chạy ngay trong lần mở này, **không cần tải lại trang**, trước khi có code nào của mini app chạy. Nếu không kịp, phiên bản đang có trên thiết bị chạy, và bản cập nhật còn đang tải được giữ cho lần mở sau. Công tắc ngắt và việc quay lại phiên bản cũ trên kênh cũng có tác dụng ngay trong lần mở này.

| Tuỳ chọn | Mặc định | Tác dụng |
| --- | --- | --- |
| `startTimeout` | `5000` | Số mili giây `start()` chờ, tính từ lúc gọi, để có manifest và các file của phiên bản mới. |
| `checkTimeout` | `1500` | Phần thời gian trong đó dành cho manifest. Khi nó đến trễ (mạng chậm hoặc không có mạng), mini app khởi động ngay; chỉ khi đang tải phiên bản mới thì mới chờ tiếp. |

- **Trạng thái:** `checking`, `downloading`, rồi `applying` và `up-to-date` khi nó chạy trong lần mở này, hoặc `ready` khi nó đến quá trễ.
- **`launch().atStart`** cho biết kết quả: `"applied"` (đã áp dụng), `"no-update"` (không có gì mới), `"late"` (hết thời gian chờ) hoặc `"failed"` (lần kiểm tra thất bại: `status().error` cho biết lý do).
- **Các bước kiểm tra và việc quay lại vẫn như cũ.** Phiên bản mới ở giai đoạn thử cho tới khi có `markReady()`. `readyTimeout` tính sau thời gian chờ: `startTimeout` được cộng thêm vào nó khi không có phiên bản mới nào được áp dụng.
- Ứng dụng bị đóng trong lúc chờ không bị tính là một lần mở lỗi của phiên bản đang có.
- Hãy hiện gì đó ngay từ đầu (màn hình chờ): lúc này mini app chưa có. `start()` gọi `shared`, nên hãy gọi nó sau `createMicroHost`.

## Diễn biến của một lần cập nhật

| Lần mở | Chạy | Trong lúc đó |
| --- | --- | --- |
| 1 | bản có sẵn 1.0.0 | 2.0.0 được tải về và kiểm tra: `ready` |
| 2 | 2.0.0 (đang chờ → đang dùng) | nó gọi `markReady()`: 2.0.0 là phiên bản tốt gần nhất |
| 3 | 2.0.0 | 2.1.0 được tải về |
| 4 | 2.1.0 | nó không bao giờ gọi `markReady()`: `not-ready` |
| 5 | 2.0.0 (quay lại từ 2.1.0) | 2.1.0 hỏng: `rejected` nếu kênh vẫn trỏ tới nó |
