# 源码说明

本项目由 Chrome Manifest V3 扩展和 Windows 本机助手组成。扩展是原生 HTML、CSS 和 JavaScript，可直接加载。助手用 C# 编写，编译为 RecoCS.Host.exe。使用方法见 [README](README.md)。

## 录制 CFG 与观战设置

studio/plan.js 的 recordingCfg 只解析可映射到工作台的直接赋值。studio/settings.js 在导入或重新应用时合并参数，另存原始 CFG。启动游戏时先执行原文，播放时由 CapturePresentation 应用当前设置。普通录制和转场共用 Observer，转场穿行时传入空布局以清除轨迹并关闭 X 光。

音乐分项和模式参照 [CS2 音频设置布局](https://github.com/SteamTracking/GameTracking-CS2/blob/master/game/csgo/pak01_dir/panorama/layout/settings/settings_audio.xml)，观战变量和取值范围参照 [CS2 控制台变量表](https://github.com/SteamTracking/GameTracking-CS2/blob/master/DumpSource2/convars.txt)。保存时按变量名记录显式设置的音量增益，界面以百分比显示，未调整的音量不写入覆盖指令。旧版客户端可能不支持全部模式。

## 从一个镜头理解数据流

例如选中同一名玩家第一、第三个击杀镜头，跳过第二个。

1. 导入模块取得录像头、玩家名单、死亡事件和回合边界。SteamID64 全程按字符串传递，避免 JavaScript 数值精度丢失。
2. plan.js 按 Tick 排序并排除热身、自杀和可识别的同队击杀。每位玩家每回合一个镜头。首杀前和末杀后的时长分别换算为 Tick，限制在回合边界内。1vN 来自分析器的残局事件，或从浏览器解析到的回合内存活人数推导。
3. app.js 的 show 构造候选列表，syncClips 从勾选框生成 selected。未选中的原始事件放入本次 Demo 的 WeakSet。调整时长后仍能识别同一事件，同 Tick 的两名受害者也可分别识别。重新导入会清空选择。
4. players.js 的 recordTargets 只统计有片段的玩家。计划 JSON、录制确认框、按玩家导出与实际任务共用 selected。清空后禁止提交。玩家卡片仍显示整场统计，便于重新选择。
5. playerJobs 按 SteamID64 分组，跳过未勾选的镜头。每段配置用 playersOptions 指定击杀者与高亮状态，deathNoticesDuration 以秒为单位。工作台和导出的 CS:DM 配置共用原生过滤设置。
6. Host 按批次检查版本，DirectCapture 生成播放插件的 Tick 指令并启动 HLAE。每段先清空击杀条与过滤器，再按击杀者放行，第一人称显示时长倍率固定为 1。仿 POV 使用 Panorama 调整观战面板。RoundCapture 按源 Tick 率换算帧号并处理切分、变速和合并。新工作台不发送 studioFeed，旧扩展请求仍可使用兼容渲染路径。

## 文件恢复与录制设置

工作台、批量预录制和转场的本机请求都传递画面及无线电设置。CapturePresentation 在播放时执行临时 CFG，先解锁声音指令，再按具体事件移除。投掷及拆装事件名来自 CS2 1.41.6.7 探员声音事件表。播报和结算指令见 [HLAE CS2 教程](https://github.com/advancedfx/advancedfx/wiki/Tutorials-%28CS2%29)，面板名见 [CS2 HUD 布局](https://github.com/SteamTracking/GameTracking-CS2/blob/master/game/csgo/pak01_dir/panorama/layout/hud/hud.xml)。旧请求沿用原来的 HUD 逻辑。

每个发布到目标目录的录制文件独立写入 Recordings。浏览器与助手使用同一套 CS:DM 文件头校验算法，转换副本同时保留原片标识。录像库按本机历史补齐「已录制」标签。读取时先比较路径、大小与时间，重新定位及播放前验证完整 SHA-256。播放请求仅接受已存档的文件 ID 和 Demo 标识。调试数据可能包含视频路径与玩家标识，不要将本机历史打入发布包。

## 文件索引

| 文件 | 职责 |
| --- | --- |
| studio/history.js、bridge/RecordingHistory.cs | 录制时间轴、按回合筛选、系统播放、视频指纹与转场两端关联 |
| bridge/CapturePresentation.cs | 无线电事件、HUD 与转场接管后的布局 |
| studio/manifest.json、background.js | 扩展入口、权限、更新检查、录制端口和配置写入队列 |
| studio/index.html、style.css、radar.svg | 工作台布局、主题、图标 |
| studio/import.js、worker.js | 本机文件选择、拖入缓存、WASM 解析与回退 |
| studio/transition.js、transition.css | 转场页的录像搜索、双 Demo 导入、独立选人、版本检测与交换顺序 |
| studio/transition-events.js、transition-timeline.js | 按玩家和回合整理战斗事件、存活区间，绘制全场和局部时间轴，限制 A/B 可选事件 |
| studio/transition-plan.js、transition-timing.js | 回溯第一枪，按每侧 Tick 率计算四段镜头，校验可录区间，联动秒数与绝对 Tick 并导出计划 |
| bridge/TransitionEvents.cs | 分批发送 CSDA 开火和伤害记录，从 Source 2 录像包补读装备、换弹、出生和断开连接事件 |
| bridge/TransitionJob.cs、TransitionTake.cs | 重新核对 Demo 和事件，编排取样、观战切换、录制及诊断文件 |
| 转场计划 entryMode | 默认 soul。B 取样时额外保存 10 个眼位至 B-track.xml，按同一飞行时钟计算两侧余量内的肩后机位。接管前隐藏枪模，接管后以 mirv_viewmodel 逐 Tick 抬枪，最晚在首枪或参考点前 2 Tick 结束。collision.json 中的 followed 和 RaiseTicks 记录跟拍和抬枪安排。direct 保留原切换。 |
| bridge/TransitionPath.cs、TransitionMesh.cs | 生成从 0 开始的 HLAE 曲线，按实际客户端选择网格，分段检测中心线和六条偏移线，复核相机轨迹 |
| bridge/TransitionNav.cs、TransitionInterior.cs | 计划的 route 为 interior 时，解析 NAV v35、v36 静态区域，按视线连接眼位，A* 寻路。转角使用四次贝塞尔曲线，位置与视线分别用三次 B 样条平滑到肩后跟拍。对两份实际导出路径逐段复核碰撞，遇阻收窄弯道。auto 或省略时保留原空间曲线，sky 使用天空路线 |
| bridge/TransitionPresets.cs | 仅 interior 可选 routePreset，例如 de_inferno/banana。助手验证地图和预设编号，按当前 NAV 匹配途经点，按两端距离选方向，分段寻路后在同一时间轴上平滑。collision.json 记录 preset、via 和各次尝试的 passed。未设置预设时自动寻路。 |
| bridge/TransitionEdit.cs | 从实拍 CAM 时钟和对齐 XML 算出参考帧，移除采集缓冲，分别输出两段带原声的剪辑素材与对齐说明 |
| bridge/TransitionExport.cs、install-geometry.ps1 | FFmpeg 音画合成与帧数检查、按版本安装地图数据 |
| studio/csdm.js、bridge/CsdmLibrary.cs、CsdmDatabase.cs | 检测 CS:DM、列出录像与比赛、读取和导出比赛数据 |
| studio/plan.js | 击杀分组、单人配置、摄像机、时间轴与采集计划 |
| studio/app.js、players.js | 工作台单选玩家、镜头列表与时间轴联动、录制和 JSON 导出 |
| studio/settings.js、runtime.js、hlae.js | 参数校验与保存、游戏匹配和更新状态 |
| bridge/Host.cs、DemoFiles.cs | Native Messaging 入口、任务互斥、Demo 解析 |
| bridge/RecordingSettings.cs | 校验、迁移和备份配置 |
| bridge/Runtime.cs、Session.cs | 协议与插件匹配、旧版录制会话恢复 |
| bridge/Steam.cs | 校验 Valve 签名，通过 SteamCMD 按需安装独立客户端 |
| bridge/HlaeRelease.cs、HlaeUpdater.cs | 查询发布信息、下载校验、安装与回滚 |
| bridge/RoundCapture.cs | 基于 FFmpeg 的切分、音画同步变速、合并与输出 |
| bridge/S2Dvr.cs | 旧 Demo 自动转换、校验缓存、转换副本回放匹配与 S2DVR 版本更新 |
| bridge/convert-demo.ps1 | 独立下载并校验 S2DVR，转换 Demo 并验证副本 |
| bridge/DepotInstall.cs | 按固定清单复用 Steam 缓存或启动 DepotDownloader，校验并登记离线版本 |
| bridge/RecordingRetry.cs | 录制步骤的重试判断、等待时间、FFmpeg 临时文件与成功后的输出 |
| bridge/install-pov.ps1 | 从 WangChuDi 发行页下载并校验模块，在本机保存独立 HLAE 副本 |
| bridge/DirectCapture.cs、bridge/RoundCapture.cs | 原生第一人称观战、游戏 HUD 筛选与合成前静止画面检查 |
| studio/plan.js、bridge/Runtime.cs、bridge/DirectCapture.cs | 匹配 POV 构建，按阵亡 Tick 截断，加载前锁定 SteamID64 或加载后启用增强模式，逐镜头设置 Panorama HUD |
| bridge/DirectCapture.cs、CaptureStartup.cs、SteamConfigProtection.cs | HLAE 启动、录制配置隔离、Steam 配置写保护、逐 Tick 的采集计划和音画封装 |
| bridge/KillFeed.cs | 旧版 studioFeed 请求的兼容渲染 |

## 进程和数据

Chrome 通过 local.recocs 与 RecoCS.Host.exe 通信。消息是 UTF-8 JSON，前面带 4 字节长度。入口限制来源为注册的扩展 ID。切勿加载来源不明的修改版扩展。更新与录制共享互斥锁。

| 消息 | 目的 |
| --- | --- |
| pickDemo、importDemo、cacheDemo | 选择本机文件或分块缓存浏览器文件 |
| pickDemo、importDemo、openCsdmDemo 的 timeline 选项 | 录制工作台和转场页共用，批量预录制不请求额外事件。按每批最多 400 条返回 transitionEvents，ready 返回回合边界和可选的 timelineWarning。浏览器解析失败会尝试本机助手，本机分析器不可用时支持浏览器回退 |
| listCsdm、openCsdmDemo、exportCsdm | 分批返回 CS:DM 录像库、打开本地录像、导出数据库中的比赛数据 |
| getCsdmDetails | 按 Demo 校验值分批只读返回比赛、玩家、回合和击杀 |
| listCsdmTags、createCsdmTag、changeCsdmTag | 同步 CS:DM 标签、新建标签、按 Demo 校验值批量添加或移除指定标签 |
| loadSettings、saveSettings | 读写录制参数与常用玩家 |
| resolveVersion、selectGame、selectOfflineFolder、installOffline | 匹配独立客户端或请求使用同版 Steam 正式版，选择已有客户端，保存下载目录并在确认后下载 |
| updateHlae | 检查并安装 HLAE 更新 |
| recordingHistory | 以 key 查询，逐个返回 recordingItem，以 historyDone 结束 |
| playRecording、toggleRecordingLink | 按 key 和 id 核验播放或更新转场关联，detached 为真时停止自动重连 |
| recordBatch | 传入目标协议及分玩家的 jobs，接收进度和结果 |
| recordTransition | 传入 plan、preview、recording、studioStartup、sky、autoVersion、allowUnchecked 和 outputFolder。studio/plan.js 在发起录制时使用当前配置生成 recording，独立于可分享的计划。TransitionRecording 校验录制参数并按各自回放版本解析仿 POV，旧请求可用 width。返回 progress 和带 file、flight、folder 的 done |

TransitionJob 按原片校验值、实际回合号和 SteamID64 判断是否延续击杀条。A 和可延续的 B 从仍有效的最早击杀前开始回放，TransitionTake 在飞行中关闭 HUD。其他 B 在接管前屏蔽击杀，接管时清空并恢复过滤器。相机对齐使用采集帧率（输出帧率除以速度），剪辑素材按输出帧率重排时间戳，音轨同步变速。

回合结束时的胜利横幅可能在关闭 HUD 后继续显示。飞行期间用 [mirv_panorama panelStyle](https://github.com/advancedfx/advancedfx/wiki/Source2%3Amirv_panorama) 隐藏 [HudWinPanel](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/game/csgo/pak01_dir/panorama/layout/hud/hud.xml)，在 B 接管时恢复。保持 Panorama 渲染开启，避免 HLAE 屏幕录制中断。

同地图空间路线接受 `plan.editHandles.tailSeconds` 和 `headSeconds`，分别表示 A 越过切点和 B 提前开始的秒数。旧版计划默认各 1 秒，受可用时长限制。两端以同一条曲线的全局时间取样，额外录制的缓冲帧由 `TransitionEdit.Align` 根据实际相机时间裁掉。返回的 `clips` 和 `guide` 用于后期，叠化只存在于预览。运行 `.\bridge\test-runtime.ps1 -Demos '--test-edit-export'` 可用合成测试信号检查两个独立文件、声轨、参考帧和预览时长。

安装本机对应的导航和碰撞网格后，在 PowerShell 运行 `.\bridge\test-runtime.ps1 -Demos @('--test-presets','2000955')`。按需替换版本号。测试在真实网格上检查每条预设的两个方向、途经顺序、碰撞和两段剪辑余量的对齐，无需启动游戏。

- 扩展的 manifest.key 为固定公钥，保证解压加载时 ID 稳定。修改公钥后需同步调整 bridge/Host.cs、bridge/install.ps1 和 test-extension.cjs 中的扩展 ID 并重新编译、注册。
- bridge/recocs-host.json 和 bridge/csdm.txt 由本机安装脚本生成。新安装使用 %LOCALAPPDATA%\RecoCS 存放设置、缓存、版本登记和 SteamCMD。升级安装继续读取已有的旧数据目录。%USERPROFILE%\.csdm 存放 CS Demo Manager 配置和 HLAE 等依赖。
- 助手会联网查询 HLAE 发布以及在确认下载后获取离线客户端。Demo 在本机解析。计划、导出配置和日志可能含玩家标识、昵称、文件路径与比赛信息，分享问题前请脱敏。
- 转场在 HLAE 内用 `mirv_campath add/save` 取得实际镜头。相对时间在飞行起始 Tick 通过 `edit start` 对齐，切入 B 时提前 8 Tick 选择玩家。以对齐 XML 首点的游戏时间核对 CAM 记录，忽略拍摄范围外的点。路径采用每秒 48 个线性位置区间，避免样条穿出已检测线段。静态网格匹配依据为 ClientVersion。缺失时默认停止。两段音视频按各自的 Tick 率换算帧数。天空交叠用定帧补足重叠区间，保留击杀的时间位置。
- 录制前验证客户端版本和签名。工作台按需读取 CS:DM 启动项。HLAE Custom Loader 通过 `-addEnv` 把 `USRLOCALCSGO` 传给游戏，`-afxDisableSteamStorage` 放在 `-cmdLine` 的游戏参数中。Steam 版额外以只读共享方式打开活动账号已有的 CS2 视频和 VCFG 文件，随采集进程退出释放。不会调用 Steam 主客户端的分支切换接口。

## 开发与测试

在 Windows x64 的源码根目录运行。JavaScript 测试推荐 Node.js 22 或更新版本。基础测试不需要真实玩家录像，也不会发起游戏录制。

~~~powershell
.\bridge\build.ps1
.\bridge\test.ps1
.\bridge\test-runtime.ps1
node test-studio.cjs
node test-transition.cjs
node browser-test.cjs
~~~

- test-studio.cjs 测试分组、窗口、玩家与配置。test-transition.cjs 测试事件、存活区间、首枪识别、双 Tick 率时间计算、边界修正与计划输出。加上 `--samples` 后读取本地 Sample 中的 1.41.2.9、1.41.6.7 和 1.42.0.2 Mirage 样本，需已编译助手并启用 CS:DM。browser-test.cjs 通过本机回环地址和独立临时 Chrome 配置测试交互，需 Chrome 安装在默认 Program Files 目录。它测试转场计划编辑和导出，并截获工作台的最终录制消息以断言任务内容。
- 分享包用 test-fixture.cjs 在内存中生成样例。如果另有上游 demoparser/src/parser/test_demo.dem，两项测试会优先使用该样本验证 WASM 解析。内存样例只覆盖解析后的数据流。
- 使用下列命令做扩展测试。第一项要求 CS:DM 的 FFmpeg 和 FFprobe，可验证合成素材的切分、倍速和音轨。第二项需要已注册助手、独立的 Chrome for Testing 和适用的十人录像，会真实检查 HLAE 更新并可能缓存 Demo。请替换示例路径。

~~~powershell
.\bridge\test-runtime.ps1 -Capture
node test-extension.cjs "D:\chrome-win64\chrome.exe" "D:\replays\match730_example.dem"
~~~

## 分享与维护

- 可直接把解压后的项目文件放入新仓库。只提交源文件、文档、测试、资源和随附的 WASM。不要提交签名私钥、真实 Demo、本机生成配置、可执行程序、录制文件或外部项目的工作目录。
- pack-studio.ps1 为维护者的可选 CRX 打包脚本，需要本机 Chrome、Node.js 和匹配的私钥。分享包不含私钥，阅读源码、编译助手和加载解压扩展均不依赖它。
- 更新版本时同步修改 studio/manifest.json、bridge/Host.cs 的程序集版本、studio/LICENSE.txt、README 和 CHANGELOG。发布时保留根目录 LICENSE.md、THIRD_PARTY.md 与 studio/licenses 下的所有声明。调整录制参数还要同步检查 plan.js 的默认值、settings.js 和 RecordingSettings.cs 中的校验与迁移。
- 兼容映射需要真实回放验证。建议先试录一个短片段，检查视角、声音与画面，再验证同回合跳选、变速和 CS:DM 设置恢复。自动化测试不证明某个历史版本能够实际回放。
