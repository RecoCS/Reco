using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Security.Cryptography;
using System.Web.Script.Serialization;

sealed class HlaeUpdater {
    readonly string root, store;
    readonly Action<object> report;

    public HlaeUpdater(string csdmRoot, Action<object> progress) {
        root = csdmRoot;
        store = Path.Combine(root, "studio-hlae");
        report = progress;
    }

    public class Settings {
        public Playback playback { get; set; }
        public Video video { get; set; }
    }
    public class Playback {
        public string cs2PluginVersion { get; set; }
        public bool customCs2LocationEnabled { get; set; }
    }
    public class Video {
        public Hlae hlae { get; set; }
    }
    public class Hlae {
        public bool customLocationEnabled { get; set; }
        public string customExecutableLocation { get; set; }
    }

    // Never replace the selected build of a custom / historical recording profile.
    internal bool Pinned() {
        var path = Path.Combine(root, "settings.json");
        if (!File.Exists(path)) return false;
        var settings = new JavaScriptSerializer().Deserialize<Settings>(File.ReadAllText(path));
        if (settings == null || settings.playback == null || settings.video == null || settings.video.hlae == null)
            throw new InvalidDataException("无法确认 CS:DM 的录制版本，已暂停更新");
        var playback = settings.playback;
        var hlae = settings.video.hlae;
        if (hlae.customLocationEnabled && !String.IsNullOrEmpty(hlae.customExecutableLocation)) {
            var custom = Path.GetFullPath(hlae.customExecutableLocation);
            if (custom.StartsWith(Path.Combine(store, "latest") + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase))
                throw new InvalidDataException("自定义 HLAE 位于更新工作目录，请将固定版本移到其他目录");
            return true;
        }
        return playback.customCs2LocationEnabled ||
            (!String.IsNullOrEmpty(playback.cs2PluginVersion) && playback.cs2PluginVersion != "latest");
    }

    internal static Version Installed(string directory) {
        string exe = Path.Combine(directory, "hlae.exe");
        if (!File.Exists(exe)) return null;
        var info = FileVersionInfo.GetVersionInfo(exe);
        return new Version(info.FileMajorPart, info.FileMinorPart, info.FileBuildPart);
    }

    internal static bool Complete(string directory) {
        return File.Exists(Path.Combine(directory, "x64", "AfxHookSource2.dll"));
    }

    internal static bool Playing() {
        foreach (string name in new [] {"cs2", "hlae", "csgo"}) {
            var processes = Process.GetProcessesByName(name);
            foreach (var process in processes) process.Dispose();
            if (processes.Length > 0) return true;
        }
        return false;
    }

    internal string Historical(Version version) {
        var dir=Path.Combine(store,"versions",version.ToString());
        if(Installed(dir)==version && Complete(dir))return dir;
        if(Directory.Exists(dir))throw new IOException("旧版 HLAE 目录不完整，请检查 "+dir);
        Directory.CreateDirectory(Path.GetDirectoryName(dir));
        var work=Directory.CreateDirectory(Path.Combine(store,Guid.NewGuid().ToString("N"))).FullName;
        try {
            var release=HlaeRelease.Historical(version);
            var archive=Path.Combine(work,release.FileName);
            var stage=Path.Combine(work,"stage");
            release.Download(archive);
            Unpack(archive,stage,release);
            Directory.Move(stage,dir);
            return dir;
        } finally {
            try {Directory.Delete(work,true);} catch(IOException){} catch(UnauthorizedAccessException){}
        }
    }

    public object Check() {
        bool pinned = Pinned();
        var target = pinned ? Path.Combine(store, "latest") : Path.Combine(root, "hlae");
        var current = Installed(target);
        var prefix = pinned ? "独立目录" : "CS:DM 默认目录";
        var note = pinned ? "，已保留自定义或历史录制配置" : "";
        report(new {state="checking", message=prefix + " · 正在检查正式版", version=Convert.ToString(current)});
        var release = HlaeRelease.Latest();
        var next = release.Version;
        if (current != null && (current > next || (current == next && Complete(target))))
            return new {state="current", version=current.ToString(), latest=next.ToString(),
                message=prefix + (current > next ? " · 本地版本更高，未降级" : " · 已是最新正式版") + note, path=target};
        var busy = new {state="busy", latest=next.ToString(), version=Convert.ToString(current),
            message="发现 " + next + "，游戏或 HLAE 运行中，已暂缓更新"};
        if (Playing()) return busy;

