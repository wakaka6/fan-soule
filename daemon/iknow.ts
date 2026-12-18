import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Database } from "bun:sqlite";
import type { ProfileFact, WineNotebook } from "./memory.ts";

export type MacOsGraphAccessStatus = "disabled" | "granted" | "needs_fda" | "unavailable";

export interface MacOsScannedSource {
  path: string;
  kind: "graph" | "calendar";
  tables: string[];
  rowsSampled: number;
  extractedCount: number;
}

export interface MacOsKnowledgeAudit {
  sources: MacOsScannedSource[];
  notAccessed: string[];
  filteredPiiCount: number;
}

export interface MacOsKnowledgeSnapshot {
  status: MacOsGraphAccessStatus;
  scannedAt: string;
  dbCount: number;
  tripleCount: number;
  calendarTodayCount: number | null;
  calendarWeekCount: number | null;
  facts: ProfileFact[];
  audit: MacOsKnowledgeAudit;
  message: string;
}

const NOT_ACCESSED_ITEMS = ["短信正文", "照片原图", "通讯录手机号与邮箱", "邮件内容"];

function toDisplayPath(fullPath: string): string {
  if (fullPath.startsWith(HOME_DIR)) {
    return "~" + fullPath.slice(HOME_DIR.length);
  }
  return fullPath;
}

const HOME_DIR = os.homedir();
const INTEL_DIR = path.join(HOME_DIR, "Library", "IntelligencePlatform");
const CALENDAR_DB_CANDIDATES = [
  path.join(HOME_DIR, "Library", "Group Containers", "group.com.apple.calendar", "Calendar.sqlitedb"),
  path.join(HOME_DIR, "Library", "Calendars", "Calendar Cache")
];
const ONTOLOGY_DIRS = [
  "/System/Library/PrivateFrameworks/IntelligencePlatformCore.framework/Versions/A/Resources",
  "/System/Library/PrivateFrameworks/IntelligencePlatform.framework/Versions/A/Resources"
];

