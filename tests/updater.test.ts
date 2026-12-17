import { describe, expect, test } from "bun:test";
import path from "node:path";
import {
  AppUpdater,
  GITHUB_REPO_URL,
  compareVersions,
  normalizeVersion,
  parseSha256Sums,
  pickReleaseAsset
} from "../daemon/updater.ts";

describe("AppUpdater & Semver Release Helpers", () => {
  test("normalizes and compares semantic versions accurately", () => {
    expect(normalizeVersion("v0.2.0")).toBe("0.2.0");
    expect(compareVersions("0.2.0", "v0.2.0")).toBe(0);
    expect(compareVersions("0.2.0", "0.2.1")).toBe(-1);
    expect(compareVersions("0.2.9", "0.10.0")).toBe(-1);
    expect(compareVersions("1.0.0", "0.9.9")).toBe(1);
    expect(compareVersions("0.3.0-beta.1", "0.3.0")).toBe(-1);
    expect(compareVersions("0.3.0", "0.3.0-rc.1")).toBe(1);
  });

  test("parses SHA256SUMS.txt lines cleanly", () => {
    const hashA = "a".repeat(64);
    const hashB = "B".repeat(64);
    const parsed = parseSha256Sums(
      `${hashA}  FanSoule-v0.3.0-macos-arm64.zip\n${hashB} *FanSoule-v0.3.0-macos-arm64.dmg\n`
    );
    expect(parsed["FanSoule-v0.3.0-macos-arm64.zip"]).toBe(hashA);
    expect(parsed["FanSoule-v0.3.0-macos-arm64.dmg"]).toBe("b".repeat(64));
  });

  test("picks architecture-matched .zip over .dmg and detects SHA256SUMS", () => {
    const assets = [
      { name: "FanSoule-v0.3.0-macos-arm64.dmg", browser_download_url: "https://example.com/arm64.dmg", size: 100 },
      { name: "FanSoule-v0.3.0-macos-x64.zip", browser_download_url: "https://example.com/x64.zip", size: 95 },
      { name: "FanSoule-v0.3.0-macos-arm64.zip", browser_download_url: "https://example.com/arm64.zip", size: 90 },
      { name: "SHA256SUMS.txt", browser_download_url: "https://example.com/SHA256SUMS.txt", size: 10 }
    ];
    const arm = pickReleaseAsset(assets, "arm64");
    expect(arm.installer?.name).toBe("FanSoule-v0.3.0-macos-arm64.zip");
    expect(arm.checksums?.name).toBe("SHA256SUMS.txt");

    const x64 = pickReleaseAsset(assets, "x64");
    expect(x64.installer?.name).toBe("FanSoule-v0.3.0-macos-x64.zip");
  });

  test("initializes updater state with current package version and repo URL", () => {
    const root = path.resolve(import.meta.dir, "..");
    const updater = new AppUpdater(root);
    const st = updater.getState();
    expect(st.currentVersion).toMatch(/^\d+\.\d+\.\d+/);
    expect(st.repoUrl).toBe(GITHUB_REPO_URL);
    expect(st.status).toBe("idle");
  });
});
