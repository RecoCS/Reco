# 第三方组件

## 随源码分发

- [LaihoE/demoparser](https://github.com/LaihoE/demoparser) 的 demoparser2 浏览器组件取自上游 src/wasm/www/pkg。随包保留上游的 [MIT 许可文本](studio/LICENSE)。此文件针对解析器组件。
- 录制编码和准星参数参考 [Purp1e 的 CS2 Config Presets](https://github.com/Purple-CSGO/CS2-Config-Presets)。
- studio/demoparser2_bg.wasm 与本地上游副本相同，SHA-256 为 43c57d499e0acf126bc318b6b552082bf3dfe476b1208efadd922ef2326e8c4f。
- studio/demoparser2.js 的全局对象获取逻辑改用返回 globalThis 的函数，以兼容扩展的内容安全策略。更新组件时需要一起更新 JS 与 WASM，检查该差异并用真实样本重新测试。

## 运行时外部依赖

- 击杀条由 **Purp1e / Purple-CSGO** 的 [HLAE 中文站击杀信息生成器](https://hlae.site/hud/deathmsg) 渲染。工具的 [公开源码与渲染实现](https://github.com/Purple-CSGO/hlae-next-site/blob/master/app/hud/deathmsg/page.tsx) 由 Purp1e 维护。Reco 在独立的本地浏览器会话中使用原网页绘制击杀条。字体、图标和网页代码由原站加载，Reco 不随包分发。

- [CS Demo Manager](https://github.com/akiver/cs-demo-manager) 提供分析器、CLI 与回放插件。
- 通过 [PostgreSQL 的 libpq](https://www.postgresql.org/docs/current/libpq.html) 连接 CS Demo Manager 数据库。
- [HLAE](https://github.com/advancedfx/advancedfx) 提供游戏回放采集能力。
- [WangChuDi 的 POV 分支](https://github.com/WangChuDi/advancedfx/blob/9d808505d42a7c1383c8a071fe14283b6bc81c57/README.zh-CN.md) 提供增强视角。可选安装脚本从[作者的发行页](https://github.com/WangChuDi/advancedfx/releases/tag/prerelease-120-9d808505d42a7c1383c8a071fe14283b6bc81c57)下载组合 DLL 和许可证，对应源码见该发行页的 source.zip。组合 DLL 使用 AGPL-3.0-only，Reco 安装包不包含该 DLL。
- [FFmpeg](https://ffmpeg.org/) 用于编码、裁切与变速。
- [S2DVR-DemoTools](https://github.com/jhohen217/S2DVR-DemoTools/releases/tag/v1.11.0) 用于转换与校验旧 Demo。
- [DepotDownloader](https://github.com/SteamRE/DepotDownloader/releases/tag/DepotDownloader_3.4.0) 用于按已收录的清单下载历史版本。
- 离线版 CS2 可由用户提供，或通过独立 SteamCMD 下载。录制时不会切换 Steam 主客户端的游戏分支。

分享包未附带这些外部应用、游戏文件、Steam DLL 或字体。各自的许可与使用条件由其发布方提供。项目自身尚未指定开源许可证。