// Privacy allowlist helpers — strictly strip PII (phones, emails, URLs, long raw messages, street numbers)
const PII_PATTERNS = [
  /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i,
  /https?:\/\//i,
  /\+?\d[\d\s\-()]{6,}\d/,
  /\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/,
  /(?:街道|弄|号楼|单元|室|Road|Ave|Street|Blvd|Apt\s*#?\d)/i
];

export function isSafeProfileText(raw: string): boolean {
  const s = raw.trim();
  if (s.length < 2 || s.length > 42) return false;
  for (const re of PII_PATTERNS) {
    if (re.test(s)) return false;
  }
  return true;
}

// Known Apple IntelligencePlatform ontology keywords -> clean Chinese companion labels
const ROUTINE_TOPIC_MAP: Array<{ match: RegExp; id: string; predicate: string; label: string; evidence: string }> = [
  { match: /\b(home|residence|atHome)\b/i, id: "macos:routine_home", predicate: "生活节律", label: "常驻居家模式", evidence: "macOS 图谱日常轨迹" },
  { match: /\b(work|workplace|office|employer)\b/i, id: "macos:routine_work", predicate: "生活节律", label: "有固定办公节奏", evidence: "macOS 图谱日常轨迹" },
  { match: /\b(commute|driving|transit)\b/i, id: "macos:routine_commute", predicate: "出行节律", label: "有日常通勤习惯", evidence: "macOS 图谱出行模式" },
  { match: /\b(gym|workout|fitness|running|exercise)\b/i, id: "macos:interest_fitness", predicate: "兴趣偏好", label: "保持运动健身", evidence: "macOS 图谱活动节点" },
  { match: /\b(music|podcast|audio|concert|song)\b/i, id: "macos:interest_music", predicate: "兴趣偏好", label: "音乐 / 音频重度用户", evidence: "macOS 图谱媒体节点" },
  { match: /\b(dining|restaurant|coffee|cafe|food)\b/i, id: "macos:interest_food", predicate: "兴趣偏好", label: "热衷探店或咖啡馆", evidence: "macOS 图谱生活节点" },
  { match: /\b(travel|flight|hotel|airport|trip)\b/i, id: "macos:interest_travel", predicate: "兴趣偏好", label: "有商旅或出行记录", evidence: "macOS 图谱行程节点" },
  { match: /\b(reading|book|article|news)\b/i, id: "macos:interest_reading", predicate: "兴趣偏好", label: "日常有阅读习惯", evidence: "macOS 图谱内容节点" },
  { match: /\b(game|gaming|steam|arcade)\b/i, id: "macos:interest_gaming", predicate: "兴趣偏好", label: "平时会打游戏放松", evidence: "macOS 图谱娱乐节点" },
  { match: /\b(photo|camera|pet|cat|dog)\b/i, id: "macos:interest_photo", predicate: "生活偏好", label: "常拍照记录生活", evidence: "macOS 图谱相册语义" }
];

// ============================================================
// Layer 1: Always-On Zero-Permission Behavioral Knowledge Graph
// (Inspired by iKnow's triple + confidence + evidence design!)
// ============================================================

const APP_CATEGORY_RULES: Array<{ cat: string; label: string; re: RegExp }> = [
  { cat: "coding", label: "开发与终端", re: /cursor|code|vscode|xcode|kitty|iterm|terminal|warp|ghostty|zed|intellij|goland|pycharm|webstorm|windsurf|antigravity|claude|codex|neovim|vim/i },
  { cat: "browser", label: "网页浏览", re: /chrome|safari|arc|firefox|edge|brave|dia|comet/i },
  { cat: "chat", label: "沟通协作", re: /feishu|lark|wechat|微信|slack|discord|telegram|messages|mail|zoom|tencent|腾讯会议|dingtalk|飞书/i },
  { cat: "design", label: "创作与设计", re: /figma|sketch|photoshop|blender|premiere|final cut|davinci|notion|obsidian|craft|linear|keynote/i },
  { cat: "media", label: "影音娱乐", re: /music|spotify|netease|网易云|qqmusic|qq音乐|bilibili|youtube|iina|vlc|steam|netflix/i }
];

export function classifyAppCategory(appName: string): string {
  for (const r of APP_CATEGORY_RULES) {
    if (r.re.test(appName)) return r.cat;
  }
  return "other";
}

function sumRange(arr: number[], hours: number[]): number {
  let total = 0;
  for (const h of hours) total += Number(arr[h] || 0);
  return total;
}

export function deriveLocalGraphFacts(nb: WineNotebook): ProfileFact[] {
  const facts: ProfileFact[] = [];
  const nowIso = new Date().toISOString();
  const rhythm = nb.rhythm;

  // 1. Chronotype / Hourly Activity Rhythm (strictly consistent with observed peak window!)
  const hourly = Array.isArray(rhythm?.hourlyActivity) && rhythm.hourlyActivity.length === 24
    ? rhythm.hourlyActivity
    : new Array(24).fill(0);
  const totalHourTicks = hourly.reduce((a, b) => a + Number(b || 0), 0);
  if (totalHourTicks >= 5) {
    const nightTicks = sumRange(hourly, [22, 23, 0, 1, 2, 3, 4]);
    const morningTicks = sumRange(hourly, [6, 7, 8, 9, 10, 11]);
    const dayTicks = sumRange(hourly, [9, 10, 11, 12, 13, 14, 15, 16, 17, 18]);
    const eveningTicks = sumRange(hourly, [19, 20, 21, 22, 23]);

    // Find true peak 2-hour sliding window so peakWindow always reflects real density
    let peakStart = 0;
    let peakSum = -1;
    for (let h = 0; h < 24; h++) {
      const s2 = (hourly[h] || 0) + (hourly[(h + 1) % 24] || 0);
      if (s2 > peakSum || (s2 === peakSum && (hourly[h] || 0) > (hourly[peakStart] || 0))) {
        peakSum = s2;
        peakStart = h;
      }
    }
    const peakWindow = `${String(peakStart).padStart(2, "0")}:00–${String((peakStart + 2) % 24).padStart(2, "0")}:00`;
    const nightRatio = nightTicks / totalHourTicks;
    const morningRatio = morningTicks / totalHourTicks;
    const dayRatio = dayTicks / totalHourTicks;
    const eveningRatio = eveningTicks / totalHourTicks;
    const peakIsNight = peakStart >= 22 || peakStart <= 4;

    if (nightRatio >= 0.40 && peakIsNight) {
      const conf = Math.min(0.95, 0.58 + nightRatio * 0.45 + Math.min(0.12, nb.stats.lateNightStreak * 0.04));
      const pct = Math.round(nightRatio * 100);
      facts.push({
        id: "local:chronotype",
        subject: "达令",
        predicate: "作息节律",
        object: `偏深夜活跃（高峰 ${peakWindow}）`,
        category: "routine",
        source: "local_graph",
        confidence: Number(conf.toFixed(2)),
        evidence: nb.stats.lateNightStreak >= 2
          ? `夜间占比 ${pct}% · 连续熬夜 ${nb.stats.lateNightStreak} 晚`
          : `夜间活跃占比 ${pct}%`,
        updatedAt: nowIso
      });
    } else if (eveningRatio >= 0.42 && peakStart >= 18 && peakStart <= 23) {
      facts.push({
        id: "local:chronotype",
        subject: "达令",
        predicate: "作息节律",
        object: `晚间专注型（高峰 ${peakWindow}）`,
        category: "routine",
        source: "local_graph",
        confidence: Number(Math.min(0.92, 0.56 + eveningRatio * 0.45).toFixed(2)),
        evidence: `晚间活跃占比 ${Math.round(eveningRatio * 100)}%`,
        updatedAt: nowIso
      });
    } else if (morningRatio >= 0.45 && peakStart >= 6 && peakStart <= 10) {
      facts.push({
        id: "local:chronotype",
        subject: "达令",
        predicate: "作息节律",
        object: `晨间高效型（高峰 ${peakWindow}）`,
        category: "routine",
        source: "local_graph",
        confidence: Number(Math.min(0.92, 0.56 + morningRatio * 0.45).toFixed(2)),
        evidence: `上午活跃占比 ${Math.round(morningRatio * 100)}%`,
        updatedAt: nowIso
      });
    } else if (dayRatio >= 0.45) {
      facts.push({
        id: "local:chronotype",
        subject: "达令",
        predicate: "作息节律",
        object: `白天规律在线（高峰 ${peakWindow}）`,
        category: "routine",
        source: "local_graph",
        confidence: Number(Math.min(0.90, 0.55 + dayRatio * 0.4).toFixed(2)),
        evidence: `日间活跃占比 ${Math.round(dayRatio * 100)}%`,
        updatedAt: nowIso
      });
    } else {
      facts.push({
        id: "local:chronotype",
        subject: "达令",
        predicate: "作息节律",
        object: `活跃高峰 ${peakWindow}`,
        category: "routine",
        source: "local_graph",
        confidence: 0.72,
        evidence: `累计采样 ${totalHourTicks} 个时段`,
        updatedAt: nowIso
      });
    }

    // If peak is daytime/evening but user ALSO has a recent late-night streak, report it honestly as a separate node!
    if (!(nightRatio >= 0.40 && peakIsNight) && nb.stats.lateNightStreak >= 2) {
      facts.push({
        id: "local:late_night_streak",
        subject: "达令",
        predicate: "近期熬夜",
        object: `连续熬夜 ${nb.stats.lateNightStreak} 晚`,
        category: "routine",
        source: "local_graph",
        confidence: 0.85,
        evidence: nb.stats.lastLateNightDate ? `最近一次在 ${nb.stats.lastLateNightDate}` : "凌晨活跃记录",
        updatedAt: nowIso
      });
    }
  } else if (nb.stats.lateNightStreak >= 2) {
    facts.push({
      id: "local:late_night_streak",
      subject: "达令",
      predicate: "近期熬夜",
      object: `连续熬夜 ${nb.stats.lateNightStreak} 晚`,
      category: "routine",
      source: "local_graph",
      confidence: 0.76,
      evidence: nb.stats.lastLateNightDate ? `最近一次在 ${nb.stats.lastLateNightDate}` : "凌晨活跃记录",
      updatedAt: nowIso
    });
  }

  // 2. Weekend vs Weekday Rhythm
  const weekdays = Array.isArray(rhythm?.weekdayActivity) && rhythm.weekdayActivity.length === 7
    ? rhythm.weekdayActivity
    : new Array(7).fill(0);
  const totalDayTicks = weekdays.reduce((a, b) => a + Number(b || 0), 0);
  const weekendTicks = Number(weekdays[0] || 0) + Number(weekdays[6] || 0);
  if (totalDayTicks >= 12 && weekendTicks >= 3) {
    const wkRatio = weekendTicks / totalDayTicks;
    if (wkRatio >= 0.32) {
      facts.push({
        id: "local:weekend_rhythm",
        subject: "达令",
        predicate: "周末习惯",
        object: "周末也常在电脑前",
        category: "routine",
        source: "local_graph",
        confidence: Number(Math.min(0.88, 0.55 + wkRatio * 0.5).toFixed(2)),
        evidence: `周末活跃占比 ${Math.round(wkRatio * 100)}%`,
        updatedAt: nowIso
      });
    }
  }

  // 3. Primary Workspace / App Profile
  const appEntries = Object.entries(nb.habits.recentApps || {}).sort((a, b) => b[1] - a[1]);
  if (appEntries.length > 0) {
    const catWeights: Record<string, number> = {};
    let totalAppWeight = 0;
    for (const [app, cnt] of appEntries) {
      const w = Number(cnt || 0);
      totalAppWeight += w;
      const c = classifyAppCategory(app);
      catWeights[c] = (catWeights[c] || 0) + w;
    }
    const topCats = Object.entries(catWeights)
      .filter(([c]) => c !== "other")
      .sort((a, b) => b[1] - a[1]);
    const topApps = appEntries.slice(0, 3).map(([a]) => a);
    if (topCats.length > 0 && totalAppWeight >= 3) {
      const [domCat, domW] = topCats[0];
      const catLabel = APP_CATEGORY_RULES.find((r) => r.cat === domCat)?.label || "日常工作";
      const ratio = domW / Math.max(1, totalAppWeight);
      facts.push({
        id: "local:workspace",
        subject: "达令",
        predicate: "高频场景",
        object: `以${catLabel}为主`,
        category: "work",
        source: "local_graph",
        confidence: Number(Math.min(0.94, 0.58 + ratio * 0.38).toFixed(2)),
        evidence: `常用 ${topApps.join(" · ")}`,
        updatedAt: nowIso
      });
    }
  }

  // 4. Active Project Focus
  const projEntries = Object.entries(nb.habits.recentProjects || {})
    .sort((a, b) => b[1].lastSeen.localeCompare(a[1].lastSeen) || b[1].count - a[1].count);
  if (projEntries.length > 0 && projEntries[0][1].count >= 2) {
    const [projName, meta] = projEntries[0];
    facts.push({
      id: "local:active_project",
      subject: "达令",
      predicate: "近期专注",
      object: `正在打磨 ${projName}`,
      category: "work",
      source: "local_graph",
      confidence: Number(Math.min(0.92, 0.60 + Math.min(0.32, meta.count * 0.04)).toFixed(2)),
      evidence: `近期互动 ${meta.count} 次 · ${meta.lastSeen}`,
      updatedAt: nowIso
    });
  }

  // 5. Music Taste Graph
  const songs = nb.habits.favoriteSongs || [];
  const vibes = Object.entries(rhythm?.musicVibes || {}).sort((a, b) => b[1] - a[1]);
  const vibeNames: Record<string, string> = {
    rock: "摇滚 / 燃曲",
    electronic: "电子 / 节奏",
    chill: "轻音乐 / 治愈",
    emo: "抒情 / 深夜慢歌",
    pop: "流行 / 轻快",
    anime: "二次元 / 动漫曲"
  };
  if (vibes.length > 0 || songs.length >= 2) {
    const topVibe = vibes[0]?.[0];
    const artistCounts: Record<string, number> = {};
    for (const s of songs) {
      if (s.artist) artistCounts[s.artist] = (artistCounts[s.artist] || 0) + (s.plays || 1);
    }
    const topArtist = Object.entries(artistCounts).sort((a, b) => b[1] - a[1])[0]?.[0];
    const topSong = songs[0];
    const desc = topVibe && vibeNames[topVibe]
      ? (topArtist ? `偏爱${vibeNames[topVibe]} · ${topArtist}` : `偏爱${vibeNames[topVibe]}`)
      : (topArtist ? `常听 ${topArtist}` : `单曲循环《${topSong.title}》`);
    facts.push({
      id: "local:music_taste",
      subject: "达令",
      predicate: "音乐品味",
      object: desc.slice(0, 34),
      category: "taste",
      source: "local_graph",
      confidence: Number(Math.min(0.92, 0.58 + Math.min(0.34, songs.length * 0.06)).toFixed(2)),
      evidence: topSong ? `常听《${topSong.title}》(${topSong.plays}次)` : "本地听歌统计",
      updatedAt: nowIso
    });
  }

  // 6. Bar & Interaction Style
  const totalDrinks = nb.stats.totalDrinks + nb.stats.totalLifeWaterShots;
  const rlTotal = nb.roulette.wins + nb.roulette.losses;
  if (totalDrinks >= 3 || rlTotal >= 2) {
    let persona = "微醺小酌派";
    let ev = `共饮 ${totalDrinks} 杯`;
    if (nb.stats.totalLifeWaterShots >= 2) {
      persona = "烈酒与生命之水爱好者";
      ev = `生命之水 ${nb.stats.totalLifeWaterShots} 瓶`;
    } else if (nb.collection.soberCount >= 3 && nb.collection.soberCount >= totalDrinks * 0.4) {
      persona = "偏爱清醒喝水局";
      ev = `喝水醒酒 ${nb.collection.soberCount} 次`;
    } else if (rlTotal >= 2) {
      const winRate = Math.round((nb.roulette.wins / rlTotal) * 100);
      persona = winRate >= 60 ? "轮盘拼酒高手" : "轮盘拼酒常客";
      ev = `轮盘 ${nb.roulette.wins}胜 ${nb.roulette.losses}负`;
    }
    facts.push({
      id: "local:bar_persona",
      subject: "达令",
      predicate: "酒馆风格",
      object: persona,
      category: "bar",
      source: "local_graph",
      confidence: 0.80,
      evidence: ev,
      updatedAt: nowIso
    });
  }

  // 7. Favorite AI Model Preference
  const topModel = Object.entries(nb.habits.favoriteModels || {}).sort((a, b) => b[1] - a[1])[0];
  if (topModel && topModel[1] >= 3) {
    facts.push({
      id: "local:ai_model",
      subject: "达令",
      predicate: "常用模型",
      object: topModel[0],
      category: "work",
      source: "local_graph",
      confidence: 0.78,
      evidence: `近期使用 ${topModel[1]} 次`,
      updatedAt: nowIso
    });
  }

  return facts;
}

// ============================================================
// Layer 2: Opt-In macOS IntelligencePlatform Read-Only Scanner
// (Strictly readonly, zero PII extraction, FDA required)
// ============================================================

function findSqliteFiles(dir: string, depth = 0, out: string[] = []): string[] {
  if (depth > 3 || out.length >= 24) return out;
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    if (out.length >= 24) break;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      findSqliteFiles(full, depth + 1, out);
    } else if (e.isFile() && /\.(db|sqlite|sqlite3|sqlitedb)$/i.test(e.name) && !/-(wal|shm|journal)$/i.test(e.name)) {
      out.push(full);
    }
  }
  return out;
}

