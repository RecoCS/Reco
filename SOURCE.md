# 源码说明

本项目由 Chrome Manifest V3 扩展和 Windows 本机助手组成。扩展是原生 HTML、CSS 和 JavaScript，可直接加载。助手用 C# 编写，编译为 Host.exe。使用方法见 [README](README.md)。

## 从一个镜头理解数据流

例如选中同一名玩家第一、第三个击杀镜头，跳过第二个。

1. 导入模块取得录像头、玩家名单、死亡事件和回合边界。SteamID64 全程按字符串传递，避免 JavaScript 数值精度丢失。
2. plan.js 按 Tick 排序并排除热身、自杀和可识别的同队击杀。仅同一玩家同回合、相邻击杀间隔严格小于设定值时合并。前后时长换算成 Tick 后裁到可用范围。
3. app.js 的 show 构造候选列表，syncClips 从勾选框生成 selected。未选中的原始事件放入本次 Demo 的 WeakSet。调整时长后仍能识别同一事件，同 Tick 的两名受害者也可分别识别。重新导入会清空选择。
4. players.js 的 recordTargets 只统计有片段的玩家。计划 JSON、录制确认框、按玩家导出与实际任务共用 selected。清空后禁止提交。玩家卡片仍显示整场统计，便于重新选择。
5. playerJobs 按 SteamID64 分组。保留击杀提示时仅把同回合相邻且均勾选的片段放入同一次采集，例中的第一、第三段会分成两次。需要切分或变速时，每个 roundCuts 条目用 sequence、startTick 和 endTick 指明最终片段。
6. Host 按批次检查版本，依次交给 CS Demo Manager 录制。RoundCapture 依据实际源 Tick 率换算帧号，处理切分、变速与合并。昵称在采集后由 FFmpeg 单独叠加，避免把字体路径和滤镜表达式传入游戏控制台。导出的独立 CS:DM JSON 不包含工作台的后处理步骤。

## 文件索引

| 文件 | 职责 |
| --- | --- |
| studio/manifest.json、background.js | 扩展入口、权限、更新检查、录制端口和配置写入队列 |
| studio/index.html、style.css、radar.svg | 工作台布局、主题、图标 |
| studio/import.js、worker.js | 本机文件选择、拖入缓存、WASM 解析与回退 |
| studio/plan.js | 击杀分组、单人配置、摄像机、连续采集与切分计划 |
| studio/app.js、players.js | 选择玩家与片段、时间轴、批量录制和 JSON/ZIP 导出 |
| studio/settings.js、runtime.js、hlae.js | 参数校验与保存、游戏匹配和更新状态 |
| bridge/Host.cs、DemoFiles.cs | Native Messaging 入口、任务互斥、Demo 解析、CS:DM CLI |
| bridge/RecordingSettings.cs | 校验、迁移和备份配置 |
| bridge/Runtime.cs、Session.cs | 协议与插件匹配、临时修改和恢复 CS:DM 设置 |
| bridge/Steam.cs | 校验 Valve 签名，通过 SteamCMD 按需安装独立客户端 |
| bridge/HlaeRelease.cs、HlaeUpdater.cs | 查询发布信息、下载校验、安装与回滚 |
| bridge/RoundCapture.cs | 基于 FFmpeg 的切分、音画同步变速、合并与输出 |

## 进程和数据

Chrome 通过 local.csdemo.studio 与 Host.exe 通信。消息是 UTF-8 JSON，前面带 4 字节长度。入口限制来源为注册的扩展 ID。切勿加载来源不明的修改版扩展。更新与录制共享互斥锁。

| 消息 | 目的 |
| --- | --- |
| pickDemo、importDemo、cacheDemo | 选择本机文件或分块缓存浏览器文件 |
| loadSettings、saveSettings | 读写录制参数与常用玩家 |
| resolveVersion、selectGame、installOffline | 匹配版本、选择已有客户端或确认后单独下载 |
| updateHlae | 检查并安装 HLAE 更新 |
| recordBatch | 传入目标协议及分玩家的 jobs，接收进度和结果 |

- 扩展的 manifest.key 为固定公钥，保证解压加载时 ID 稳定。修改公钥后需同步调整 bridge/Host.cs、bridge/install.ps1 和 test-extension.cjs 中的扩展 ID 并重新编译、注册。
- bridge/host.json 和 bridge/csdm.txt 由本机安装脚本生成。%LOCALAPPDATA%\CS Demo Studio 存放设置、缓存、版本登记和 SteamCMD。%USERPROFILE%\.csdm 存放 CS Demo Manager 配置和 HLAE 等依赖。
- 助手会联网查询 HLAE 发布以及在确认下载后获取离线客户端。Demo 在本机解析。计划、导出配置和日志可能含玩家标识、昵称、文件路径与比赛信息，分享问题前请脱敏。
- 录制前验证离线客户端版本和签名。工作台只临时修改 CS:DM 播放设置，结束时恢复。不会调用 Steam 主客户端的分支切换接口。

## 开发与测试

在 Windows x64 的源码根目录运行。JavaScript 测试推荐 Node.js 22 或更新版本。基础测试不需要真实玩家录像，也不会发起游戏录制。

~~~powershell
.\bridge\build.ps1
.\bridge\test.ps1
.\bridge\test-runtime.ps1
node test-studio.cjs
node browser-test.cjs
~~~

- test-studio.cjs 测试分组、窗口、玩家与配置。browser-test.cjs 通过本机回环地址和独立临时 Chrome 配置测试交互，需 Chrome 安装在默认 Program Files 目录。它截获最终录制消息并断言任务内容。
- 分享包用 test-fixture.cjs 在内存中生成样例。如果另有上游 demoparser/src/parser/test_demo.dem，两项测试会优先使用该样本验证 WASM 解析。内存样例只覆盖解析后的数据流。
- 使用下列命令做扩展测试。第一项要求 CS:DM 的 FFmpeg 和 FFprobe，可验证合成素材的切分、倍速和音轨。第二项需要已注册助手、独立的 Chrome for Testing 和适用的十人录像，会真实检查 HLAE 更新并可能缓存 Demo。请替换示例路径。

~~~powershell
.\bridge\test-runtime.ps1 -Capture
node test-extension.cjs "D:\chrome-win64\chrome.exe" "D:\replays\match730_example.dem"
~~~

## 分享与维护

- 可直接把解压后的项目文件放入新仓库。只提交源文件、文档、测试、资源和随附的 WASM。不要提交签名私钥、真实 Demo、本机生成配置、可执行程序、录制文件或外部项目的工作目录。
- pack-studio.ps1 为维护者的可选 CRX 打包脚本，需要本机 Chrome、Node.js 和匹配的私钥。分享包不含私钥，阅读源码、编译助手和加载解压扩展均不依赖它。
- 更新版本时同步修改 manifest.json、index.html 页脚和 README。调整录制参数还要同步检查 plan.js 的默认值、settings.js 和 RecordingSettings.cs 中的校验与迁移。
- 兼容映射需要真实回放验证。建议先试录一个短片段，检查视角、声音与画面，再验证同回合跳选、变速和 CS:DM 设置恢复。自动化测试不证明某个历史版本能够实际回放。
