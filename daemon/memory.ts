import fs from "node:fs";
import path from "node:path";
import { ACHIEVEMENTS, COCKTAILS, GALLERY_BY_FILE, type AchievementDef } from "./bar.ts";
import { classifyAppCategory, deriveLocalGraphFacts, type MacOsKnowledgeSnapshot } from "./iknow.ts";

export type MemoryTag = "habit" | "commit" | "milestone" | "song" | "late_night" | "drink" | "user" | "diary";

export type ProfileFactCategory = "routine" | "work" | "taste" | "bar" | "macos";
export type ProfileFactSource = "local_graph" | "macos_iknow" | "llm_distill";

export interface ProfileFact {
  id: string;
  subject: string;
  predicate: string;
  object: string;
  category: ProfileFactCategory;
  source: ProfileFactSource;
  confidence: number;
  evidence: string;
  updatedAt: string;
}

export interface BehavioralRhythm {
  hourlyActivity: number[];
  weekdayActivity: number[];
  musicVibes: Record<string, number>;
  appCategories: Record<string, number>;
  lastPulseBucket: string;
}

export interface MemoryNote {
  id: string;
  date: string;
  tag: MemoryTag;
  text: string;
}

export interface CollectionState {
  seenGifs: string[];
  orderedCocktails: Record<string, number>;
  soberCount: number;
  achievements: Record<string, string>;
}

export interface RouletteCareerStats {
  wins: number;
  losses: number;
  streak: number;
  bestStreak: number;
  decisions: number;
}

export interface MemoryMaintenanceState {
  lastGcDate: string;
  lastConsolidatedAt: string;
  lastSummary: string;
}

export interface MemoryGcReport {
  ranDecay: boolean;
  cleanedApps: number;
  expiredProjects: number;
  expiredSongs: number;
  mergedNotes: number;
  expiredNotes: number;
  remainingNotes: number;
}

export interface WineNotebook {
  updatedAt: string;
  stats: {
    firstSeenDate: string;
    totalDays: number;
    lastActiveDate: string;
    lateNightStreak: number;
    lastLateNightDate: string;
    totalDrinks: number;
    totalLifeWaterShots: number;
    totalCommits: number;
    totalErrors: number;
    totalPats: number;
  };
  habits: {
    recentProjects: Record<string, { count: number; lastSeen: string }>;
    recentApps: Record<string, number>;
    favoriteSongs: Array<{ title: string; artist: string; plays: number; lastPlayed: string }>;
    favoriteModels: Record<string, number>;
    sloppyCommitCount: number;
    cleanRefactorCount: number;
  };
  collection: CollectionState;
  roulette: RouletteCareerStats;
  rhythm: BehavioralRhythm;
  profile: string[];
  dismissedFactIds: string[];
  macosKnowledge: MacOsKnowledgeSnapshot | null;
  maintenance: MemoryMaintenanceState;
  notes: MemoryNote[];
  recentSpoken: string[];
}

const ROOT = path.resolve(import.meta.dir, "..");
const DATA_DIR = process.env.FAN_SOULE_DATA_DIR
  ? path.resolve(process.env.FAN_SOULE_DATA_DIR)
  : path.join(ROOT, "config");
const MEMORY_PATH = path.join(DATA_DIR, "memory.json");

