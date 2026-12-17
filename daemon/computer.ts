/**
 * Platform-agnostic Computer Use Runtime:
 * - Coordinates host transport (/host-ws), toggle state, RepeatGuard, physical-UI-only confirmation lock, and drift fencing.
 */

import {
  RepeatGuard,
  evaluateSafetyGate,
  formatObserveForLlm,
  normalizeChordKey,
  summarizeAction,
  type ActParams,
  type ActResult,
  type AxElement,
  type GateDecision,
  type GateVerdict,
  type ObserveResult
} from "./computer-gate.ts";

export {
  RepeatGuard,
  evaluateSafetyGate,
  formatObserveForLlm,
  normalizeChordKey,
  type ActParams,
  type ActResult,
  type AxElement,
  type GateDecision,
  type GateVerdict,
  type ObserveResult
};

export interface PendingConfirmation {
  id: string;
  app: string;
  action: string;
  summary: string;
  reason: string;
  createdAt: number;
  expiresAt: number;
}

export interface ComputerUiState {
  enabled: boolean;
  connected: boolean;
  busy: boolean;
  runActive: boolean;
  stepCount: number;
  stepLabel: string;
  steps: Array<{ label: string; ok: boolean; ms?: number }>;
  pendingConfirm: PendingConfirmation | null;
  lastAbort: { reason: string; at: number; elapsedMs?: number } | null;
}

export interface ComputerHostTransport {
  isConnected(): boolean;
  call(method: string, params: Record<string, unknown>, timeoutMs?: number): Promise<{ ok: boolean; data?: any; error?: string }>;
}

export class ComputerRuntime {
  private enabled = false;
  private busy = false;
  private runActive = false;
  private stepCount = 0;
  private stepLabel = "";
  private steps: Array<{ label: string; ok: boolean; ms?: number }> = [];
  private aborted = false;
  private lastAbort: { reason: string; at: number; elapsedMs?: number } | null = null;
  private lastObserve: ObserveResult | null = null;
  private readonly repeatGuard = new RepeatGuard(4);
  private pendingConfirm: {
    info: PendingConfirmation;
    resolve: (allow: boolean) => void;
    timer: ReturnType<typeof setTimeout>;
  } | null = null;

  constructor(
    private readonly transport: ComputerHostTransport,
    private readonly onStateChange: (state: ComputerUiState) => void = () => {}
  ) {}

  isEnabled(): boolean {
    return this.enabled;
  }

  isAborted(): boolean {
    return this.aborted;
  }

  getUiState(): ComputerUiState {
    return {
      enabled: this.enabled,
      connected: this.transport.isConnected(),
      busy: this.busy || this.runActive,
      runActive: this.runActive,
      stepCount: this.stepCount,
      stepLabel: this.stepLabel,
      steps: this.steps.slice(-6),
      pendingConfirm: this.pendingConfirm ? { ...this.pendingConfirm.info } : null,
      lastAbort: this.lastAbort ? { ...this.lastAbort } : null
    };
  }

  private emit(): void {
    this.onStateChange(this.getUiState());
  }

  async setEnabled(flag: boolean): Promise<void> {
    this.enabled = flag;
    if (!flag) {
      this.denyPendingConfirm();
      this.busy = false;
      this.runActive = false;
      this.stepCount = 0;
      this.steps = [];
      this.stepLabel = "";
      this.repeatGuard.reset();
    } else {
      this.aborted = false;
    }
    if (this.transport.isConnected()) {
      await this.transport.call("cu_config", { enabled: flag }, 2000).catch(() => {});
    }
    this.emit();
  }

  onHostConnected(): void {
    if (this.transport.isConnected()) {
      void this.transport.call("cu_config", { enabled: this.enabled }, 2000).catch(() => {});
    }
    this.emit();
  }

  onHostDisconnected(): void {
    this.denyPendingConfirm();
    this.busy = false;
    this.stepLabel = "";
    this.emit();
  }

  onHostAbort(reason: string, elapsedMs?: number): void {
    this.aborted = true;
    this.lastAbort = { reason, at: Date.now(), elapsedMs };
    this.denyPendingConfirm();
    this.busy = false;
    this.runActive = false;
    this.stepLabel = "";
    this.repeatGuard.reset();
    this.emit();
  }

