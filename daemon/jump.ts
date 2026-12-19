export interface WorkWindowOrigin {
  appName: string;
  bundleId?: string;
  titleHint?: string;
  capturedAt: number;
}

export interface ResolvedJumpDescriptor {
  displayName: string;
  appHints: string[];
  bundleId?: string;
  titleHint?: string;
  herdrPaneId?: string;
}

export interface JumpTargetRecord {
  id: string;
  label: string;
  reason: "working" | "done" | "blocked" | "error";
  appHints: string[];
  bundleId?: string;
  titleHint?: string;
  herdrPaneId?: string;
  createdAt: number;
  expiresAt: number;
}

export interface RunningAgentJump {
  id: string;
  status: "working" | "blocked";
  updatedAt: number;
  focusedPane?: boolean;
  target: ResolvedJumpDescriptor;
}

export interface FocusedWindowState {
  appName: string;
  bundleId?: string;
}

const TERMINAL_HINTS = ["kitty", "Ghostty", "WezTerm", "iTerm2", "Warp", "Terminal"];

const TERMINAL_NAME_RE =
  /\b(kitty|ghostty|wezterm|iterm|iterm2|terminal|warp|alacritty|hyper)\b/i;

const TERMINAL_BUNDLE_RE =
  /(net\.kovidgoyal\.kitty|com\.mitchellh\.ghostty|com\.github\.wez\.wezterm|com\.googlecode\.iterm2|com\.apple\.terminal|dev\.warp\.warp-stable|org\.alacritty|co\.zeit\.hyper)/i;

const AGENT_HOST_NAME_RE =
  /\b(kitty|ghostty|wezterm|iterm|iterm2|terminal|warp|alacritty|hyper|cursor|vscode|visual studio code|code|antigravity|windsurf|xcode|zed|neovide|sublime|trae|intellij|pycharm|webstorm|goland|clion|android studio|t3 code|t3code|claude)\b/i;

const AGENT_HOST_BUNDLE_RE =
  /(net\.kovidgoyal\.kitty|com\.mitchellh\.ghostty|com\.github\.wez\.wezterm|com\.googlecode\.iterm2|com\.apple\.terminal|dev\.warp\.warp-stable|com\.microsoft\.vscode|com\.todesktop\.230313mzl4w4u92|com\.apple\.dt\.xcode|com\.jetbrains\.|com\.t3tools\.t3code|antigravity|cursor|windsurf|zed|claude)/i;

export function isTerminalApp(appName: string, bundleId?: string): boolean {
  const name = appName.trim();
  const bid = (bundleId || "").trim();
  if (!name && !bid) return false;
  return TERMINAL_NAME_RE.test(name) || TERMINAL_BUNDLE_RE.test(bid);
}

export function isAgentHostApp(appName: string, bundleId?: string): boolean {
  const name = appName.trim();
  const bid = (bundleId || "").trim();
  if (!name && !bid) return false;
  return AGENT_HOST_NAME_RE.test(name) || AGENT_HOST_BUNDLE_RE.test(bid);
}

export function isAntigravityFamilyAgent(agent: string): boolean {
  const low = String(agent || "").trim().toLowerCase();
  return low === "agy" || low.includes("agy-cli") || low.includes("agy_cli") || low.includes("antigravity");
}

function isCliTerminalAgent(agent: string): boolean {
  const low = String(agent || "").trim().toLowerCase();
  if (!low || low === "claude-desktop" || low === "claude desktop") return false;
  return (
    low === "agy" ||
    low.includes("agy-cli") ||
    low.includes("agy_cli") ||
    low === "pi" ||
    low === "omp" ||
    low.includes("herdr") ||
    low.includes("claude") ||
    low.includes("codex") ||
    low.includes("opencode") ||
    low.includes("gemini") ||
    low.includes("shell") ||
    low.includes("git") ||
    low.includes("terminal")
  );
}

export function isOriginCompatibleWithAgent(
  agent: string | undefined,
  origin: Pick<WorkWindowOrigin, "appName" | "bundleId">
): boolean {
  const low = String(agent || "").trim().toLowerCase();
  if (!low) return isAgentHostApp(origin.appName, origin.bundleId);

  const appLow = origin.appName.trim().toLowerCase();
  const bidLow = (origin.bundleId || "").trim().toLowerCase();

  if (isCliTerminalAgent(low)) {
    return isTerminalApp(origin.appName, origin.bundleId);
  }
  if (low.includes("antigravity")) {
    return appLow.includes("antigravity") || bidLow.includes("antigravity");
  }
  if (low.includes("t3code") || low.includes("t3 code") || low === "t3") {
    return appLow.includes("t3") || bidLow.includes("t3code");
  }
  if (low.includes("cursor")) {
    return appLow.includes("cursor") || bidLow.includes("cursor") || bidLow.includes("230313mzl4w4u92");
  }
  if (low.includes("windsurf")) {
    return appLow.includes("windsurf") || bidLow.includes("windsurf");
  }
  if (low.includes("vscode") || low === "code") {
    return appLow.includes("code") || bidLow.includes("vscode");
  }
  if (low.includes("zed")) {
    return appLow.includes("zed") || bidLow.includes("zed");
  }
  if (low.includes("xcode")) {
    return appLow.includes("xcode") || bidLow.includes("xcode");
  }
  return isAgentHostApp(origin.appName, origin.bundleId);
}

