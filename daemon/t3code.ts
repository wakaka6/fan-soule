import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Database } from "bun:sqlite";

export interface T3CodeEvent {
  kind: "working" | "done" | "blocked" | "error" | "idle";
  threadId: string;
  label: string;
  detail?: string;
  source: "sqlite" | "trace";
}

const T3_USERDATA_DIR = path.join(os.homedir(), ".t3", "userdata");
const T3_SQLITE_PATH = path.join(T3_USERDATA_DIR, "statev2.sqlite");
const T3_SQLITE_WAL_PATH = `${T3_SQLITE_PATH}-wal`;
const T3_DESKTOP_TRACE = path.join(T3_USERDATA_DIR, "logs", "desktop.trace.ndjson");
const T3_SERVER_TRACE = path.join(T3_USERDATA_DIR, "logs", "server.trace.ndjson");

const ACTIVE_RUN_STATUSES = new Set(["queued", "preparing", "starting", "running", "waiting"]);
const DONE_RUN_STATUSES = new Set(["completed", "succeeded", "done"]);
const ERROR_RUN_STATUSES = new Set(["failed", "error"]);

let sqliteSeeded = false;
let lastDbStamp = "";
let lastSqliteActive: T3CodeEvent[] = [];
const seenRunStatus = new Map<string, string>();
const seenPendingReqs = new Set<string>();

// Trace tailers (initialized at current EOF so daemon boot never replays old logs)
const traceOffsets = new Map<string, number>();
let lastServerTurnStartAt = 0;
let lastBadgeTraceAt = 0;

function getMtimeStamp(filePath: string): string {
  try {
    const st = fs.statSync(filePath);
    return `${st.mtimeMs}:${st.size}`;
  } catch {
    return "";
  }
}

function pollT3Sqlite(): { active: T3CodeEvent[]; transitions: T3CodeEvent[] } {
  const active: T3CodeEvent[] = [];
  const transitions: T3CodeEvent[] = [];

  if (!fs.existsSync(T3_SQLITE_PATH)) {
    return { active, transitions };
  }

  const stamp = `${getMtimeStamp(T3_SQLITE_PATH)}|${getMtimeStamp(T3_SQLITE_WAL_PATH)}`;
  if (sqliteSeeded && stamp === lastDbStamp) {
    return { active: lastSqliteActive, transitions };
  }
  lastDbStamp = stamp;

  let db: Database | null = null;
  try {
    db = new Database(T3_SQLITE_PATH, { readonly: true });

    // 1. Read latest runs joined with v2 thread titles
    const runRows = db
      .query(
        `
        SELECT
          r.run_id AS runId,
          r.thread_id AS threadId,
          r.provider AS provider,
          r.status AS status,
          r.requested_at AS requestedAt,
          r.completed_at AS completedAt,
          COALESCE(t.title, '') AS title
        FROM orchestration_v2_projection_runs r
        LEFT JOIN orchestration_v2_projection_threads t ON t.thread_id = r.thread_id
        ORDER BY r.rowid DESC
        LIMIT 30
        `
      )
      .all() as Array<{
      runId: string;
      threadId: string;
      provider: string;
      status: string;
      requestedAt: string;
      completedAt: string | null;
      title: string;
    }>;

    // 2. Read pending approval / user-input runtime requests
    const pendingReqs = db
      .query(
        `
        SELECT
          req.runtime_request_id AS reqId,
          req.thread_id AS threadId,
          req.kind AS kind,
          COALESCE(t.title, '') AS title
        FROM orchestration_v2_projection_runtime_requests req
        LEFT JOIN orchestration_v2_projection_threads t ON t.thread_id = req.thread_id
        WHERE req.status = 'pending'
        LIMIT 10
        `
      )
      .all() as Array<{
      reqId: string;
      threadId: string;
      kind: string;
      title: string;
    }>;

    const currentPendingIds = new Set<string>();
    for (const req of pendingReqs) {
      currentPendingIds.add(req.reqId);
      const shortTitle = req.title ? req.title.trim().slice(0, 18) : "T3 Code";
      const ev: T3CodeEvent = {
        kind: "blocked",
        threadId: req.threadId,
        label: `T3·${shortTitle}`,
        detail: req.kind || "等你审批/回复",
        source: "sqlite"
      };
      active.push(ev);
      if (sqliteSeeded && !seenPendingReqs.has(req.reqId)) {
        transitions.push(ev);
      }
      seenPendingReqs.add(req.reqId);
    }
    for (const oldId of [...seenPendingReqs]) {
      if (!currentPendingIds.has(oldId)) seenPendingReqs.delete(oldId);
    }

    for (const r of runRows) {
      const status = String(r.status || "").toLowerCase();
      const prev = seenRunStatus.get(r.runId);
      seenRunStatus.set(r.runId, status);
      const shortTitle = r.title ? r.title.trim().slice(0, 18) : (r.provider || "T3 Code");

      if (ACTIVE_RUN_STATUSES.has(status)) {
        active.push({
          kind: "working",
          threadId: r.threadId,
          label: `T3·${shortTitle}`,
          detail: r.provider || "running",
          source: "sqlite"
        });
      } else if (sqliteSeeded && prev !== status) {
        if (DONE_RUN_STATUSES.has(status)) {
          transitions.push({
            kind: "done",
            threadId: r.threadId,
            label: `T3·${shortTitle}`,
            detail: r.title || "T3 Code 任务完工",
            source: "sqlite"
          });
        } else if (ERROR_RUN_STATUSES.has(status)) {
          transitions.push({
            kind: "error",
            threadId: r.threadId,
            label: `T3·${shortTitle}`,
            detail: r.title || "T3 Code 执行出错",
            source: "sqlite"
          });
        }
      }
    }

    // Keep map bounded
    if (seenRunStatus.size > 120) {
      const keep = new Set(runRows.map((r) => r.runId));
      for (const k of [...seenRunStatus.keys()]) {
        if (!keep.has(k)) seenRunStatus.delete(k);
      }
    }

    lastSqliteActive = active;
    sqliteSeeded = true;
  } catch {
    // Table may be busy or migrating; preserve last known active list and retry on next tick
    return { active: lastSqliteActive, transitions };
  } finally {
    try {
      db?.close();
    } catch {}
  }

  return { active, transitions };
}

