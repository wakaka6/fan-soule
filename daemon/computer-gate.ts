/**
 * Pure, zero-I/O safety gate, RepeatGuard, and compact LLM formatter for Computer Use.
 */

export type GateVerdict = "allow" | "confirm" | "deny";

export interface GateDecision {
  verdict: GateVerdict;
  reason: string;
}

export interface AxElement {
  ref: number;
  role: string;
  name?: string;
  value?: string;
  enabled: boolean;
  frame: [number, number, number, number];
  dialog?: string;
  layer?: string;
}

export interface ObserveResult {
  ok: boolean;
  observeId?: number;
  app?: string;
  bundleId?: string;
  pid?: number;
  windowTitle?: string;
  pageText?: string;
  scrollPct?: number;
  elements?: AxElement[];
  truncated?: boolean;
  windows?: Array<{ app: string; bundleId: string; pid: number; title: string }>;
  axMs?: number;
  elapsedMs?: number;
  screenshot?: {
    mime: string;
    width: number;
    height: number;
    captureMs: number;
    base64: string;
  };
  screenshotSkipped?: string;
  screenshotError?: string;
  error?: string;
  hint?: string;
}

export interface ActParams {
  action: "press" | "click" | "type" | "key" | "scroll" | "open" | "wait";
  app?: string;
  ref?: number;
  observeId?: number;
  x?: number;
  y?: number;
  text?: string;
  keys?: string[];
  dx?: number;
  dy?: number;
  ms?: number;
  target?: string;
  activate?: boolean;
  forceConfirm?: boolean;
}

export interface ActResult {
  ok: boolean;
  via?: string;
  app?: string;
  windowTitle?: string;
  value?: string;
  waitedMs?: number;
  scrollBefore?: number;
  scrollAfter?: number;
  moved?: boolean;
  elapsedMs?: number;
  error?: string;
  detail?: string;
  gate?: GateDecision;
}

const BLOCKED_BUNDLES = new Set([
  "com.apple.securityagent",
  "com.apple.localauthentication.uiagent",
  "com.apple.coreservices.uiagent",
  "com.apple.coreservicesuiagent",
  "com.apple.usernotificationcenter"
]);

const TERMINAL_APPS = new Set([
  "terminal",
  "iterm",
  "iterm2",
  "warp",
  "kitty",
  "alacritty",
  "wezterm",
  "ghostty",
  "hyper",
  "com.apple.terminal",
  "com.googlecode.iterm2",
  "dev.warp.warp-stable",
  "net.kovidgoyal.kitty"
]);

const DENY_CHORDS: string[][] = [
  ["cmd", "control", "q"],
  ["cmd", "q", "shift"],
  ["cmd", "option", "q", "shift"],
  ["cmd", "escape", "option"],
  ["cmd", "escape", "option", "shift"]
];

const CONFIRM_CHORDS: string[][] = [
  ["cmd", "q"],
  ["cmd", "w"],
  ["cmd", "shift", "w"],
  ["backspace", "cmd"],
  ["delete", "shift"],
  ["cmd", "return"],
  ["control", "return"]
];

