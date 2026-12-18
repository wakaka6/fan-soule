import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export interface AntigravityStatus {
  state: "working" | "done" | "unknown";
  isSubagent: boolean;
  /** Monotonic change key used to dedupe completion alerts (updateTime or stepIndex). */
  changeKey: string;
}

export interface AntigravityCheckOptions {
  lsAddress?: string;
  csrfToken?: string;
  brainRoot?: string;
  fetchImpl?: typeof fetch;
}

interface ConversationRecord {
  id?: string;
  metadata?: { parentConversationId?: string };
  state?: { runState?: string; updateTime?: string };
}

const DEFAULT_BRAIN_ROOT = path.join(os.homedir(), ".gemini", "antigravity", "brain");

async function callConversationService<T>(
  lsAddress: string,
  csrfToken: string,
  method: string,
  body: Record<string, unknown>,
  fetchImpl: typeof fetch
): Promise<T | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 1500);
  try {
    const res = await fetchImpl(`http://${lsAddress}/product.v1.ConversationService/${method}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Connect-Protocol-Version": "1",
        "x-antigravity-csrf-token": csrfToken
      },
      body: JSON.stringify(body),
      signal: ctrl.signal
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function queryViaConversationService(
  sessionId: string,
  lsAddress: string,
  csrfToken: string,
  fetchImpl: typeof fetch
): Promise<AntigravityStatus | null> {
  const conv = await callConversationService<ConversationRecord>(
    lsAddress,
    csrfToken,
    "GetConversation",
    { conversationId: sessionId },
    fetchImpl
  );
  if (!conv?.state) return null;

  const isSubagent = Boolean(conv.metadata?.parentConversationId);
  const changeKey = conv.state.updateTime || "";
  if (conv.state.runState !== "RUN_STATE_IDLE") {
    return { state: "working", isSubagent, changeKey };
  }

  // Main conversation is idle — check directly whether any child subagent is still running.
  if (!isSubagent) {
    const children = await callConversationService<{ conversations?: ConversationRecord[] }>(
      lsAddress,
      csrfToken,
      "ListConversations",
      { parentConversationId: sessionId, pageSize: 20, includeArchived: false },
      fetchImpl
    );
    const anyChildRunning = (children?.conversations || []).some(
      (c) => c.state?.runState && c.state.runState !== "RUN_STATE_IDLE"
    );
    if (anyChildRunning) {
      return { state: "working", isSubagent: false, changeKey };
    }
  }

  return { state: "done", isSubagent, changeKey };
}

function readLastTranscriptLine(sessionId: string, brainRoot: string): AntigravityStatus {
  const p = path.join(brainRoot, sessionId, ".system_generated", "logs", "transcript.jsonl");
  try {
    const st = fs.statSync(p);
    if (st.size === 0) return { state: "unknown", isSubagent: false, changeKey: "" };
    const len = Math.min(st.size, 16384);
    const fd = fs.openSync(p, "r");
    let tail = "";
    try {
      const buf = Buffer.allocUnsafe(len);
      fs.readSync(fd, buf, 0, len, st.size - len);
      tail = buf.toString("utf8");
    } finally {
      fs.closeSync(fd);
    }
    const lines = tail.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    for (let i = lines.length - 1; i >= 0; i--) {
      try {
        const obj = JSON.parse(lines[i]);
        const changeKey = String(obj?.step_index ?? "");
        const done =
          obj?.type === "PLANNER_RESPONSE" &&
          obj?.status === "DONE" &&
          (!Array.isArray(obj?.tool_calls) || obj.tool_calls.length === 0) &&
          typeof obj?.content === "string" &&
          obj.content.trim().length > 0;
        return { state: done ? "done" : "working", isSubagent: false, changeKey };
      } catch {}
    }
  } catch {}
  return { state: "unknown", isSubagent: false, changeKey: "" };
}

/**
 * Single-source-of-truth Antigravity run-state check:
 * 1. Primary: official ConversationService (GetConversation + ListConversations by parentConversationId).
 * 2. Fallback: minimal last-line transcript check (paired with app-level Magpie quiescence in server.ts).
 */
export async function checkAntigravityStatus(
  sessionId: string,
  opts: AntigravityCheckOptions = {}
): Promise<AntigravityStatus> {
  const cleanId = sessionId.trim();
  if (!cleanId || !/^[a-zA-Z0-9_-]{8,64}$/.test(cleanId)) {
    return { state: "unknown", isSubagent: false, changeKey: "" };
  }
  const lsAddress = (opts.lsAddress ?? process.env.ANTIGRAVITY_LS_ADDRESS ?? "").trim();
  const csrfToken = (opts.csrfToken ?? process.env.ANTIGRAVITY_CSRF_TOKEN ?? "").trim();
  if (lsAddress && csrfToken) {
    const live = await queryViaConversationService(cleanId, lsAddress, csrfToken, opts.fetchImpl ?? fetch);
    if (live) return live;
  }
  return readLastTranscriptLine(cleanId, opts.brainRoot || DEFAULT_BRAIN_ROOT);
}