function readAppendedTraceLines(filePath: string): string[] {
  try {
    const st = fs.statSync(filePath);
    const prev = traceOffsets.get(filePath);
    if (prev === undefined) {
      // Seed at current EOF on startup so we never replay old history
      traceOffsets.set(filePath, st.size);
      return [];
    }
    const start = st.size < prev ? 0 : prev;
    if (st.size <= start) return [];

    // Cap read to last 256KB if a huge burst happened
    const readStart = st.size - start > 262144 ? st.size - 262144 : start;
    const len = st.size - readStart;
    const fd = fs.openSync(filePath, "r");
    try {
      const buf = Buffer.allocUnsafe(len);
      fs.readSync(fd, buf, 0, len, readStart);
      traceOffsets.set(filePath, st.size);
      return buf.toString("utf8").split(/\r?\n/).filter(Boolean);
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return [];
  }
}

function pollT3Traces(): T3CodeEvent[] {
  const transitions: T3CodeEvent[] = [];
  const now = Date.now();

  const serverLines = readAppendedTraceLines(T3_SERVER_TRACE);
  for (const ln of serverLines) {
    if (ln.includes("EnvironmentCommands.startThreadTurn") || ln.includes("WorkflowRuntime.turn")) {
      lastServerTurnStartAt = now;
    }
  }

  const desktopLines = readAppendedTraceLines(T3_DESKTOP_TRACE);
  let badgeUpdated = false;
  for (const ln of desktopLines) {
    if (ln.includes("desktop:set-notification-badge") && ln.includes("desktop.ipc.invoke")) {
      badgeUpdated = true;
    }
  }

  if (badgeUpdated && now - lastBadgeTraceAt >= 4000) {
    lastBadgeTraceAt = now;
    transitions.push({
      kind: "done",
      threadId: "t3code-badge-trace",
      label: "T3 Code",
      detail: now - lastServerTurnStartAt < 10 * 60 * 1000 ? "刚跑完一轮任务" : "有新的完成提醒",
      source: "trace"
    });
  }

  return transitions;
}

export function pollT3Code(): { installed: boolean; active: T3CodeEvent[]; transitions: T3CodeEvent[] } {
  const installed = fs.existsSync(T3_USERDATA_DIR);
  if (!installed) {
    return { installed: false, active: [], transitions: [] };
  }
  const sq = pollT3Sqlite();
  const tr = pollT3Traces();
  return {
    installed: true,
    active: sq.active,
    transitions: [...sq.transitions, ...tr]
  };
}
