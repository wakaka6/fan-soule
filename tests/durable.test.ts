import { afterAll, describe, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DurableStore, parseAtTime } from "../daemon/durable.ts";
import { OPENAI_TOOLS, executeTool, type ToolPorts } from "../daemon/tools.ts";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "fan-soule-durable-test-"));

afterAll(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

function makeMockPorts(durable: DurableStore): ToolPorts {
  const notes: Array<{ id: string; date: string; tag: string; text: string }> = [];
  return {
    durable,
    onTimersChanged: () => {},
    memory: {
      save: (text) => {
        const n = { id: `m_${notes.length + 1}`, date: "2026-12-18", tag: "user", text };
        notes.push(n);
        return { id: n.id, text: n.text };
      },
      search: (q) => notes.filter((n) => n.text.toLowerCase().includes(q.toLowerCase())),
      listRecent: (limit = 6) => notes.slice(-limit).reverse(),
      forget: (q) => {
        const i = notes.findIndex((n) => n.id === q || n.text.includes(q));
        if (i < 0) return { ok: false };
        const [removed] = notes.splice(i, 1);
        return { ok: true, removed: removed.text };
      }
    },
    inspect: {
      workers: () => [{ label: "Pi", source: "pi", status: "working", detail: "editing tests" }],
      today: () => ({ codingMinutes: 42, totalTokensToday: 12000, todayCostUsd: 0.15, bac: 12, mood: "idle_sober", focusedApp: "Kitty", songsPlayed: 3 }),
      music: () => ({ playing: true, title: "Midnight Groove", artist: "Lo-Fi", app: "Apple Music" })
    },
    desktop: {
      controlMedia: async () => true,
      focusWindow: async (app) => ({ ok: true, summary: `已切到 ${app || "Terminal"}` })
    },
    pet: {
      perform: (action) => ({ ok: true, summary: `pet:${action}` })
    }
  };
}

describe("DurableStore (SQLite WAL) & Watchdog", () => {
  test("survives restart and marks unfinished runs interrupted on boot", () => {
    const dbPath = path.join(tmpDir, "restart.sqlite");
    const t0 = 1_766_000_000_000;

    const s1 = new DurableStore(dbPath);
    s1.startPomodoro({ goal: "写设计文档", focusMinutes: 25, breakMinutes: 5, now: t0 });
    s1.addTodo("发布 v0.3.0", { priority: "high", due: "today", now: t0 });
    s1.appendFact("run_ok", "run_started", { input: "hi" }, t0);
    s1.appendFact("run_ok", "user_msg", { text: "帮我记一下喝水" }, t0 + 1);
    s1.appendFact("run_ok", "assistant_msg", { text: "记在小酒本里啦" }, t0 + 2);
    s1.appendFact("run_ok", "run_finished", { ok: true }, t0 + 3);
    // Simulate a crash mid-run (no run_finished)
    s1.appendFact("run_crashed", "run_started", { input: "crash" }, t0 + 10);
    s1.close();

    const s2 = new DurableStore(dbPath);
    const rec = s2.recoverOnBoot(t0 + 20);
    expect(rec.interruptedRuns).toBe(1);
    expect(rec.activeTimers).toBe(1);
    expect(rec.openTodos).toBe(1);

    const pomo = s2.getActivePomodoro();
    expect(pomo?.label).toBe("写设计文档");
    expect(pomo?.focusSec).toBe(1500);
    expect(s2.listTodos("open")[0]?.text).toBe("发布 v0.3.0");
    expect(s2.recentChatTurns(10).length).toBe(2);
    // Second boot should find 0 newly interrupted runs
    expect(s2.recoverOnBoot(t0 + 30).interruptedRuns).toBe(0);
    s2.close();
  });

  test("advances Pomodoro focus -> short_break -> focus -> long_break and handles pause/resume", () => {
    const store = new DurableStore(":memory:");
    const t0 = 1_766_000_000_000;
    const p = store.startPomodoro({ goal: "深度编码", focusMinutes: 25, breakMinutes: 5, longBreakMinutes: 15, now: t0 });
    expect(p.phase).toBe("focus");
    expect(p.round).toBe(1);

    // Pause 10m in -> 15m left
    const paused = store.pausePomodoro(t0 + 10 * 60_000);
    expect(paused?.status).toBe("paused");
    expect(paused?.pausedRemainingSec).toBe(15 * 60);
    // Tick while paused should NOT fire
    expect(store.tick(t0 + 60 * 60_000).length).toBe(0);

    // Resume at t1 -> finishes 15m later
    const t1 = t0 + 20 * 60_000;
    const resumed = store.resumePomodoro(t1);
    expect(resumed?.status).toBe("running");

    const due1 = store.tick(t1 + 15 * 60_000 + 100);
    expect(due1.length).toBe(1);
    expect(due1[0].prevPhase).toBe("focus");
    expect(due1[0].nextPhase).toBe("short_break");

    // Advance through rounds 2, 3, 4 -> round 4 focus ends in long_break
    store.skipPomodoroPhase(t1 + 16 * 60_000); // -> focus #2
    store.skipPomodoroPhase(t1 + 17 * 60_000); // -> short_break #2
    store.skipPomodoroPhase(t1 + 18 * 60_000); // -> focus #3
    store.skipPomodoroPhase(t1 + 19 * 60_000); // -> short_break #3
    store.skipPomodoroPhase(t1 + 20 * 60_000); // -> focus #4
    const r4 = store.skipPomodoroPhase(t1 + 21 * 60_000);
    expect(r4?.nextPhase).toBe("long_break");
    store.close();
  });

  test("handles absolute time parsing, recurring schedules, missed sleep wakeups, and outbox quiet budget", () => {
    const store = new DurableStore(":memory:");
    const base = new Date(2026, 11, 18, 10, 0, 0, 0).getTime();

    const parsed = parseAtTime("15:30", base);
    expect(parsed).not.toBeNull();
    expect(parsed!.hhmm).toBe("15:30");
    expect(parsed!.ms).toBeGreaterThan(base);

    const rec = store.addTimer({ label: "站会", at: "10:30", repeat: "daily", now: base });
    expect(rec?.kind).toBe("recurring");

    // Simulate waking up 5 minutes late -> fires with missed=true and rolls to next day
    const due = store.tick(base + 35 * 60_000);
    expect(due.length).toBe(1);
    expect(due[0].missed).toBe(true);
    const active = store.listActiveTimers();
    expect(active.length).toBe(1);
    expect(active[0].endsAt).toBeGreaterThan(base + 20 * 3600_000);

    // Outbox attention budget: quietMode holds normal, delivers urgent
    store.enqueueOutbox({ priority: "normal", text: "普通消息", now: base });
    store.enqueueOutbox({ priority: "urgent", text: "紧急提醒", now: base });
    const quietOut = store.flushOutbox({ quietMode: true, now: base + 100 });
    expect(quietOut.map((x) => x.text)).toEqual(["紧急提醒"]);
    expect(store.flushOutbox({ quietMode: true, now: base + 200 }).length).toBe(0);
    const normalOut = store.flushOutbox({ quietMode: false, now: base + 300 });
    expect(normalOut.map((x) => x.text)).toEqual(["普通消息"]);
    store.close();
  });
});

describe("Orthogonal 6-Tool Router Layer", () => {
  test("exposes exactly 6 orthogonal tools and runs end-to-end pomodoro/todo/memory/inspect", async () => {
    expect(OPENAI_TOOLS.length).toBe(6);

    const store = new DurableStore(":memory:");
    const ports = makeMockPorts(store);

    // "开番茄钟" with no explicit duration defaults cleanly to 25m/5m
    const rPomo = await executeTool("timer", { action: "start_pomodoro" }, ports);
    expect(rPomo.ok).toBe(true);
    expect(rPomo.summary).toContain("25 分钟");
    expect(store.getPrimaryTimerView().kind).toBe("pomodoro");

    // Todo add + fuzzy complete
    const rAdd = await executeTool("todo", { action: "add", text: "整理发布说明", priority: "high" }, ports);
    expect(rAdd.ok).toBe(true);
    const rDone = await executeTool("todo", { action: "complete", text: "发布说明" }, ports);
    expect(rDone.ok).toBe(true);
    expect(store.listTodos("open").length).toBe(0);

    // Memory save + search
    await executeTool("memory", { action: "save", text: "达令喜欢手冲浅烘耶加雪菲" }, ports);
    const rMem = await executeTool("memory", { action: "search", query: "耶加雪菲" }, ports);
    expect(rMem.ok).toBe(true);
    expect(rMem.summary).toContain("耶加雪菲");

    // Inspect read-only
    const rInspect = await executeTool("inspect", { scope: "all" }, ports);
    expect(rInspect.ok).toBe(true);
    expect(rInspect.summary).toContain("Pi(working)");
    expect(rInspect.summary).toContain("Midnight Groove");

    store.close();
  });
});
