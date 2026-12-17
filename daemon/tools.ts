import { formatDurationZh, type DurableStore, type RepeatRule } from "./durable.ts";

export type ToolRisk = "read" | "low" | "confirm";

export interface ToolResult {
  name: string;
  ok: boolean;
  summary: string;
  data?: unknown;
  focusedWindow?: boolean;
}

export interface ToolDef {
  name: string;
  description: string;
  replaySafe: boolean;
  risk: ToolRisk;
  parameters: Record<string, unknown>;
}

/** Cross-platform port boundary: core tools never touch OS APIs directly. */
export interface ToolPorts {
  durable: DurableStore;
  onTimersChanged: () => void;
  memory: {
    save: (text: string) => { id: string; text: string };
    search: (query: string) => Array<{ id: string; date: string; tag: string; text: string }>;
    listRecent: (limit?: number) => Array<{ id: string; date: string; tag: string; text: string }>;
    forget: (idOrQuery: string) => { ok: boolean; removed?: string };
  };
  inspect: {
    workers: () => Array<{ label: string; source: string; status: string; detail?: string }>;
    today: () => {
      codingMinutes: number;
      totalTokensToday: number;
      todayCostUsd: number;
      bac: number;
      mood: string;
      focusedApp: string;
      songsPlayed: number;
    };
    music: () => { playing: boolean; title: string; artist: string; app: string };
  };
  desktop: {
    controlMedia: (action: "playpause" | "next" | "previous") => Promise<boolean>;
    focusWindow: (appName?: string) => Promise<{ ok: boolean; summary: string }>;
  };
  pet: {
    perform: (action: string) => { ok: boolean; summary: string };
  };
}

export const TOOL_DEFS: ToolDef[] = [
  {
    name: "timer",
    description:
      "管理持久化番茄钟与定时提醒（重启不丢失）。" +
      "用户说「开番茄钟/专注模式」时直接用 start_pomodoro（默认25分钟专注+5分钟休息，用户没说时长也能直接开）；" +
      "用户说「X分钟后/几点叫我/每天几点提醒」时用 add_reminder；" +
      "也可以用 add_reminder(follow_up=true) 给自己定闹钟稍后跟进。",
    replaySafe: false,
    risk: "low",
    parameters: {
      type: "object",
      properties: {
        action: {
          type: "string",
          enum: [
            "start_pomodoro",
            "pause_pomodoro",
            "resume_pomodoro",
            "skip_pomodoro",
            "stop_pomodoro",
            "add_reminder",
            "cancel",
            "list"
          ]
        },
        goal: { type: "string", description: "番茄钟专注目标，如 写周报、修bug（可选）" },
        focus_minutes: { type: "number", description: "番茄钟专注分钟数，默认 25" },
        break_minutes: { type: "number", description: "番茄钟休息分钟数，默认 5" },
        rounds: { type: "number", description: "目标轮数，0 表示持续循环（默认 0）" },
        label: { type: "string", description: "提醒标题或要取消的关键词，如 取外卖、开会" },
        delay_seconds: { type: "number", description: "相对秒数（如 15分钟=900）" },
        at: { type: "string", description: "绝对时间，如 15:30 或 2026-12-18 09:00" },
        repeat: { type: "string", enum: ["daily", "weekdays", "hourly"], description: "周期重复规则（可选）" },
        follow_up: { type: "boolean", description: "设为 true 表示 Agent 自设跟进闹钟" },
        id: { type: "string", description: "要取消的定时器 ID（可选，也可用 label 模糊匹配）" }
      },
      required: ["action"]
    }
  },
  {
    name: "todo",
    description: "管理用户的持久化个人待办与承诺清单（新增、标记完成、重新打开、删除、查看）。",
    replaySafe: false,
    risk: "low",
    parameters: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["add", "complete", "reopen", "remove", "list"] },
        text: { type: "string", description: "待办内容（add 时必填）或模糊匹配关键词（complete/reopen/remove）" },
        id: { type: "string", description: "待办 ID（可选）" },
        due: { type: "string", description: "截止时间说明，如 today / tomorrow / 周五（可选）" },
        priority: { type: "string", enum: ["low", "normal", "high"] },
        filter: { type: "string", enum: ["open", "done", "all"], description: "list 过滤条件，默认 open" }
      },
      required: ["action"]
    }
  },
  {
    name: "memory",
    description: "读写与检索万魔殿小酒本（长期个人记忆：用户偏好、约定、近况、旧事）。",
    replaySafe: false,
    risk: "low",
    parameters: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["save", "search", "list_recent", "forget"] },
        text: { type: "string", description: "save 时要记住的简短内容（8~80字）" },
        query: { type: "string", description: "search 或 forget 时的关键词 / ID" }
      },
      required: ["action"]
    }
  },
  {
    name: "inspect",
    description: "只读查看当前真实状态：进行中的番茄钟/提醒/待办、后台编码 Agent 状态、今日活跃统计或正在放的歌。",
    replaySafe: true,
    risk: "read",
    parameters: {
      type: "object",
      properties: {
        scope: { type: "string", enum: ["jobs", "workers", "today", "music", "all"] }
      },
      required: ["scope"]
    }
  },
  {
    name: "desktop",
    description: "执行轻量桌面操作：控制音乐播放（暂停/继续、上一首、下一首）或切回/聚焦指定应用窗口。",
    replaySafe: false,
    risk: "low",
    parameters: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["media_playpause", "media_next", "media_prev", "focus_window"] },
        app_name: { type: "string", description: "focus_window 时的目标应用名；留空则切回最近完工的后台窗口" }
      },
      required: ["action"]
    }
  },
  {
    name: "pet_action",
    description: "执行梵·醺儿专属酒馆互动：倒红酒、点特调（双可乐/冰红茶/粉红马提尼）、喝生命之水、冰水醒酒、小电视跳舞，或打开轮盘拼酒/表情图鉴/收工账单。",
    replaySafe: false,
    risk: "low",
    parameters: {
      type: "object",
      properties: {
        action: {
          type: "string",
          enum: [
            "drink",
            "cola_mix",
            "iced_tea",
            "hell_martini",
            "life_water",
            "sober",
            "dance_tv",
            "open_roulette",
            "open_gallery",
            "open_receipt"
          ]
        }
      },
      required: ["action"]
    }
  }
];

