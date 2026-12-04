<p align="center"><img src="docs/preview.svg" alt="Gemini Aurora 预览" width="640"></p>

# Gemini Aurora

深色专属的 Gemini Neural Expressive 风格皮肤插件，为 DeepSeek Harness Web GUI 提供渐变星标、极光首页、胶囊输入卡、活动卡和本地壁纸库。

[简体中文](README.md) · [English](README.en.md)

[![check](https://github.com/gzg66/dsh-gemini-skin/actions/workflows/check.yml/badge.svg)](https://github.com/gzg66/dsh-gemini-skin/actions/workflows/check.yml)
[![license: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

## 功能

- **Gemini 风格外观**：渐变四角星标、首页极光、胶囊输入卡、色调活动卡、Google 系字体回退。
- **玻璃材质**：关闭 / 通透 / 磨砂 / 液态；默认磨砂，视频壁纸下侧栏、顶栏、右栏、提交页自动降级为通透底，输入卡/菜单/弹层保留磨砂，也可以强制全模糊。
- **深色专属**：所有规则都限定在 `body[data-ds-dark-theme]`；切到浅色模式完全是原生 DSH。
- **本地壁纸库**：图片（JPG/PNG/WebP/GIF/AVIF）和 MP4/WebM；历史壁纸、透明度、删除、去重；文件只存在插件目录的 `wallpapers/` 下。
- **视频自动轻量化**：导入 4K/AV1 视频时，宿主用可选的 ffmpeg 生成 1080p H.264 轻量副本和封面，优先播放轻量副本。
- **设置面板**：**设置 → Gemini 皮肤**，含动效强度、首页极光强度、壁纸透明度、当前壁纸和历史壁纸。
- **性能优先**：工作态静态渐变环、无逐帧渐变/阴影重绘、装饰动画失焦暂停、历史缩略图只加载封面图。

## 兼容性

- 面向 **DeepSeek Harness Web GUI**，要求 DSH `>=0.2.2-rc.5 <0.3.0`（测试于 `0.2.2-rc.5`）。
- 只支持深色模式；浅色模式保持原生界面。
- 客户端 bundle + 一个同源 loopback 壁纸服务；无遥测，不请求第三方接口。
- 不注册单占用 slot，不会和别的皮肤抢品牌位；安装/停用不需要改 DSH 源码。

## 安装

### 从 GitHub 或本地目录（当前方式）

```sh
git clone https://github.com/gzg66/dsh-gemini-skin.git
```

在 DSH Web GUI 打开 **插件 → 添加插件**（Plugins → Add plugin），选择克隆下来的 `dsh-gemini-skin` 目录，启用 **Gemini Aurora skin**，然后刷新一次页面。

如果这是新插入的插件行，可能还需要重启 DSH 一次；之后刷新页面就会加载客户端 bundle。

### 插件市场

> **为什么现在在 DSH 插件市场搜不到？** DSH 市场读取 npm 包和索引源（`dshopen.org`、官方 catalog），GitHub 仓库本身不会被自动收录。本包没有 npm 发布，已按 Open Plugin Market 的固定 Git 提交方式准备收录；审核通过前市场搜索里仍然没有它。

## 使用

1. 打开 **设置 → Gemini 皮肤**。
2. **动效**：`完整` / `轻柔` / `关闭`；关闭时装饰动画和视频壁纸都停止。
3. **玻璃质感**：`关闭` / `通透` / `磨砂` / `液态`；默认磨砂，视频壁纸下大面板自动降级，可切换“视频也模糊”。
4. **首页极光**：调整空态页顶部蓝紫粉光晕的浓度。
5. **当前壁纸**：选择图片或 MP4；调整透明度；移除壁纸。
6. **历史壁纸**：点击封面重新应用；删除会同时删掉磁盘文件。
7. 窗口失焦或页面隐藏时，装饰动画和视频自动暂停；回到窗口后恢复。

壁纸文件在插件目录 `wallpapers/` 下，元数据在 `wallpapers/index.json`；设置值只保存在当前浏览器的 `localStorage`。这个目录不会进 Git 仓库。

## 性能说明

皮肤是覆盖在长期页面上的样式层，因此关注的是“有没有增加逐帧工作”：

| 场景 | CPU（headless Edge，软件解码，i5-10400，10 秒） |
| --- | --- |
| 3378×1900 AV1 60fps | ≈ 6.6 核 |
| 3840×2160 H.264 60fps | ≈ 4.0 核 |
| 1920×1080 H.264 30fps | ≈ 0.6 核 |

因此：

- 工作态使用静态渐变环，不再每帧重绘 820px 输入卡和 48px 阴影。
- 首页标题是静态渐变；流式文字保留渐变但不再逐帧 shimmer。
- 剩余循环只使用 transform/opacity，并在窗口失焦/隐藏时暂停。
- 设置页的历史缩略图使用封面图，不会为 148px 的卡片启动 4K 解码器。
- 视频壁纸使用 1080p H.264 轻量副本时，CPU 从“数核”降到“不到一核”。
- 玻璃材质默认“磨砂 + 视频壁纸大面板自动降级”；大面积 backdrop blur 只在静态背景或手动强制时开启，避免每帧重新采样视频。

### 视频优化需要 ffmpeg

自动生成 1080p 副本需要本机有 **ffmpeg**（GPL，不随插件分发）。查找顺序：

1. 环境变量 `GEMINI_SKIN_FFMPEG`
2. `~/.local/share/dsh-gemini-skin/ffmpeg`
3. 插件目录 `vendor/ffmpeg`
4. `PATH` 里的 `ffmpeg`

没有 ffmpeg 时原片照常播放；超过 20 秒的视频不会自动转码。也可以手动生成：

```sh
ffmpeg -i original.mp4 -vf "scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,fps=30" \
  -c:v libx264 -profile:v high -crf 22 -pix_fmt yuv420p \
  -movflags +faststart -an 1080p.mp4
```

然后修改 `wallpapers/index.json` 里的 `file`、`originalFile`、`poster` 和 `optimized`。

## 开发

```sh
npm run build   # 把 src/ 内联进 lib/client.js
npm run check   # 语法检查 host 与 client
```

`lib/client.js` 是提交进仓库的构建产物，安装时不需要构建。GitHub Actions 会重新构建并检查提交的 bundle 是否最新。

## 目录结构

```text
index.js                 host 半：/gemini-skin/wallpapers 本地服务
lib/client.js            构建后的客户端 bundle
src/client.template.js   客户端源码（样式注入、设置页、壁纸）
src/styles/              样式源文件
cordis.patch.yml         插件 bundle patch
locale/                  zh / en 元数据（市场标题、描述、详情图）
docs/                    preview.svg 与插件详情页图片
wallpapers/              运行时壁纸目录（git-ignored）
```

## 已知限制

- DSH 的 CSS Modules 类名会随版本变化；选择器匹配可读部分，某个控件匹配不上时会回退到原生样式，不会把页面弄坏。
- 星标是通过遮罩伪元素替换原生鱼形 mark 的视觉效果，原生 SVG 仍在无障碍树里。
- 还没有浅色配色。
- 超过 20 秒、或本机没有 ffmpeg 的视频会按原分辨率播放；可以按上面的命令手动优化。
- 长会话的聊天树本身是 DSH 的开销；这个插件不额外增加 DOM 或逐帧工作。
- 强制在视频壁纸上使用大面积磨砂（“视频也模糊”）会明显增加 GPU 开销；默认自动降级。

## 卸载

在 **插件** 里禁用或移除 **Gemini Aurora skin**，刷新页面即可恢复原生外观；`wallpapers/` 里的本地文件可以手动删除。

## 许可证

代码 MIT；内置的 Roboto（拉丁字符，Apache-2.0）许可证见 `src/fonts/LICENSE-Roboto.txt`。本项目与 Google 无隶属关系，不包含 Google/Gemini 标志、wordmark 或 Google Sans 专有字体。
