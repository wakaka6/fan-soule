import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";

export const GITHUB_REPO = "wakaka6/fan-soule";
export const GITHUB_REPO_URL = `https://github.com/${GITHUB_REPO}`;
export const GITHUB_RELEASES_URL = `${GITHUB_REPO_URL}/releases`;
export const GITHUB_ISSUES_URL = `${GITHUB_REPO_URL}/issues`;
const GITHUB_LATEST_API = `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`;

export type UpdateStatusKind =
  | "idle"
  | "checking"
  | "up_to_date"
  | "available"
  | "downloading"
  | "installing"
  | "restarting"
  | "error";

export interface UpdateState {
  status: UpdateStatusKind;
  currentVersion: string;
  latestVersion: string | null;
  hasUpdate: boolean;
  releaseName: string | null;
  releaseUrl: string;
  releaseNotes: string;
  publishedAt: string | null;
  assetName: string | null;
  assetUrl: string | null;
  assetSize: number | null;
  sha256: string | null;
  progress: number;
  message: string;
  error: string | null;
  checkedAt: number | null;
  canSelfUpdate: boolean;
  appBundlePath: string | null;
  repoUrl: string;
  releasesUrl: string;
  issuesUrl: string;
}

export interface GithubReleaseAsset {
  name: string;
  browser_download_url: string;
  size?: number;
}

export interface GithubReleasePayload {
  tag_name?: string;
  name?: string;
  body?: string;
  html_url?: string;
  published_at?: string;
  draft?: boolean;
  prerelease?: boolean;
  assets?: GithubReleaseAsset[];
}

export function normalizeVersion(raw: string | null | undefined): string {
  const cleaned = String(raw || "").trim().replace(/^v/i, "");
  return cleaned || "0.0.0";
}

/**
 * Compare two semver-like strings.
 * Returns -1 if a < b, 0 if a === b, 1 if a > b.
 */
export function compareVersions(a: string, b: string): number {
  const parse = (v: string) => {
    const clean = normalizeVersion(v);
    const [core, pre = ""] = clean.split("-", 2);
    const nums = core.split(".").map((n) => {
      const parsed = Number.parseInt(n, 10);
      return Number.isFinite(parsed) ? parsed : 0;
    });
    while (nums.length < 3) nums.push(0);
    return { nums, pre };
  };

  const pa = parse(a);
  const pb = parse(b);
  const len = Math.max(pa.nums.length, pb.nums.length);
  for (let i = 0; i < len; i++) {
    const na = pa.nums[i] ?? 0;
    const nb = pb.nums[i] ?? 0;
    if (na !== nb) return na < nb ? -1 : 1;
  }

  if (pa.pre === pb.pre) return 0;
  if (!pa.pre) return 1; // stable > prerelease
  if (!pb.pre) return -1;
  return pa.pre < pb.pre ? -1 : 1;
}

export function parseSha256Sums(content: string): Record<string, string> {
  const map: Record<string, string> = {};
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const match = /^([a-fA-F0-9]{64})\s+\*?(.+)$/.exec(line);
    if (match) {
      map[match[2].trim()] = match[1].toLowerCase();
    }
  }
  return map;
}

export function pickReleaseAsset(
  assets: GithubReleaseAsset[],
  arch: string = process.arch
): { installer: GithubReleaseAsset | null; checksums: GithubReleaseAsset | null } {
  const list = Array.isArray(assets) ? assets : [];
  const archTokens = arch === "x64" || arch === "x86_64"
    ? ["x86_64", "x64", "amd64"]
    : ["arm64", "aarch64"];

  const matchesArch = (name: string) => {
    const low = name.toLowerCase();
    return archTokens.some((tok) => low.includes(tok));
  };

  const checksums =
    list.find((a) => a.name.toLowerCase() === "sha256sums.txt") ||
    list.find((a) => a.name.toLowerCase().includes("sha256")) ||
    null;

  // Prefer .zip for silent in-place atomic swap, then fall back to .dmg
  const zipArch = list.find((a) => a.name.toLowerCase().endsWith(".zip") && matchesArch(a.name));
  const zipAny = list.find((a) => a.name.toLowerCase().endsWith(".zip"));
  const dmgArch = list.find((a) => a.name.toLowerCase().endsWith(".dmg") && matchesArch(a.name));
  const dmgAny = list.find((a) => a.name.toLowerCase().endsWith(".dmg"));

  return {
    installer: zipArch || zipAny || dmgArch || dmgAny || null,
    checksums
  };
}