function loadOntologyLookup(): Map<string, string> {
  const map = new Map<string, string>();
  for (const dir of ONTOLOGY_DIRS) {
    if (!fs.existsSync(dir)) continue;
    const files = findSqliteFiles(dir, 0);
    for (const file of files.slice(0, 4)) {
      let db: Database | null = null;
      try {
        db = new Database(file, { readonly: true });
        const tables = db.query("SELECT name FROM sqlite_master WHERE type='table'").all() as Array<{ name: string }>;
        for (const { name } of tables.slice(0, 12)) {
          if (!/^[A-Za-z0-9_]+$/.test(name)) continue;
          const cols = (db.query(`PRAGMA table_info("${name}")`).all() as Array<{ name: string }>).map((c) => c.name);
          const idCol = cols.find((c) => /^(id|code|identifier|entity_id|predicate_id|class_id)$/i.test(c));
          const labelCol = cols.find((c) => /^(name|label|title|identifier|iri|uri|description)$/i.test(c) && c !== idCol);
          if (!idCol || !labelCol) continue;
          const rows = db.query(`SELECT "${idCol}" AS k, "${labelCol}" AS v FROM "${name}" LIMIT 1500`).all() as Array<{ k: unknown; v: unknown }>;
          for (const r of rows) {
            if (r.k != null && typeof r.v === "string" && r.v.length >= 2 && r.v.length <= 80) {
              map.set(String(r.k), r.v);
            }
          }
        }
      } catch {
        // ignore unreadable ontology files across macOS versions
      } finally {
        try { db?.close(); } catch {}
      }
    }
  }
  return map;
}