function todayStr(d = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function nowStamp(d = new Date()): string {
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${todayStr(d)} ${hh}:${mm}`;
}

const STARTER_GIFS = ["fan_33.gif", "fan_34.gif", "fan_35.gif", "fan_42.gif"];

// macOS system prompts, auth sheets & utility daemons that should NEVER pollute habit memory
const IGNORED_NOISE_APPS = new Set([
  "universalaccessauthwarn",
  "usernotificationcenter",
  "coreservicesuiagent",
  "securityagent",
  "systemuiserver",
  "controlcenter",
  "notificationcenter",
  "windowserver",
  "loginwindow",
  "screensaverengine",
  "osduihelper",
  "textinputmenuagent",
  "autofill",
  "spotlight",
  "dock",
  "fansoule",
  "梵醺儿桌宠",
  "system settings",
  "系统设置"
]);

function isNoiseApp(appName: string): boolean {
  const low = appName.trim().toLowerCase();
  if (!low) return true;
  if (IGNORED_NOISE_APPS.has(low)) return true;
  if (low.includes("authwarn") || low.includes("uiagent") || low.includes("notificationcenter")) return true;
  return false;
}

function parseDateAgeDays(dateStr: string, nowMs = Date.now()): number {
  const m = String(dateStr || "").match(/^(\d{4}-\d{2}-\d{2})/);
  if (!m) return 0;
  const ts = Date.parse(`${m[1]}T00:00:00`);
  if (!Number.isFinite(ts)) return 0;
  return Math.max(0, Math.floor((nowMs - ts) / 86_400_000));
}

function createEmptyNotebook(): WineNotebook {
  const today = todayStr();
  return {
    updatedAt: new Date().toISOString(),
    stats: {
      firstSeenDate: today,
      totalDays: 1,
      lastActiveDate: today,
      lateNightStreak: 0,
      lastLateNightDate: "",
      totalDrinks: 0,
      totalLifeWaterShots: 0,
      totalCommits: 0,
      totalErrors: 0,
      totalPats: 0
    },
    habits: {
      recentProjects: {},
      recentApps: {},
      favoriteSongs: [],
      favoriteModels: {},
      sloppyCommitCount: 0,
      cleanRefactorCount: 0
    },
    collection: {
      seenGifs: [...STARTER_GIFS],
      orderedCocktails: {},
      soberCount: 0,
      achievements: {}
    },
    roulette: {
      wins: 0,
      losses: 0,
      streak: 0,
      bestStreak: 0,
      decisions: 0
    },
    rhythm: {
      hourlyActivity: new Array(24).fill(0),
      weekdayActivity: new Array(7).fill(0),
      musicVibes: {},
      appCategories: {},
      lastPulseBucket: ""
    },
    profile: [],
    dismissedFactIds: [],
    macosKnowledge: null,
    maintenance: {
      lastGcDate: "",
      lastConsolidatedAt: "",
      lastSummary: ""
    },
    notes: [],
    recentSpoken: []
  };
}

let notebook: WineNotebook = loadNotebook();
let saveTimer: ReturnType<typeof setTimeout> | null = null;

function loadNotebook(): WineNotebook {
  const base = createEmptyNotebook();
  try {
    if (fs.existsSync(MEMORY_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(MEMORY_PATH, "utf8"));
      const rawSeen = Array.isArray(parsed.collection?.seenGifs) ? parsed.collection.seenGifs : [];
      const mergedSeen = Array.from(new Set([...STARTER_GIFS, ...rawSeen.filter((g: unknown) => typeof g === "string" && GALLERY_BY_FILE.has(g))]));
      const loaded: WineNotebook = {
        updatedAt: parsed.updatedAt || base.updatedAt,
        stats: { ...base.stats, ...(parsed.stats || {}) },
        habits: {
          recentProjects: parsed.habits?.recentProjects || {},
          recentApps: parsed.habits?.recentApps || {},
          favoriteSongs: Array.isArray(parsed.habits?.favoriteSongs) ? parsed.habits.favoriteSongs : [],
          favoriteModels: parsed.habits?.favoriteModels || {},
          sloppyCommitCount: Number(parsed.habits?.sloppyCommitCount || 0),
          cleanRefactorCount: Number(parsed.habits?.cleanRefactorCount || 0)
        },
        collection: {
          seenGifs: mergedSeen,
          orderedCocktails: parsed.collection?.orderedCocktails || {},
          soberCount: Number(parsed.collection?.soberCount || 0),
          achievements: parsed.collection?.achievements || {}
        },
        roulette: {
          wins: Number(parsed.roulette?.wins || 0),
          losses: Number(parsed.roulette?.losses || 0),
          streak: Number(parsed.roulette?.streak || 0),
          bestStreak: Number(parsed.roulette?.bestStreak || 0),
          decisions: Number(parsed.roulette?.decisions || 0)
        },
        rhythm: {
          hourlyActivity: Array.isArray(parsed.rhythm?.hourlyActivity) && parsed.rhythm.hourlyActivity.length === 24
            ? parsed.rhythm.hourlyActivity.map((n: unknown) => Math.max(0, Number(n || 0)))
            : new Array(24).fill(0),
          weekdayActivity: Array.isArray(parsed.rhythm?.weekdayActivity) && parsed.rhythm.weekdayActivity.length === 7
            ? parsed.rhythm.weekdayActivity.map((n: unknown) => Math.max(0, Number(n || 0)))
            : new Array(7).fill(0),
          musicVibes: parsed.rhythm?.musicVibes && typeof parsed.rhythm.musicVibes === "object" ? parsed.rhythm.musicVibes : {},
          appCategories: parsed.rhythm?.appCategories && typeof parsed.rhythm.appCategories === "object" ? parsed.rhythm.appCategories : {},
          lastPulseBucket: String(parsed.rhythm?.lastPulseBucket || "")
        },
        profile: Array.isArray(parsed.profile)
          ? parsed.profile.map((x: unknown) => String(x || "").trim()).filter(Boolean).slice(0, 8)
          : [],
        dismissedFactIds: Array.isArray(parsed.dismissedFactIds)
          ? parsed.dismissedFactIds.map((x: unknown) => String(x || "").trim()).filter(Boolean).slice(0, 40)
          : [],
        macosKnowledge: parsed.macosKnowledge && typeof parsed.macosKnowledge === "object"
          ? parsed.macosKnowledge as MacOsKnowledgeSnapshot
          : null,
        maintenance: {
          lastGcDate: String(parsed.maintenance?.lastGcDate || ""),
          lastConsolidatedAt: String(parsed.maintenance?.lastConsolidatedAt || ""),
          lastSummary: String(parsed.maintenance?.lastSummary || "")
        },
        notes: Array.isArray(parsed.notes) ? parsed.notes : [],
        recentSpoken: Array.isArray(parsed.recentSpoken) ? parsed.recentSpoken : []
      };
      // Retroactively seed obvious past unlocks if migrating from older memory.json
      if (loaded.stats.totalDrinks > 0) {
        for (const g of ["fan_03.gif", "fan_08.gif"]) if (!loaded.collection.seenGifs.includes(g)) loaded.collection.seenGifs.push(g);
      }
      if (loaded.stats.totalLifeWaterShots > 0) {
        for (const g of ["fan_01.gif", "fan_62.jpg"]) if (!loaded.collection.seenGifs.includes(g)) loaded.collection.seenGifs.push(g);
      }
      if (loaded.stats.totalPats > 0) {
        for (const g of ["fan_38.gif", "fan_48.gif"]) if (!loaded.collection.seenGifs.includes(g)) loaded.collection.seenGifs.push(g);
      }
      return loaded;
    }
  } catch {
    // start fresh on corrupt file
  }
  return base;
}

function scheduleSave() {
  notebook.updatedAt = new Date().toISOString();
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      fs.mkdirSync(path.dirname(MEMORY_PATH), { recursive: true });
      fs.writeFileSync(MEMORY_PATH, JSON.stringify(notebook, null, 2), "utf8");
    } catch {
      // ignore disk write errors
    }
  }, 600);
}

function touchToday() {
  const today = todayStr();
  if (notebook.stats.lastActiveDate !== today) {
    notebook.stats.totalDays += 1;
    notebook.stats.lastActiveDate = today;
    scheduleSave();
  }
  const hour = new Date().getHours();
  if (hour >= 0 && hour <= 4 && notebook.stats.lastLateNightDate !== today) {
    const yesterday = todayStr(new Date(Date.now() - 24 * 60 * 60 * 1000));
    notebook.stats.lateNightStreak =
      notebook.stats.lastLateNightDate === yesterday ? notebook.stats.lateNightStreak + 1 : 1;
    notebook.stats.lastLateNightDate = today;
    addMemoryNote("late_night", `凌晨 ${hour} 点还没睡（连续熬夜第 ${notebook.stats.lateNightStreak} 晚）`);
  }
}

export function getNotebook(): WineNotebook {
  touchToday();
  return notebook;
}

export function addMemoryNote(tag: MemoryTag, text: string): MemoryNote {
  const clean = text.trim().slice(0, 120);
  const note: MemoryNote = {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    date: nowStamp(),
    tag,
    text: clean
  };
  // Avoid exact duplicate of the most recent 5 notes
  if (!notebook.notes.slice(-5).some((n) => n.text === clean)) {
    notebook.notes.push(note);
    if (notebook.notes.length > 48) {
      // Keep all user-pinned notes, trim oldest automatic notes first
      const userNotes = notebook.notes.filter((n) => n.tag === "user");
      const autoNotes = notebook.notes.filter((n) => n.tag !== "user").slice(-Math.max(16, 48 - userNotes.length));
      notebook.notes = [...userNotes, ...autoNotes].sort((a, b) => a.date.localeCompare(b.date));
    }
    scheduleSave();
  }
  return note;
}

export function addDiaryNote(text: string): MemoryNote | null {
  const clean = text.trim().slice(0, 120);
  if (clean.length < 6) return null;
  const recent = notebook.notes.slice(-10);
  const head = clean.slice(0, 12);
  const isDup = recent.some((n) => n.text === clean || (head.length >= 10 && n.text.startsWith(head)));
  if (isDup) return null;
  return addMemoryNote("diary", clean);
}

export function deleteMemoryNote(id: string): boolean {
  const before = notebook.notes.length;
  notebook.notes = notebook.notes.filter((n) => n.id !== id);
  if (notebook.notes.length !== before) {
    scheduleSave();
    return true;
  }
  return false;
}

export function clearMemoryNotes(keepUser = false) {
  notebook.notes = keepUser ? notebook.notes.filter((n) => n.tag === "user") : [];
  if (!keepUser) {
    notebook.profile = [];
  }
  notebook.recentSpoken = [];
  scheduleSave();
}

export function deleteProfileItem(index: number): boolean {
  if (!Number.isInteger(index) || index < 0 || index >= notebook.profile.length) return false;
  notebook.profile.splice(index, 1);
  scheduleSave();
  return true;
}

export function recordRhythmPulse(opts: { app?: string; musicVibe?: string } = {}) {
  const now = new Date();
  const h = now.getHours();
  const wd = now.getDay();
  const tenMinSlot = Math.floor(now.getMinutes() / 10);
  const bucketKey = `${todayStr(now)}-${h}-${tenMinSlot}`;

  if (notebook.rhythm.lastPulseBucket !== bucketKey) {
    notebook.rhythm.lastPulseBucket = bucketKey;
    notebook.rhythm.hourlyActivity[h] = (notebook.rhythm.hourlyActivity[h] || 0) + 1;
    notebook.rhythm.weekdayActivity[wd] = (notebook.rhythm.weekdayActivity[wd] || 0) + 1;
  }

  if (opts.app && !isNoiseApp(opts.app)) {
    const cat = classifyAppCategory(opts.app);
    notebook.rhythm.appCategories[cat] = (notebook.rhythm.appCategories[cat] || 0) + 1;
  }

  if (opts.musicVibe) {
    const vibe = opts.musicVibe.trim().toLowerCase().slice(0, 20);
    if (vibe) {
      notebook.rhythm.musicVibes[vibe] = (notebook.rhythm.musicVibes[vibe] || 0) + 1;
    }
  }
  scheduleSave();
}

export function setMacOsKnowledgeSnapshot(snap: MacOsKnowledgeSnapshot | null) {
  notebook.macosKnowledge = snap;
  scheduleSave();
}

export function dismissProfileFact(factId: string): boolean {
  const clean = factId.trim();
  if (!clean) return false;
  if (!notebook.dismissedFactIds.includes(clean)) {
    notebook.dismissedFactIds.push(clean);
    notebook.dismissedFactIds = notebook.dismissedFactIds.slice(-40);
    scheduleSave();
    return true;
  }
  return false;
}

export function restoreDismissedProfileFacts(): number {
  const prev = notebook.dismissedFactIds.length;
  if (prev === 0) return 0;
  notebook.dismissedFactIds = [];
  scheduleSave();
  return prev;
}

export function formatFactForPrompt(f: ProfileFact): string {
  return `- ${f.predicate}：${f.object}（${f.evidence}）`;
}

export function getUnifiedProfileGraph(includeMacOs: boolean): {
  facts: ProfileFact[];
  promptLines: string[];
  macosPromptLines: string[];
  rhythm: BehavioralRhythm;
  macos: MacOsKnowledgeSnapshot | null;
  dismissedCount: number;
} {
  touchToday();
  const dismissed = new Set(notebook.dismissedFactIds || []);
  const localFacts = deriveLocalGraphFacts(notebook);
  const macFacts = includeMacOs && notebook.macosKnowledge?.status === "granted"
    ? (notebook.macosKnowledge.facts || [])
    : [];
  const merged = [...localFacts, ...macFacts].filter((f) => !dismissed.has(f.id));
  const promptFacts = merged.slice(0, 7);
  return {
    facts: merged,
    promptLines: promptFacts.map(formatFactForPrompt),
    macosPromptLines: promptFacts.filter((f) => f.source === "macos_iknow").map(formatFactForPrompt),
    rhythm: notebook.rhythm,
    macos: includeMacOs ? notebook.macosKnowledge : null,
    dismissedCount: notebook.dismissedFactIds.length
  };
}

// Deterministic daily/on-demand Memory Garbage Collection:
// - Filters macOS system-popup noise apps
// - Gently decays app/model habit weights once per calendar day so habits stay fresh
// - Collapses repetitive auto-notes (e.g. repeated life-water counts / late-night streaks)
// - Expires stale transient auto-notes (>14d for drink/late_night/habit/commit, >45d for milestone)
// - NEVER touches user-pinned (`tag === "user"`) notes or distilled `profile`!
export function runMemoryGarbageCollection(options: { forceDecay?: boolean } = {}): MemoryGcReport {
  const today = todayStr();
  const nowMs = Date.now();
  const shouldDecay = Boolean(options.forceDecay) || (notebook.maintenance.lastGcDate !== "" && notebook.maintenance.lastGcDate !== today);

  let cleanedApps = 0;
  const nextApps: Record<string, number> = {};
  for (const [app, rawCount] of Object.entries(notebook.habits.recentApps || {})) {
    if (isNoiseApp(app)) {
      cleanedApps += 1;
      continue;
    }
    const decayed = shouldDecay ? Math.floor(Number(rawCount || 0) * 0.85) : Math.round(Number(rawCount || 0));
    if (decayed >= 1) {
      nextApps[app] = decayed;
    } else {
      cleanedApps += 1;
    }
  }
  notebook.habits.recentApps = Object.fromEntries(
    Object.entries(nextApps).sort((a, b) => b[1] - a[1]).slice(0, 16)
  );

  // Decay favoriteModels gently once per day so newly preferred models rise naturally
  if (shouldDecay) {
    const nextModels: Record<string, number> = {};
    for (const [m, rawCount] of Object.entries(notebook.habits.favoriteModels || {})) {
      const decayed = Math.floor(Number(rawCount || 0) * 0.88);
      if (decayed >= 1) nextModels[m] = decayed;
    }
    notebook.habits.favoriteModels = Object.fromEntries(
      Object.entries(nextModels).sort((a, b) => b[1] - a[1]).slice(0, 12)
    );
  }

  // Prune projects unseen for >45 days
  const prevProjCount = Object.keys(notebook.habits.recentProjects || {}).length;
  const keptProjects = Object.entries(notebook.habits.recentProjects || {})
    .filter(([, meta]) => parseDateAgeDays(meta.lastSeen, nowMs) <= 45)
    .sort((a, b) => b[1].lastSeen.localeCompare(a[1].lastSeen) || b[1].count - a[1].count)
    .slice(0, 12);
  const expiredProjects = Math.max(0, prevProjCount - keptProjects.length);
  notebook.habits.recentProjects = Object.fromEntries(keptProjects);

  // Prune 1-play songs older than 60 days
  const prevSongCount = notebook.habits.favoriteSongs.length;
  notebook.habits.favoriteSongs = notebook.habits.favoriteSongs
    .filter((s) => s.plays >= 2 || parseDateAgeDays(s.lastPlayed, nowMs) <= 60)
    .sort((a, b) => b.plays - a.plays || b.lastPlayed.localeCompare(a.lastPlayed))
    .slice(0, 15);
  const expiredSongs = Math.max(0, prevSongCount - notebook.habits.favoriteSongs.length);

  // Deduplicate, collapse repetitive auto-notes & expire old transient notes (user notes are sacred!)
  let mergedNotes = 0;
  let expiredNotes = 0;
  const patternBucketKey = (n: MemoryNote): string | null => {
    if (n.tag === "user" || n.tag === "diary") return null;
    if (n.tag === "drink" && n.text.includes("生命之水")) return "drink:lifewater_count";
    if (n.tag === "late_night") return "late_night:streak";
    if (n.tag === "commit" && n.text.includes("敷衍 commit")) return "commit:sloppy";
    if (n.tag === "milestone" && n.text.includes("轮盘拼酒赢了醺儿")) return "milestone:roulette_win";
    return null;
  };
  const bucketLimit: Record<string, number> = {
    "drink:lifewater_count": 1,
    "late_night:streak": 2,
    "commit:sloppy": 2,
    "milestone:roulette_win": 1
  };

  // Walk newest -> oldest so we always keep the freshest record in each bucket
  const reversed = [...notebook.notes].reverse();
  const keptRev: MemoryNote[] = [];
  const seenText = new Set<string>();
  const bucketCounts: Record<string, number> = {};

  for (const n of reversed) {
    if (n.tag === "user") {
      keptRev.push(n);
      continue;
    }

    const ageDays = parseDateAgeDays(n.date, nowMs);
    if (n.tag === "milestone" && ageDays > 45) {
      expiredNotes += 1;
      continue;
    }
    if ((n.tag === "late_night" || n.tag === "drink" || n.tag === "habit" || n.tag === "commit" || n.tag === "song") && ageDays > 14) {
      expiredNotes += 1;
      continue;
    }

    const norm = n.text.replace(/\s+/g, "").toLowerCase();
    if (seenText.has(norm)) {
      mergedNotes += 1;
      continue;
    }

    const bKey = patternBucketKey(n);
    if (bKey) {
      const count = bucketCounts[bKey] || 0;
      if (count >= (bucketLimit[bKey] ?? 1)) {
        mergedNotes += 1;
        continue;
      }
      bucketCounts[bKey] = count + 1;
    }

    seenText.add(norm);
    keptRev.push(n);
  }

  notebook.notes = keptRev.reverse();
  notebook.maintenance.lastGcDate = today;
  const changed = shouldDecay || cleanedApps > 0 || expiredProjects > 0 || expiredSongs > 0 || mergedNotes > 0 || expiredNotes > 0;
  if (changed || !notebook.maintenance.lastConsolidatedAt) {
    notebook.maintenance.lastConsolidatedAt = new Date().toISOString();
    const bits: string[] = [];
    if (mergedNotes > 0) bits.push(`合并 ${mergedNotes} 条重复`);
    if (expiredNotes > 0) bits.push(`回收 ${expiredNotes} 条过期记录`);
    if (cleanedApps > 0) bits.push(`清理 ${cleanedApps} 个噪音应用`);
    if (shouldDecay) bits.push("习惯权重已刷新");
    notebook.maintenance.lastSummary = bits.length > 0 ? bits.join(" · ") : "小酒本很整洁，无需删减";
    scheduleSave();
  }

  return {
    ranDecay: shouldDecay,
    cleanedApps,
    expiredProjects,
    expiredSongs,
    mergedNotes,
    expiredNotes,
    remainingNotes: notebook.notes.length
  };
}

export function applyConsolidatedProfile(
  nextProfile: string[],
  prunedDiaryIds: string[],
  summaryParts: string[] = []
): { profileCount: number; prunedDiary: number } {
  const cleaned: string[] = [];
  const seen = new Set<string>();
  for (const raw of nextProfile) {
    const item = String(raw || "").trim().replace(/^[-•·*\d.)\s]+/, "").slice(0, 48);
    if (item.length < 4) continue;
    const key = item.replace(/\s+/g, "").toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    cleaned.push(item);
    if (cleaned.length >= 8) break;
  }

  if (cleaned.length > 0) {
    notebook.profile = cleaned;
  }

  let prunedDiary = 0;
  if (prunedDiaryIds.length > 0) {
    const pruneSet = new Set(prunedDiaryIds);
    const before = notebook.notes.length;
    notebook.notes = notebook.notes.filter((n) => !(n.tag === "diary" && pruneSet.has(n.id)));
    prunedDiary = before - notebook.notes.length;
  }

  notebook.maintenance.lastConsolidatedAt = new Date().toISOString();
  const bits = [...summaryParts];
  if (cleaned.length > 0) bits.push(`提炼 ${cleaned.length} 条长期画像`);
  if (prunedDiary > 0) bits.push(`归档 ${prunedDiary} 条旧随笔`);
  if (bits.length > 0) {
    notebook.maintenance.lastSummary = bits.join(" · ");
  }
  scheduleSave();
  return { profileCount: notebook.profile.length, prunedDiary };
}

export function recordSpokenLine(line: string) {
  const clean = line.trim();
  if (!clean) return;
  notebook.recentSpoken.push(clean);
  while (notebook.recentSpoken.length > 8) {
    notebook.recentSpoken.shift();
  }
  scheduleSave();
}

export function recordProject(project: string) {
  const name = project.trim().slice(0, 32);
  if (!name || name === "unknown" || name === "external") return;
  touchToday();
  const prev = notebook.habits.recentProjects[name];
  notebook.habits.recentProjects[name] = {
    count: (prev?.count || 0) + 1,
    lastSeen: todayStr()
  };
  // Trim to top 12 projects
  const entries = Object.entries(notebook.habits.recentProjects)
    .sort((a, b) => b[1].lastSeen.localeCompare(a[1].lastSeen) || b[1].count - a[1].count)
    .slice(0, 12);
  notebook.habits.recentProjects = Object.fromEntries(entries);
  scheduleSave();
}

export function recordFocusedApp(appName: string) {
  const name = appName.trim().slice(0, 28);
  if (!name || isNoiseApp(name)) return;
  touchToday();
  notebook.habits.recentApps[name] = (notebook.habits.recentApps[name] || 0) + 1;
  recordRhythmPulse({ app: name });
  scheduleSave();
}

export function recordSongPlay(title: string, artist: string, vibe?: string) {
  const cleanTitle = title.trim().slice(0, 48);
  const cleanArtist = artist.trim().slice(0, 36);
  if (!cleanTitle) return;
  touchToday();
  const nowMs = Date.now();
  const existing = notebook.habits.favoriteSongs.find(
    (s) => s.title.toLowerCase() === cleanTitle.toLowerCase()
  ) as ({ title: string; artist: string; plays: number; lastPlayed: string; lastPlayedMs?: number } | undefined);
  if (existing) {
    // Prevent double-counting on pause/resume or daemon restart while the same song is playing (10 min cooldown)
    if (existing.lastPlayedMs && nowMs - existing.lastPlayedMs < 10 * 60 * 1000) {
      return;
    }
    existing.plays += 1;
    existing.lastPlayed = todayStr();
    existing.lastPlayedMs = nowMs;
    if (cleanArtist && !existing.artist) existing.artist = cleanArtist;
  } else {
    (notebook.habits.favoriteSongs as Array<{ title: string; artist: string; plays: number; lastPlayed: string; lastPlayedMs?: number }>).push({
      title: cleanTitle,
      artist: cleanArtist,
      plays: 1,
      lastPlayed: todayStr(),
      lastPlayedMs: nowMs
    });
  }
  notebook.habits.favoriteSongs.sort((a, b) => b.plays - a.plays || b.lastPlayed.localeCompare(a.lastPlayed));
  notebook.habits.favoriteSongs = notebook.habits.favoriteSongs.slice(0, 15);
  recordRhythmPulse({ musicVibe: vibe });
  scheduleSave();
}

export function recordModelUse(model: string) {
  const short = model.trim().split("/").pop()?.slice(0, 32) || "";
  if (!short) return;
  notebook.habits.favoriteModels[short] = (notebook.habits.favoriteModels[short] || 0) + 1;
  scheduleSave();
}

export function recordDrink(isLifeWater = false) {
  touchToday();
  if (isLifeWater) {
    notebook.stats.totalLifeWaterShots += 1;
    if (notebook.stats.totalLifeWaterShots % 3 === 1) {
      addMemoryNote("drink", `又被灌了一瓶 99.5% 生命之水（累计 ${notebook.stats.totalLifeWaterShots} 瓶）`);
    }
  } else {
    notebook.stats.totalDrinks += 1;
  }
  scheduleSave();
}

export function recordPat() {
  touchToday();
  notebook.stats.totalPats += 1;
  scheduleSave();
}

export function recordError() {
  touchToday();
  notebook.stats.totalErrors += 1;
  scheduleSave();
}

export function recordSeenGif(file: string): boolean {
  const clean = file.trim();
  if (!clean || !GALLERY_BY_FILE.has(clean)) return false;
  if (notebook.collection.seenGifs.includes(clean)) return false;
  notebook.collection.seenGifs.push(clean);
  scheduleSave();
  return true;
}

export function recordSeenGifs(files: string[]): string[] {
  const newly: string[] = [];
  for (const f of files) {
    if (recordSeenGif(f)) newly.push(f);
  }
  return newly;
}

export function unlockAllGalleryGifs(files: string[]): number {
  let added = 0;
  for (const f of files) {
    if (GALLERY_BY_FILE.has(f) && !notebook.collection.seenGifs.includes(f)) {
      notebook.collection.seenGifs.push(f);
      added += 1;
    }
  }
  if (added > 0) scheduleSave();
  return added;
}

export function recordCocktailOrder(cocktailId: string) {
  touchToday();
  notebook.collection.orderedCocktails[cocktailId] = (notebook.collection.orderedCocktails[cocktailId] || 0) + 1;
  scheduleSave();
}

export function recordSoberUp() {
  touchToday();
  notebook.collection.soberCount += 1;
  notebook.collection.orderedCocktails["ice_water"] = (notebook.collection.orderedCocktails["ice_water"] || 0) + 1;
  scheduleSave();
}

export function recordRouletteResult(winner: "user" | "pet") {
  touchToday();
  if (winner === "user") {
    notebook.roulette.wins += 1;
    notebook.roulette.streak += 1;
    if (notebook.roulette.streak > notebook.roulette.bestStreak) {
      notebook.roulette.bestStreak = notebook.roulette.streak;
    }
    if (notebook.roulette.wins === 1 || notebook.roulette.streak === 3) {
      addMemoryNote("milestone", `万魔殿轮盘拼酒赢了醺儿（累计 ${notebook.roulette.wins} 胜，连胜 ${notebook.roulette.streak} 局）`);
    }
  } else {
    notebook.roulette.losses += 1;
    notebook.roulette.streak = 0;
    if (notebook.roulette.losses === 1) {
      addMemoryNote("drink", "轮盘拼酒被醺儿灌翻了，差点把灵魂押在万魔殿");
    }
  }
  scheduleSave();
}

export function recordRouletteDecision(choice: string) {
  touchToday();
  notebook.roulette.decisions += 1;
  if (notebook.roulette.decisions <= 3 || notebook.roulette.decisions % 5 === 0) {
    addMemoryNote("habit", `用万魔殿轮盘替达令决断了「${choice.slice(0, 22)}」`);
  }
  scheduleSave();
}

export function evaluateAchievements(): AchievementDef[] {
  const s = notebook.stats;
  const col = notebook.collection;
  const rl = notebook.roulette;
  const ordered = col.orderedCocktails;
  const allCocktailIds = COCKTAILS.map((c) => c.id);

  const checks: Record<string, boolean> = {
    first_toast: s.totalDrinks >= 1 || s.totalLifeWaterShots >= 1,
    cola_alchemist: (ordered["cola_mix"] || 0) >= 1,
    iced_tea_trap: (ordered["iced_tea"] || 0) >= 1,
    hell_bartender: allCocktailIds.every((id) => (ordered[id] || 0) >= 1),
    life_water_survivor: s.totalLifeWaterShots >= 3,
    water_heretic: col.soberCount >= 3,
    roulette_first_win: rl.wins >= 1,
    roulette_streak_3: rl.bestStreak >= 3,
    roulette_drunk_ko: rl.losses >= 1,
    decision_maker: rl.decisions >= 1,
    headpat_master: s.totalPats >= 20,
    collector_half: col.seenGifs.length >= 30,
    collector_all: col.seenGifs.length >= GALLERY_BY_FILE.size
  };

  const newlyUnlocked: AchievementDef[] = [];
  const stamp = nowStamp();
  for (const def of ACHIEVEMENTS) {
    if (!col.achievements[def.id] && checks[def.id]) {
      col.achievements[def.id] = stamp;
      newlyUnlocked.push(def);
    }
  }
  if (newlyUnlocked.length > 0) {
    scheduleSave();
  }
  return newlyUnlocked;
}

export function recordCommit(msg: string, ins: number, del: number, isSloppy: boolean, project?: string) {
  touchToday();
  notebook.stats.totalCommits += 1;
  if (project) recordProject(project);
  if (isSloppy) {
    notebook.habits.sloppyCommitCount += 1;
    addMemoryNote("commit", `写了敷衍 commit「${msg.slice(0, 20)}」（累计 ${notebook.habits.sloppyCommitCount} 次）`);
  } else if (del > ins + 25) {
    notebook.habits.cleanRefactorCount += 1;
    addMemoryNote("milestone", `漂亮重构：净删 ${del - ins} 行代码（「${msg.slice(0, 24)}」）`);
  }
  scheduleSave();
}

// Frozen session-start snapshot for KV-cache-friendly Turn 0 (computed ONCE per session, never mutated mid-session)
export function buildSessionMemorySnapshot(): string {
  touchToday();
  const parts: string[] = [];
  const s = notebook.stats;
  parts.push(`相伴第${s.totalDays}天，累计共饮${s.totalDrinks}杯、生命之水${s.totalLifeWaterShots}瓶、摸头${s.totalPats}次。`);

  const rl = notebook.roulette;
  if (rl.wins + rl.losses > 0) {
    parts.push(`轮盘拼酒战绩：达令赢${rl.wins}局、醺儿赢${rl.losses}局（最高连胜${rl.bestStreak}）。`);
  }

  if (s.lateNightStreak >= 1 && s.lastLateNightDate) {
    parts.push(`作息记录：最近一次熬到凌晨在${s.lastLateNightDate}（连熬${s.lateNightStreak}晚）。`);
  }

  const topProjects = Object.entries(notebook.habits.recentProjects)
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, 3)
    .map(([k]) => k);
  if (topProjects.length > 0) {
    parts.push(`最近在折腾的东西：${topProjects.join("、")}。`);
  }

  const topApps = Object.entries(notebook.habits.recentApps)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([k]) => k);
  if (topApps.length > 0) {
    parts.push(`平时常开的应用：${topApps.join("、")}。`);
  }

  const topModels = Object.entries(notebook.habits.favoriteModels)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map(([k]) => k);
  if (topModels.length > 0) {
    parts.push(`常用模型：${topModels.join("、")}。`);
  }

  const favSongs = notebook.habits.favoriteSongs.slice(0, 2).map((x) => `《${x.title}》(${x.plays}次)`);
  if (favSongs.length > 0) {
    parts.push(`常听歌曲：${favSongs.join("、")}。`);
  }

  const dismissed = new Set(notebook.dismissedFactIds || []);
  const graphFacts = [
    ...deriveLocalGraphFacts(notebook),
    ...(notebook.macosKnowledge?.status === "granted" ? (notebook.macosKnowledge.facts || []) : [])
  ].filter((f) => !dismissed.has(f.id));

  if (graphFacts.length > 0) {
    parts.push(
      "达令行为知识图谱（实时推断）：\n" +
      graphFacts.slice(0, 7).map(formatFactForPrompt).join("\n")
    );
  }

  if (notebook.profile.length > 0) {
    parts.push("长期达令画像（沉淀记忆）：\n" + notebook.profile.map((p) => `- ${p}`).join("\n"));
  }

  const userNotes = notebook.notes.filter((n) => n.tag === "user").slice(-6);
  const diaryNotes = notebook.notes.filter((n) => n.tag === "diary").slice(-4);
  const autoNotes = notebook.notes.filter((n) => n.tag !== "user" && n.tag !== "diary").slice(-3);
  const pinned = [...userNotes, ...diaryNotes, ...autoNotes];
  if (pinned.length > 0) {
    parts.push("小酒本记忆：\n" + pinned.map((n) => `- [${n.date}] ${n.text}`).join("\n"));
  }

  if (notebook.recentSpoken.length > 0) {
    parts.push("上一场酒局说过的话（避免重复）：" + notebook.recentSpoken.slice(-3).join(" / "));
  }

  return parts.join("\n");
}

// Backward-compatible alias
export function buildMemoryPromptContext(): string {
  return buildSessionMemorySnapshot();
}
