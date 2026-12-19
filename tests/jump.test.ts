import { describe, expect, test } from "bun:test";
import {
  captureSessionOrigin,
  inferAppHintsForAgent,
  isAgentHostApp,
  resolveJumpTargetForAgent,
  type WorkWindowOrigin
} from "../daemon/jump.ts";

describe("Origin Window Binding & Jump-Back Resolution", () => {
  test("recognizes terminals, IDEs, and Antigravity as agent hosts while ignoring browsers/chat apps", () => {
    expect(isAgentHostApp("Ghostty", "com.mitchellh.ghostty")).toBe(true);
    expect(isAgentHostApp("kitty", "net.kovidgoyal.kitty")).toBe(true);
    expect(isAgentHostApp("Cursor", "com.todesktop.230313mzl4w4u92")).toBe(true);
    expect(isAgentHostApp("Antigravity", "com.google.antigravity")).toBe(true);
    expect(isAgentHostApp("Google Chrome", "com.google.Chrome")).toBe(false);
    expect(isAgentHostApp("Feishu", "com.electron.lark")).toBe(false);
  });

  test("binds terminal origin when user runs agy CLI in Ghostty and switches to Chrome before Magpie polls", () => {
    const now = 1_700_000_000_000;
    const lastWork: WorkWindowOrigin = {
      appName: "Ghostty",
      bundleId: "com.mitchellh.ghostty",
      titleHint: "fan-soule — agy",
      capturedAt: now - 4000
    };
    const chromeNow: WorkWindowOrigin = {
      appName: "Google Chrome",
      bundleId: "com.google.Chrome",
      titleHint: "GitHub",
      capturedAt: now
    };

    const origin = captureSessionOrigin(chromeNow, lastWork, now);
    expect(origin?.appName).toBe("Ghostty");
    expect(origin?.bundleId).toBe("com.mitchellh.ghostty");

    // Even if Magpie reports agent="antigravity", jump-back targets Ghostty, NOT Antigravity GUI!
    const target = resolveJumpTargetForAgent("antigravity", origin);
    expect(target.displayName).toBe("agy · Ghostty");
    expect(target.appHints).toEqual(["Ghostty"]);
    expect(target.bundleId).toBe("com.mitchellh.ghostty");
    expect(target.titleHint).toBe("fan-soule — agy");
  });

  test("keeps Antigravity desktop GUI target when launched directly from Antigravity", () => {
    const now = 1_700_000_000_000;
    const agNow: WorkWindowOrigin = {
      appName: "Antigravity",
      bundleId: "com.google.antigravity",
      titleHint: "fan-soule",
      capturedAt: now
    };

    const origin = captureSessionOrigin(agNow, null, now);
    const target = resolveJumpTargetForAgent("antigravity", origin);
    expect(target.displayName).toBe("Antigravity");
    expect(target.appHints).toEqual(["Antigravity"]);
    expect(target.bundleId).toBe("com.google.antigravity");
  });

  test("separates agy/agy-cli fallback (terminals) from desktop antigravity fallback", () => {
    const cliHints = inferAppHintsForAgent("agy");
    expect(cliHints).toContain("Ghostty");
    expect(cliHints).toContain("Terminal");
    expect(cliHints).not.toContain("Antigravity");

    const cli2Hints = inferAppHintsForAgent("agy-cli");
    expect(cli2Hints).not.toContain("Antigravity");

    const guiHints = inferAppHintsForAgent("antigravity");
    expect(guiHints).toEqual(["Antigravity"]);
  });

  test("ignores stale lastWorkWindow older than maxAgeMs when currently in a non-host app", () => {
    const now = 1_700_000_000_000;
    const staleWork: WorkWindowOrigin = {
      appName: "kitty",
      bundleId: "net.kovidgoyal.kitty",
      capturedAt: now - 120_000
    };
    const safariNow: WorkWindowOrigin = {
      appName: "Safari",
      bundleId: "com.apple.Safari",
      capturedAt: now
    };
    expect(captureSessionOrigin(safariNow, staleWork, now)).toBeUndefined();
  });
});
