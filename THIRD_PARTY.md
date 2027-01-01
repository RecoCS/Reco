# 第三方组件与许可

Reco 0.15.0 的[项目许可](LICENSE.md)只覆盖贡献者有权许可的自有内容。第三方代码、工具和数据保留各自的授权条件。发布包包含扩展、Reco 本机助手及本仓库的源码与文档。下列外部程序、游戏、地图网格、用户录像和配置文件不随包提供。

## 随扩展分发

| 文件 | 适用条款与来源 |
| --- | --- |
| `studio/demoparser2.js`、`studio/demoparser2_bg.wasm` | [LaihoE/demoparser 的浏览器构建](https://github.com/LaihoE/demoparser/tree/ac0f69e800bb947505e3a0f28d390998dc5d713c/src/wasm/www/pkg)，保留[上游 MIT 原文](studio/licenses/demoparser2-MIT.txt)，包括上游未填的版权占位符。JS 将动态构造函数改为直接返回 globalThis，适配 Chrome 扩展内容安全策略。该适配也按 MIT 提供。 |
| WASM 运行库及依赖 | [随附许可和署名](studio/licenses/wasm-notices.txt)包含 Rust、wasm-bindgen、prost、snap、unicode-ident 等。双许可组件选用其中允许的许可，保留 Apache、BSD 和 Unicode 等附加文本。清单也覆盖部分构建工具，不代表它们均在扩展内运行。 |

### 解析器核查记录

- WASM 的 SHA-256 为 `43c57d499e0acf126bc318b6b552082bf3dfe476b1208efadd922ef2326e8c4f`，Git blob 为 `cecd7296b80b7a27dc96588cc136cfacc24693a0`，与上述提交一致。依赖核对使用[同一提交的 Cargo.lock](https://github.com/LaihoE/demoparser/blob/ac0f69e800bb947505e3a0f28d390998dc5d713c/src/wasm/Cargo.lock)和二进制中的 Rust 版本路径。
- [构建清单](https://github.com/LaihoE/demoparser/blob/ac0f69e800bb947505e3a0f28d390998dc5d713c/src/wasm/Cargo.toml)列有 [wasm-bindgen-file-reader 1.0.0](https://crates.io/crates/wasm-bindgen-file-reader/1.0.0)（GPL-3.0）。[该版入口](https://github.com/LaihoE/demoparser/blob/ac0f69e800bb947505e3a0f28d390998dc5d713c/src/wasm/src/lib.rs)接收字节数组，未引用该库。现有二进制导入表和 JS 胶水代码中未发现 FileReader 相关接口，Reco 在 worker.js 中自行读取文件。此项列为未使用声明。升级时需再次核对实际构建产物。
- 独立分发扩展时请同时保留 [studio/LICENSE.txt](studio/LICENSE.txt) 和整个 [studio/licenses](studio/licenses) 目录。重新构建或替换解析器时应成对更新 JS 和 WASM，复核来源、依赖与声明并重跑样本测试。

## 本机工具与服务

| 项目 | 实际用途与获取方式 |
| --- | --- |
| [CS Demo Manager](https://github.com/akiver/cs-demo-manager) | 录像库和 CLI 集成可关闭。录制通过对应版本的 [CS2 回放插件](https://github.com/akiver/cs-demo-manager/tree/main/cs2-server-plugin)执行回放计划。助手在本机临时挂载已有插件，结束后恢复。 |
| [CS Demo Analyzer](https://github.com/akiver/cs-demo-analyzer) | 通过 csda.exe 独立进程分析录像，可来自 CS:DM 或自选工具目录。 |
| [PostgreSQL / libpq](https://www.postgresql.org/about/licence/) | 动态加载本机已有的 libpq.dll，访问 CS:DM 数据库、标签及关联。 |
| [AdvancedFX / HLAE](https://github.com/advancedfx/advancedfx) | 启动回放、录制、运镜、HUD 与击杀过滤。可从官方发行页更新。 |
| [FFmpeg / ffprobe](https://ffmpeg.org/legal.html) | 独立进程负责编码、探测、裁切和合成。具体构建的 LGPL、GPL 及其他条件由其编译选项决定。x264、x265、ProRes、NVENC、AMF 和 QSV 取决于本机编码器与驱动。 |
| [Steam / Counter-Strike 2](https://store.steampowered.com/app/730/) | 用户提供游戏客户端和可用账户，适用 [Steam 订户协议](https://store.steampowered.com/subscriber_agreement/)。 |
| [Chrome](https://www.google.com/chrome/) 与 [.NET Framework](https://dotnet.microsoft.com/download/dotnet-framework) | 扩展宿主及 Windows 本机助手的运行环境。PowerShell、Node.js 和 C# 编译器用于安装、开发和测试。 |

## 按需下载

- [Awpy Data](https://github.com/pnxenopoulos/awpy-data) 提供转场碰撞与可选导航网格。`bridge/install-geometry.ps1` 按客户端版本下载并校验。上游仓库的代码许可不代表已获得 Valve 或地图作者的资源再分发权。
- [S2DVR-DemoTools](https://github.com/jhohen217/S2DVR-DemoTools/releases/tag/v1.11.0) 用于旧 Demo 转换和校验，可检查更新。
- [SteamCMD](https://developer.valvesoftware.com/wiki/SteamCMD) 安装独立游戏客户端。[DepotDownloader](https://github.com/SteamRE/DepotDownloader/releases/tag/DepotDownloader_3.4.0)（GPL-2.0）按清单下载历史版本，作为独立进程运行。

## 兼容旧配置与开发参考

- [WangChuDi 的增强 POV 分支](https://github.com/WangChuDi/advancedfx/releases/tag/prerelease-120-9d808505d42a7c1383c8a071fe14283b6bc81c57)供旧配置选用。安装脚本另行下载包含 AGPL-3.0-only 功能的组合 DLL 及许可。完整对应源码在同一发行页的 AfxHookSource2-9d808505d42a-source.zip。当前工作台采用 HLAE 原生观战与 Panorama 控制。
- 常规录制使用游戏原生击杀条。仅旧版 studioFeed 网页渲染请求会使用 **Purp1e / Purple-CSGO** 的 [HLAE 中文站击杀信息生成器](https://hlae.site/hud/deathmsg)（[渲染实现](https://github.com/Purp16/hlae-next-site/blob/master/app/hud/deathmsg/page.tsx)）。网页、字体及图标由原站提供。
- [Purp1e 的 CS2 Config Presets](https://github.com/Purple-CSGO/CS2-Config-Presets)（GPL-3.0）是早期准星与编码选项的参考。此版沿用配置编号以读取旧设置，使用 Reco 自己的参数生成逻辑，不附带或自动执行上游 CFG。
- [TakeSense](https://github.com/Co1Swet/takesense) 仅作仿 POV 及击杀显示效果参考。Reco 通过 HLAE 的 [mirv_panorama](https://github.com/advancedfx/advancedfx/wiki/Source2:mirv_panorama) 与 [mirv_deathmsg](https://github.com/advancedfx/advancedfx/wiki/Source2:mirv_deathmsg) 实现。
- [ValveResourceFormat](https://github.com/ValveResourceFormat/ValveResourceFormat/tree/master/ValveResourceFormat/NavMesh)、[AdvancedFX CamPath](https://github.com/advancedfx/advancedfx/blob/main/shared/CamPath.cpp) 和 [cs2-campaths](https://github.com/iolson/cs2-campaths) 仅供查阅文件格式与镜头示例。[GameTracking-CS2](https://github.com/SteamTracking/GameTracking-CS2) 用于核对面板、音频与控制台变量。
- [cs2-demo-upgrade](https://github.com/chetdeJong/cs2-demo-upgrade) 仅出现在兼容性研究资料中。当前转换流程使用 S2DVR。
