# CS2 原始 Demo 回放与 HLAE 版本

核对日期为 2026 年 12 月 26 日。以 Windows 本地回放、跳转 Tick、锁定玩家、录制音画为目标。首轮验证用六套代表客户端覆盖正式版的主要时期。这个数量是验证起点。公开资料没有逐地图、逐版本和逐录像来源的实测矩阵，尤其是军械库之前及 2026 年 7 月之后，仍需用实际 Demo 确认能否合并区间。

## 正式版的代表客户端

| 原始 Demo 的范围 | 优先验证的 CS2 | 配套 HLAE | CS:DM 插件 | 分段依据 |
|---|---|---|---|---|
| 正式发布 `1.39.4.8` 至军械库之前 `1.40.3.0` | **1.40.3.0** | **2.171.1**，同期候选 | `14030` | CS:DM 在军械库更新处拆分插件。该范围内的原始 Demo 能否都在 `1.40.3.0` 播放尚待确认。[CS:DM 插件定义](https://github.com/akiver/cs-demo-manager/blob/main/src/common/types/cs2-plugin-version.ts) · [HLAE 官方日志](https://github.com/advancedfx/advancedfx/blob/main/resources/changelog.xml) |
| 军械库 `1.40.3.1` 至第一次 AnimGraph2 前 `1.40.8.8` | **1.40.8.8** | **2.185.4** | `14088` | `1.40.8.9` 在 2025 年 7 月 28 日改了持枪模型和视角实体。HLAE 和 CS:DM 都明确给出回退组合。[HLAE 兼容表](https://github.com/advancedfx/advancedfx/wiki/Old-HLAE-versions-for-specific-CS2-versions) · [CS:DM 的下载示例](https://cs-demo-manager.com/docs/guides/playback#downloading-old-cs2-versions) · [Cologne Demo 回放案例](https://gaming.stackexchange.com/questions/413027/how-do-i-watch-a-cs2-demo-from-a-previous-game-version/413028) |
| 第一次 AnimGraph2 `1.40.8.9` 至武器资源路径改动前 `1.41.2.9` | **1.41.2.9** | **2.188.0** | `14152` | `1.41.3.0` 改了武器模型路径，部分早期 Demo 在新版会出现刀具动画异常。这个区间横跨数个插件版本，代表客户端使用自己的插件 `14152`。[HLAE 兼容表](https://github.com/advancedfx/advancedfx/wiki/Old-HLAE-versions-for-specific-CS2-versions) · [Demo Upgrade 的格式分析](https://github.com/chetdeJong/cs2-demo-upgrade#conversion-stages) |
| 武器路径调整 `1.41.3.0` 至第二次 AnimGraph2 前 | **1.41.4.1** | **2.189.7** | `14152` | `1.41.5.5` 改了第三人称骨骼、动画和粒子事件。Steam 历史分支的描述写 4 月 19 日，实际构建 ID 为 `22627914`。以协议边界和构建为准。[HLAE 兼容表](https://github.com/advancedfx/advancedfx/wiki/Old-HLAE-versions-for-specific-CS2-versions) · [SteamDB 分支](https://steamdb.info/app/730/depots/#branches) · [Demo 格式变更](https://github.com/chetdeJong/cs2-demo-upgrade#conversion-stages) |
| 第二次 AnimGraph2 `1.41.5.5` 至 2026 年 7 月 Source 2 引擎同步前 `1.41.6.7` | **1.41.6.7** | **2.190.2**，待试录 | `14168` | 有更新后旧 Demo 无法解析、回退可播放的报告。HLAE `2.191.0` 明确从 `1.41.6.8` 调整钩子，上一版 `2.190.2` 是试录候选。[回放故障报告](https://steamcommunity.com/app/730/discussions/0/562536063730457005/) · [HLAE 2.191.0](https://github.com/advancedfx/advancedfx/releases/tag/v2.191.0) · [CS:DM 的引擎更新故障](https://github.com/akiver/cs-demo-manager/issues/1430) |
| 2026 年 7 月引擎同步之后 | **1.42.0.2**，先验证能否覆盖此段 | **2.194.0** | `latest` | 当前 Steam 正式构建 `27459479`。同版适合作为当前录像基线。旧地图和跨时期动画仍需验证；出现回放或录制问题时使用下表的具体构建。[当前客户端版本](https://cs2.gs/about/) · [HLAE 2.194.0](https://github.com/advancedfx/advancedfx/releases/tag/v2.194.0) |

## 特殊构建和后期回退

| 情况 | CS2 | HLAE | CS:DM 插件 |
|---|---|---|---|
| 2023 Limited Test，尤其是 128 Tick POV | 按 Demo 同期构建，2023 年 9 月样本可从 `1.39.3.6` 查起 | `2.148.x` 同期候选；当时的版本缺少当前录制链所需的 Source 2 屏幕录制命令 | `14030` 是当前 CS:DM 的早期快照，仍需验证单个构建。[Limited Test 版本历史](https://liquipedia.net/counterstrike/Counter-Strike_2_Limited_Test) · [早期 HLAE 发布时间对照](https://github-wiki-see.page/m/papesgit/advancedfx/wiki/HLAE-CS2-version-mapping) · [首个 Source 2 屏幕录制功能](https://newreleases.io/project/github/advancedfx/advancedfx/release/v2.155.0) |
| 2024 年 2 月 Overpass 原始 Demo 的同版回退 | `1.39.9.2` | `2.155.1` 是具备录制命令的近同期候选，尚未验证完整录制。同期 `2.154.3` 早于该功能 | `14030`。CS:DM 的自动摄像机所用命令在这份同版构建之后才加入；Reco 的录制命令使用玩家观战位置，需要逐镜头确认。[HLAE 2.155.1](https://newreleases.io/project/github/advancedfx/advancedfx/release/v2.155.1) · [CS:DM 3.3.0](https://cs-demo-manager.com/changelog#v330) |
| 2026 年 7 月引擎同步，Demo 明确为 `1.41.6.8` | `1.41.6.8` | `2.191.0` | `14168`，依据插件版本定义。[HLAE 2.191.0](https://github.com/advancedfx/advancedfx/releases/tag/v2.191.0) · [CS:DM 插件定义](https://github.com/akiver/cs-demo-manager/blob/main/src/common/types/cs2-plugin-version.ts) |
| 2026 年 7 月后至 9 月旧客户端回退 | `1.41.8.1` | `2.192.2` 为正式版候选，`2.192.3` 开始针对 `1.41.8.2` 调整钩子 | `14196`。[SteamDB 分支](https://steamdb.info/app/730/depots/#branches) · [HLAE 2.192.2](https://github.com/advancedfx/advancedfx/releases/tag/v2.192.2) · [HLAE 2.192.3](https://github.com/advancedfx/advancedfx/releases/tag/v2.192.3) |
| `1.42.0.0` 或 `1.42.0.1` 同版回退 | `1.42.0.0` 或 `1.42.0.1` | 分别为 `2.193.1` 或 `2.193.2` | `latest` 是当前 CS:DM 的选择，仍需实测。HLAE 的逐版适配证明钩子有变化，暂未找到要求这两套都作为常驻客户端的回放证据。[HLAE 2.193.1](https://github.com/advancedfx/advancedfx/releases/tag/v2.193.1) · [HLAE 2.193.2](https://github.com/advancedfx/advancedfx/releases/tag/v2.193.2) |

## 已核对的 Steam 清单

| 客户端 | Steam 构建或版本记录 | 主文件 `2347770` | Windows 文件 `2347771` |
|---|---|---:|---:|
| `1.39.9.2` | [13439412，2024-02-13 03:23 UTC](https://steamdb.info/patchnotes/13439412/) | [6535426252465670104](https://steamdb.info/depot/2347770/history/?changeid=M:6535426252465670104) | [1582393735542174870](https://steamdb.info/depot/2347771/history/?changeid=M:1582393735542174870) |
| `1.40.3.0` | [2024-09-09，客户端版本 2000398](https://liquipedia.net/counterstrike/2024-09-09_Patch) | [570353454210110284](https://steamdb.info/depot/2347770/history/?changeid=M:570353454210110284) | [734640093393352243](https://steamdb.info/depot/2347771/history/?changeid=M:734640093393352243) |
| `1.40.8.8` | [19251152](https://steamdb.info/patchnotes/19251152/) | `5023020258185551340` | `366892905078765270` |
| `1.41.2.9` | [21529689](https://steamdb.info/patchnotes/21529689/) | `1429790428215228490` | `9206383538391201740` |
| `1.41.4.1` | [22627914](https://steamdb.info/patchnotes/22627914/) | `7643209663222864337` | `5302572154886330081` |

Steam 已保留的分支可以直接安装。没有分支的版本使用工作台的“通过 Steam 下载历史版”。如果 `1.40.3.0` 已安装，Reco 会先把它列为这份 `1.39.9.2` Demo 的试录候选。关闭“自动匹配 CS2 版本”后，可在同一卡片使用预填的 `1.39.9.2` 清单。GitHub 的这两个 2024 年 HLAE ZIP 没有可供自动安装器校验的发行摘要。工作台会显示官方发行链接和本机手动安装目录。

## 匹配和验收

- 用 Demo 的 `patch_version` 选择同版客户端或同一回放时期的代表版本。用实际启动的客户端版本查询 HLAE 和 CS:DM 插件。当前实现优先使用已装同版，跨版候选会标为需试播。协议号、Demo 日期、Steam Build ID 和 HLAE 版本号各自记录。
- 对每个待合并区间，先录一段区间起点和终点的录像，再用涉及旧地图、刀具、狙击镜及不同来源的 Demo 检查画面、两次跳转、视角、声音和同步。只有同一套客户端通过两端录像和采集检查后，才有依据缩减常驻版本。
- 精确复现 TrueView 的场景优先使用同版。Valve 说明跨版回放时默认关闭 TrueView。需要重新编码旧 Demo 时，独立的 Demo Upgrade 能处理 `1.39.4.8` 至 `1.41.4.1` 并输出 `1.41.5.5` 格式，其作者列有地图和动画的重建限制。[Valve TrueView 说明](https://store.steampowered.com/news/posts/?appids=730&enddate=1762988292) · [Demo Upgrade 范围与限制](https://github.com/chetdeJong/cs2-demo-upgrade)