function resolveCurrentVersion(rootDir: string): string {
  const envVer = process.env.FAN_SOULE_APP_VERSION;
  if (envVer && envVer.trim()) {
    return normalizeVersion(envVer);
  }
  try {
    const pkgPath = path.join(rootDir, "package.json");
    if (fs.existsSync(pkgPath)) {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
      if (pkg?.version) return normalizeVersion(pkg.version);
    }
  } catch {
    // ignore
  }
  return "0.3.0";
}

function resolveAppBundlePath(): { appBundlePath: string | null; canSelfUpdate: boolean } {
  const raw = process.env.FAN_SOULE_APP_PATH?.trim();
  if (!raw || !raw.endsWith(".app") || !fs.existsSync(raw)) {
    return { appBundlePath: null, canSelfUpdate: false };
  }
  const resolved = path.resolve(raw);
  // Only allow in-place self-update when running as a packaged standalone app (has bundled daemon)
  const hasBundledDaemon = fs.existsSync(path.join(resolved, "Contents", "Resources", "fan-soule-daemon"));
  if (!hasBundledDaemon) {
    return { appBundlePath: resolved, canSelfUpdate: false };
  }
  let writable = false;
  try {
    fs.accessSync(path.dirname(resolved), fs.constants.W_OK);
    fs.accessSync(resolved, fs.constants.W_OK);
    writable = true;
  } catch {
    writable = false;
  }
  return { appBundlePath: resolved, canSelfUpdate: writable };
}

function summarizeNotes(body: string | undefined): string {
  if (!body) return "";
  const lines = body
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("```") && !l.startsWith("xattr -cr"));
  return lines.slice(0, 8).join("\n").slice(0, 480);
}

export class AppUpdater {
  private state: UpdateState;
  private inflightCheck: Promise<UpdateState> | null = null;
  private inflightInstall: Promise<{ ok: boolean; restarting?: boolean; error?: string; state: UpdateState }> | null = null;

  constructor(rootDir: string) {
    const currentVersion = resolveCurrentVersion(rootDir);
    const { appBundlePath, canSelfUpdate } = resolveAppBundlePath();
    this.state = {
      status: "idle",
      currentVersion,
      latestVersion: null,
      hasUpdate: false,
      releaseName: null,
      releaseUrl: GITHUB_RELEASES_URL,
      releaseNotes: "",
      publishedAt: null,
      assetName: null,
      assetUrl: null,
      assetSize: null,
      sha256: null,
      progress: 0,
      message: `当前版本 v${currentVersion}`,
      error: null,
      checkedAt: null,
      canSelfUpdate,
      appBundlePath,
      repoUrl: GITHUB_REPO_URL,
      releasesUrl: GITHUB_RELEASES_URL,
      issuesUrl: GITHUB_ISSUES_URL
    };
  }

  getState(): UpdateState {
    return { ...this.state };
  }

  async checkForUpdates(opts: { force?: boolean } = {}): Promise<UpdateState> {
    if (this.inflightCheck) return this.inflightCheck;
    if (
      !opts.force &&
      this.state.checkedAt &&
      Date.now() - this.state.checkedAt < 5 * 60 * 1000 &&
      (this.state.status === "up_to_date" || this.state.status === "available")
    ) {
      return this.getState();
    }

    if (this.state.status === "downloading" || this.state.status === "installing" || this.state.status === "restarting") {
      return this.getState();
    }

    this.state = {
      ...this.state,
      status: "checking",
      error: null,
      message: "正在检查更新…"
    };

    this.inflightCheck = this.runCheck().finally(() => {
      this.inflightCheck = null;
    });
    return this.inflightCheck;
  }

  private async runCheck(): Promise<UpdateState> {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 9000);
      let res: Response;
      try {
        res = await fetch(GITHUB_LATEST_API, {
          headers: {
            Accept: "application/vnd.github+json",
            "User-Agent": `FanSoule/${this.state.currentVersion}`
          },
          signal: controller.signal
        });
      } finally {
        clearTimeout(timeout);
      }

