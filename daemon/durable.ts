import fs from "node:fs";
import path from "node:path";
import { Database } from "bun:sqlite";

export type TimerKind = "pomodoro" | "once" | "recurring" | "follow_up";
export type PomodoroPhase = "focus" | "short_break" | "long_break";
export type RepeatRule = "daily" | "weekdays" | "hourly";
export type OutboxPriority = "urgent" | "normal" | "ambient";

export interface TimerRow {
  id: string;
  kind: TimerKind;
  label: string;
  status: "running" | "paused" | "done" | "cancelled";
  phase: PomodoroPhase | null;
  round: number;
  targetRounds: number;
  focusSec: number;
  breakSec: number;
  longBreakSec: number;
  repeatRule: RepeatRule | null;
  atHHMM: string | null;
  startedAt: number;
  endsAt: number;
  pausedRemainingSec: number | null;
  totalSec: number;
  note: string;
  createdAt: number;
  updatedAt: number;
}

export interface TodoRow {
  id: string;
  text: string;
  status: "open" | "done";
  priority: "low" | "normal" | "high";
  due: string | null;
  createdAt: number;
  completedAt: number | null;
}

export interface TimelineFact {
  id: number;
  runId: string;
  kind: "run_started" | "user_msg" | "assistant_msg" | "tool_call" | "tool_result" | "run_finished" | "run_interrupted";
  payload: Record<string, any>;
  createdAt: number;
}

export interface OutboxItem {
  id: string;
  priority: OutboxPriority;
  tone: string;
  text: string;
  sound: string | null;
  deliverAfter: number;
  deliveredAt: number | null;
  createdAt: number;
}

export interface DueEvent {
  timerId: string;
  kind: TimerKind;
  label: string;
  note: string;
  missed: boolean;
  prevPhase?: PomodoroPhase;
  nextPhase?: PomodoroPhase | null;
  round?: number;
  completedAllRounds?: boolean;
}

export interface TimerPillView {
  active: boolean;
  id: string;
  kind: TimerKind;
  label: string;
  phase: PomodoroPhase | null;
  round: number;
  paused: boolean;
  remainingSec: number;
  totalSec: number;
  extraCount: number;
}