  async beginRun(): Promise<void> {
    this.aborted = false;
    this.runActive = true;
    this.stepCount = 0;
    this.steps = [];
    this.stepLabel = "分析任务中…";
    this.repeatGuard.reset();
    this.emit();
    if (this.transport.isConnected()) {
      await this.transport.call("cu_reset_abort", {}, 1500).catch(() => {});
    }
  }

  endRun(): void {
    this.busy = false;
    this.runActive = false;
    this.stepLabel = "";
    this.emit();
  }

  async abort(reason = "user_stop"): Promise<{ ok: boolean; elapsedMs?: number }> {
    this.onHostAbort(reason);
    if (!this.transport.isConnected()) return { ok: true, elapsedMs: 0 };
    const res = await this.transport.call("cu_abort", { reason }, 2000).catch(() => ({ ok: false, data: undefined }));
    return { ok: true, elapsedMs: res.data?.elapsedMs };
  }

  /** Local physical UI ONLY: resolve a pending confirmation card. */
  resolveConfirmation(confirmId: string, allow: boolean): boolean {
    if (!this.pendingConfirm || this.pendingConfirm.info.id !== confirmId) return false;
    const p = this.pendingConfirm;
    this.pendingConfirm = null;
    clearTimeout(p.timer);
    p.resolve(allow);
    this.emit();
    return true;
  }

  private denyPendingConfirm(): void {
    if (!this.pendingConfirm) return;
    const p = this.pendingConfirm;
    this.pendingConfirm = null;
    clearTimeout(p.timer);
    p.resolve(false);
  }