export function inferAppHintsForAgent(agentOrSource: string, explicitApp?: string): string[] {
  const hints: string[] = [];
  if (explicitApp && explicitApp.trim()) {
    hints.push(explicitApp.trim());
  }
  const low = String(agentOrSource || "").trim().toLowerCase();
  if (low.includes("t3code") || low.includes("t3 code") || low === "t3") {
    hints.push("T3 Code (Beta)", "T3 Code");
  } else if (low === "agy" || low.includes("agy-cli") || low.includes("agy_cli")) {
    hints.push(...TERMINAL_HINTS);
  } else if (low.includes("antigravity")) {
    hints.push("Antigravity");
  } else if (low.includes("cursor")) {
    hints.push("Cursor");
  } else if (low.includes("windsurf")) {
    hints.push("Windsurf");
  } else if (low.includes("vscode") || low === "code" || low.includes("copilot")) {
    hints.push("Visual Studio Code", "Code");
  } else if (low.includes("zed")) {
    hints.push("Zed");
  } else if (low.includes("xcode")) {
    hints.push("Xcode");
  } else if (low.includes("claude-desktop") || low === "claude desktop") {
    hints.push("Claude");
  } else if (
    low.includes("herdr") ||
    low.includes("kitty") ||
    low.includes("claude") ||
    low.includes("codex") ||
    low.includes("pi") ||
    low.includes("omp") ||
    low.includes("opencode") ||
    low.includes("gemini") ||
    low.includes("shell") ||
    low.includes("git") ||
    low.includes("terminal")
  ) {
    hints.push(...TERMINAL_HINTS);
  } else if (agentOrSource.trim()) {
    hints.push(agentOrSource.trim());
  }
  return [...new Set(hints)];
}

/**
 * Bind a newly started agent session to the compatible window where the user launched it:
 * 1. If the currently focused window is compatible with `agent`, bind it immediately.
 * 2. Otherwise check `lastWorkWindow` (and `lastTerminalWindow` for CLI agents) within `maxAgeMs`,
 *    so switching from Antigravity -> kitty (or kitty/agy -> Antigravity) never cross-binds the wrong host!
 */
export function captureSessionOrigin(
  currentFocused: WorkWindowOrigin | null,
  lastWorkWindow: WorkWindowOrigin | null,
  nowMs = Date.now(),
  maxAgeMs = 35_000,
  agent?: string,
  lastTerminalWindow?: WorkWindowOrigin | null
): WorkWindowOrigin | undefined {
  if (currentFocused && isOriginCompatibleWithAgent(agent, currentFocused)) {
    return { ...currentFocused, capturedAt: nowMs };
  }
  if (
    lastWorkWindow &&
    nowMs - lastWorkWindow.capturedAt <= maxAgeMs &&
    isOriginCompatibleWithAgent(agent, lastWorkWindow)
  ) {
    return { ...lastWorkWindow };
  }
  if (
    lastTerminalWindow &&
    nowMs - lastTerminalWindow.capturedAt <= maxAgeMs &&
    isOriginCompatibleWithAgent(agent, lastTerminalWindow)
  ) {
    return { ...lastTerminalWindow };
  }
  return undefined;
}

export function resolveJumpTargetForAgent(
  agent: string,
  origin?: WorkWindowOrigin
): ResolvedJumpDescriptor {
  const lowAgent = String(agent || "").trim().toLowerCase();
  const baseName = lowAgent === "antigravity" ? "Antigravity" : (agent.trim() || "Agent");

  if (origin && origin.appName.trim()) {
    const host = origin.appName.trim();
    const hostLow = host.toLowerCase();
    const isAgAgent = lowAgent.includes("antigravity") || lowAgent === "agy" || lowAgent.includes("agy-cli");
    let displayName = baseName;
    if (isAgAgent) {
      displayName = hostLow.includes("antigravity") ? "Antigravity" : `agy · ${host}`;
    } else if (!hostLow.includes(lowAgent) && !lowAgent.includes(hostLow)) {
      displayName = `${baseName} · ${host}`;
    }
    return {
      displayName,
      appHints: [host],
      bundleId: origin.bundleId || undefined,
      titleHint: origin.titleHint || undefined
    };
  }

  return {
    displayName: baseName,
    appHints: inferAppHintsForAgent(agent)
  };
}

