# 构建半音间 v0.1.0

下载并解压 [v0.1.0 完整源码](https://github.com/dun-ma/banyinjian/archive/refs/tags/v0.1.0.zip)，在解压后的项目根目录执行下面的命令。HTML、CSS 和三个应用 JavaScript 文件就是线上使用的可编辑源码。音频组件对应的 C、C++、TypeScript 源码、上游锁文件和构建配置随包提供。

## 运行与线上相同的版本

需要 Python 3.8 或更新版本。在网络断开时也可以构建。输出目录由脚本新建。

```sh
python3 scripts/build.py --verify-release public
python3 -m http.server 8000 --bind 127.0.0.1 --directory public
```

打开 [本地半音间](http://127.0.0.1:8000/)。发布时将 public 目录的内容交给静态网站托管服务。SHA256SUMS 记录本版发布文件的 SHA-256，可检查页面、脚本、音频组件和源码归档。修改页面后，运行 `python3 scripts/build.py public-edited` 生成新目录。

## 重新编译音频组件

使用能运行 Linux/amd64 容器的 Docker、Bash 和 tar。首次构建需要联网下载编译器镜像及 JavaScript 构建依赖。源码输入随仓库提供，具体版本见 [第三方组件](THIRD_PARTY.md)。

```sh
bash scripts/rebuild-audio.sh rebuilt-audio
python3 scripts/build.py --audio-dir rebuilt-audio public-rebuilt
node scripts/check-audio.cjs public-rebuilt
```

脚本解开 vendor/audio-sources-v0.1.0.tar.gz，使用上游的编译参数和版本。Rubber Band 使用 Emscripten 3.1.14 与 Node 16，LAME 使用 Emscripten 2.0.8，MP3 的 JavaScript 绑定使用 Node 20 与 Yarn 4.1.1。生成两个 WASM 模块和两个浏览器绑定。可以在临时工作目录解压归档、修改音频代码，再用修改后的归档运行脚本。重新编译结果可用合成音测试移调频率、时长和 MP3 编码。运行测试需要 Node 18 或更高版本。

本次发布采用两个上游 npm 发行包内的四个原始文件。要独立核对其来源，可运行 `npm ci --ignore-scripts` 后执行：

```sh
cmp vendor/rubberband.wasm node_modules/rubberband-wasm/dist/rubberband.wasm
cmp vendor/rubberband.js node_modules/rubberband-wasm/dist/index.umd.js
cmp vendor/mp3.wasm node_modules/wasm-media-encoders/wasm/mp3.wasm
cmp vendor/mp3-encoder.js node_modules/wasm-media-encoders/dist/umd/WasmMediaEncoder.min.js
```

[本版源码与许可页面](https://keyshift-0wae.onrender.com/source.html)
