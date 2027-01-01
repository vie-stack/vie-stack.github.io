---
title: Luồng video
description: Luồng MP4, HLS và DASH của chính bạn trong phần tử <video>, với hls.js hoặc Shaka Player, và DRM.
order: 2
---

Các plugin luồng video phát một URL mà ứng dụng của bạn được phép phát, trong phần tử `<video>` của chính trình duyệt, với cùng API và sự kiện như nhà cung cấp YouTube và TikTok. URL là id của nguồn, và `params` trở thành thuộc tính của video (`poster`, `crossorigin`, `preload`).

```bash
pnpm add @js-stack/player
```

## Thư viện từ CDN {#libraries}

hls.js và Shaka Player không phải dependency npm. Plugin của chúng thêm một thẻ `<script>` khi tải nguồn đầu tiên cần đến (nhiều trình phát cùng lúc vẫn chỉ thêm một thẻ), và dùng biến toàn cục mà thư viện định nghĩa (`window.Hls`, `window.shaka`). Nếu biến toàn cục đã có sẵn trên trang thì nó được dùng luôn, không thêm thẻ. Script không tải được (mất mạng, bị chặn) cho một `error` với code `load`, và nguồn tiếp theo sẽ thử lại.

| Thư viện     | URL mặc định (phiên bản cố định, jsDelivr)                                     | Đổi URL                |
| ------------ | ------------------------------------------------------------------------------ | ---------------------- |
| hls.js       | `https://cdn.jsdelivr.net/npm/hls.js@1.7.5/dist/hls.min.js` (`HLS_JS_URL`)     | `hls({ url })`         |
| Shaka Player | `https://cdn.jsdelivr.net/npm/shaka-player@5.3.8/dist/shaka-player.compiled.js` (`SHAKA_URL`) | `shaka({ url })`       |

Ứng dụng TV đóng gói (Tizen `.wgt`, webOS `.ipk`) không muốn phụ thuộc CDN thì kèm bản sao của riêng nó và trỏ plugin tới đó:

```js
player.use(hls({ url: "vendor/hls.min.js" }));
player.use(shaka({ url: "vendor/shaka-player.dash.js" })); // bản chỉ có DASH
```

`loadHlsJs(url?)` và `loadShaka(url?)` tải trước một thư viện. Nếu có Content-Security-Policy, hãy cho phép `cdn.jsdelivr.net` trong `script-src`, hoặc tự host.

## MP4 {#mp4}

Các tệp tải dần mà trình duyệt phát được (`.mp4`, `.m4v`, `.webm`, `.mov`, `.ogv`):

```js
import { createPlayer } from "@js-stack/player";
import { mp4 } from "@js-stack/player/mp4";

const player = createPlayer(element, { params: { poster: "/poster.jpg" } })
  .use(mp4())
  .load("https://cdn.example.com/movie.mp4");
```

## HLS {#hls}

```js
import { hls } from "@js-stack/player/hls";

createPlayer(element).use(hls()).load("https://cdn.example.com/live/master.m3u8");

// Tuỳ chọn của hls.js, và instance trước khi luồng được tải.
createPlayer(element)
  .use(hls({ config: { maxBufferLength: 30 }, setup: (instance) => {} }))
  .load("https://cdn.example.com/live/master.m3u8");
```

`hls()` phát bằng hls.js ở mọi nơi trình duyệt có Media Source (`window.MediaSource`), kể cả engine TV. Chỉ trình duyệt không có nó, như Safari trên iOS, mới phát bằng HLS gốc của mình, và khi đó hls.js không được tải. Trình duyệt không có cả hai thì nhận `error` với code `load`.

## Trình phát HLS của chính nền tảng {#native-hls}

`nativeHls()` phát cùng những URL đó chỉ bằng `<video>`, kể cả nơi có Media Source, và không tải thư viện nào. Hãy chọn một plugin cho mỗi nền tảng, ở đây là trình phát của TV trên LG webOS và hls.js ở nơi khác:

```js
import { hls } from "@js-stack/player/hls";
import { isWebOS, nativeHls } from "@js-stack/player/native-hls";

createPlayer(element, { autoplay: true })
  .use(isWebOS() ? nativeHls({ startBitrate: 2240000 }) : hls())
  .load("https://cdn.example.com/live/master.m3u8");
```

- Cả hai plugin đều có tên `hls`: nguồn `{ provider: "hls", id }` và `provider` của lỗi giống nhau với cả hai, và khi dùng cả hai thì plugin thêm sau cùng sẽ phát.
- `startBitrate` (bit trên giây) là bitrate lúc bắt đầu luồng trên TV LG webOS (từ 3.0, [`bps.start` của LG](https://webostv.developer.lge.com/develop/guides/mediaoption-parameter)). webOS chỉ đọc nó từ type của phần tử `<source>`, nên khi đó luồng được tải qua một `<source>` thay cho `video.src`. Trên nền tảng khác, tuỳ chọn này không có tác dụng.
- Luồng không tải được cho một `error` với code `load` trong cả hai cách. Với `<source>`, `detail` là sự kiện `error` của phần tử đó.
- `isWebOS()` cho biết user agent có phải của TV LG webOS không. Bạn cũng có thể dùng điều kiện của riêng mình.

## Shaka (DASH, HLS, DRM) {#shaka}

```js
import { shaka } from "@js-stack/player/shaka";

const drm = shaka({
  config: {
    drm: {
      servers: {
        "com.widevine.alpha": "https://license.example.com/widevine",
        "com.microsoft.playready": "https://license.example.com/playready",
      },
    },
  },
  setup(player) {
    player.getNetworkingEngine().registerRequestFilter((type, request) => {
      request.headers["x-token"] = token;
    });
  },
});
createPlayer(element).use(drm).load("https://cdn.example.com/movie.mpd");
```

`config` được chuyển nguyên vẹn cho `player.configure` của Shaka, nên mọi tuỳ chọn của Shaka đều dùng được, kể cả DRM. `setup` nhận trình phát Shaka khi nó đã gắn vào video, trước khi luồng được tải. Shaka đọc URL `.mpd` và `.m3u8`: thêm nó trước `hls()` để phát HLS bằng Shaka.

## Mỗi plugin làm được gì {#capabilities}

| Tính năng | MP4                                      | HLS                                                                  | Shaka                                       |
| --------- | ---------------------------------------- | -------------------------------------------------------------------- | ------------------------------------------- |
| Phát      | tệp tải dần                              | HLS bằng hls.js; gốc chỉ khi không có Media Source (Safari trên iOS) | DASH và HLS                                 |
| Tải       | không gì cả                              | hls.js bằng một `<script>` ở nguồn đầu tiên cần nó                  | Shaka Player bằng một `<script>` ở nguồn đầu tiên |
| DRM       | không                                    | `drmSystems` của hls.js trong `config`; gốc: của nền tảng            | Widevine, PlayReady, FairPlay: `config.drm` |
| Lỗi       | `load` (mạng, không tìm thấy), `playback` | `load` (mạng), `drm` (key system), `playback` (media, sau một lần khôi phục) | `load` (mạng), `drm`, `playback`  |
| Trực tiếp | -                                        | có (`duration` là 0)                                                 | có (`duration` là 0)                        |

`nativeHls()` không tải gì, để DRM và luồng trực tiếp cho trình phát của nền tảng, và có các lỗi như MP4.

Tất cả đều có play, pause, seek, mute, `setVolume`, `timeupdate`, `ended`, `start`, `loop` và `controls` (của trình duyệt). `player.video` là phần tử `<video>` khi đã sẵn sàng.

## Giới hạn {#limits}

- hls.js và Shaka Player không phải của chúng tôi: hãy kiểm tra phiên bản bạn tải có hỗ trợ TV cũ nhất của bạn. Shaka kiểm thử trên Tizen và webOS; hls.js cần Media Source Extensions.
- Chưa kiểm thử trên phần cứng TV, kể cả bitrate bắt đầu của `nativeHls()`, và luồng có DRM chưa được kiểm thử ở đây ngoài việc chuyển cấu hình.