export function matchesFocusedWindow(
  target: { appHints: string[]; bundleId?: string },
  focused: FocusedWindowState
): boolean {
  if (target.bundleId && focused.bundleId && focused.bundleId.toLowerCase() === target.bundleId.toLowerCase()) {
    return true;
  }
  const cur = focused.appName.trim().toLowerCase();
  if (!cur || target.appHints.length === 0) return false;
  return target.appHints.some((h) => {
    const hl = h.trim().toLowerCase();
    return Boolean(hl) && (cur === hl || cur.includes(hl) || hl.includes(cur));
  });
}

function runningAgentToJumpTarget(r: RunningAgentJump, nowMs: number): JumpTargetRecord {
  const suffix = r.status === "blocked" ? "等审批" : "思考中";
  const base = r.target.displayName.trim() || "Agent";
  const label = (base.includes(suffix) ? base : `${base} ${suffix}`).slice(0, 26);
  return {
    id: `running:${r.id}`,
    label,
    reason: r.status === "blocked" ? "blocked" : "working",
    appHints: r.target.appHints,
    bundleId: r.target.bundleId,
    titleHint: r.target.titleHint ? r.target.titleHint.slice(0, 40) : undefined,
    herdrPaneId: r.target.herdrPaneId,
    createdAt: r.updatedAt,
    expiresAt: nowMs + 60_000
  };
}

function isRunningFocused(r: RunningAgentJump, focused: FocusedWindowState): boolean {
  if (r.target.herdrPaneId) {
    return Boolean(r.focusedPane) && matchesFocusedWindow(r.target, focused);
  }
  return matchesFocusedWindow(r.target, focused);
}

/**
 * Pick the jump target when user invokes jump-back (pill click or Cmd+. hotkey):
 * 1. Explicit unexpired alert (`active`)
 * 2. Background running/blocked AI (not currently focused) — lets you jump right back to thinking AI!
 * 3. Recent `lastJump` (within maxAgeMs) if not currently focused
 * 4. Any running/blocked AI (even if app is focused, e.g. another Herdr pane)
 * 5. Recent `lastWorkWindow` (within maxAgeMs) if not currently focused — covers early seconds before first telemetry row
 * 6. Recent `lastJump` even if already focused
 */
export function pickFocusJumpTarget(params: {
  active: JumpTargetRecord | null;
  running: RunningAgentJump[];
  lastJump: JumpTargetRecord | null;
  lastWorkWindow: WorkWindowOrigin | null;
  focused: FocusedWindowState;
  allowRecent: boolean;
  nowMs?: number;
  maxAgeMs?: number;
}): JumpTargetRecord | null {
  const now = params.nowMs ?? Date.now();
  const maxAgeMs = params.maxAgeMs ?? 15 * 60 * 1000;

  if (params.active && now < params.active.expiresAt) {
    return params.active;
  }

  const validRunning = [...params.running]
    .filter((r) => r.target.appHints.length > 0 || Boolean(r.target.herdrPaneId))
    .sort((a, b) => (a.status === "blocked" ? 0 : 1) - (b.status === "blocked" ? 0 : 1) || b.updatedAt - a.updatedAt);

  const bgRunning = validRunning.find((r) => !isRunningFocused(r, params.focused));
  if (bgRunning) {
    return runningAgentToJumpTarget(bgRunning, now);
  }

  if (!params.allowRecent) return null;

  const recentLast =
    params.lastJump && now - params.lastJump.createdAt <= maxAgeMs ? params.lastJump : null;
  if (recentLast && !matchesFocusedWindow(recentLast, params.focused)) {
    return recentLast;
  }

  if (validRunning.length > 0) {
    return runningAgentToJumpTarget(validRunning[0], now);
  }

  if (
    params.lastWorkWindow &&
    params.lastWorkWindow.appName.trim() &&
    now - params.lastWorkWindow.capturedAt <= maxAgeMs
  ) {
    const lwTarget = {
      appHints: [params.lastWorkWindow.appName.trim()],
      bundleId: params.lastWorkWindow.bundleId
    };
    if (!matchesFocusedWindow(lwTarget, params.focused)) {
      return {
        id: `work:${params.lastWorkWindow.capturedAt}`,
        label: params.lastWorkWindow.appName.trim().slice(0, 26),
        reason: "working",
        appHints: lwTarget.appHints,
        bundleId: params.lastWorkWindow.bundleId,
        titleHint: params.lastWorkWindow.titleHint ? params.lastWorkWindow.titleHint.slice(0, 40) : undefined,
        createdAt: params.lastWorkWindow.capturedAt,
        expiresAt: now + 60_000
      };
    }
  }

  return recentLast;
}