const DENY_SHELL_RE =
  /(?:rm\s+-[a-z]*r[a-z]*f|rm\s+-[a-z]*f[a-z]*r|\bsudo\b|\bmkfs\b|\bdd\s+if=|:\(\)\s*\{|\bdiskutil\s+erase|\bcsrutil\s+disable|\b(?:curl|wget)\b[^\r\n]*\|\s*(?:sudo\s+)?(?:ba|z|da|k|a|c|tc|fi)?sh\b|\b(?:curl|wget)\b[^\r\n]*\|\s*(?:python[0-9.]*|perl|ruby|node|osascript)\b)/i;

const SENSITIVE_EN_RE =
  /\b(send(?:s|ing)?|submit(?:s|ting)?|delet(?:e|es|ing)|remov(?:e|es|ing)|eras(?:e|es|ing)|trash|empty\s+trash|permanently|uninstall|buy(?:s|ing)?|purchas(?:e|es|ing)|pay(?:s|ing)?|checkout|place\s+order|order\s+now|transfer|publish(?:es|ing)?|post(?:s|ing)?|sign[\s-]*in|log[\s-]*in|password|passcode|authoriz(?:e|ing)|approv(?:e|ing)|unsubscrib(?:e|ing))\b/i;

const SENSITIVE_ZH_RE =
  /(发送|發送|提交|删除|刪除|移除|清空废纸篓|清空回收站|支付|付款|购买|購買|下单|转账|轉帳|发布|發布|登录|登入|密码|密碼|授权|授權|退订|取消订阅|取消訂閱|卸载|注销)/;

const SAFE_BACKOUT_RE =
  /^(cancel|no|not now|close|back|dismiss|never mind|取消|关闭|關閉|否|返回|暂不|不了)$/i;

function normalizeKeyName(raw: string): string {
  const k = raw.trim().toLowerCase();
  if (k === "command" || k === "meta" || k === "super" || k === "rightcmd") return "cmd";
  if (k === "ctrl" || k === "rightcontrol") return "control";
  if (k === "alt" || k === "opt" || k === "rightoption") return "option";
  if (k === "rightshift") return "shift";
  if (k === "esc") return "escape";
  if (k === "enter") return "return";
  if (k === "del") return "delete";
  return k;
}

export function normalizeChordKey(keys: string[]): string {
  return Array.from(new Set(keys.map(normalizeKeyName).filter(Boolean))).sort().join("+");
}

function isSensitiveLabel(text: string): boolean {
  const clean = text.trim();
  if (!clean || SAFE_BACKOUT_RE.test(clean)) return false;
  return SENSITIVE_EN_RE.test(clean) || SENSITIVE_ZH_RE.test(clean);
}

function isTerminalApp(app?: string, bundleId?: string): boolean {
  const a = (app || "").trim().toLowerCase();
  const b = (bundleId || "").trim().toLowerCase();
  return TERMINAL_APPS.has(a) || TERMINAL_APPS.has(b);
}

export function evaluateSafetyGate(
  params: ActParams,
  ctx: { app?: string; bundleId?: string; element?: AxElement | null } = {}
): GateDecision {
  const bundle = (ctx.bundleId || "").trim().toLowerCase();
  const appName = (ctx.app || params.app || "").trim();
  if (bundle && BLOCKED_BUNDLES.has(bundle)) {
    return { verdict: "deny", reason: "禁止操作 macOS 系统认证或权限弹窗" };
  }

  if (params.action === "key") {
    const keys = Array.isArray(params.keys) ? params.keys : [];
    const norm = normalizeChordKey(keys);
    if (!norm) return { verdict: "deny", reason: "空按键组合" };
    if (DENY_CHORDS.some((c) => c.join("+") === norm)) {
      return { verdict: "deny", reason: `禁止执行系统锁屏/注销快捷键 (${norm})` };
    }
    if (CONFIRM_CHORDS.some((c) => c.join("+") === norm)) {
      return { verdict: "confirm", reason: `涉及关闭/删除/快捷发送组合键 (${norm})` };
    }
    if (isTerminalApp(appName, bundle) && (norm.includes("return") || norm.includes("control+c"))) {
      return { verdict: "confirm", reason: `在终端 (${appName}) 中执行命令按键 (${norm})` };
    }
    return { verdict: "allow", reason: "普通快捷键" };
  }

  if (params.action === "type") {
    const text = String(params.text || "");
    if (DENY_SHELL_RE.test(text)) {
      return { verdict: "deny", reason: "检测到高危破坏性 Shell 命令文本，已硬拒绝" };
    }
    if (isTerminalApp(appName, bundle)) {
      return { verdict: "confirm", reason: `向终端应用 (${appName}) 输入命令文本` };
    }
    if (text.includes("\n") || text.includes("\r")) {
      return { verdict: "confirm", reason: "输入包含换行符（在聊天窗或表单中可能直接发送/提交）" };
    }
    if (ctx.element && (isSensitiveLabel(ctx.element.name || "") || isSensitiveLabel(ctx.element.dialog || ""))) {
      return { verdict: "confirm", reason: `目标输入框涉及敏感操作 (${ctx.element.name || ctx.element.dialog})` };
    }
    return { verdict: "allow", reason: "单行普通文本输入" };
  }

  if (params.action === "press" || params.action === "click") {
    const el = ctx.element;
    if (el) {
      if (el.role === "AXSecureTextField") {
        return { verdict: "deny", reason: "禁止操作密码输入框" };
      }
      const label = (el.name || "").trim();
      const dlg = (el.dialog || "").trim();
      if (isSensitiveLabel(label)) {
        return { verdict: "confirm", reason: `目标控件「${label.slice(0, 32)}」属于敏感操作` };
      }
      if (dlg && !SAFE_BACKOUT_RE.test(label) && isSensitiveLabel(dlg)) {
        return { verdict: "confirm", reason: `敏感弹窗确认「${dlg.slice(0, 40)}」` };
      }
    }
    if (params.forceConfirm) {
      return { verdict: "confirm", reason: "模型主动请求确认" };
    }
    return { verdict: "allow", reason: "普通后台点击" };
  }

  if (params.action === "open" || params.action === "scroll" || params.action === "wait") {
    return { verdict: "allow", reason: "导航或等待操作" };
  }

  return { verdict: "deny", reason: `未知动作: ${params.action}` };
}

/** DeskDive-style 4x identical action loop circuit breaker. */
export class RepeatGuard {
  private lastKey = "";
  private lastPoint: { app: string; x: number; y: number } | null = null;
  private streak = 0;
  private readonly limit: number;

  constructor(limit = 4) {
    this.limit = limit;
  }

  check(params: ActParams, app = ""): boolean {
    if (params.action === "scroll" || params.action === "wait") {
      // Allow deliberate multi-screen scrolling (break only after 6 identical scrolls in a row).
      const key = `${params.action}:${app}:${params.dy ?? 0}:${params.dx ?? 0}`;
      this.lastPoint = null;
      this.streak = key === this.lastKey ? this.streak + 1 : 1;
      this.lastKey = key;
      return this.streak >= this.limit + 2;
    }

    const isPointClick =
      (params.action === "press" || params.action === "click") &&
      params.ref == null &&
      typeof params.x === "number" &&
      typeof params.y === "number";

    if (isPointClick) {
      const cur = { app, x: params.x as number, y: params.y as number };
      if (
        this.lastPoint &&
        this.lastPoint.app === cur.app &&
        Math.abs(this.lastPoint.x - cur.x) <= 16 &&
        Math.abs(this.lastPoint.y - cur.y) <= 16
      ) {
        this.streak += 1;
      } else {
        this.streak = 1;
      }
      this.lastPoint = cur;
      this.lastKey = "";
      return this.streak >= this.limit;
    }

    const key = JSON.stringify({
      a: params.action,
      app,
      r: params.ref ?? null,
      t: params.text ?? null,
      k: params.keys ? normalizeChordKey(params.keys) : null,
      tg: params.target ?? null
    });
    this.lastPoint = null;
    if (key === this.lastKey) {
      this.streak += 1;
    } else {
      this.lastKey = key;
      this.streak = 1;
    }
    return this.streak >= this.limit;
  }

  reset(): void {
    this.lastKey = "";
    this.lastPoint = null;
    this.streak = 0;
  }
}

export function formatObserveForLlm(res: ObserveResult): string {
  if (!res.ok) {
    return `观测失败: ${res.error || "unknown"}${res.hint ? ` (${res.hint})` : ""}`;
  }
  const lines: string[] = [];
  const scrollInfo = typeof res.scrollPct === "number" ? ` | 滚动位置: ${res.scrollPct}%` : "";
  lines.push(
    `[observe #${res.observeId}] 应用: ${res.app || "?"}` +
      (res.windowTitle ? ` | 窗口: ${res.windowTitle}` : "") +
      scrollInfo +
      ` | 耗时: ${res.elapsedMs ?? res.axMs ?? 0}ms`
  );
  if (res.pageText && res.pageText.trim()) {
    lines.push("--- 当前视口可读文本 ---");
    lines.push(res.pageText.trim().slice(0, 2600));
    lines.push("--- 当前视口可交互控件 ---");
  }
  const els = res.elements || [];
  if (els.length === 0) {
    lines.push("（未读取到可用 AX 控件；若页面正在加载请先 wait(1000) 再 observe，或传 with_screenshot=true 看图）");
  } else {
    for (const el of els) {
      const roleShort = el.role.replace(/^AX/, "");
      const parts: string[] = [`#${el.ref} [${roleShort}]`];
      if (el.name) parts.push(`"${el.name}"`);
      if (el.value && el.value !== el.name) parts.push(`val="${el.value}"`);
      if (!el.enabled) parts.push("(disabled)");
      if (el.layer) parts.push(`(${el.layer})`);
      if (el.dialog) parts.push(`dialog="${el.dialog.slice(0, 60)}"`);
      lines.push(parts.join(" "));
    }
    if (res.truncated) lines.push("…(列表已按预算截断，优先展示当前视口主内容与顶层控件)");
  }
  if (res.screenshot) {
    lines.push(`[已附带单帧截图 ${res.screenshot.width}x${res.screenshot.height}，耗时 ${res.screenshot.captureMs}ms]`);
  } else if (res.screenshotSkipped) {
    lines.push(`[已跳过截图: ${res.screenshotSkipped}（检测到密码输入保护）]`);
  } else if (res.screenshotError) {
    lines.push(`[截图失败: ${res.screenshotError}]`);
  }
  if (res.windows && res.windows.length > 0) {
    const names = res.windows.slice(0, 8).map((w) => w.app).filter(Boolean);
    if (names.length > 0) lines.push(`可见窗口: ${names.join(", ")}`);
  }
  return lines.join("\n");
}

export function summarizeAction(params: ActParams, app: string, el?: AxElement | null): string {
  switch (params.action) {
    case "press":
    case "click":
      return el?.name ? `点击「${el.name.slice(0, 28)}」(${app})` : `点击 #${params.ref ?? `${params.x},${params.y}`} (${app})`;
    case "type":
      return `在 ${app} 输入「${String(params.text || "").slice(0, 32)}」`;
    case "key":
      return `在 ${app} 按下 ${(params.keys || []).join("+")}`;
    case "scroll":
      return `翻页滚动 ${app}`;
    case "wait":
      return `等待页面就绪 (${params.ms ?? 800}ms)`;
    case "open":
      return `打开 ${params.target || ""}`;
    default:
      return `${params.action} (${app})`;
  }
}