function scanCalendarDensity(): { today: number | null; week: number | null; source: MacOsScannedSource | null } {
  // Apple CoreData reference epoch is 2001-01-01T00:00:00Z
  const APPLE_EPOCH_OFFSET_SEC = 978307200;
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0).getTime() / 1000 - APPLE_EPOCH_OFFSET_SEC;
  const endToday = startToday + 86400;
  const endWeek = startToday + 7 * 86400;

  for (const dbPath of CALENDAR_DB_CANDIDATES) {
    if (!fs.existsSync(dbPath)) continue;
    let db: Database | null = null;
    try {
      db = new Database(dbPath, { readonly: true });
      const tables = (db.query("SELECT name FROM sqlite_master WHERE type='table'").all() as Array<{ name: string }>).map((t) => t.name);
      if (tables.includes("CalendarItem")) {
        const cols = (db.query(`PRAGMA table_info("CalendarItem")`).all() as Array<{ name: string }>).map((c) => c.name);
        if (cols.includes("start_date")) {
          const tRow = db.query("SELECT COUNT(*) AS c FROM CalendarItem WHERE start_date >= ? AND start_date < ?").get(startToday, endToday) as { c?: number } | null;
          const wRow = db.query("SELECT COUNT(*) AS c FROM CalendarItem WHERE start_date >= ? AND start_date < ?").get(startToday, endWeek) as { c?: number } | null;
          const today = Number(tRow?.c ?? 0);
          const week = Number(wRow?.c ?? 0);
          return {
            today,
            week,
            source: {
              path: toDisplayPath(dbPath),
              kind: "calendar",
              tables: ["CalendarItem (仅计数)"],
              rowsSampled: week,
              extractedCount: (today > 0 || week > 0) ? 1 : 0
            }
          };
        }
      }
      if (tables.includes("ZCALENDARITEM")) {
        const cols = (db.query(`PRAGMA table_info("ZCALENDARITEM")`).all() as Array<{ name: string }>).map((c) => c.name);
        if (cols.includes("ZSTARTDATE")) {
          const tRow = db.query("SELECT COUNT(*) AS c FROM ZCALENDARITEM WHERE ZSTARTDATE >= ? AND ZSTARTDATE < ?").get(startToday, endToday) as { c?: number } | null;
          const wRow = db.query("SELECT COUNT(*) AS c FROM ZCALENDARITEM WHERE ZSTARTDATE >= ? AND ZSTARTDATE < ?").get(startToday, endWeek) as { c?: number } | null;
          const today = Number(tRow?.c ?? 0);
          const week = Number(wRow?.c ?? 0);
          return {
            today,
            week,
            source: {
              path: toDisplayPath(dbPath),
              kind: "calendar",
              tables: ["ZCALENDARITEM (仅计数)"],
              rowsSampled: week,
              extractedCount: (today > 0 || week > 0) ? 1 : 0
            }
          };
        }
      }
    } catch {
      // no FDA or locked — fall through cleanly
    } finally {
      try { db?.close(); } catch {}
    }
  }
  return { today: null, week: null, source: null };
}

