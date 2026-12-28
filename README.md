<div align="center">

<img src="https://img.odette.moe/image/furinafans.com/wallpaper/desktop/desktop1.jpg" alt="Furinafans Banner" width="100%" />

<img src="./src/assets/images/avatar.png" alt="HuXiaotao" width="96" />

# 🌊 Furinafans

**胡小桃（HuXiaotao）的个人博客源码仓库**

[![Website](https://img.shields.io/badge/Website-furinafans.com-5b6cff?style=flat-square)](https://furinafans.com)
[![GitHub](https://img.shields.io/badge/GitHub-March7th--OvO-181717?style=flat-square&logo=github)](https://github.com/March7th-OvO)
[![Astro](https://img.shields.io/badge/Astro-Firefly-ff5d01?style=flat-square&logo=astro&logoColor=white)](https://github.com/CuteLeaf/Firefly)
[![License](https://img.shields.io/badge/License-MIT-green?style=flat-square)](./LICENSE)

*Across the Great Wall, And into the World.*

</div>

---

## 👋 关于我

你好，我是 **胡小桃（HuXiaotao）**，GitHub 上的 [@March7th-OvO](https://github.com/March7th-OvO)。

- 💻 常用技术栈：**Java · Python**，也会折腾前端与博客工程
- 🌊 芙宁娜粉丝，这个站点的名字和很多小彩蛋都由此而来
- 📝 在这里记录技术笔记、折腾日志和日常碎碎念
- 📮 联系方式：[2731607931@qq.com](mailto:2731607931@qq.com)

欢迎访问我的博客：**[furinafans.com](https://furinafans.com)**

## 🏠 关于本站

本站基于 [Astro](https://astro.build) 构建，使用 [Firefly](https://github.com/CuteLeaf/Firefly) 主题（Firefly 又基于 [Fuwari](https://github.com/saicaca/fuwari) 二次开发），在 Fork 的基础上做了大量个人定制，并会定期同步上游更新。

### ✨ 本地定制功能

| 功能 | 说明 |
| :-- | :-- |
| 🤖 FurinaBot | 芙宁娜 Live2D 看板娘 + AI 助手，可结合当前页面和公开文章回答问题，见 [services/furinabot](./services/furinabot/README.md) |
| 🔊 角色语音 | 多角色语音播放器，支持独立开关，音频走外部直链（也支持 R2 部署），见 [VOICE-R2.md](./docs/VOICE-R2.md) |
| 🌌 WebGL 动态壁纸 | 云海列车等 WebGL 场景壁纸，失败时自动回退图片，见 [WEBGL-WALLPAPER.md](./docs/WEBGL-WALLPAPER.md) |
| 🗂️ 三维文章归档 | 基于 Three.js 的单行三维时间线归档页，见 [ARCHIVE-TIMELINE.md](./docs/ARCHIVE-TIMELINE.md) |
| 🧰 芙芙の工具箱 | 站内小工具合集页面 `/toolbox/` |
| 🔗 友链离站确认 | 访问友链前弹出离站确认 |
| 🌓 暗色模式扩散动画 | 切换亮/暗主题时的圆形扩散过渡 |
| 📑 Code Groups | 多标签代码块分组，见 [code-groups.md](./docs/code-groups.md) |

### 📸 功能预览

<table width="100%">
  <tr>
    <td colspan="2" align="center"><img src="./docs/screenshots/webgl-cloud-train-desktop.png" alt="WebGL 云海列车壁纸" /><br />WebGL 云海列车壁纸</td>
  </tr>
  <tr>
    <td width="50%" align="center"><img src="./docs/screenshots/archive-desktop.png" alt="三维文章归档" /><br />三维文章归档</td>
    <td width="50%" align="center"><img src="./docs/screenshots/voice-player-desktop.png" alt="角色语音播放器" /><br />角色语音播放器</td>
  </tr>
  <tr>
    <td width="50%" align="center"><img src="./docs/screenshots/archive-transparent-dark.png" alt="归档页暗色透明模式" /><br />归档页 · 暗色透明模式</td>
    <td width="50%" align="center"><img src="./docs/screenshots/archive-transparent-light.png" alt="归档页亮色透明模式" /><br />归档页 · 亮色透明模式</td>
  </tr>
</table>

### 🖼️ 站点壁纸

壁纸托管在自有图床 `img.odette.moe`，桌面端与移动端分别轮播，配置见 [backgroundWallpaper.ts](./src/config/backgroundWallpaper.ts)。

<table width="100%">
  <tr>
    <td width="37%" align="center"><img src="https://img.odette.moe/image/furinafans.com/wallpaper/desktop/desktop3.jpg" alt="desktop3" /></td>
    <td width="37%" align="center"><img src="https://img.odette.moe/image/furinafans.com/wallpaper/desktop/desktop4.jpg" alt="desktop4" /></td>
    <td width="26%" rowspan="2" align="center"><img src="https://img.odette.moe/image/furinafans.com/wallpaper/mobile/mobile2.jpg" alt="mobile2" /><br />移动端</td>
  </tr>
  <tr>
    <td colspan="2" align="center">桌面端</td>
  </tr>
</table>

### ☁️ 外部资源与对象存储

| 资源 | 地址 | 用途 | 配置位置 |
| :-- | :-- | :-- | :-- |
| 🖼️ 壁纸图床 | `img.odette.moe/image/furinafans.com/wallpaper/` | 桌面 / 移动端轮播壁纸 | [backgroundWallpaper.ts](./src/config/backgroundWallpaper.ts) |
| 🔊 语音存储 | `audio.fft.tf/voice/` | 角色语音 mp3 直链（可切换为 R2 + manifest） | [voiceConfig.ts](./src/config/voiceConfig.ts)、[VOICE-R2.md](./docs/VOICE-R2.md) |
| 🐱 Live2D 模型 | `model.hacxy.cn` | 通用 Live2D 看板娘模型 | [pioConfig.ts](./src/config/pioConfig.ts) |
| 🎵 音乐接口 | `api.i-meto.com` 等 Meting API | 侧边栏音乐播放器 | [musicConfig.ts](./src/config/musicConfig.ts) |
| 💬 评论脚本 | `cdn.jsdelivr.net` | Twikoo 评论前端 | [commentConfig.ts](./src/config/commentConfig.ts) |
| 📮 关联站点 | `docs.furinafans.com`、`mail.furinafans.com` | FFLink 友链文档、FufuMail | [friends.mdx](./src/content/spec/friends.mdx)、[toolbox.astro](./src/pages/toolbox.astro) |

> FurinaBot 的芙宁娜 Live2D 模型放在本地 [`public/furinabot/live2d/Furina/`](./public/furinabot/live2d/Furina/)，不依赖外部存储。

## 🚀 本地运行

环境要求：Node.js ≥ 22、pnpm（项目强制使用 pnpm）。

```bash
git clone https://github.com/March7th-OvO/Firefly.git Furinafans
cd Furinafans
pnpm install
pnpm dev        # http://localhost:4321
```

常用命令：

| 命令 | 作用 |
| :-- | :-- |
| `pnpm dev` | 启动本地开发服务器 |
| `pnpm check` / `pnpm type-check` | Astro 诊断 / TypeScript 类型检查 |
| `pnpm lint` / `pnpm format` | Biome 检查 / 格式化 |
| `pnpm build` | 生成 LQIP、构建站点、FurinaBot 索引、字体子集与 Pagefind 搜索 |
| `pnpm preview` | 预览构建产物 |
| `pnpm new-post <name>` | 新建文章 |
| `pnpm new-d <content>` | 新建一条动态 |
| `pnpm new-friend` | 添加友链 |

站点配置集中在 [`src/config`](./src/config)，文章内容位于 [`src/content`](./src/content)。

## 🔄 与上游同步

- `origin`：本仓库 [March7th-OvO/Firefly](https://github.com/March7th-OvO/Firefly)
- `upstream`：主题上游 [CuteLeaf/Firefly](https://github.com/CuteLeaf/Firefly)

同步原则为“上游结构、本地配置”，详见 [AGENTS.md](./AGENTS.md)。主题本身的使用说明请参考 [Firefly 官方文档](https://docs-firefly.cuteleaf.cn/)。

## 🙏 致谢

- [CuteLeaf/Firefly](https://github.com/CuteLeaf/Firefly) —— 本站使用的主题
- [saicaca/fuwari](https://github.com/saicaca/fuwari) —— Firefly 的原始模板
- [Astro](https://astro.build)、[Tailwind CSS](https://tailwindcss.com)、[Svelte](https://svelte.dev)、[Iconify](https://iconify.design)、[Pagefind](https://pagefind.app)
- 芙宁娜等角色相关素材版权归 [米哈游](https://www.mihoyo.com/) 所有

## 📝 许可协议

代码遵循 [MIT License](./LICENSE)，并保留上游版权声明：

- Copyright (c) 2024 [saicaca](https://github.com/saicaca) - [fuwari](https://github.com/saicaca/fuwari)
- Copyright (c) 2025 [CuteLeaf](https://github.com/CuteLeaf) - [Firefly](https://github.com/CuteLeaf/Firefly)

博客文章等原创内容版权归作者本人所有，转载请注明出处。
