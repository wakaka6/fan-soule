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
}

const TERMINAL_HINTS = ["kitty", "Ghostty", "WezTerm", "iTerm2", "Warp", "Terminal"];

const AGENT_HOST_NAME_RE =
  /\b(kitty|ghostty|wezterm|iterm|iterm2|terminal|warp|alacritty|hyper|cursor|vscode|visual studio code|code|antigravity|windsurf|xcode|zed|neovide|sublime|trae|intellij|pycharm|webstorm|goland|clion|android studio|t3 code|t3code|claude)\b/i;

const AGENT_HOST_BUNDLE_RE =
  /(net\.kovidgoyal\.kitty|com\.mitchellh\.ghostty|com\.github\.wez\.wezterm|com\.googlecode\.iterm2|com\.apple\.terminal|dev\.warp\.warp-stable|com\.microsoft\.vscode|com\.todesktop\.230313mzl4w4u92|com\.apple\.dt\.xcode|com\.jetbrains\.|com\.t3tools\.t3code|antigravity|cursor|windsurf|zed|claude)/i;

export function isAgentHostApp(appName: string, bundleId?: string): boolean {
  const name = appName.trim();
  const bid = (bundleId || "").trim();
  if (!name && !bid) return false;
  return AGENT_HOST_NAME_RE.test(name) || AGENT_HOST_BUNDLE_RE.test(bid);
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
 * Bind a newly started agent session to the window where the user launched it:
 * 1. If the currently focused window is an agent host (terminal / IDE / Antigravity), bind it immediately.
 * 2. Otherwise, if the user switched away within `maxAgeMs` (e.g. hit Enter then jumped to Chrome
 *    before Magpie's 2s poll noticed the request), bind `lastWorkWindow`.
 */
export function captureSessionOrigin(
  currentFocused: WorkWindowOrigin | null,
  lastWorkWindow: WorkWindowOrigin | null,
  nowMs = Date.now(),
  maxAgeMs = 35_000
): WorkWindowOrigin | undefined {
  if (currentFocused && isAgentHostApp(currentFocused.appName, currentFocused.bundleId)) {
    return { ...currentFocused, capturedAt: nowMs };
  }
  if (lastWorkWindow && nowMs - lastWorkWindow.capturedAt <= maxAgeMs) {
    return { ...lastWorkWindow };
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
