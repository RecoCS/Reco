# Reco 接入 CS Demo Manager 的版本切换方案

**结论**：Reco 可以保留独立的 Web 界面。要在 CS Demo Manager（CS:DM）中点击 Watch 后自动识别当前 Demo 并启动匹配的 CS2 和 HLAE，需要给 CS:DM 增加一个小型集成，再由本机组件执行启动。原版 `csdm watch` 接受 Demo 路径，并使用应用的回放设置。它没有读取当前页面选择或对单次播放覆盖版本的公开接口。[CS:DM CLI 文档](https://cs-demo-manager.com/docs/cli#watch-a-demo)

本文基于 CS:DM `v3.21.1`，提交 `950459e333b8563094f2e1f4d7e41948396792e3`。源码副本位于项目的 `upstream/cs-demo-manager`。下文源码链接固定到该提交。[上游源码](https://github.com/akiver/cs-demo-manager/tree/950459e333b8563094f2e1f4d7e41948396792e3)

## 首版版本配对

已读取本地 `Sample` 目录中五个 `.dem` 的文件头，`patch_version` 都与文件名中的版本吻合。CS:DM 插件列是依据上游内置插件和兼容区间选出的候选，仍需实播和录制验证。[CS:DM 插件版本定义](https://github.com/akiver/cs-demo-manager/blob/950459e333b8563094f2e1f4d7e41948396792e3/src/common/types/cs2-plugin-version.ts)

| Demo `patch_version` | CS2 | Steam Build ID | HLAE | CS:DM 插件候选 |
|---:|---|---:|---|---|
| `14088` | `1.40.8.8` | `19251152` | `2.185.4` | `14088` |
| `14129` | `1.41.2.9` | `21529689` | `2.188.0` | `14152` |
| `14141` | `1.41.4.1` | `22627914` | `2.189.7` | `14152` |
| `14167` | `1.41.6.7` | `24074625` | `2.190.2` | `14168` |
| `14202` | `1.42.0.2`（`public`） | `27459479` | `2.194.0` | `latest` |

截至 **2026-12-25**，查到的最新组合是 **CS2 `1.42.0.2` + HLAE `2.194.0`**。表中的 CS:DM 插件编号表示插件快照，按游戏构建匹配。以 `14167` 为例，对应的插件候选是 `14168`。[Steam 构建记录](https://steamdb.info/app/730/depots/) · [当前 CS2 版本](https://cs2.gs/about/) · [HLAE 最新发布](https://github.com/advancedfx/advancedfx/releases/tag/v2.194.0) · [HLAE 现行兼容表](https://github.com/advancedfx/advancedfx/wiki/Old-HLAE-versions-for-specific-CS2-versions) · [HLAE 历史兼容表](https://github.com/advancedfx/advancedfx/wiki/Old-HLAE-versions-for-specific-CS2-versions/610ee6a2d0b3c6cebb2feda22aadf4c458ba382a)

## 从哪里读取 Demo 和版本

| 所需信息 | CS:DM 接入点 |
|---|---|
| 当前 Demo | Demo 详情页从 `useCurrentDemo()` 取 `filePath`。比赛详情页从 `useCurrentMatch()` 取 `demoFilePath`。Demo 列表的 Watch 使用最后选中的一条。三个入口把路径传给通用 Watch 按钮。[Demo 详情页](https://github.com/akiver/cs-demo-manager/blob/950459e333b8563094f2e1f4d7e41948396792e3/src/ui/demo/watch-demo-button.tsx#L5) · [比赛详情页](https://github.com/akiver/cs-demo-manager/blob/950459e333b8563094f2e1f4d7e41948396792e3/src/ui/match/overview/action-bar/watch-match-button.tsx#L5) · [Demo 列表](https://github.com/akiver/cs-demo-manager/blob/950459e333b8563094f2e1f4d7e41948396792e3/src/ui/demos/action-bar/watch-demo-button.tsx#L7) |
| Demo 录制版本 | 后台 `getDemoHeader()` 读取文件头，将 `patch_version` 暴露为 `networkProtocol`，同时提供地图名。未入库的 Demo 也能读取这些字段。[Demo 文件头读取](https://github.com/akiver/cs-demo-manager/blob/950459e333b8563094f2e1f4d7e41948396792e3/src/node/demo/get-demo-header.ts#L135) |
| CS:DM 当前配置 | Windows 配置文件为 `%USERPROFILE%\.csdm\settings.json`。读取 `playback.customCs2LocationEnabled`、`playback.cs2ExecutablePath`、`playback.cs2PluginVersion`、`playback.useHlae`，以及 `video.hlae` 中的自定义路径设置。解析实际游戏目录和 HLAE 可执行文件后，再显示本机版本。[设置定义](https://github.com/akiver/cs-demo-manager/blob/950459e333b8563094f2e1f4d7e41948396792e3/src/node/settings/settings.ts#L71) · [HLAE 路径解析](https://github.com/akiver/cs-demo-manager/blob/950459e333b8563094f2e1f4d7e41948396792e3/src/node/video/hlae/hlae-location.ts#L11) · [HLAE 版本读取](https://github.com/akiver/cs-demo-manager/blob/950459e333b8563094f2e1f4d7e41948396792e3/src/node/video/hlae/get-installed-hlae-version.ts#L6) |
| 本次启动配置 | 在 Watch 请求中传入选定的配对，由后台解析成 CS2 路径、HLAE 路径、是否使用 HLAE，以及 CS:DM 插件版本。当前启动链路在多处读取全局设置，需要把本次配置传到实际启动和插件加载处。[Watch 后台入口](https://github.com/akiver/cs-demo-manager/blob/950459e333b8563094f2e1f4d7e41948396792e3/src/server/handlers/renderer-process/counter-strike/watch-demo-handler.ts#L4) · [HLAE 启动实现](https://github.com/akiver/cs-demo-manager/blob/950459e333b8563094f2e1f4d7e41948396792e3/src/node/counter-strike/launcher/start-counter-strike-with-hlae.ts#L138) |

## Web 与本机启动流程

1. 用户从 CS:DM 发起 Watch。集成从该请求取得 Demo 路径，并在本机读取 Demo 文件头和当前设置。
2. Reco 按 `patch_version` 匹配预设，展示录制版本、CS:DM 当前配置和本次计划使用的配对。Web 端用本机生成的短时会话 ID 关联请求，Demo 路径保存在本机。版本未知、安装缺失或用户需要更换配对时，可以手动选择。
3. 本机后台确认对应的 CS2、HLAE 和插件可用，把配对作为单次启动配置交给 CS:DM 的现有回放流程。这样并发查看或录制队列可以各自使用自己的版本。
4. 只有运行中的游戏与目标配对一致时，才复用现有游戏进程。配对变化时跳过原流程中通过 WebSocket 把 Demo 交给当前游戏的分支，进入对应的重新启动流程。[现有进程复用逻辑](https://github.com/akiver/cs-demo-manager/blob/950459e333b8563094f2e1f4d7e41948396792e3/src/node/counter-strike/launcher/start-counter-strike.ts#L364)

## 首版验证范围

- 用五个样本确认从详情页、比赛页和列表发起 Watch 时传递的是对应的 Demo。
- 逐套验证实际启动的 CS2、HLAE 和 CS:DM 插件，再验证能播放、跳转和录制短片。
- 先启动一套版本，再打开另一套的 Demo，确认后台实际重启到目标配对。
- 验证缺少安装、识别不到版本和手动覆盖三条路径。普通 Watch 通过后，再将同一套启动配置接入集锦和视频队列。[视频生成启动逻辑](https://github.com/akiver/cs-demo-manager/blob/950459e333b8563094f2e1f4d7e41948396792e3/src/node/video/generation/generate-video.ts#L243)
