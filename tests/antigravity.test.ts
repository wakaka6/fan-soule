import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, test } from "bun:test";
import { checkAntigravityStatus } from "../daemon/antigravity.ts";

const brainRoot = fs.mkdtempSync(path.join(os.tmpdir(), "fan-soule-ag-test-"));

function writeTranscript(sessionId: string, entries: Array<Record<string, unknown>>) {
  const dir = path.join(brainRoot, sessionId, ".system_generated", "logs");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    path.join(dir, "transcript.jsonl"),
    entries.map((e) => JSON.stringify(e)).join("\n") + "\n",
    "utf8"
  );
}

afterAll(() => {
  try {
    fs.rmSync(brainRoot, { recursive: true, force: true });
  } catch {}
});

describe("Antigravity ConversationService & Minimal Fallback", () => {
  const MAIN_ID = "11111111-1111-4111-8111-111111111111";
  const SUB_ID = "22222222-2222-4222-8222-222222222222";

  test("ConversationService holds main as working while any child conversation is RUNNING", async () => {
    const mockFetch = (async (url: string | URL, init?: RequestInit) => {
      const target = String(url);
      const body = JSON.parse(String(init?.body || "{}"));
      if (target.endsWith("/GetConversation")) {
        if (body.conversationId === MAIN_ID) {
          return new Response(JSON.stringify({
            id: MAIN_ID,
            metadata: { parentConversationId: "" },
            state: { runState: "RUN_STATE_IDLE", updateTime: "2026-12-18T08:00:00Z" }
          }));
        }
        return new Response(JSON.stringify({
          id: SUB_ID,
          metadata: { parentConversationId: MAIN_ID },
          state: { runState: "RUN_STATE_RUNNING", updateTime: "2026-12-18T08:00:01Z" }
        }));
      }
      if (target.endsWith("/ListConversations")) {
        return new Response(JSON.stringify({
          conversations: [
            { id: SUB_ID, metadata: { parentConversationId: MAIN_ID }, state: { runState: "RUN_STATE_RUNNING" } }
          ]
        }));
      }
      return new Response("not found", { status: 404 });
    }) as typeof fetch;

    const mainStatus = await checkAntigravityStatus(MAIN_ID, {
      lsAddress: "127.0.0.1:9999",
      csrfToken: "tok",
      fetchImpl: mockFetch
    });
    expect(mainStatus.state).toBe("working");
    expect(mainStatus.isSubagent).toBe(false);

    const subStatus = await checkAntigravityStatus(SUB_ID, {
      lsAddress: "127.0.0.1:9999",
      csrfToken: "tok",
      fetchImpl: mockFetch
    });
    expect(subStatus.state).toBe("working");
    expect(subStatus.isSubagent).toBe(true);
  });

  test("ConversationService reports main done once main and all children are IDLE", async () => {
    const mockFetch = (async (url: string | URL) => {
      const target = String(url);
      if (target.endsWith("/GetConversation")) {
        return new Response(JSON.stringify({
          id: MAIN_ID,
          metadata: { parentConversationId: "" },
          state: { runState: "RUN_STATE_IDLE", updateTime: "2026-12-18T08:05:00Z" }
        }));
      }
      if (target.endsWith("/ListConversations")) {
        return new Response(JSON.stringify({
          conversations: [
            { id: SUB_ID, metadata: { parentConversationId: MAIN_ID }, state: { runState: "RUN_STATE_IDLE" } }
          ]
        }));
      }
      return new Response("not found", { status: 404 });
    }) as typeof fetch;

    const mainStatus = await checkAntigravityStatus(MAIN_ID, {
      lsAddress: "127.0.0.1:9999",
      csrfToken: "tok",
      fetchImpl: mockFetch
    });
    expect(mainStatus.state).toBe("done");
    expect(mainStatus.isSubagent).toBe(false);
    expect(mainStatus.changeKey).toBe("2026-12-18T08:05:00Z");
  });

  test("falls back cleanly to last-line transcript check when ConversationService env is absent", async () => {
    writeTranscript(MAIN_ID, [
      { step_index: 0, type: "USER_INPUT", status: "DONE", content: "hi" },
      { step_index: 1, type: "PLANNER_RESPONSE", status: "DONE", content: "done!" }
    ]);

    const res = await checkAntigravityStatus(MAIN_ID, {
      lsAddress: "",
      csrfToken: "",
      brainRoot
    });
    expect(res.state).toBe("done");
    expect(res.changeKey).toBe("1");
  });
});
