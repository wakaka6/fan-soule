import { describe, expect, test } from "bun:test";
import {
  captureSessionOrigin,
  inferAppHintsForAgent,
  isAgentHostApp,
  isAntigravityFamilyAgent,
  pickFocusJumpTarget,
  resolveJumpTargetForAgent,
  type JumpTargetRecord,
  type RunningAgentJump,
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

  test("Cmd+. jumps back to background thinking AI without needing a floating pill", () => {
    const now = 1_700_000_000_000;
    const running: RunningAgentJump[] = [
      {
        id: "magpie:antigravity:a5ba",
        status: "working",
        updatedAt: now - 3000,
        target: {
          displayName: "agy · Ghostty",
          appHints: ["Ghostty"],
          bundleId: "com.mitchellh.ghostty",
          titleHint: "fan-soule"
        }
      },
      {
        id: "t3code:thread-1",
        status: "working",
        updatedAt: now - 1000,
        target: {
          displayName: "T3·Fix auth",
          appHints: ["T3 Code (Beta)", "T3 Code"],
          bundleId: "com.t3tools.t3code"
        }
      }
    ];

    const chrome = { appName: "Google Chrome", bundleId: "com.google.Chrome" };
    const fromChrome = pickFocusJumpTarget({
      active: null,
      running,
      lastJump: null,
      lastWorkWindow: null,
      focused: chrome,
      allowRecent: true,
      nowMs: now
    });
    expect(fromChrome?.bundleId).toBe("com.t3tools.t3code");

    const t3Focused = { appName: "T3 Code (Beta)", bundleId: "com.t3tools.t3code" };
    const fromT3 = pickFocusJumpTarget({
      active: null,
      running,
      lastJump: null,
      lastWorkWindow: null,
      focused: t3Focused,
      allowRecent: true,
      nowMs: now
    });
    expect(fromT3?.bundleId).toBe("com.mitchellh.ghostty");
  });

  test("falls back to recent lastWorkWindow during early thinking seconds before Magpie logs first row", () => {
    const now = 1_700_000_000_000;
    const lastWork: WorkWindowOrigin = {
      appName: "Antigravity",
      bundleId: "com.google.antigravity",
      titleHint: "fan-soule",
      capturedAt: now - 5000
    };
    const chrome = { appName: "Google Chrome", bundleId: "com.google.Chrome" };
    const target = pickFocusJumpTarget({
      active: null,
      running: [],
      lastJump: null,
      lastWorkWindow: lastWork,
      focused: chrome,
      allowRecent: true,
      nowMs: now
    });
    expect(target?.appHints).toEqual(["Antigravity"]);
    expect(target?.bundleId).toBe("com.google.antigravity");
  });

  test("prefers explicit finished alert over running AI when both exist", () => {
    const now = 1_700_000_000_000;
    const activeDone: JumpTargetRecord = {
      id: "done-1",
      label: "Antigravity 完工",
      reason: "done",
      appHints: ["Antigravity"],
      bundleId: "com.google.antigravity",
      createdAt: now - 2000,
      expiresAt: now + 50_000
    };
    const running: RunningAgentJump[] = [
      {
        id: "t3code:thread-2",
        status: "working",
        updatedAt: now - 500,
        target: {
          displayName: "T3 Code",
          appHints: ["T3 Code (Beta)", "T3 Code"],
          bundleId: "com.t3tools.t3code"
        }
      }
    ];
    const chrome = { appName: "Google Chrome", bundleId: "com.google.Chrome" };
    const picked = pickFocusJumpTarget({
      active: activeDone,
      running,
      lastJump: activeDone,
      lastWorkWindow: null,
      focused: chrome,
      allowRecent: true,
      nowMs: now
    });
    expect(picked?.id).toBe("done-1");
  });

  test("prevents cross-host misbinding between Antigravity GUI, agy CLI terminal, and T3 Code", () => {
    const now = 1_700_000_000_000;
    const kitty: WorkWindowOrigin = {
      appName: "kitty",
      bundleId: "net.kovidgoyal.kitty",
      titleHint: "agy",
      capturedAt: now - 3000
    };
    const agGui: WorkWindowOrigin = {
      appName: "Antigravity",
      bundleId: "com.google.antigravity",
      titleHint: "fan-soule",
      capturedAt: now
    };
    const t3: WorkWindowOrigin = {
      appName: "T3 Code (Beta)",
      bundleId: "com.t3tools.t3code",
      capturedAt: now
    };

    // 1. User launches Antigravity GUI task and immediately switches to kitty or T3 Code:
    //    must NOT bind Antigravity to kitty or T3 Code!
    const agOriginInKitty = captureSessionOrigin(kitty, kitty, now, 35_000, "antigravity", kitty);
    expect(agOriginInKitty).toBeUndefined();
    expect(resolveJumpTargetForAgent("antigravity", agOriginInKitty).appHints).toEqual(["Antigravity"]);

    const agOriginInT3 = captureSessionOrigin(t3, t3, now, 35_000, "antigravity", kitty);
    expect(agOriginInT3).toBeUndefined();

    // 2. User runs `agy` CLI in kitty and immediately switches to Antigravity GUI:
    //    must bind to `lastTerminalWindow` (kitty), NOT Antigravity GUI!
    const agyOrigin = captureSessionOrigin(agGui, agGui, now, 35_000, "agy", kitty);
    expect(agyOrigin?.appName).toBe("kitty");
    const agyTarget = resolveJumpTargetForAgent("agy", agyOrigin);
    expect(agyTarget.displayName).toBe("agy · kitty");
    expect(agyTarget.appHints).toEqual(["kitty"]);

    // 3. Both `antigravity` and `agy` belong to Antigravity family for instant settle detection
    expect(isAntigravityFamilyAgent("antigravity")).toBe(true);
    expect(isAntigravityFamilyAgent("agy")).toBe(true);
    expect(isAntigravityFamilyAgent("claude")).toBe(false);
  });
});