function uid(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function formatDurationZh(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  if (s >= 3600) {
    const h = Math.floor(s / 3600);
    const m = Math.round((s % 3600) / 60);
    return m > 0 ? `${h}小时${m}分钟` : `${h}小时`;
  }
  if (s >= 60) {
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return rem > 0 && m < 5 ? `${m}分${rem}秒` : `${m}分钟`;
  }
  return `${s}秒`;
}

/** Parse "HH:MM" or "YYYY-MM-DD HH:MM" into epoch ms (future relative to now). */
export function parseAtTime(spec: string, nowMs = Date.now()): { ms: number; hhmm: string } | null {
  const s = spec.trim();
  const full = /^(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{2})$/.exec(s);
  if (full) {
    const d = new Date(Number(full[1]), Number(full[2]) - 1, Number(full[3]), Number(full[4]), Number(full[5]), 0, 0);
    if (!Number.isFinite(d.getTime())) return null;
    const hhmm = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
    return { ms: d.getTime(), hhmm };
  }
  const hm = /^(\d{1,2}):(\d{2})$/.exec(s);
  if (hm) {
    const h = Number(hm[1]);
    const m = Number(hm[2]);
    if (h < 0 || h > 23 || m < 0 || m > 59) return null;
    const d = new Date(nowMs);
    d.setHours(h, m, 0, 0);
    if (d.getTime() <= nowMs + 1000) {
      d.setDate(d.getDate() + 1);
    }
    const hhmm = `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
    return { ms: d.getTime(), hhmm };
  }
  return null;
}

export function nextRecurringMs(rule: RepeatRule, atHHMM: string | null, afterMs: number): number {
  if (rule === "hourly") {
    const d = new Date(afterMs + 60 * 60 * 1000);
    d.setSeconds(0, 0);
    return d.getTime();
  }
  const hm = /^(\d{1,2}):(\d{2})$/.exec((atHHMM || "").trim());
  const h = hm ? Number(hm[1]) : new Date(afterMs).getHours();
  const m = hm ? Number(hm[2]) : new Date(afterMs).getMinutes();
  const d = new Date(afterMs);
  d.setHours(h, m, 0, 0);
  if (d.getTime() <= afterMs + 1000) {
    d.setDate(d.getDate() + 1);
  }
  if (rule === "weekdays") {
    while (d.getDay() === 0 || d.getDay() === 6) {
      d.setDate(d.getDate() + 1);
    }
  }
  return d.getTime();
}

function rowToTimer(r: any): TimerRow {
  return {
    id: r.id,
    kind: r.kind,
    label: r.label,
    status: r.status,
    phase: r.phase || null,
    round: r.round,
    targetRounds: r.target_rounds,
    focusSec: r.focus_sec,
    breakSec: r.break_sec,
    longBreakSec: r.long_break_sec,
    repeatRule: r.repeat_rule || null,
    atHHMM: r.at_hhmm || null,
    startedAt: r.started_at,
    endsAt: r.ends_at,
    pausedRemainingSec: r.paused_remaining_sec ?? null,
    totalSec: r.total_sec,
    note: r.note || "",
    createdAt: r.created_at,
    updatedAt: r.updated_at
  };
}

function rowToTodo(r: any): TodoRow {
  return {
    id: r.id,
    text: r.text,
    status: r.status,
    priority: r.priority,
    due: r.due || null,
    createdAt: r.created_at,
    completedAt: r.completed_at ?? null
  };
}

export class DurableStore {
  readonly db: Database;
  private lastAmbientOutboxAt = 0;

  constructor(dbPath: string) {
    if (dbPath !== ":memory:") {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new Database(dbPath);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      PRAGMA busy_timeout = 3000;

      CREATE TABLE IF NOT EXISTS timers (
        id TEXT PRIMARY KEY,
        kind TEXT NOT NULL,
        label TEXT NOT NULL,
        status TEXT NOT NULL,
        phase TEXT,
        round INTEGER NOT NULL DEFAULT 1,
        target_rounds INTEGER NOT NULL DEFAULT 0,
        focus_sec INTEGER NOT NULL DEFAULT 1500,
        break_sec INTEGER NOT NULL DEFAULT 300,
        long_break_sec INTEGER NOT NULL DEFAULT 900,
        repeat_rule TEXT,
        at_hhmm TEXT,
        started_at INTEGER NOT NULL,
        ends_at INTEGER NOT NULL,
        paused_remaining_sec INTEGER,
        total_sec INTEGER NOT NULL,
        note TEXT NOT NULL DEFAULT '',
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS todos (
        id TEXT PRIMARY KEY,
        text TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'open',
        priority TEXT NOT NULL DEFAULT 'normal',
        due TEXT,
        created_at INTEGER NOT NULL,
        completed_at INTEGER
      );

      CREATE TABLE IF NOT EXISTS timeline (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        run_id TEXT NOT NULL,
        kind TEXT NOT NULL,
        payload TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS outbox (
        id TEXT PRIMARY KEY,
        priority TEXT NOT NULL,
        tone TEXT NOT NULL DEFAULT 'normal',
        text TEXT NOT NULL,
        sound TEXT,
        deliver_after INTEGER NOT NULL,
        delivered_at INTEGER,
        created_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_timers_status_ends ON timers(status, ends_at);
      CREATE INDEX IF NOT EXISTS idx_timeline_run ON timeline(run_id, id);
      CREATE INDEX IF NOT EXISTS idx_outbox_pending ON outbox(delivered_at, deliver_after);
    `);
  }

  close() {
    this.db.close();
  }

  // ---- Watchdog recovery on process boot ----

  recoverOnBoot(now = Date.now()): { interruptedRuns: number; activeTimers: number; openTodos: number } {
    const unfinished = this.db.query(`
      SELECT DISTINCT t1.run_id
      FROM timeline t1
      WHERE t1.kind = 'run_started'
        AND NOT EXISTS (
          SELECT 1 FROM timeline t2
          WHERE t2.run_id = t1.run_id
            AND t2.kind IN ('run_finished', 'run_interrupted')
        )
    `).all() as Array<{ run_id: string }>;

    for (const row of unfinished) {
      this.appendFact(row.run_id, "run_interrupted", { reason: "process_restarted" }, now);
    }

    const activeTimers = (this.db.query("SELECT COUNT(*) as c FROM timers WHERE status IN ('running','paused')").get() as any)?.c || 0;
    const openTodos = (this.db.query("SELECT COUNT(*) as c FROM todos WHERE status = 'open'").get() as any)?.c || 0;
    return { interruptedRuns: unfinished.length, activeTimers, openTodos };
  }

  // ---- Pomodoro workflow ----

  getActivePomodoro(): TimerRow | null {
    const r = this.db.query(
      "SELECT * FROM timers WHERE kind = 'pomodoro' AND status IN ('running', 'paused') ORDER BY updated_at DESC LIMIT 1"
    ).get();
    return r ? rowToTimer(r) : null;
  }

  startPomodoro(opts: {
    goal?: string;
    focusMinutes?: number;
    breakMinutes?: number;
    longBreakMinutes?: number;
    targetRounds?: number;
    now?: number;
  } = {}): TimerRow {
    const now = opts.now ?? Date.now();
    // Cancel any previous active pomodoro so only one focus workflow runs at once
    this.db.query("UPDATE timers SET status = 'cancelled', updated_at = ? WHERE kind = 'pomodoro' AND status IN ('running', 'paused')").run(now);

    const focusSec = Math.max(60, Math.min(180 * 60, Math.round((opts.focusMinutes ?? 25) * 60)));
    const breakSec = Math.max(60, Math.min(60 * 60, Math.round((opts.breakMinutes ?? 5) * 60)));
    const longBreakSec = Math.max(60, Math.min(90 * 60, Math.round((opts.longBreakMinutes ?? 15) * 60)));
    const targetRounds = Math.max(0, Math.min(20, Math.round(opts.targetRounds ?? 0)));
    const label = String(opts.goal || "番茄钟").trim().slice(0, 24) || "番茄钟";
    const id = uid("pomo");

    this.db.query(`
      INSERT INTO timers (
        id, kind, label, status, phase, round, target_rounds,
        focus_sec, break_sec, long_break_sec, repeat_rule, at_hhmm,
        started_at, ends_at, paused_remaining_sec, total_sec, note, created_at, updated_at
      ) VALUES (?, 'pomodoro', ?, 'running', 'focus', 1, ?, ?, ?, ?, NULL, NULL, ?, ?, NULL, ?, ?, ?, ?)
    `).run(id, label, targetRounds, focusSec, breakSec, longBreakSec, now, now + focusSec * 1000, focusSec, label, now, now);

    return rowToTimer(this.db.query("SELECT * FROM timers WHERE id = ?").get(id));
  }

  pausePomodoro(now = Date.now()): TimerRow | null {
    const cur = this.getActivePomodoro();
    if (!cur || cur.status !== "running") return cur;
    const rem = Math.max(1, Math.ceil((cur.endsAt - now) / 1000));
    this.db.query("UPDATE timers SET status = 'paused', paused_remaining_sec = ?, updated_at = ? WHERE id = ?")
      .run(rem, now, cur.id);
    return this.getActivePomodoro();
  }

  resumePomodoro(now = Date.now()): TimerRow | null {
    const cur = this.getActivePomodoro();
    if (!cur || cur.status !== "paused") return cur;
    const rem = Math.max(1, cur.pausedRemainingSec ?? cur.focusSec);
    this.db.query("UPDATE timers SET status = 'running', ends_at = ?, paused_remaining_sec = NULL, updated_at = ? WHERE id = ?")
      .run(now + rem * 1000, now, cur.id);
    return this.getActivePomodoro();
  }

  skipPomodoroPhase(now = Date.now()): { timer: TimerRow | null; prevPhase: PomodoroPhase; nextPhase: PomodoroPhase | null; completed: boolean } | null {
    const cur = this.getActivePomodoro();
    if (!cur) return null;
    const ev = this.advancePomodoro(cur, now, false);
    return {
      timer: this.getActivePomodoro(),
      prevPhase: ev.prevPhase!,
      nextPhase: ev.nextPhase ?? null,
      completed: Boolean(ev.completedAllRounds)
    };
  }

  stopPomodoro(now = Date.now()): TimerRow | null {
    const cur = this.getActivePomodoro();
    if (!cur) return null;
    this.db.query("UPDATE timers SET status = 'cancelled', updated_at = ? WHERE id = ?").run(now, cur.id);
    return cur;
  }

  private advancePomodoro(cur: TimerRow, now: number, missed: boolean): DueEvent {
    const prevPhase: PomodoroPhase = cur.phase || "focus";
    if (prevPhase === "focus") {
      if (cur.targetRounds > 0 && cur.round >= cur.targetRounds) {
        this.db.query("UPDATE timers SET status = 'done', updated_at = ? WHERE id = ?").run(now, cur.id);
        return {
          timerId: cur.id,
          kind: "pomodoro",
          label: cur.label,
          note: cur.note,
          missed,
          prevPhase,
          nextPhase: null,
          round: cur.round,
          completedAllRounds: true
        };
      }
      const nextPhase: PomodoroPhase = cur.round % 4 === 0 ? "long_break" : "short_break";
      const dur = nextPhase === "long_break" ? cur.longBreakSec : cur.breakSec;
      this.db.query(`
        UPDATE timers
        SET status = 'running', phase = ?, started_at = ?, ends_at = ?, total_sec = ?, paused_remaining_sec = NULL, updated_at = ?
        WHERE id = ?
      `).run(nextPhase, now, now + dur * 1000, dur, now, cur.id);
      return {
        timerId: cur.id,
        kind: "pomodoro",
        label: cur.label,
        note: cur.note,
        missed,
        prevPhase,
        nextPhase,
        round: cur.round
      };
    }

    // Break finished -> next focus round
    const nextRound = cur.round + 1;
    const dur = cur.focusSec;
    this.db.query(`
      UPDATE timers
      SET status = 'running', phase = 'focus', round = ?, started_at = ?, ends_at = ?, total_sec = ?, paused_remaining_sec = NULL, updated_at = ?
      WHERE id = ?
    `).run(nextRound, now, now + dur * 1000, dur, now, cur.id);
    return {
      timerId: cur.id,
      kind: "pomodoro",
      label: cur.label,
      note: cur.note,
      missed,
      prevPhase,
      nextPhase: "focus",
      round: nextRound
    };
  }

  // ---- Generic timers / reminders / recurring / follow-ups ----

  addTimer(opts: {
    kind?: Exclude<TimerKind, "pomodoro">;
    label: string;
    delaySeconds?: number;
    at?: string;
    repeat?: RepeatRule;
    note?: string;
    now?: number;
  }): TimerRow | null {
    const now = opts.now ?? Date.now();
    const label = String(opts.label || "提醒").trim().slice(0, 36) || "提醒";
    const note = String(opts.note || "").trim().slice(0, 120);
    let kind: Exclude<TimerKind, "pomodoro"> = opts.kind || (opts.repeat ? "recurring" : "once");
    let endsAt = 0;
    let totalSec = 0;
    let atHHMM: string | null = null;
    const repeatRule: RepeatRule | null = opts.repeat || null;

    if (repeatRule) {
      kind = "recurring";
      const parsed = opts.at ? parseAtTime(opts.at, now) : null;
      atHHMM = parsed ? parsed.hhmm : null;
      endsAt = nextRecurringMs(repeatRule, atHHMM, now);
      totalSec = Math.max(60, Math.round((endsAt - now) / 1000));
    } else if (opts.at) {
      const parsed = parseAtTime(opts.at, now);
      if (!parsed) return null;
      endsAt = parsed.ms;
      atHHMM = parsed.hhmm;
      totalSec = Math.max(5, Math.round((endsAt - now) / 1000));
    } else {
      const sec = Math.max(5, Math.min(72 * 3600, Math.round(Number(opts.delaySeconds || 0))));
      if (!sec) return null;
      totalSec = sec;
      endsAt = now + sec * 1000;
    }

    const id = uid(kind === "follow_up" ? "fup" : "tmr");
    this.db.query(`
      INSERT INTO timers (
        id, kind, label, status, phase, round, target_rounds,
        focus_sec, break_sec, long_break_sec, repeat_rule, at_hhmm,
        started_at, ends_at, paused_remaining_sec, total_sec, note, created_at, updated_at
      ) VALUES (?, ?, ?, 'running', NULL, 1, 0, 0, 0, 0, ?, ?, ?, ?, NULL, ?, ?, ?, ?)
    `).run(id, kind, label, repeatRule, atHHMM, now, endsAt, totalSec, note, now, now);

    return rowToTimer(this.db.query("SELECT * FROM timers WHERE id = ?").get(id));
  }

  listActiveTimers(): TimerRow[] {
    const rows = this.db.query(
      "SELECT * FROM timers WHERE status IN ('running', 'paused') ORDER BY CASE WHEN kind='pomodoro' THEN 0 ELSE 1 END, ends_at ASC"
    ).all();
    return rows.map(rowToTimer);
  }

  cancelTimer(idOrQuery?: string, now = Date.now()): TimerRow | null {
    const active = this.listActiveTimers();
    if (active.length === 0) return null;
    let target: TimerRow | undefined;
    if (!idOrQuery || !idOrQuery.trim()) {
      target = active[0];
    } else {
      const q = idOrQuery.trim().toLowerCase();
      target = active.find((t) => t.id.toLowerCase() === q)
        || active.find((t) => t.label.toLowerCase().includes(q) || t.kind === q);
    }
    if (!target) return null;
    this.db.query("UPDATE timers SET status = 'cancelled', updated_at = ? WHERE id = ?").run(now, target.id);
    return target;
  }

  getPrimaryTimerView(now = Date.now()): TimerPillView {
    const active = this.listActiveTimers().filter((t) => t.kind !== "follow_up");
    if (active.length === 0) {
      return { active: false, id: "", kind: "once", label: "", phase: null, round: 1, paused: false, remainingSec: 0, totalSec: 0, extraCount: 0 };
    }
    const primary = active[0];
    const remainingSec = primary.status === "paused"
      ? Math.max(0, primary.pausedRemainingSec ?? 0)
      : Math.max(0, Math.ceil((primary.endsAt - now) / 1000));
    return {
      active: true,
      id: primary.id,
      kind: primary.kind,
      label: primary.label,
      phase: primary.phase,
      round: primary.round,
      paused: primary.status === "paused",
      remainingSec,
      totalSec: primary.totalSec,
      extraCount: Math.max(0, active.length - 1)
    };
  }

  // ---- Tick due timers (called every 1s & on wake) ----

  tick(now = Date.now()): DueEvent[] {
    const dueRows = this.db.query(
      "SELECT * FROM timers WHERE status = 'running' AND ends_at <= ? ORDER BY ends_at ASC"
    ).all(now).map(rowToTimer);

    const events: DueEvent[] = [];
    for (const t of dueRows) {
      const missed = (now - t.endsAt) > 90_000;
      if (t.kind === "pomodoro") {
        events.push(this.advancePomodoro(t, now, missed));
      } else if (t.kind === "recurring" && t.repeatRule) {
        const nextAt = nextRecurringMs(t.repeatRule, t.atHHMM, now);
        const dur = Math.max(60, Math.round((nextAt - now) / 1000));
        this.db.query("UPDATE timers SET started_at = ?, ends_at = ?, total_sec = ?, updated_at = ? WHERE id = ?")
          .run(now, nextAt, dur, now, t.id);
        events.push({ timerId: t.id, kind: t.kind, label: t.label, note: t.note, missed });
      } else {
        this.db.query("UPDATE timers SET status = 'done', updated_at = ? WHERE id = ?").run(now, t.id);
        events.push({ timerId: t.id, kind: t.kind, label: t.label, note: t.note, missed });
      }
    }
    return events;
  }

  // ---- Todos / Commitments ----

  addTodo(text: string, opts: { priority?: "low" | "normal" | "high"; due?: string | null; now?: number } = {}): TodoRow | null {
    const clean = text.trim().slice(0, 120);
    if (!clean) return null;
    const now = opts.now ?? Date.now();
    const id = uid("todo");
    const prio = opts.priority === "high" || opts.priority === "low" ? opts.priority : "normal";
    const due = opts.due ? String(opts.due).trim().slice(0, 32) : null;
    this.db.query("INSERT INTO todos (id, text, status, priority, due, created_at, completed_at) VALUES (?, ?, 'open', ?, ?, ?, NULL)")
      .run(id, clean, prio, due, now);
    return rowToTodo(this.db.query("SELECT * FROM todos WHERE id = ?").get(id));
  }

  listTodos(filter: "open" | "done" | "all" = "open"): TodoRow[] {
    const sql = filter === "all"
      ? "SELECT * FROM todos ORDER BY CASE WHEN status='open' THEN 0 ELSE 1 END, created_at DESC LIMIT 40"
      : "SELECT * FROM todos WHERE status = ? ORDER BY CASE priority WHEN 'high' THEN 0 WHEN 'normal' THEN 1 ELSE 2 END, created_at DESC LIMIT 30";
    const rows = filter === "all" ? this.db.query(sql).all() : this.db.query(sql).all(filter);
    return rows.map(rowToTodo);
  }

  private findTodo(idOrQuery: string, preferStatus?: "open" | "done"): TodoRow | null {
    const q = idOrQuery.trim().toLowerCase();
    if (!q) return null;
    const exact = this.db.query("SELECT * FROM todos WHERE lower(id) = ?").get(q);
    if (exact) return rowToTodo(exact);
    const list = this.listTodos(preferStatus || "all");
    return list.find((t) => t.text.toLowerCase().includes(q)) || null;
  }

  completeTodo(idOrQuery: string, now = Date.now()): TodoRow | null {
    const t = this.findTodo(idOrQuery, "open");
    if (!t) return null;
    this.db.query("UPDATE todos SET status = 'done', completed_at = ? WHERE id = ?").run(now, t.id);
    return rowToTodo(this.db.query("SELECT * FROM todos WHERE id = ?").get(t.id));
  }

  reopenTodo(idOrQuery: string): TodoRow | null {
    const t = this.findTodo(idOrQuery, "done");
    if (!t) return null;
    this.db.query("UPDATE todos SET status = 'open', completed_at = NULL WHERE id = ?").run(t.id);
    return rowToTodo(this.db.query("SELECT * FROM todos WHERE id = ?").get(t.id));
  }

  removeTodo(idOrQuery: string): TodoRow | null {
    const t = this.findTodo(idOrQuery, "all");
    if (!t) return null;
    this.db.query("DELETE FROM todos WHERE id = ?").run(t.id);
    return t;
  }

  // ---- Durable Timeline (Checkpointed Facts + Cross-Restart Chat History) ----

  appendFact(runId: string, kind: TimelineFact["kind"], payload: Record<string, any>, now = Date.now()): number {
    const res = this.db.query("INSERT INTO timeline (run_id, kind, payload, created_at) VALUES (?, ?, ?, ?)")
      .run(runId, kind, JSON.stringify(payload), now);
    // Keep timeline bounded (last 600 facts) so DB stays tiny forever
    if (Number(res.lastInsertRowid) % 50 === 0) {
      this.db.query("DELETE FROM timeline WHERE id NOT IN (SELECT id FROM timeline ORDER BY id DESC LIMIT 600)").run();
    }
    return Number(res.lastInsertRowid);
  }

  recentChatTurns(limitMessages = 14): Array<{ role: "user" | "assistant"; content: string }> {
    const rows = this.db.query(
      "SELECT kind, payload FROM timeline WHERE kind IN ('user_msg', 'assistant_msg') ORDER BY id DESC LIMIT ?"
    ).all(limitMessages) as Array<{ kind: string; payload: string }>;
    const out: Array<{ role: "user" | "assistant"; content: string }> = [];
    for (const r of rows.reverse()) {
      try {
        const p = JSON.parse(r.payload);
        const text = String(p?.text || "").trim();
        if (!text) continue;
        out.push({ role: r.kind === "user_msg" ? "user" : "assistant", content: text });
      } catch {
        // ignore malformed row
      }
    }
    return out;
  }

  // ---- Outbox (Attention-Budgeted Dispatch) ----

  enqueueOutbox(opts: {
    priority: OutboxPriority;
    text: string;
    tone?: string;
    sound?: string | null;
    deliverAfter?: number;
    now?: number;
  }): string {
    const now = opts.now ?? Date.now();
    const id = uid("out");
    this.db.query(
      "INSERT INTO outbox (id, priority, tone, text, sound, deliver_after, delivered_at, created_at) VALUES (?, ?, ?, ?, ?, ?, NULL, ?)"
    ).run(id, opts.priority, opts.tone || "normal", opts.text, opts.sound ?? null, opts.deliverAfter ?? now, now);
    return id;
  }

  flushOutbox(opts: { quietMode: boolean; now?: number }): OutboxItem[] {
    const now = opts.now ?? Date.now();
    const pending = this.db.query(
      "SELECT * FROM outbox WHERE delivered_at IS NULL AND deliver_after <= ? ORDER BY CASE priority WHEN 'urgent' THEN 0 WHEN 'normal' THEN 1 ELSE 2 END, created_at ASC LIMIT 5"
    ).all(now) as any[];

    const toSend: OutboxItem[] = [];
    for (const r of pending) {
      const item: OutboxItem = {
        id: r.id,
        priority: r.priority,
        tone: r.tone,
        text: r.text,
        sound: r.sound || null,
        deliverAfter: r.deliver_after,
        deliveredAt: null,
        createdAt: r.created_at
      };
      // Attention budget: in quiet mode (fullscreen media / screen share), hold non-urgent messages
      if (opts.quietMode && item.priority !== "urgent") continue;
      // Throttle ambient messages to at most 1 per 25s
      if (item.priority === "ambient" && now - this.lastAmbientOutboxAt < 25_000) continue;
      if (item.priority === "ambient") this.lastAmbientOutboxAt = now;
      this.db.query("UPDATE outbox SET delivered_at = ? WHERE id = ?").run(now, item.id);
      toSend.push({ ...item, deliveredAt: now });
      break; // Dispatch 1 visible bubble at a time so bubbles never stomp each other
    }
    return toSend;
  }

  // ---- Compact Status Header for Agent Context ----

  buildContextHeader(now = Date.now()): string {
    const d = new Date(now);
    const hhmm = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
    const parts: string[] = [`时间:${hhmm}`];

    const pomo = this.getActivePomodoro();
    if (pomo) {
      const rem = pomo.status === "paused"
        ? (pomo.pausedRemainingSec ?? 0)
        : Math.max(0, Math.ceil((pomo.endsAt - now) / 1000));
      const phZh = pomo.phase === "focus" ? "专注" : pomo.phase === "long_break" ? "长休" : "短休";
      parts.push(`番茄钟:${pomo.label}(${phZh}#${pomo.round}${pomo.status === "paused" ? "·已暂停" : ""} 剩${formatDurationZh(rem)})`);
    }

    const others = this.listActiveTimers().filter((t) => t.kind !== "pomodoro");
    if (others.length > 0) {
      parts.push(`提醒:${others.length}条`);
    }

    const openTodos = this.listTodos("open");
    if (openTodos.length > 0) {
      parts.push(`待办:${openTodos.length}项`);
    }

    return parts.join(" | ");
  }
}