  private requestConfirmation(app: string, action: string, summary: string, reason: string, timeoutMs = 25000): Promise<boolean> {
    this.denyPendingConfirm();
    const now = Date.now();
    const id = `cuc_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    return new Promise<boolean>((resolve) => {
      const timer = setTimeout(() => {
        if (this.pendingConfirm?.info.id === id) {
          this.pendingConfirm = null;
          this.emit();
          resolve(false);
        }
      }, timeoutMs);
      this.pendingConfirm = {
        info: { id, app, action, summary, reason, createdAt: now, expiresAt: now + timeoutMs },
        resolve,
        timer
      };
      this.emit();
    });
  }

  async status(): Promise<Record<string, unknown>> {
    const ui = this.getUiState();
    if (!this.transport.isConnected()) return { ok: true, ...ui, host: null };
    const res = await this.transport.call("cu_status", {}, 2000).catch(() => ({ ok: false, data: null }));
    return { ok: true, ...ui, host: res.data || null };
  }

  async observe(params: { app?: string; with_screenshot?: boolean; limit?: number } = {}): Promise<ObserveResult> {
    if (!this.enabled) return { ok: false, error: "computer_use_disabled", hint: "请先在设置中开启 Computer Use" };
    if (this.aborted) return { ok: false, error: "aborted" };
    if (!this.transport.isConnected()) return { ok: false, error: "host_disconnected", hint: "macOS 原生桌宠宿主未连接" };

    this.busy = true;
    this.stepCount += 1;
    const label = params.with_screenshot
      ? `按需看图 ${params.app || "当前窗口"}`
      : `读取界面 ${params.app || "当前窗口"}`;
    this.stepLabel = `第${this.stepCount}步 · ${label}`;
    this.emit();

    try {
      const res = await this.transport.call(
        "cu_observe",
        {
          app: params.app || "",
          with_screenshot: Boolean(params.with_screenshot),
          limit: params.limit ?? 80
        },
        params.with_screenshot ? 5000 : 3000
      );
      const data: ObserveResult = res.data || { ok: false, error: res.error || "observe_failed" };
      if (data.ok) this.lastObserve = data;
      this.steps.push({ label, ok: Boolean(data.ok), ms: data.elapsedMs });
      return data;
    } finally {
      this.busy = false;
      this.stepLabel = this.runActive ? `已执行 ${this.stepCount} 步，思考下一步…` : "";
      this.emit();
    }
  }

  async act(params: ActParams): Promise<ActResult> {
    if (!this.enabled) return { ok: false, error: "computer_use_disabled", detail: "请先在设置中开启 Computer Use" };
    if (this.aborted) return { ok: false, error: "aborted", detail: "已触发急停开关" };
    if (!this.transport.isConnected()) return { ok: false, error: "host_disconnected", detail: "macOS 原生桌宠宿主未连接" };

    const cachedEl =
      typeof params.ref === "number" && this.lastObserve?.elements
        ? this.lastObserve.elements.find((e) => e.ref === params.ref) || null
        : null;
    const targetApp = params.app || this.lastObserve?.app || "";
    const targetBundle =
      !params.app || params.app.toLowerCase() === (this.lastObserve?.app || "").toLowerCase()
        ? this.lastObserve?.bundleId || ""
        : "";

    if (this.repeatGuard.check(params, targetApp)) {
      return { ok: false, error: "repeat_loop_blocked", detail: "检测到连续重复相同动作，已自动熔断以防死循环" };
    }

    const gate = evaluateSafetyGate(params, { app: targetApp, bundleId: targetBundle, element: cachedEl });
    if (gate.verdict === "deny") {
      return { ok: false, error: "safety_denied", detail: gate.reason, gate };
    }

    const summary = summarizeAction(params, targetApp || "目标应用", cachedEl);
    if (gate.verdict === "confirm") {
      this.busy = true;
      this.stepLabel = `等待确认: ${summary}`;
      this.emit();
      const approved = await this.requestConfirmation(targetApp || "桌面", params.action, summary, gate.reason);
      if (!approved || this.aborted) {
        this.busy = false;
        this.stepLabel = "";
        this.emit();
        return {
          ok: false,
          error: this.aborted ? "aborted" : "user_denied",
          detail: this.aborted ? "已急停" : `用户拒绝了敏感操作：${summary}`,
          gate
        };
      }
    }

    this.busy = true;
    this.stepCount += 1;
    this.stepLabel = `第${this.stepCount}步 · ${summary}`;
    this.emit();

    try {
      const wireParams: Record<string, unknown> = { action: params.action, app: targetApp };
      if (typeof params.ref === "number") {
        wireParams.ref = params.ref;
        wireParams.observeId = params.observeId ?? this.lastObserve?.observeId;
      }
      if (typeof params.x === "number") wireParams.x = params.x;
      if (typeof params.y === "number") wireParams.y = params.y;
      if (typeof params.text === "string") wireParams.text = params.text;
      if (Array.isArray(params.keys)) wireParams.keys = params.keys;
      if (typeof params.dx === "number") wireParams.dx = params.dx;
      if (typeof params.dy === "number") wireParams.dy = params.dy;
      if (typeof params.ms === "number") wireParams.ms = params.ms;
      if (typeof params.target === "string") wireParams.target = params.target;
      if (typeof params.activate === "boolean") wireParams.activate = params.activate;

      const timeoutMs = params.action === "wait" ? Math.min(7000, (params.ms ?? 800) + 2000) : 5000;
      const res = await this.transport.call("cu_act", wireParams, timeoutMs);
      const data: ActResult = res.data || { ok: false, error: res.error || "act_failed" };
      data.gate = gate;
      this.steps.push({ label: summary, ok: Boolean(data.ok), ms: data.elapsedMs });
      return data;
    } finally {
      this.busy = false;
      this.stepLabel = this.runActive ? `已执行 ${this.stepCount} 步，思考下一步…` : "";
      this.emit();
    }
  }

  async bench(rounds = 15, app?: string): Promise<Record<string, unknown>> {
    if (!this.transport.isConnected()) return { ok: false, error: "host_disconnected" };
    const rttSamples: number[] = [];
    for (let i = 0; i < Math.min(10, rounds); i++) {
      const t0 = performance.now();
      await this.transport.call("cu_status", {}, 2000);
      rttSamples.push(performance.now() - t0);
    }
    rttSamples.sort((a, b) => a - b);
    const p50Rtt = Math.round((rttSamples[Math.floor(rttSamples.length * 0.5)] || 0) * 1000) / 1000;
    const p95Rtt = Math.round((rttSamples[Math.floor(rttSamples.length * 0.95)] || 0) * 1000) / 1000;

    const native = await this.transport.call("cu_bench", { rounds, app: app || "" }, 10000);
    return { ok: true, wsRttMs: { p50: p50Rtt, p95: p95Rtt }, native: native.data || null };
  }
}
