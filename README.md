# CS Demo Studio 0.9.0

在 Chrome 中打开 CS2 Demo，按玩家和击杀镜头生成录制计划，通过 Windows 本机助手调用 CS Demo Manager、HLAE 和 FFmpeg 录制视频。支持官匹录像、连杀合并、按回合保留击杀提示和音画同步变速。

**首次使用请先试一个短镜头。** 工作台只使用独立安装的 CS2，不会更改 Steam 主游戏分支。离线版指独立目录，启动游戏仍可能需要运行 Steam。项目用于本地 Demo 回放，请先退出正在运行的 CS2。

[源码说明与开发测试](SOURCE.md) · [第三方组件](THIRD_PARTY.md)

## 快速开始

1. 在 Windows x64 上解压源码到固定目录。仅预览时，在 Chrome 的 `chrome://extensions` 打开开发者模式，选择“加载已解压的扩展程序”，选中含 `manifest.json` 的 `studio` 目录。点击扩展图标，在工作台用“浏览器导入”试读已解压的 Demo。无助手时可使用浏览器解析和导出计划，部分官匹录像需要本机解析。
2. 录制需要一份与录像匹配的独立 CS2 客户端、[CS Demo Manager](https://cs-demo-manager.com/)、HLAE 以及 FFmpeg。先启动 CS Demo Manager 完成初始设置，检查视频录制依赖。助手可检查并下载 HLAE。编译助手需要 Windows 自带的 .NET Framework 4.x 64 位 C# 编译器。
3. 在源码根目录打开 PowerShell，运行下列命令。安装脚本仅为当前用户注册 Chrome Native Messaging 主机，通常能自动找到 CS Demo Manager。

```powershell
.\bridge\build.ps1
.\bridge\install.ps1
```

4. 重新加载扩展，重新打开工作台，确认 HLAE 状态与配置写入提示。若没找到 CS Demo Manager，请按下文“本机助手”指定程序。移动项目目录后需要重新注册。使用源码无需私钥、打包 CRX 或安装 npm 依赖。

## 导入与按玩家录制

1. 点击“选择 Demo”，在系统文件选择器中选一次 .dem 文件。助手通过 CS Demo Manager 自带的 csda.exe 解析内容，同时记录路径。录制前会自动运行 `csdm analyze`，已在库中的录像会自动跳过。
2. 用昵称或 SteamID64 筛选玩家，点击卡片选择一人或多人。仅勾选的玩家会出现在录制计划中。无有效击杀的玩家会显示在列表内，但无法勾选。悬停卡片可查看本机分析器提供的本场 UserID。
3. 若想在下次导入时自动匹配，点击“将所选设为常用”，也可以在“常用 SteamID64”输入一个或多个 17 位 ID 并点击“保存并匹配”。ID 使用字符串保存在录制配置的 `favoriteSteamIds` 中。未匹配到玩家时不会退回全员录制。
4. 在“镜头列表”按回合、时间、武器和受害者挑选片段。默认全选，支持逐条勾选、“只选此镜”、“只选 2K+”、反选和清空。2K+ 指单个合并镜头内至少两次击杀。点击时间轴定位详情，灰色表示未选择。要把连杀拆开挑选，可先将“连续杀人时间间隔”设为 0。
5. 在“录制到本机”确认目标和视频目录。点击录制后，助手在一个批次内依次录制每位玩家，分别按 SteamID64 输出。“合并输出”只在同一玩家内部生效。请保持页面打开，录制前可以展开“程序路径”确认实际使用的游戏和 HLAE。
6. “导出计划”仅列出有勾选镜头的玩家及片段。导出单人 CS:DM 配置得到 JSON，多人得到 ZIP，解压后每个 ID 对应一个 JSON。通过命令行单独运行配置前请先分析对应文件。

勾选只对当前导入有效，切换玩家后再选回来会保留。调整前后时长、帧率或倍速后沿用原选择。修改连杀间隔后，如合并镜头中包含取消过的击杀，默认不勾选该段并提示检查。跳过某一镜头会分开采集前后两段，击杀提示从下一段重新累计。选定窗口内自然发生的其他击杀仍可能入画。

CS:DM 启动游戏时要求 Demo 路径仅含基本拉丁字符。中文等不兼容路径会自动生成本机副本并核对文件摘要，原件不变。“选择 Demo”可直接读取 .dem，选中官匹 .dem.info 时会查找相邻同名 .dem。拖入文件和“浏览器导入”会优先把 match730_ 录像交给本机 CS:DM。其他文件先用 WebAssembly，遇到 EntityNotFound、缺少玩家或没有击杀时再转交本机。经过本机解析的拖入文件会提前缓存，浏览器解析成功的文件则在首次录制或导出 CS:DM 配置时缓存。本地副本在 `%LOCALAPPDATA%\CS Demo Studio\Demos`，占用额外磁盘空间。请保留导出的配置仍在引用的副本。

## 录制版本匹配

- “自动匹配 CS2 版本”默认开启。助手根据 Demo 协议、离线客户端的 `game\csgo\steam.inf` 和 CS:DM 播放插件匹配版本，优先同版。标为“候选”的组合需要试播，例如官匹协议 14160 的候选为 1.41.6.7。关闭自动匹配仅使用同版。
- 已有独立客户端时，点击“选择离线版”定位到 `game\bin\win64\cs2.exe`，或把完整客户端放入 `D:\CS Demo Studio\Versions\<版本号>`。没有 D 盘时使用 `%LOCALAPPDATA%\CS Demo Studio\Versions`。不会选用 Steam 库 common 目录内的日常游戏。切勿只复制一个可执行文件。
- 对支持的版本，点击“下载离线版”并确认后，助手用签名校验过的 SteamCMD 以匿名模式下载到独立目录，预留 90 GB。实际能否获取完整客户端取决于 Steam 当时提供的内容和权限。校验失败时请使用已有离线版。录制本身不发起游戏下载。
- 助手核对 [播放插件的版本范围](https://github.com/akiver/cs-demo-manager/blob/main/src/common/types/cs2-plugin-version.ts)，再检查本机是否提供对应 DLL。当前已收录的 Steam 历史分支有 1.40.8.8、1.41.2.9、1.41.4.1、1.41.6.7、1.41.8.1、1.42.0.0 和 1.42.0.1，实际下载以 Steam 当时提供的分支及权限为准。
- HLAE 版本参考 [advancedfx 兼容表](https://github.com/advancedfx/advancedfx/wiki/Old-HLAE-versions-for-specific-CS2-versions) 和发布记录。1.41.6.7 的 2.190.2 是根据 [2.191.0 开始适配 1.41.6.8](https://github.com/advancedfx/advancedfx/releases/tag/v2.191.0) 推断的候选版本，需试播。标注为推测的组合无法保证兼容。1.42.0.0、1.42.0.1 分别参考 [2.193.1](https://github.com/advancedfx/advancedfx/releases/tag/v2.193.1) 和 [2.193.2](https://github.com/advancedfx/advancedfx/releases/tag/v2.193.2)。
- 由工作台启动录制时，助手检查游戏进程和 CS:DM 队列，再临时切换 CS:DM 的 CS2 路径、播放插件与 HLAE 路径。完成或报错会恢复原配置。若浏览器异常中断，下次检查更新或录制时会在队列空闲后尝试恢复。外部运行导出的 JSON 仍使用外部 CS:DM 的播放设置。

## 输出与排错

录制完成后工作台显示实际成片目录。开启回合切分或昵称时，长路径任务可在 `%LOCALAPPDATA%\CS Demo Studio\Capture` 暂存，后处理完成后移入视频目录。若目录为空，请先检查任务状态和 `%USERPROFILE%\.csdm\logs\csdm.log`，遇到缺少 video.mp4 的错误，需检查采集阶段。录制期间不要移动或删除临时文件。

## 画面信息

- “只显示录制玩家的击杀”默认开启。用当前摄像机对应的 SteamID64 过滤并高亮击杀，隐藏其他 HUD、助攻和 X 光。同一回合内的提示连续保留，进入新回合时清空。击杀信息不另存为长期记录。关闭后原有的 HUD、助攻和 X 光开关可以单独调整。
- 按实际回合起止 Tick 限制镜头范围。CS:DM 每次跳转镜头都会清空游戏内的提示。为保留同一回合的前几次击杀，工作台把同一玩家同一回合连续勾选的多个镜头一起采集到 MP4，再用 FFmpeg 按原镜头切分，跳过成片中的空档。镜头间隔越长，采集耗时和临时空间越多。合并输出仅合并同一玩家的镜头。单独使用导出的 CS:DM JSON 会得到按回合采集的录像，自动切分需要使用工作台的录制按钮。
- “显示玩家信息”独立于击杀显示，默认在左下角显示昵称。可切换到右下角或左上角，按需打开“附带 SteamID64”。右侧预览显示首位所选玩家，多人录制时每人使用各自的昵称和 ID。工作台完成采集后把玩家信息编码进视频，发布前请确认是否希望公开 ID。昵称中的特殊符号按需替换为全角字符，最多显示 32 个字符。使用 Windows 微软雅黑粗体和 FFmpeg drawtext。
- 本机工作台使用 CS:DM 和 HLAE 生成击杀提示。清晰度、帧率和提示是否渲染正常还会受游戏版本、显卡和 HLAE 兼容性影响。

## 录制参数

在工作台右侧调整参数，修改后自动写入 `%LOCALAPPDATA%\CS Demo Studio\recording.json`。上一次的配置保存在同目录下的 `recording.json.bak`。点击面板底部的保存提示可以查看文件位置。助手离线时暂存在浏览器，下次成功连接后写回文件。

- 默认输出 3840 × 2160、300 FPS，可选择预设或手动输入帧率。声音、语音、X 光、助攻、仅显示击杀信息和合并输出选项会写入 CS:DM 配置。
- “成片倍速 · 音画同步”提供 0.25×、0.5×、1×（默认）、2×、4×。录制窗口和连续杀人时间间隔按 Demo 原时间计算。例如 10 秒素材在 0.25× 下生成 40 秒视频，启用声音时音频同步拉长并保持音调。使用工作台录制才会执行倍速处理，单独运行导出的 CS:DM JSON 不会自动变速。
- 为保持输出帧率，慢动作会提高 HLAE 的逐帧采样率。0.25×、300 FPS 的目标为每秒 Demo 时间采集 1200 帧，实际耗时和临时空间会增加。
- `tickrate` 为 0 时自动使用 Demo 的播放 Tick 数和时长计算 Tick 率，读取失败时按 64 计算。手动值用于换算时间和镜头边界，不会修改 Demo 本身。
- 击杀前、后时长分别设置，默认各 5 秒，可精确到 0.1 秒。默认同一玩家、同一回合的相邻击杀间隔严格小于 6 秒时合并。将间隔设为 0 会关闭连杀合并。
- “合并输出”控制 CS:DM 是否把同一玩家的镜头接成一个文件，独立于连杀判定。单杀时间轴上的预计帧数按单杀窗口计算，实际片段会受文件边界和合并规则影响。

## HLAE 自动更新

- Chrome 启动、扩展安装或更新、打开工作台时自动检查。页面的“检查更新”可以立即复查。
- 自动更新使用 [advancedfx 官方最新正式版](https://github.com/advancedfx/advancedfx/releases/latest) 的便携 ZIP 包。助手验证 GitHub 提供的 SHA-256、HLAE.exe 的文件版本和 CS2 组件。检查和更新不会上传 Demo 或启动游戏。
- 普通配置使用 `%USERPROFILE%\.csdm\hlae`。自定义 HLAE、指定旧插件或自定义 CS2 时，新版放到 `%USERPROFILE%\.csdm\studio-hlae\latest`，保留原有录制配置。界面显示自动维护目录的版本，悬停状态文字可查看路径。
- 旧目录备份在 `%USERPROFILE%\.csdm\studio-hlae\backups`。需要回用时，可在 CS Demo Manager 的视频设置中将 HLAE 自定义路径指向备份中的 HLAE.exe。
- 游戏或录制占用时，Chrome 在 5 分钟后再次检查。网络或校验失败时可直接重试，不影响离线解析。
- 录制需要的指定版本另存至 `%USERPROFILE%\.csdm\studio-hlae\versions\<版本>`。自动更新和录制互斥，避免覆盖录制中的程序。

## 本机助手

使用 Windows PowerShell 在项目根目录执行下列命令。注册按当前 Windows 用户生效。

```powershell
# 仅注册助手即可更新 HLAE
.\bridge\install.ps1

# 若要录制，安装 CS Demo Manager 后指定实际的程序路径
.\bridge\install.ps1 -Exe "D:\CS Demo Manager\cs-demo-manager.exe"

# 取消本机助手注册，保留下载好的 HLAE
.\bridge\install.ps1 -Uninstall
```

## 开发测试

见 [源码说明](SOURCE.md) 中的模块索引、消息流程、测试命令和发布前检查。