        Directory.CreateDirectory(store);
        var work = Path.Combine(store, "update-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(work);
        try {
            var archive = Path.Combine(work, release.FileName);
            var stage = Path.Combine(work, "unpacked");
            report(new {state="downloading",message="正在下载正式版 " + next});
            release.Download(archive);
            report(new {state="verifying",message="正在校验 SHA-256 和程序版本"});
            Unpack(archive, stage, release);
            if (Playing()) return busy;
            if (pinned != Pinned() || !Object.Equals(current, Installed(target)))
                throw new IOException("录制配置或本地版本已变化，请重新检查");
            var backup = Activate(stage, target, current);
            return new {state="updated", version=next.ToString(), latest=next.ToString(), path=target,
                backup=backup, message=prefix + (current == null ? " · 已安装" : " · 已从 " + current + " 更新") + note};
        } finally {
            // Only remove our unique staging directory, never the active or archived install.
            try { Directory.Delete(work, true); } catch (IOException) {} catch (UnauthorizedAccessException) {}
        }
    }

    internal static void Unpack(string archive, string stage, HlaeRelease release) {
        using (var file = File.OpenRead(archive))
        using (var sha = SHA256.Create()) {
            var actual = BitConverter.ToString(sha.ComputeHash(file)).Replace("-", "").ToLowerInvariant();
            if (actual != release.Sha256) throw new InvalidDataException("HLAE 安装包 SHA-256 不匹配，已取消更新");
            file.Position = 0;
            using (var zip = new ZipArchive(file, ZipArchiveMode.Read)) {
                var basePath = Path.GetFullPath(stage) + Path.DirectorySeparatorChar;
                long remaining = 512L * 1024 * 1024;
                foreach (var entry in zip.Entries) {
                    var name = entry.FullName;
                    if (name.Contains(":") || Path.IsPathRooted(name) ||
                        !Path.GetFullPath(Path.Combine(stage, name)).StartsWith(basePath, StringComparison.OrdinalIgnoreCase))
                        throw new InvalidDataException("安装包包含非法路径");
                    if (entry.Length > remaining) throw new InvalidDataException("HLAE 解压大小超过限制");
                    remaining -= entry.Length;
                }
                zip.ExtractToDirectory(stage);
            }
        }
        if (!Object.Equals(Installed(stage), release.Version) || !Complete(stage))
            throw new InvalidDataException("HLAE 程序版本或 CS2 组件校验失败");
    }

    internal string Activate(string stage, string target, Version previous) {
        string backup = null;
        if (Directory.Exists(target)) {
            if ((File.GetAttributes(target) & FileAttributes.ReparsePoint) != 0)
                throw new IOException("HLAE 目录为链接，未替换");
            foreach (var name in new [] { "hlaeconfig.xml", @"ffmpeg\ffmpeg.ini" }) {
                var source = Path.Combine(target, name);
                var dest = Path.Combine(stage, name);
                if (File.Exists(source)) {
                    Directory.CreateDirectory(Path.GetDirectoryName(dest));
                    File.Copy(source, dest, true);
                }
            }
            string history = Path.Combine(store, "backups");
            Directory.CreateDirectory(history);
            backup = Path.Combine(history, (previous == null ? "unknown" : previous.ToString())
                + "-" + DateTime.UtcNow.ToString("yyyyMMddHHmmss") + "-" + Guid.NewGuid().ToString("N").Substring(0,8));
            Directory.Move(target, backup);
        }
        try { Directory.Move(stage, target); }
        catch {
            if (backup != null && !Directory.Exists(target)) Directory.Move(backup, target);
            throw;
        }
        return backup;
    }
}
