# 第三方组件与许可

半音间自有的应用代码和构建脚本采用 [GPL-2.0-or-later](LICENSE)。分发时请保留各组件随附的许可文本、版权声明和源码。以下信息对应 v0.1.0。

| 线上文件 | 固定来源 | 随附许可 |
| --- | --- | --- |
| vendor/rubberband.wasm | [Rubber Band Library 3.3.0](https://breakfastquay.com/files/releases/rubberband-3.3.0.tar.bz2)，Particular Programs Ltd.，以及下列 C 绑定 | Rubber Band 本体为 GPL-2.0-or-later；源码内保留各文件声明 |
| vendor/rubberband.js 及 WASM 的 C 接口 | [rubberband-wasm 3.3.0，ecb2028](https://github.com/Daninet/rubberband-wasm/tree/ecb2028a6af90804e79d91f72973f460c6d3c77b)，Dani Biró | 封装按上游标明的 [GPLv2](vendor/rubberband-LICENSE.txt) 分发 |
| vendor/mp3.wasm | [LAME 3.100，98db548](https://github.com/arseneyr/lame/tree/98db548e8e851defbba3184125ce10725355c332)，采用 wasm-media-encoders 锁定的子模块 | [GNU Library GPL v2](vendor/licenses/LAME-COPYING.txt) 及[上游说明](vendor/licenses/LAME-NOTICE.txt)；具体文件按各自的许可声明 |
| vendor/mp3-encoder.js 及 WASM 的 C 接口 | [wasm-media-encoders 0.7.0，4a45333](https://github.com/arseneyr/wasm-media-encoders/tree/4a45333baadbab312d1cc0911151dfad23157c51)，arseneyr | [MIT](vendor/mp3-encoder-LICENSE.txt) |
| vendor/fonts/noto-serif-sc-brand.ttf | [Noto Serif SC](https://github.com/google/fonts/tree/main/ofl/notoserifsc)，仅包含站点使用的三个字 | [SIL Open Font License 1.1](vendor/fonts/Noto-Serif-SC-OFL.txt) |

音频源码归档包含 Rubber Band 的内部依赖及各文件的原始声明，包括 [KissFFT](vendor/licenses/KissFFT.txt) 和 [Speex](vendor/licenses/Speex.txt)。JavaScript 绑定的编译辅助代码随上游锁文件提供，归档中包含 @swc/helpers 0.5.10 和 tslib 2.6.2。[SWC 许可](vendor/licenses/SWC-helpers.txt) · [tslib 许可](vendor/licenses/tslib.txt)。

[下载音频组件对应源码](vendor/audio-sources-v0.1.0.tar.gz) · [重建脚本与步骤](BUILDING.md)

同一版本的源码可随产品一起取得，无需账户、密钥或上游子模块权限。用户选择的歌曲和导出的音频归其各自的权利人。