      if (res.status === 404) {
        this.state = {
          ...this.state,
          status: "up_to_date",
          hasUpdate: false,
          latestVersion: this.state.currentVersion,
          releaseUrl: GITHUB_RELEASES_URL,
          checkedAt: Date.now(),
          error: null,
          message: `当前已是最新版本（v${this.state.currentVersion}）`
        };
        return this.getState();
      }

      if (!res.ok) {
        throw new Error(`GitHub API 返回 ${res.status}`);
      }

      const payload = (await res.json()) as GithubReleasePayload;
      const latestVersion = normalizeVersion(payload.tag_name || payload.name);
      const hasUpdate = compareVersions(this.state.currentVersion, latestVersion) < 0;
      const { installer, checksums } = pickReleaseAsset(payload.assets || []);

      let expectedSha256: string | null = null;
      if (hasUpdate && installer && checksums?.browser_download_url) {
        try {
          const sumRes = await fetch(checksums.browser_download_url, {
            headers: { "User-Agent": `FanSoule/${this.state.currentVersion}` }
          });
          if (sumRes.ok) {
            const sums = parseSha256Sums(await sumRes.text());
            expectedSha256 = sums[installer.name] || null;
          }
        } catch {
          expectedSha256 = null;
        }
      }

      this.state = {
        ...this.state,
        status: hasUpdate ? "available" : "up_to_date",
        latestVersion,
        hasUpdate,
        releaseName: payload.name || `v${latestVersion}`,
        releaseUrl: payload.html_url || GITHUB_RELEASES_URL,
        releaseNotes: summarizeNotes(payload.body),
        publishedAt: payload.published_at || null,
        assetName: installer?.name || null,
        assetUrl: installer?.browser_download_url || null,
        assetSize: typeof installer?.size === "number" ? installer.size : null,
        sha256: expectedSha256,
        progress: 0,
        checkedAt: Date.now(),
        error: null,
        message: hasUpdate
          ? `发现新版本 v${latestVersion}（当前 v${this.state.currentVersion}）`
          : `当前已是最新版本（v${this.state.currentVersion}）`
      };
      return this.getState();
    } catch (err: any) {
      const errMsg = err?.name === "AbortError"
        ? "连接 GitHub 超时，请稍后再试"
        : String(err?.message || "检查更新失败");
      this.state = {
        ...this.state,
        status: "error",
        checkedAt: Date.now(),
        error: errMsg,
        message: `检查更新失败：${errMsg}`
      };
      return this.getState();
    }
  }

  async downloadAndInstall(): Promise<{ ok: boolean; restarting?: boolean; error?: string; state: UpdateState }> {
    if (this.inflightInstall) return this.inflightInstall;

    this.inflightInstall = this.runInstall().finally(() => {
      this.inflightInstall = null;
    });
    return this.inflightInstall;
  }

  private async runInstall(): Promise<{ ok: boolean; restarting?: boolean; error?: string; state: UpdateState }> {
    if (!this.state.hasUpdate || !this.state.assetUrl || !this.state.assetName) {
      const checked = await this.checkForUpdates({ force: true });
      if (!checked.hasUpdate) {
        return { ok: false, error: "当前已是最新版本", state: checked };
      }
      if (!checked.assetUrl || !checked.assetName) {
        return { ok: false, error: "该版本未找到可下载的安装包，请前往 GitHub Releases 手动下载", state: checked };
      }
    }

    if (!this.state.canSelfUpdate || !this.state.appBundlePath) {
      const msg = "当前为源码开发模式或应用目录不可写，请前往 GitHub Releases 下载或执行 git pull 更新";
      return { ok: false, error: msg, state: this.getState() };
    }

    if (!this.state.assetName!.toLowerCase().endsWith(".zip")) {
      const msg = "新版本未提供 .zip 自动更新包，请前往 GitHub Releases 下载 DMG 手动安装";
      return { ok: false, error: msg, state: this.getState() };
    }

    const workDir = path.join(os.tmpdir(), `fan-soule-update-${Date.now()}`);
    const zipPath = path.join(workDir, this.state.assetName!);
    const extractDir = path.join(workDir, "extracted");

    try {
      fs.mkdirSync(extractDir, { recursive: true });
      this.state = {
        ...this.state,
        status: "downloading",
        progress: 2,
        error: null,
        message: `正在下载 ${this.state.assetName}…`
      };

      const res = await fetch(this.state.assetUrl!, {
        headers: { "User-Agent": `FanSoule/${this.state.currentVersion}` },
        redirect: "follow"
      });
      if (!res.ok || !res.body) {
        throw new Error(`下载失败（HTTP ${res.status}）`);
      }

      const totalBytes = Number(res.headers.get("content-length") || this.state.assetSize || 0);
      const hasher = crypto.createHash("sha256");
      const out = fs.createWriteStream(zipPath);
      const reader = res.body.getReader();
      let received = 0;

      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (!value) continue;
          const buf = Buffer.from(value);
          hasher.update(buf);
          out.write(buf);
          received += buf.length;
          if (totalBytes > 0) {
            const pct = Math.min(95, Math.max(5, Math.round((received / totalBytes) * 95)));
            this.state = {
              ...this.state,
              progress: pct,
              message: `正在下载更新… ${pct}%`
            };
          }
        }
      } finally {
        await new Promise<void>((resolve, reject) => {
          out.end(() => resolve());
          out.on("error", reject);
        });
      }

      if (this.state.sha256) {
        const actual = hasher.digest("hex").toLowerCase();
        if (actual !== this.state.sha256) {
          throw new Error("安装包 SHA-256 校验未通过，已中止安装");
        }
      }

      this.state = {
        ...this.state,
        status: "installing",
        progress: 96,
        message: "正在解压并验证新版本…"
      };

      const unzip = spawnSync("ditto", ["-x", "-k", zipPath, extractDir], { encoding: "utf8" });
      if (unzip.status !== 0) {
        throw new Error(`解压失败：${(unzip.stderr || "").trim() || "ditto 异常退出"}`);
      }

      const newAppPath = path.join(extractDir, "FanSoule.app");
      const newExec = path.join(newAppPath, "Contents", "MacOS", "FanSoule");
      if (!fs.existsSync(newExec)) {
        throw new Error("更新包结构异常，未找到 FanSoule.app");
      }

      // Clear quarantine flags on the freshly downloaded bundle so macOS launches it cleanly
      spawnSync("xattr", ["-cr", newAppPath], { stdio: "ignore" });

      const targetApp = this.state.appBundlePath;
      const scriptPath = path.join(workDir, "apply-update.sh");
      const backupApp = `${targetApp}.backup-${Date.now()}`;
      const helperScript = `#!/usr/bin/env bash
set -euo pipefail
TARGET_APP="$1"
NEW_APP="$2"
BACKUP_APP="$3"
WORK_DIR="$4"

for _ in $(seq 1 40); do
  if ! pgrep -x "FanSoule" >/dev/null 2>&1; then
    break
  fi
  sleep 0.2
done

mv "$TARGET_APP" "$BACKUP_APP"
if mv "$NEW_APP" "$TARGET_APP"; then
  rm -rf "$BACKUP_APP"
  xattr -cr "$TARGET_APP" >/dev/null 2>&1 || true
  open -n "$TARGET_APP"
else
  mv "$BACKUP_APP" "$TARGET_APP" || true
fi
rm -rf "$WORK_DIR"
`;
      fs.writeFileSync(scriptPath, helperScript, { mode: 0o755 });

      const child = spawn("/bin/bash", [scriptPath, targetApp, newAppPath, backupApp, workDir], {
        detached: true,
        stdio: "ignore"
      });
      child.unref();

      this.state = {
        ...this.state,
        status: "restarting",
        progress: 100,
        message: `新版本 v${this.state.latestVersion} 已就绪，正在重启…`
      };

      return { ok: true, restarting: true, state: this.getState() };
    } catch (err: any) {
      fs.rmSync(workDir, { recursive: true, force: true });
      const errMsg = String(err?.message || "安装更新失败");
      this.state = {
        ...this.state,
        status: "error",
        progress: 0,
        error: errMsg,
        message: `更新失败：${errMsg}`
      };
      return { ok: false, error: errMsg, state: this.getState() };
    }
  }
}