export const OPENAI_TOOLS = TOOL_DEFS.map((t) => ({
  type: "function" as const,
  function: {
    name: t.name,
    description: t.description,
    parameters: t.parameters
  }
}));

export function getToolDef(name: string): ToolDef | undefined {
  return TOOL_DEFS.find((t) => t.name === name);
}

export async function executeTool(
  name: string,
  args: Record<string, any>,
  ports: ToolPorts
): Promise<ToolResult> {
  const a = args && typeof args === "object" ? args : {};

  switch (name) {
    case "timer": {
      const action = String(a.action || "list");
      const d = ports.durable;

      if (action === "start_pomodoro" || (action === "start" && !a.delay_seconds && !a.at)) {
        const pomo = d.startPomodoro({
          goal: a.goal || a.label,
          focusMinutes: typeof a.focus_minutes === "number" ? a.focus_minutes : 25,
          breakMinutes: typeof a.break_minutes === "number" ? a.break_minutes : 5,
          targetRounds: typeof a.rounds === "number" ? a.rounds : 0
        });
        ports.onTimersChanged();
        return {
          name,
          ok: true,
          summary: `已开启番茄钟「${pomo.label}」（专注 ${Math.round(pomo.focusSec / 60)} 分钟 / 休息 ${Math.round(pomo.breakSec / 60)} 分钟，第 1 轮）`,
          data: { id: pomo.id, label: pomo.label, focusMin: Math.round(pomo.focusSec / 60), breakMin: Math.round(pomo.breakSec / 60) }
        };
      }

      if (action === "pause_pomodoro") {
        const pomo = d.pausePomodoro();
        if (!pomo) return { name, ok: false, summary: "当前没有进行中的番茄钟" };
        ports.onTimersChanged();
        return { name, ok: true, summary: `已暂停番茄钟「${pomo.label}」（剩余 ${formatDurationZh(pomo.pausedRemainingSec || 0)}）` };
      }

      if (action === "resume_pomodoro") {
        const pomo = d.resumePomodoro();
        if (!pomo) return { name, ok: false, summary: "当前没有暂停中的番茄钟" };
        ports.onTimersChanged();
        return { name, ok: true, summary: `已继续番茄钟「${pomo.label}」` };
      }

      if (action === "skip_pomodoro") {
        const res = d.skipPomodoroPhase();
        if (!res) return { name, ok: false, summary: "当前没有进行中的番茄钟" };
        ports.onTimersChanged();
        if (res.completed) return { name, ok: true, summary: "已结束全部番茄钟轮次" };
        const nextZh = res.nextPhase === "focus" ? `第 ${res.timer?.round || 1} 轮专注` : "休息阶段";
        return { name, ok: true, summary: `已跳过当前阶段，进入${nextZh}` };
      }

      if (action === "stop_pomodoro") {
        const stopped = d.stopPomodoro();
        if (!stopped) return { name, ok: false, summary: "当前没有进行中的番茄钟" };
        ports.onTimersChanged();
        return { name, ok: true, summary: `已结束番茄钟「${stopped.label}」` };
      }

      if (action === "add_reminder" || action === "start") {
        const label = String(a.label || a.goal || "提醒").trim();
        const delaySec = typeof a.delay_seconds === "number"
          ? a.delay_seconds
          : typeof a.seconds === "number"
            ? a.seconds
            : typeof a.minutes === "number"
              ? a.minutes * 60
              : undefined;
        const repeat = (a.repeat === "daily" || a.repeat === "weekdays" || a.repeat === "hourly")
          ? (a.repeat as RepeatRule)
          : undefined;
        const row = d.addTimer({
          kind: a.follow_up ? "follow_up" : (repeat ? "recurring" : "once"),
          label,
          delaySeconds: delaySec,
          at: typeof a.at === "string" ? a.at : undefined,
          repeat
        });
        if (!row) {
          return { name, ok: false, summary: "缺少有效时间（请提供 delay_seconds 或 HH:MM 格式的 at）" };
        }
        ports.onTimersChanged();
        const remSec = Math.max(1, Math.ceil((row.endsAt - Date.now()) / 1000));
        const repeatTag = row.repeatRule ? `（周期:${row.repeatRule}）` : "";
        return {
          name,
          ok: true,
          summary: `已设置「${row.label}」${repeatTag}，将在 ${formatDurationZh(remSec)} 后触发`,
          data: { id: row.id, label: row.label, endsAt: row.endsAt }
        };
      }

      if (action === "cancel") {
        const cancelled = d.cancelTimer(String(a.id || a.label || ""));
        if (!cancelled) return { name, ok: false, summary: "没有找到匹配的进行中计时器或提醒" };
        ports.onTimersChanged();
        return { name, ok: true, summary: `已取消「${cancelled.label}」` };
      }

      // list
      const list = d.listActiveTimers();
      if (list.length === 0) return { name, ok: true, summary: "当前没有进行中的番茄钟或提醒", data: [] };
      const now = Date.now();
      const lines = list.map((t) => {
        const rem = t.status === "paused" ? (t.pausedRemainingSec || 0) : Math.max(0, Math.ceil((t.endsAt - now) / 1000));
        const extra = t.kind === "pomodoro" ? `(${t.phase}#${t.round}${t.status === "paused" ? "·暂停" : ""})` : (t.repeatRule ? `(${t.repeatRule})` : "");
        return `${t.label}${extra} 剩${formatDurationZh(rem)}`;
      });
      return { name, ok: true, summary: `进行中：${lines.join("；")}`, data: list };
    }

    case "todo": {
      const action = String(a.action || "list");
      const d = ports.durable;
      if (action === "add") {
        const row = d.addTodo(String(a.text || ""), {
          priority: a.priority,
          due: typeof a.due === "string" ? a.due : null
        });
        if (!row) return { name, ok: false, summary: "待办内容不能为空" };
        return { name, ok: true, summary: `已记下待办：「${row.text}」`, data: row };
      }
      if (action === "complete") {
        const row = d.completeTodo(String(a.id || a.text || ""));
        if (!row) return { name, ok: false, summary: "未找到匹配的未完成待办" };
        return { name, ok: true, summary: `已完成待办：「${row.text}」`, data: row };
      }
      if (action === "reopen") {
        const row = d.reopenTodo(String(a.id || a.text || ""));
        if (!row) return { name, ok: false, summary: "未找到匹配的已完成待办" };
        return { name, ok: true, summary: `已重新打开待办：「${row.text}」`, data: row };
      }
      if (action === "remove") {
        const row = d.removeTodo(String(a.id || a.text || ""));
        if (!row) return { name, ok: false, summary: "未找到匹配的待办" };
        return { name, ok: true, summary: `已删除待办：「${row.text}」` };
      }
      const filter = a.filter === "done" || a.filter === "all" ? a.filter : "open";
      const rows = d.listTodos(filter);
      if (rows.length === 0) return { name, ok: true, summary: filter === "open" ? "当前没有未完成待办" : "待办列表为空", data: [] };
      return {
        name,
        ok: true,
        summary: rows.slice(0, 8).map((r, i) => `${i + 1}.${r.status === "done" ? "[完成]" : ""}${r.text}${r.due ? `(${r.due})` : ""}`).join("；"),
        data: rows
      };
    }

    case "memory": {
      const action = String(a.action || "list_recent");
      if (action === "save") {
        const text = String(a.text || "").trim();
        if (!text) return { name, ok: false, summary: "记忆内容为空" };
        const saved = ports.memory.save(text);
        return { name, ok: true, summary: `已记进小酒本：${saved.text}` };
      }
      if (action === "search") {
        const q = String(a.query || a.text || "").trim();
        const hits = ports.memory.search(q);
        if (hits.length === 0) return { name, ok: true, summary: `小酒本里没翻到与「${q}」相关的记录`, data: [] };
        return {
          name,
          ok: true,
          summary: hits.slice(0, 5).map((h) => `[${h.date}] ${h.text}`).join("；"),
          data: hits.slice(0, 5)
        };
      }
      if (action === "forget") {
        const res = ports.memory.forget(String(a.query || a.text || ""));
        return { name, ok: res.ok, summary: res.ok ? `已从小酒本抹掉：${res.removed}` : "没找到对应的记录" };
      }
      const recent = ports.memory.listRecent(6);
      if (recent.length === 0) return { name, ok: true, summary: "小酒本最近还是空的", data: [] };
      return {
        name,
        ok: true,
        summary: recent.map((h) => `[${h.date}] ${h.text}`).join("；"),
        data: recent
      };
    }

    case "inspect": {
      const scope = String(a.scope || "all");
      const out: Record<string, unknown> = {};
      const parts: string[] = [];
      if (scope === "jobs" || scope === "all") {
        const timers = ports.durable.listActiveTimers();
        const todos = ports.durable.listTodos("open");
        out.timers = timers;
        out.todos = todos;
        parts.push(`番茄钟/提醒:${timers.length}条, 待办:${todos.length}项`);
      }
      if (scope === "workers" || scope === "all") {
        const workers = ports.inspect.workers();
        out.workers = workers;
        parts.push(workers.length > 0
          ? `后台Agent:${workers.map((w) => `${w.label}(${w.status})`).join(",")}`
          : "后台Agent:无活跃任务");
      }
      if (scope === "today" || scope === "all") {
        const td = ports.inspect.today();
        out.today = td;
        parts.push(`今日活跃:${td.codingMinutes}分钟, Token:${td.totalTokensToday}, BAC:${Math.round(td.bac)}%`);
      }
      if (scope === "music" || scope === "all") {
        const m = ports.inspect.music();
        out.music = m;
        parts.push(m.playing ? `正在播放:${m.title}${m.artist ? `-${m.artist}` : ""}` : "未播放音乐");
      }
      return { name, ok: true, summary: parts.join(" | "), data: out };
    }

    case "desktop": {
      const action = String(a.action || "");
      if (action === "media_playpause" || action === "media_next" || action === "media_prev") {
        const map = { media_playpause: "playpause", media_next: "next", media_prev: "previous" } as const;
        const ok = await ports.desktop.controlMedia(map[action]);
        const zh = action === "media_next" ? "已切下一首" : action === "media_prev" ? "已切上一首" : "已切换播放/暂停";
        return { name, ok, summary: ok ? zh : "当前没有检测到在运行的播放器" };
      }
      if (action === "focus_window") {
        const res = await ports.desktop.focusWindow(typeof a.app_name === "string" ? a.app_name : undefined);
        return { name, ok: res.ok, summary: res.summary, focusedWindow: res.ok };
      }
      return { name, ok: false, summary: "不支持的桌面动作" };
    }

    case "pet_action": {
      const res = ports.pet.perform(String(a.action || "drink"));
      return { name, ok: res.ok, summary: res.summary };
    }

    default:
      return { name, ok: false, summary: `未知工具：${name}` };
  }
}
