using System;
using System.IO;
using System.Net;
using System.Text;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;

// Download only the portable ZIP of the official, non-preview release.
// Versions, paths, download hosts and hashes never come from the extension.
sealed class HlaeRelease {
    const string Releases = "https://github.com/advancedfx/advancedfx/releases/";
    const string Api = "https://api.github.com/repos/advancedfx/advancedfx/releases/latest";
    public readonly Version Version;
    public readonly string Sha256;
    public string FileName { get { return "hlae_" + Version.ToString().Replace('.', '_') + ".zip"; } }
    public string Url { get { return Releases + "download/v" + Version + "/" + FileName; } }

    internal HlaeRelease(string tag, string digest) {
        if (tag == null || !Regex.IsMatch(tag, @"\Av\d{1,5}\.\d{1,5}\.\d{1,5}\z"))
            throw new InvalidDataException("未识别到 HLAE 正式版版本号");
        Version = new Version(tag.Substring(1));
        if (digest == null || !Regex.IsMatch(digest, @"\Asha256:[a-fA-F0-9]{64}\z"))
            throw new InvalidDataException("官方未提供有效的 SHA-256 校验值");
        Sha256 = digest.Substring(7).ToLowerInvariant();
    }

    public class Asset {
        public string browser_download_url { get; set; }
        public string digest { get; set; }
    }
    public class Metadata {
        public string tag_name { get; set; }
        public bool prerelease { get; set; }
        public bool draft { get; set; }
        public Asset[] assets { get; set; }
    }

    internal static HlaeRelease FromApi(string response) {
        var info = new JavaScriptSerializer().Deserialize<Metadata>(response);
        if (info == null || info.prerelease || info.draft || info.assets == null)
            throw new InvalidDataException("无法确认 HLAE 正式版");
        foreach (var asset in info.assets) {
            if (asset.browser_download_url == null || !asset.browser_download_url.EndsWith(".zip")) continue;
            var release = new HlaeRelease(info.tag_name, asset.digest);
            if (release.Url == asset.browser_download_url) return release;
        }
        throw new InvalidDataException("没有找到官方 HLAE ZIP");
    }

    internal static HlaeRelease FromAssets(string tag, string html) {
        // Match the digest attached to this file, never the next asset's digest.
        string name = "hlae_" + tag.Substring(1).Replace('.', '_') + ".zip";
        string link = "href=\"/advancedfx/advancedfx/releases/download/" + tag + "/" + name + "\"";
        int start = html.IndexOf(link, StringComparison.Ordinal);
        int end = start < 0 ? -1 : html.IndexOf("</li>", start, StringComparison.Ordinal);
        if (end < 0) throw new InvalidDataException("发布页中未找到官方 HLAE ZIP");
        var digest = Regex.Match(html.Substring(start, end-start), @"sha256:[a-fA-F0-9]{64}\b");
        return new HlaeRelease(tag, digest.Value);
    }

    public static HlaeRelease Historical(Version version) {
        ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12;
        string tag="v"+version;
        // Verified the official ZIP's detached signature with dtugend's key
        // 824B99F860E1E2F5983BB920A6D25571F4C8B7B4 before pinning this hash.
        if(tag=="v2.155.1")return new HlaeRelease(tag,"sha256:3b30dfaed060da438cb960549101141cf3a700b54365b58244a69093d21ff942");
        return FromAssets(tag,ReadText(Releases+"expanded_assets/"+tag));
    }

    public static HlaeRelease Latest() {
        ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12;
        try {
            return FromApi(ReadText(Api));
        } catch (WebException) {
            // GitHub may rate-limit unauthenticated API requests.
        } catch (InvalidDataException) {
            // Older responses may omit the digest. Require the official asset digest below.
        }
        string url;
        using (var response = Request(Releases + "latest", false))
            url = response.ResponseUri.AbsoluteUri;
        var match = Regex.Match(url, "^" + Regex.Escape(Releases) + @"tag/(v\d{1,5}\.\d{1,5}\.\d{1,5})\z");
        if (!match.Success) throw new InvalidDataException("无法识别 GitHub 最新正式版");
        var tag = match.Groups[1].Value;
        return FromAssets(tag, ReadText(Releases + "expanded_assets/" + tag));
    }

    internal static HttpWebResponse Request(string url, bool binary) {
        var uri = new Uri(url);
        for (int i=0; i<5; i++) {
            if (uri.Scheme != "https" || !uri.IsDefaultPort ||
                !(uri.Host == "api.github.com" || uri.Host == "github.com" ||
                (binary && uri.Host == "release-assets.githubusercontent.com")))
                throw new InvalidDataException("更新链接不属于 GitHub 官方发布源");
            var req = (HttpWebRequest)WebRequest.Create(uri);
            req.UserAgent = "CS-Demo-Studio-HLAE/0.2";
            req.AllowAutoRedirect = false;
            req.AutomaticDecompression = DecompressionMethods.GZip | DecompressionMethods.Deflate;
            req.Timeout = binary ? 30000 : 12000;
            req.ReadWriteTimeout = 30000;
            HttpWebResponse res;
            try { res = (HttpWebResponse)req.GetResponse(); }
            catch (WebException e) {
                if (e.Response != null) e.Response.Close();
                throw;
            }
            if (res.StatusCode == HttpStatusCode.OK) return res;
            using (res) {
                var location = res.Headers["Location"];
                if ((int)res.StatusCode / 100 != 3 || String.IsNullOrEmpty(location))
                    throw new InvalidDataException("GitHub 未返回预期内容");
                uri = new Uri(uri, location);
            }
        }
        throw new InvalidDataException("GitHub 重定向次数过多");
    }

    internal static void Fetch(string url, Stream output, bool binary) {
        using (var response = Request(url, binary))
        using (var input = response.GetResponseStream()) {
            var buffer = new byte[65536];
            long remaining = (binary ? 128 : 2) * 1024 * 1024;
            int read;
            while ((read = input.Read(buffer, 0, buffer.Length)) > 0) {
                remaining -= read;
                if (remaining < 0) throw new InvalidDataException("GitHub 返回的文件超出大小限制");
                output.Write(buffer, 0, read);
            }
        }
    }

    internal static string ReadText(string url) {
        using (var data = new MemoryStream()) {
            Fetch(url, data, false);
            return Encoding.UTF8.GetString(data.ToArray());
        }
    }

    public void Download(string path) {
        using (var file = new FileStream(path, FileMode.CreateNew, FileAccess.Write))
            Fetch(Url, file, true);
    }
}

