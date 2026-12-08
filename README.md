# 半音间 · Semitone Studio

[在线给伴奏升降调](https://keyshift-0wae.onrender.com/) · [备用入口](https://dun-ma.github.io/banyinjian/)

选一首 MP3、WAV 或 FLAC，点减号或加号调整音高。每次调整一个半音，最多可以升降一个八度。在波形上选起点，试听 30 秒或 60 秒，可从同一句比较原调和当前调。勾选「循环这段」可反复跟唱。接近曲尾时试听到歌曲结束。点「生成整首伴奏」后，可以在同一句切换原音频和调整后的版本。演出或继续剪辑选 WAV，分享给同学选 MP3。

音频在浏览器本地处理。支持最长 10 分钟的单声道或立体声音频，单文件上限 160 MB。带和声的素材可以勾选「保留人声音色」试听。

## 音频处理

使用 Rubber Band R3 离线移调，WAV 导出为原采样率的 24 位 PCM。原调导出同格式的 WAV 或 MP3 时直接使用原文件。转码 MP3 使用 LAME 320 kbps，按音频峰值给编码留出余量。升降调会改变频谱，大幅变调时尤其适合先试听。

## 音频组件

- [Rubber Band 3.3.0](https://breakfastquay.com/files/releases/rubberband-3.3.0.tar.bz2) 与 [rubberband-wasm 3.3.0 封装及构建脚本](https://github.com/Daninet/rubberband-wasm)。授权文本随网页音频组件提供。
- [wasm-media-encoders 0.7.0](https://github.com/arseneyr/wasm-media-encoders) 提供 [LAME MP3 编码器](https://lame.sourceforge.io/) 的 WebAssembly 构建。

## 开源许可与源码

半音间自有代码和构建脚本采用 **GNU GPL 第 2 版或任何后续版本（GPL-2.0-or-later）**。第三方组件保留各自许可。v0.1.0 的完整源码包包含网页源码、音频引擎及编码器的对应源码、构建脚本和发布文件校验值。

[下载本版源码](https://github.com/dun-ma/banyinjian/archive/refs/tags/v0.1.0.zip) · [运行与构建](BUILDING.md) · [项目许可证](LICENSE) · [第三方许可](THIRD_PARTY.md)
