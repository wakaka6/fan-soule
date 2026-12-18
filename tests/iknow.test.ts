import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, test } from "bun:test";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "fan-soule-iknow-test-"));
process.env.FAN_SOULE_DATA_DIR = tmpDir;

const memory = await import("../daemon/memory.ts");
const iknow = await import("../daemon/iknow.ts");

afterAll(() => {
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {}
});

describe("Local Behavioral Knowledge Graph & iKnow Privacy Guard", () => {
  test("strips PII strings via isSafeProfileText", () => {
    expect(iknow.isSafeProfileText("音乐 / 音频重度用户")).toBe(true);
    expect(iknow.isSafeProfileText("workplace")).toBe(true);
    expect(iknow.isSafeProfileText("alice@example.com")).toBe(false);
    expect(iknow.isSafeProfileText("+86 138-0013-8000")).toBe(false);
    expect(iknow.isSafeProfileText("https://private.internal/doc")).toBe(false);
    expect(iknow.isSafeProfileText("北京市朝阳区某某街道18号楼3单元")).toBe(false);
    expect(iknow.isSafeProfileText("a")).toBe(false);
  });

  test("derives structured zero-permission profile facts from local habits & rhythm", () => {
    for (let i = 0; i < 6; i++) {
      memory.recordFocusedApp("Cursor");
    }
    memory.recordFocusedApp("Kitty");
    memory.recordProject("fan-soule");
    memory.recordProject("fan-soule");
    memory.recordSongPlay("夜に駆ける", "YOASOBI", "rock");
    memory.recordSongPlay("アイドル", "YOASOBI", "rock");
    memory.recordDrink(false);
    memory.recordDrink(false);
    memory.recordDrink(true);
    memory.recordDrink(true);
    memory.recordModelUse("auto/claude-haiku-5-5");
    memory.recordModelUse("auto/claude-haiku-5-5");
    memory.recordModelUse("auto/claude-haiku-5-5");

    const graph = memory.getUnifiedProfileGraph(false);
    const ids = graph.facts.map((f) => f.id);
    expect(ids).toContain("local:workspace");
    expect(ids).toContain("local:active_project");
    expect(ids).toContain("local:music_taste");
    expect(ids).toContain("local:bar_persona");
    expect(ids).toContain("local:ai_model");
    expect(graph.facts.every((f) => f.source === "local_graph")).toBe(true);
    expect(graph.macos).toBeNull();

    // Prompt snapshot includes real-time behavioral knowledge graph
    const snap = memory.buildSessionMemorySnapshot();
    expect(snap).toContain("达令行为知识图谱");
    expect(snap).toContain("开发与终端");
  });

  test("respects dismissed fact IDs and restores cleanly", () => {
    expect(memory.dismissProfileFact("local:workspace")).toBe(true);
    const afterDismiss = memory.getUnifiedProfileGraph(false);
    expect(afterDismiss.facts.some((f) => f.id === "local:workspace")).toBe(false);
    expect(afterDismiss.dismissedCount).toBe(1);

    const restored = memory.restoreDismissedProfileFacts();
    expect(restored).toBe(1);
    const afterRestore = memory.getUnifiedProfileGraph(false);
    expect(afterRestore.facts.some((f) => f.id === "local:workspace")).toBe(true);
  });

  test("hides macOS knowledge facts immediately when opt-in toggle is off", () => {
    memory.setMacOsKnowledgeSnapshot({
      status: "granted",
      scannedAt: new Date().toISOString(),
      dbCount: 2,
      tripleCount: 420,
      calendarTodayCount: 3,
      calendarWeekCount: 9,
      facts: [
        {
          id: "macos:calendar_rhythm",
          subject: "达令",
          predicate: "日程节奏",
          object: "今日有 3 项日程",
          category: "macos",
          source: "macos_iknow",
          confidence: 0.9,
          evidence: "本周共 9 项日程",
          updatedAt: new Date().toISOString()
        }
      ],
      audit: {
        sources: [
          {
            path: "~/Library/Group Containers/group.com.apple.calendar/Calendar.sqlitedb",
            kind: "calendar",
            tables: ["CalendarItem (仅计数)"],
            rowsSampled: 9,
            extractedCount: 1
          }
        ],
        notAccessed: ["短信正文", "照片原图", "通讯录手机号与邮箱", "邮件内容"],
        filteredPiiCount: 0
      },
      message: "已读取 2 个本地图谱 · 提炼 1 条画像"
    });

    const whenOff = memory.getUnifiedProfileGraph(false);
    expect(whenOff.facts.some((f) => f.source === "macos_iknow")).toBe(false);
    expect(whenOff.macosPromptLines.length).toBe(0);
    expect(whenOff.macos).toBeNull();

    const whenOn = memory.getUnifiedProfileGraph(true);
    expect(whenOn.facts.some((f) => f.id === "macos:calendar_rhythm")).toBe(true);
    expect(whenOn.macosPromptLines).toEqual(["- 日程节奏：今日有 3 项日程（本周共 9 项日程）"]);
    expect(whenOn.macos?.audit.sources.length).toBe(1);
    expect(whenOn.macos?.dbCount).toBe(2);

    memory.setMacOsKnowledgeSnapshot(null);
  });

  test("never labels a daytime 11:00–13:00 peak as 偏深夜活跃 even when lateNightStreak >= 2", () => {
    const nb = memory.getNotebook();
    nb.stats.lateNightStreak = 3;
    nb.stats.lastLateNightDate = "2026-12-18";
    nb.rhythm.hourlyActivity = new Array(24).fill(0);
    nb.rhythm.hourlyActivity[11] = 4;
    nb.rhythm.hourlyActivity[12] = 5;

    const facts = iknow.deriveLocalGraphFacts(nb);
    const chrono = facts.find((f) => f.id === "local:chronotype");
    const lateNight = facts.find((f) => f.id === "local:late_night_streak");
    expect(chrono?.object).toContain("白天");
    expect(chrono?.object).toContain("11:00–13:00");
    expect(chrono?.object).not.toContain("深夜");
    expect(lateNight?.object).toBe("连续熬夜 3 晚");
  });
});