export function probeMacOsKnowledgeAccess(): MacOsGraphAccessStatus {
  if (process.platform !== "darwin") return "unavailable";
  if (!fs.existsSync(INTEL_DIR)) {
    // Folder missing or blocked by TCC; distinguish EACCES/EPERM vs ENOENT via parent check
    try {
      fs.readdirSync(INTEL_DIR);
      return "granted";
    } catch (err: any) {
      if (err?.code === "EPERM" || err?.code === "EACCES") return "needs_fda";
      return "unavailable";
    }
  }
  try {
    const entries = fs.readdirSync(INTEL_DIR);
    const dbs = findSqliteFiles(INTEL_DIR, 0);
    if (dbs.length === 0 && entries.length === 0) return "unavailable";
    if (dbs.length > 0) {
      const db = new Database(dbs[0], { readonly: true });
      try {
        db.query("SELECT 1").get();
      } finally {
        db.close();
      }
    }
    return "granted";
  } catch (err: any) {
    const msg = String(err?.message || err || "");
    if (err?.code === "EPERM" || err?.code === "EACCES" || /not permitted|unable to open|authorization|denied/i.test(msg)) {
      return "needs_fda";
    }
    return "unavailable";
  }
}

export function scanMacOsKnowledgeGraph(): MacOsKnowledgeSnapshot {
  const scannedAt = new Date().toISOString();
  const status = probeMacOsKnowledgeAccess();
  if (status !== "granted") {
    return {
      status,
      scannedAt,
      dbCount: 0,
      tripleCount: 0,
      calendarTodayCount: null,
      calendarWeekCount: null,
      facts: [],
      audit: {
        sources: [],
        notAccessed: [...NOT_ACCESSED_ITEMS],
        filteredPiiCount: 0
      },
      message: status === "needs_fda"
        ? "需要完全磁盘访问权限"
        : "当前系统暂无可读取的知识图谱"
    };
  }

  const ontology = loadOntologyLookup();
  const dbFiles = findSqliteFiles(INTEL_DIR, 0).sort((a, b) => {
    const aGraph = path.basename(a).toLowerCase() === "graph.db" ? 0 : 1;
    const bGraph = path.basename(b).toLowerCase() === "graph.db" ? 0 : 1;
    return aGraph - bGraph;
  });

  let tripleCount = 0;
  let readableDbCount = 0;
  let filteredPiiCount = 0;
  const sources: MacOsScannedSource[] = [];
  const hitCounts = new Map<string, number>();

  for (const file of dbFiles.slice(0, 12)) {
    let db: Database | null = null;
    try {
      db = new Database(file, { readonly: true });
      const tables = (db.query("SELECT name FROM sqlite_master WHERE type='table'").all() as Array<{ name: string }>)
        .map((t) => t.name)
        .filter((n) => /^[A-Za-z0-9_]+$/.test(n) && !n.startsWith("sqlite_"));
      if (tables.length === 0) continue;
      readableDbCount += 1;

      const sampledTables: string[] = [];
      let rowsSampled = 0;
      let fileHits = 0;

      for (const table of tables.slice(0, 20)) {
        // Count rows in primary graph/triple/quad/entity tables
        if (/quad|triple|graph|entity|edge|fact|node/i.test(table)) {
          try {
            const cRow = db.query(`SELECT COUNT(*) AS c FROM "${table}"`).get() as { c?: number } | null;
            tripleCount += Number(cRow?.c ?? 0);
          } catch {}
        }

        // Only sample semantic classification / predicate / type columns — NEVER raw message or contact columns!
        let cols: string[] = [];
        try {
          cols = (db.query(`PRAGMA table_info("${table}")`).all() as Array<{ name: string }>).map((c) => c.name);
        } catch {
          continue;
        }
        const safeSemanticCols = cols.filter((c) =>
          /^(predicate|predicate_?id|entity_?class|class_?id|type|kind|category|topic|activity|routine|domain|relationship_?type|source)$/i.test(c)
        );
        if (safeSemanticCols.length === 0) continue;

        const colList = safeSemanticCols.slice(0, 4).map((c) => `"${c}"`).join(", ");
        try {
          const rows = db.query(`SELECT ${colList} FROM "${table}" LIMIT 600`).all() as Array<Record<string, unknown>>;
          if (rows.length > 0) {
            sampledTables.push(table);
            rowsSampled += rows.length;
          }
          for (const row of rows) {
            for (const col of safeSemanticCols.slice(0, 4)) {
              const rawVal = row[col];
              if (rawVal == null) continue;
              const strVal = String(rawVal);
              const decoded = ontology.get(strVal) || strVal;
              if (!isSafeProfileText(decoded)) {
                if (strVal.trim().length > 1) filteredPiiCount += 1;
                continue;
              }
              for (const rule of ROUTINE_TOPIC_MAP) {
                if (rule.match.test(decoded)) {
                  hitCounts.set(rule.id, (hitCounts.get(rule.id) || 0) + 1);
                  fileHits += 1;
                }
              }
            }
          }
        } catch {
          // skip unreadable table
        }
      }

      sources.push({
        path: toDisplayPath(file),
        kind: "graph",
        tables: sampledTables.slice(0, 5),
        rowsSampled,
        extractedCount: fileHits
      });
    } catch {
      // skip locked/unreadable db
    } finally {
      try { db?.close(); } catch {}
    }
  }

  const facts: ProfileFact[] = [];
  const rankedHits = Array.from(hitCounts.entries())
    .filter(([, count]) => count >= 2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);

  for (const [ruleId, count] of rankedHits) {
    const rule = ROUTINE_TOPIC_MAP.find((r) => r.id === ruleId);
    if (!rule) continue;
    facts.push({
      id: rule.id,
      subject: "达令",
      predicate: rule.predicate,
      object: rule.label,
      category: "macos",
      source: "macos_iknow",
      confidence: Number(Math.min(0.94, 0.62 + Math.min(0.32, Math.log10(count + 1) * 0.2)).toFixed(2)),
      evidence: `${rule.evidence} (${count})`,
      updatedAt: scannedAt
    });
  }

  // Calendar density (strictly count-only, zero private titles/attendees)
  const cal = scanCalendarDensity();
  if (cal.source) {
    sources.push(cal.source);
  }
  if (typeof cal.today === "number" && typeof cal.week === "number" && (cal.today > 0 || cal.week > 0)) {
    const busyLabel = cal.today >= 4
      ? `今日日程偏满（${cal.today} 项）`
      : cal.today > 0
        ? `今日有 ${cal.today} 项日程`
        : `本周有 ${cal.week} 项日程`;
    facts.push({
      id: "macos:calendar_rhythm",
      subject: "达令",
      predicate: "日程节奏",
      object: busyLabel,
      category: "macos",
      source: "macos_iknow",
      confidence: 0.90,
      evidence: `本周共 ${cal.week} 项日程`,
      updatedAt: scannedAt
    });
  }

  return {
    status: "granted",
    scannedAt,
    dbCount: readableDbCount,
    tripleCount,
    calendarTodayCount: cal.today,
    calendarWeekCount: cal.week,
    facts,
    audit: {
      sources,
      notAccessed: [...NOT_ACCESSED_ITEMS],
      filteredPiiCount
    },
    message: readableDbCount > 0
      ? `已读取 ${readableDbCount} 个本地库 · 提炼 ${facts.length} 条画像`
      : "已授权，暂未发现可读取条目"
  };
}
