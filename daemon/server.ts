import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { ServerWebSocket } from "bun";
import { focusHerdrPane, pollHerdrAgents, type HerdrAgentSnapshot } from "./herdr.ts";
import { pollT3Code } from "./t3code.ts";
import { classifyTrack, controlPlayer, pollNowPlaying, type NowPlayingInfo } from "./music.ts";
import { pollSystemHealth, type SystemHealthSnapshot } from "./system.ts";
import {
  pollMagpieLowQuotas,
  pollMagpieRecentUsage,
  pollMagpieTodaySummary,
  probeMagpieStatus,
  type MagpieStatusSnapshot
} from "./magpie.ts";
import {
  addMemoryNote,
  clearMemoryNotes,
  deleteMemoryNote,
  deleteProfileItem,
  dismissProfileFact,
  evaluateAchievements,
  getNotebook,
  getUnifiedProfileGraph,
  recordCocktailOrder,
  recordCommit,
  recordDrink,
  recordError,
  recordFocusedApp,
  recordModelUse,
  recordPat,
  recordProject,
  recordRouletteDecision,
  recordRouletteResult,
  recordSeenGif,
  recordSeenGifs,
  recordSoberUp,
  recordSongPlay,
  recordSpokenLine,
  restoreDismissedProfileFacts,
  setMacOsKnowledgeSnapshot,
  unlockAllGalleryGifs
} from "./memory.ts";
import { scanMacOsKnowledgeGraph } from "./iknow.ts";
import { checkAntigravityStatus } from "./antigravity.ts";
import {
  captureSessionOrigin,
  inferAppHintsForAgent,
  isAgentHostApp,
  isAntigravityFamilyAgent,
  isTerminalApp,
  matchesFocusedWindow,
  pickFocusJumpTarget,
  resolveJumpTargetForAgent,
  type JumpTargetRecord,
  type ResolvedJumpDescriptor,
  type RunningAgentJump,
  type WorkWindowOrigin
} from "./jump.ts";
import {
  ACHIEVEMENTS,
  COCKTAILS,
  GALLERY_BY_FILE,
  GALLERY_CATALOG,
  ROULETTE_ITEMS,
  applyUserRouletteDrink,
  applyUserRouletteItem,
  createRouletteMatch,
  getCocktail,
  stepPetRouletteTurn,
  type RouletteItemType,
  type RouletteMatchState
} from "./bar.ts";
import {
  AppUpdater,
  GITHUB_REPO,
  GITHUB_REPO_URL,
  type UpdateState
} from "./updater.ts";
import {
  DurableStore,
  formatDurationZh,
  type DueEvent,
  type TimerPillView
} from "./durable.ts";
import {
  executeTool,
  type ToolPorts
} from "./tools.ts";
import {
  ComputerRuntime,
  type ComputerHostTransport,
  type ComputerUiState
} from "./computer.ts";
import {
  chatWithTools,
  consolidateMemoryNotebook,
  fetchAvailableLlmModels,
  generateLivingLine,
  getLlmCacheStats,
  isLlmConfigured,
  isRecentInternalLlmCall,
  maybeAutoConsolidateMemory,
  maybeReflectWarmSession,
  queueLlmMemoryDelta,
  reflectIntoNotebook,
  resetLlmSession,
  type LlmConfig,
  type ToolActionSummary
} from "./llm.ts";

const ROOT = process.env.FAN_SOULE_RESOURCES_DIR
  ? path.resolve(process.env.FAN_SOULE_RESOURCES_DIR)
  : path.resolve(import.meta.dir, "..");
const DATA_DIR = process.env.FAN_SOULE_DATA_DIR
  ? path.resolve(process.env.FAN_SOULE_DATA_DIR)
  : path.join(ROOT, "config");
fs.mkdirSync(DATA_DIR, { recursive: true });
const CONFIG_PATH = path.join(ROOT, "config", "states.json");
const USER_SETTINGS_PATH = path.join(DATA_DIR, "user-settings.json");
const BAC_STATE_PATH = path.join(DATA_DIR, "bac-state.json");
const LAUNCH_AGENT_PATH = path.join(os.homedir(), "Library", "LaunchAgents", "dev.wkk.fan-soule.plist");
const WEB_DIR = path.join(ROOT, "web");
const ASSETS_DIR = path.join(ROOT, "assets");

const config = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));
const PORT = Number(process.env.FAN_SOULE_PORT || config.port || 19527);

export interface UserSettings {
  anchorMode: "focused" | "edge_right" | "dock_bottom" | "free";
  windowEdge: "auto" | "top" | "bottom" | "right";
  windowXRatio: number;
  windowRightYRatio: number;
  fullscreenPolicy: "bottom_peek" | "side_peek" | "hide";
  scale: number;
  wigglePatrol: boolean;
  crawlSpeed: number;
  crawlIntervalSec: number;
  wiggleGifs: string[];
  dragEffects: boolean;
  musicEnabled: boolean;
  musicGrooveIntensity: number;
  musicIdleGifs: string[];
  musicHypeGifs: string[];
  appSceneSync: boolean;
  magpieEnabled: boolean;
  llmEnabled: boolean;
  llmModel: string;
  llmBaseUrl: string;
  llmApiKey: string;
  onboardingSeen: boolean;
  computerUseEnabled: boolean;
  computerUseModel: string;
  computerUseBaseUrl: string;
  computerUseApiKey: string;
  chatSpotlight: boolean;
  macosKnowledgeGraphEnabled: boolean;
  bubblesEnabled: boolean;
  hideFromScreenShare: boolean;
  systemAlertsEnabled: boolean;
  physicalSensorsEnabled: boolean;
  bossHotkey: string;
  chatHotkey: string;
  jumpHotkey: string;
  sedentaryMinutes: number;
  longThinkingSeconds: number;
  launchAtLogin: boolean;
  autoCheckUpdates: boolean;
}

const VALID_WIGGLE_GIFS = new Set(["fan_57.gif", "fan_58.gif", "fan_51.gif", "fan_00.gif"]);
const VALID_MUSIC_IDLE_GIFS = new Set(["fan_26.gif", "fan_38.gif", "fan_29.gif", "fan_35.gif", "fan_33.gif", "fan_39.gif", "fan_46.gif", "fan_54.gif"]);
const VALID_MUSIC_HYPE_GIFS = new Set(["fan_28.gif", "fan_29.gif", "fan_50.gif", "fan_48.gif", "fan_26.gif", "fan_34.gif", "fan_01.gif", "fan_54.gif"]);

const DEFAULT_SETTINGS: UserSettings = {
  anchorMode: "focused",
  windowEdge: "auto",
  windowXRatio: 1.0,
  windowRightYRatio: 0.42,
  fullscreenPolicy: "bottom_peek",
  scale: 1.0,
  wigglePatrol: false,
  crawlSpeed: 48,
  crawlIntervalSec: 45,
  wiggleGifs: ["fan_57.gif", "fan_58.gif"],
  dragEffects: true,
  musicEnabled: true,
  musicGrooveIntensity: 1.0,
  musicIdleGifs: ["fan_26.gif", "fan_38.gif", "fan_29.gif"],
  musicHypeGifs: ["fan_26.gif", "fan_28.gif", "fan_29.gif", "fan_50.gif", "fan_48.gif"],
  appSceneSync: true,
  magpieEnabled: true,
  llmEnabled: true,
  llmModel: "",
  llmBaseUrl: "",
  llmApiKey: "",
  onboardingSeen: false,
  computerUseEnabled: false,
  computerUseModel: "",
  computerUseBaseUrl: "",
  computerUseApiKey: "",
  chatSpotlight: true,
  macosKnowledgeGraphEnabled: false,
  bubblesEnabled: true,
  hideFromScreenShare: true,
  systemAlertsEnabled: true,
  physicalSensorsEnabled: true,
  bossHotkey: "Cmd+Shift+.",
  chatHotkey: "Opt+Shift+Space",
  jumpHotkey: "Cmd+.",
  sedentaryMinutes: Number(config.sedentaryMinutes || 45),
  longThinkingSeconds: Number(config.longThinkingSeconds || 45),
  launchAtLogin: false,
  autoCheckUpdates: true
};

function isLaunchAgentInstalled(): boolean {
  return fs.existsSync(LAUNCH_AGENT_PATH);
}

function setLaunchAgent(enabled: boolean): boolean {
  try {
    if (enabled) {
      fs.mkdirSync(path.dirname(LAUNCH_AGENT_PATH), { recursive: true });
      const appPath = process.env.FAN_SOULE_APP_PATH?.trim();
      const logDir = appPath
        ? path.join(os.homedir(), "Library", "Logs", "FanSoule")
        : path.join(ROOT, "build");
      fs.mkdirSync(logDir, { recursive: true });
      const programArgs = appPath
        ? `    <string>/usr/bin/open</string>\n    <string>-a</string>\n    <string>${appPath}</string>`
        : `    <string>/bin/bash</string>\n    <string>${path.join(ROOT, "bin", "fan-soule")}</string>\n    <string>start</string>`;
      const plist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>dev.wkk.fan-soule</string>
  <key>ProgramArguments</key>
  <array>
${programArgs}
  </array>
  <key>RunAtLoad</key>
  <true/>
  <key>StandardOutPath</key>
  <string>${path.join(logDir, "launchd.out.log")}</string>
  <key>StandardErrorPath</key>
  <string>${path.join(logDir, "launchd.err.log")}</string>
</dict>
</plist>
`;
      fs.writeFileSync(LAUNCH_AGENT_PATH, plist, "utf8");
      return true;
    } else {
      if (fs.existsSync(LAUNCH_AGENT_PATH)) {
        fs.unlinkSync(LAUNCH_AGENT_PATH);
      }
      return false;
    }
  } catch {
    return isLaunchAgentInstalled();
  }
}

function loadUserSettings(): UserSettings {
  let saved: Partial<UserSettings> = {};
  let hasSavedFile = false;
  try {
    if (fs.existsSync(USER_SETTINGS_PATH)) {
      hasSavedFile = true;
      saved = JSON.parse(fs.readFileSync(USER_SETTINGS_PATH, "utf8"));
    }
  } catch {
    saved = {};
  }
  const merged: UserSettings = {
    ...DEFAULT_SETTINGS,
    ...saved,
    onboardingSeen: typeof saved.onboardingSeen === "boolean" ? saved.onboardingSeen : hasSavedFile,
    launchAtLogin: isLaunchAgentInstalled()
  };
  if ((merged as any).anchorMode === "kitty") {
    merged.anchorMode = "focused";
  }
  const filteredWiggle = Array.isArray(merged.wiggleGifs)
    ? merged.wiggleGifs.filter((g) => VALID_WIGGLE_GIFS.has(g))
    : [];
  merged.wiggleGifs = filteredWiggle.length > 0 ? filteredWiggle : [...DEFAULT_SETTINGS.wiggleGifs];
  const filteredMusicIdle = Array.isArray(merged.musicIdleGifs)
    ? merged.musicIdleGifs.filter((g) => VALID_MUSIC_IDLE_GIFS.has(g))
    : [];
  merged.musicIdleGifs = filteredMusicIdle.length > 0 ? filteredMusicIdle : [...DEFAULT_SETTINGS.musicIdleGifs];
  const filteredMusicHype = Array.isArray(merged.musicHypeGifs)
    ? merged.musicHypeGifs.filter((g) => VALID_MUSIC_HYPE_GIFS.has(g))
    : [];
  merged.musicHypeGifs = filteredMusicHype.length > 0 ? filteredMusicHype : [...DEFAULT_SETTINGS.musicHypeGifs];
  return merged;
}

function saveUserSettings(patch: Partial<UserSettings>): UserSettings {
  const prevLaunch = userSettings.launchAtLogin;
  const next: UserSettings = {
    ...userSettings,
    ...patch
  };
  if ((next as any).anchorMode === "kitty") {
    next.anchorMode = "focused";
  }
  next.scale = Math.min(1.5, Math.max(0.6, Number(next.scale || 1.0)));
  if (next.windowEdge !== "auto" && next.windowEdge !== "top" && next.windowEdge !== "bottom" && next.windowEdge !== "right") {
    next.windowEdge = "auto";
  }
  next.windowXRatio = Math.min(1.0, Math.max(0.0, Number(next.windowXRatio ?? 1.0)));
  next.windowRightYRatio = Math.min(0.88, Math.max(0.05, Number(next.windowRightYRatio ?? 0.42)));
  next.crawlSpeed = Math.min(140, Math.max(24, Number(next.crawlSpeed || 48)));
  next.crawlIntervalSec = Math.min(180, Math.max(10, Number(next.crawlIntervalSec || 45)));
  next.musicGrooveIntensity = Math.min(1.6, Math.max(0, Number(next.musicGrooveIntensity ?? 1.0)));
  next.sedentaryMinutes = Math.min(180, Math.max(5, Number(next.sedentaryMinutes || 45)));
  next.longThinkingSeconds = Math.min(180, Math.max(10, Number(next.longThinkingSeconds || 45)));
  next.llmEnabled = next.llmEnabled !== false;
  next.llmModel = String(next.llmModel ?? "").trim();
  next.llmBaseUrl = String(next.llmBaseUrl ?? "").trim();
  next.llmApiKey = String(next.llmApiKey ?? "").trim();
  next.onboardingSeen = Boolean(next.onboardingSeen);
  const prevCuEnabled = userSettings.computerUseEnabled;
  next.computerUseEnabled = next.computerUseEnabled === true;
  next.computerUseModel = String(next.computerUseModel ?? "").trim();
  next.computerUseBaseUrl = String(next.computerUseBaseUrl ?? "").trim();
  next.computerUseApiKey = String(next.computerUseApiKey ?? "").trim();
  next.chatSpotlight = next.chatSpotlight !== false;
  const prevMacGraph = Boolean(userSettings?.macosKnowledgeGraphEnabled);
  next.macosKnowledgeGraphEnabled = next.macosKnowledgeGraphEnabled === true;
  next.autoCheckUpdates = next.autoCheckUpdates !== false;
  next.bossHotkey = typeof next.bossHotkey === "string"
    ? next.bossHotkey.trim().slice(0, 40)
    : DEFAULT_SETTINGS.bossHotkey;
  next.chatHotkey = typeof next.chatHotkey === "string"
    ? next.chatHotkey.trim().slice(0, 40)
    : DEFAULT_SETTINGS.chatHotkey;
  next.jumpHotkey = typeof next.jumpHotkey === "string"
    ? next.jumpHotkey.trim().slice(0, 40)
    : DEFAULT_SETTINGS.jumpHotkey;
  const cleanedWiggle = Array.isArray(next.wiggleGifs)
    ? next.wiggleGifs.filter((g) => VALID_WIGGLE_GIFS.has(g))
    : [];
  next.wiggleGifs = cleanedWiggle.length > 0 ? cleanedWiggle : [...DEFAULT_SETTINGS.wiggleGifs];
  const cleanedMusicIdle = Array.isArray(next.musicIdleGifs)
    ? next.musicIdleGifs.filter((g) => VALID_MUSIC_IDLE_GIFS.has(g))
    : [];
  next.musicIdleGifs = cleanedMusicIdle.length > 0 ? cleanedMusicIdle : [...DEFAULT_SETTINGS.musicIdleGifs];
  const cleanedMusicHype = Array.isArray(next.musicHypeGifs)
    ? next.musicHypeGifs.filter((g) => VALID_MUSIC_HYPE_GIFS.has(g))
    : [];
  next.musicHypeGifs = cleanedMusicHype.length > 0 ? cleanedMusicHype : [...DEFAULT_SETTINGS.musicHypeGifs];
  if (typeof patch.launchAtLogin === "boolean" && patch.launchAtLogin !== prevLaunch) {
    next.launchAtLogin = setLaunchAgent(patch.launchAtLogin);
  }
  userSettings = next;
  musicEnabled = next.musicEnabled;
  if (next.macosKnowledgeGraphEnabled !== prevMacGraph) {
    if (next.macosKnowledgeGraphEnabled) {
      setMacOsKnowledgeSnapshot(scanMacOsKnowledgeGraph());
    } else {
      setMacOsKnowledgeSnapshot(null);
    }
    resetLlmSession();
  }
  fs.writeFileSync(USER_SETTINGS_PATH, JSON.stringify(next, null, 2), "utf8");
  if (typeof computerRuntime !== "undefined" && next.computerUseEnabled !== prevCuEnabled) {
    void computerRuntime.setEnabled(next.computerUseEnabled);
  }
  return next;
}

let userSettings: UserSettings = loadUserSettings();
const appUpdater = new AppUpdater(ROOT);
let notifiedUpdateVersion: string | null = null;

async function runBackgroundUpdateCheck(force = false): Promise<UpdateState> {
  const st = await appUpdater.checkForUpdates({ force });
  broadcastSnapshot();
  if (st.hasUpdate && st.latestVersion && st.latestVersion !== notifiedUpdateVersion) {
    notifiedUpdateVersion = st.latestVersion;
    if (userSettings.bubblesEnabled) {
      broadcast({
        type: "bubble",
        text: `发现新版本 v${st.latestVersion} 啦～点菜单栏「检查更新」就能升级哦♪`,
        tone: "normal",
        durationMs: 6500
      });
    }
  }
  return st;
}

interface AgentRecord {
  id: string;
  label: string;
  source: string;
  status: "idle" | "working" | "blocked" | "done" | "error";
  detail?: string;
  startedWorkingAt?: number;
  lastUpdatedAt: number;
  contextPct?: number;
  focused?: boolean;
  fromHerdr?: boolean;
  fromMagpie?: boolean;
  jump?: ResolvedJumpDescriptor;
  gif: string;
}

interface AnimStep {
  mood: string;
  gif: string;
  durationMs: number;
  oneShot?: boolean;
}

export type JumpTarget = JumpTargetRecord;

interface PetSnapshot {
  mood: string;
  gif: string;
  animSeq: number;
  isOneShot: boolean;
  bac: number;
  drunkTier: "sober" | "tipsy" | "drunk" | "lifewater";
  contextPct: number | null;
  codingMinutes: number;
  ethanolWarning: boolean;
  memeCard: { file: string; tag: string } | null;
  wiggleActive: boolean;
  wiggleMessage: string;
  clones: Array<{
    id: string;
    label: string;
    status: string;
    detail?: string;
    gif: string;
  }>;
  herdrConnected: boolean;
  totalTokensToday: number;
  music: {
    enabled: boolean;
    playing: boolean;
    app: string;
    title: string;
    artist: string;
    genre: string;
    vibe: string;
    bpm: number;
  };
  focusedApp: {
    name: string;
    scene: string;
  };
  magpie: MagpieStatusSnapshot;
  timer: TimerPillView;
  system: SystemHealthSnapshot;
  jumpTarget: JumpTarget | null;
  update: {
    currentVersion: string;
    latestVersion: string | null;
    hasUpdate: boolean;
    status: string;
  };
  computerUse: ComputerUiState;
  llmReady: boolean;
  settings: UserSettings;
}

type WsRole = { role: "ui" | "host" };
const clients = new Set<ServerWebSocket<WsRole>>();
let hostWs: ServerWebSocket<WsRole> | null = null;
let hostRpcSeq = 0;
const hostPendingRpc = new Map<
  string,
  { resolve: (res: { ok: boolean; data?: any; error?: string }) => void; timer: ReturnType<typeof setTimeout> }
>();

const hostTransport: ComputerHostTransport = {
  isConnected: () => Boolean(hostWs),
  call: (method, params, timeoutMs = 4000) => {
    if (!hostWs) {
      return Promise.resolve({ ok: false, error: "host_disconnected" });
    }
    const id = `cu_${++hostRpcSeq}`;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        hostPendingRpc.delete(id);
        resolve({ ok: false, error: "host_timeout" });
      }, timeoutMs);
      hostPendingRpc.set(id, { resolve, timer });
      try {
        hostWs!.send(JSON.stringify({ type: method, id, params }));
      } catch (err) {
        clearTimeout(timer);
        hostPendingRpc.delete(id);
        resolve({ ok: false, error: String(err) });
      }
    });
  }
};

const computerRuntime = new ComputerRuntime(hostTransport, (cuState) => {
  broadcast({ type: "cu_state", state: cuState });
});
void computerRuntime.setEnabled(Boolean(userSettings.computerUseEnabled));
const agents = new Map<string, AgentRecord>();
const lastHerdrCompletionSeq = new Map<string, number>();

let currentMood = "idle_sober";
let currentGif = "fan_33.gif";
let animSeq = 1;
let currentIsOneShot = false;
let overrideMood: string | null = null;
let overrideUntil = 0;
let seqToken = 0;
let seqTimer: ReturnType<typeof setTimeout> | null = null;

let bac = 0;
let totalTokensToday = 0;
let latestContextPct: number | null = null;
let errorStreak = 0;
let ethanolAlerted = false;
let ethanolToastUntil = 0;
let activeMemeCard: { file: string; tag: string; until: number } | null = null;
let activeRoulette: RouletteMatchState | null = null;
let bacSaveTimer: ReturnType<typeof setTimeout> | null = null;

function showMemeCard(file: string, tag: string, durationMs = 6800) {
  activeMemeCard = { file, tag, until: Date.now() + durationMs };
  recordSeenGif(file);
  if (file === "fan_62.jpg") {
    ethanolToastUntil = Math.max(ethanolToastUntil, Date.now() + durationMs);
  }
}

function getActiveMemeCard(): { file: string; tag: string } | null {
  const now = Date.now();
  if (activeMemeCard && now < activeMemeCard.until) {
    return { file: activeMemeCard.file, tag: activeMemeCard.tag };
  }
  activeMemeCard = null;
  if (now < ethanolToastUntil) {
    return { file: "fan_62.jpg", tag: "🧪 生命之水 99.5% · 该醒酒了!" };
  }
  return null;
}

function checkAndAnnounceAchievements(delayMs = 2400) {
  const unlocked = evaluateAchievements();
  if (unlocked.length === 0) return [];
  const first = unlocked[0];
  setTimeout(() => {
    broadcast({
      type: "bubble",
      text: `🏆 解锁酒馆成就「${first.icon} ${first.title}」— ${first.desc}`,
      tone: "success",
      durationMs: 5600
    });
  }, delayMs);
  return unlocked;
}

function orderCocktail(cocktailId: string, options: { silent?: boolean; source?: string } = {}) {
  const recipe = getCocktail(cocktailId);
  if (!recipe) return { ok: false as const, error: "未知酒单" };

  ensureTodayStats();
  if (recipe.isSober) {
    bac = 0;
    errorStreak = 0;
    ethanolAlerted = false;
    ethanolToastUntil = 0;
    activeMemeCard = null;
    lifewaterEnteredAt = 0;
    lastDrunkTier = "sober";
    codingSeconds = 0;
    wiggleActive = false;
    wiggleSnoozeUntil = 0;
    scheduleSaveBacState();
    recordSoberUp();
  } else if (recipe.isLifeWater) {
    dailyStats.lifeWaterShots += 1;
    addBac(recipe.bacDelta, true);
    ethanolToastUntil = Date.now() + 6800;
    if (bac >= 90) {
      ethanolAlerted = true;
      lifewaterEnteredAt = Date.now();
    }
    recordDrink(true);
    recordCocktailOrder(recipe.id);
  } else {
    dailyStats.drinks += 1;
    addBac(recipe.bacDelta, true);
    recordDrink(false);
    recordCocktailOrder(recipe.id);
  }

  if (recipe.memeFile && recipe.memeTag) {
    showMemeCard(recipe.memeFile, recipe.memeTag, 6800);
  }

  playSequence(recipe.sequence);
  recordSeenGifs(recipe.sequence.map((s) => s.gif));

  const fallback = pick(recipe.fallbackLines, `${recipe.emoji} ${recipe.name}，干杯！`);
  if (!options.silent) {
    speakLiving(
      recipe.llmEvent,
      `${recipe.llmHint}（当前醉酒度 ${Math.round(bac)}%）`,
      fallback,
      recipe.tone,
      recipe.isLifeWater ? 6500 : 5200
    );
  }

  const newlyUnlocked = checkAndAnnounceAchievements(2800);
  broadcastSnapshot();
  return {
    ok: true as const,
    cocktail: recipe,
    bac: Math.round(bac * 10) / 10,
    newlyUnlocked
  };
}

function buildGalleryPayload() {
  const nb = getNotebook();
  const seenSet = new Set(nb.collection.seenGifs);
  const items = GALLERY_CATALOG.map((item) => ({
    ...item,
    unlocked: seenSet.has(item.file)
  }));
  const achievements = ACHIEVEMENTS.map((a) => ({
    ...a,
    unlocked: Boolean(nb.collection.achievements[a.id]),
    unlockedAt: nb.collection.achievements[a.id] || ""
  }));
  return {
    totalCount: items.length,
    unlockedCount: items.filter((i) => i.unlocked).length,
    items,
    achievements,
    unlockedAchievementCount: achievements.filter((a) => a.unlocked).length,
    cocktails: COCKTAILS.map((c) => ({
      id: c.id,
      name: c.name,
      emoji: c.emoji,
      subtitle: c.subtitle,
      bacDelta: c.bacDelta,
      orderedCount: nb.collection.orderedCocktails[c.id] || 0,
      memeFile: c.memeFile || null
    })),
    roulette: nb.roulette
  };
}

function sanitizeRouletteForClient(m: RouletteMatchState | null) {
  if (!m) return null;
  const remaining = m.chamber.slice(m.cursor);
  const remLive = remaining.filter((s) => s.kind === "live").length;
  const remBlank = remaining.length - remLive;
  return {
    id: m.id,
    active: m.active,
    round: m.round,
    turn: m.turn,
    winner: m.winner,
    userHp: m.userHp,
    petHp: m.petHp,
    maxHp: m.maxHp,
    doubleActive: m.doubleActive,
    peekedResult: m.peekedResult,
    cursor: m.cursor,
    remainingTotal: remaining.length,
    remainingLive: remLive,
    remainingBlank: remBlank,
    chamber: m.chamber.map((s, idx) => ({
      index: idx,
      consumed: Boolean(s.consumed),
      revealed: Boolean(s.revealed || !m.active),
      kind: (s.consumed || s.revealed || !m.active) ? s.kind : "unknown",
      drinkName: (s.consumed || s.revealed || !m.active) ? s.drinkName : "神秘酒杯",
      drinkEmoji: (s.consumed || s.revealed || !m.active) ? s.drinkEmoji : "🍸"
    })),
    userItems: m.userItems.map((id) => ROULETTE_ITEMS[id]),
    petItemCount: m.petItems.length,
    petGif: m.petGif,
    petLine: m.petLine,
    lastOutcome: m.lastOutcome,
    logs: m.logs.slice(0, 18),
    bac: Math.round(bac * 10) / 10
  };
}

function drunkTier(val = bac): "sober" | "tipsy" | "drunk" | "lifewater" {
  if (val >= 90) return "lifewater";
  if (val >= 70) return "drunk";
  if (val >= 35) return "tipsy";
  return "sober";
}

function scheduleSaveBacState() {
  if (bacSaveTimer) return;
  bacSaveTimer = setTimeout(() => {
    bacSaveTimer = null;
    try {
      ensureTodayStats();
      fs.writeFileSync(
        BAC_STATE_PATH,
        JSON.stringify({
          savedAt: Date.now(),
          bac: Math.round(bac * 10) / 10,
          dailyStats
        }, null, 2),
        "utf8"
      );
    } catch {
      // ignore disk errors
    }
  }, 1500);
}

function loadBacState() {
  try {
    if (!fs.existsSync(BAC_STATE_PATH)) return;
    const raw = JSON.parse(fs.readFileSync(BAC_STATE_PATH, "utf8"));
    const savedBac = Number(raw?.bac || 0);
    const savedAt = Number(raw?.savedAt || Date.now());
    const elapsedMin = Math.max(0, (Date.now() - savedAt) / 60000);
    const offlineDecay = elapsedMin * (config.bac?.decayPerMinute ?? 1.8);
    bac = Math.min(99.5, Math.max(0, Math.round((savedBac - offlineDecay) * 10) / 10));
    lastDrunkTier = drunkTier();
    lifewaterEnteredAt = bac >= 90 ? Date.now() : 0;
    if (bac >= (config.bac?.ethanolThreshold ?? 85)) {
      ethanolAlerted = true;
    }
    if (raw?.dailyStats && raw.dailyStats.date === todayKey()) {
      dailyStats = {
        ...dailyStats,
        ...raw.dailyStats,
        songs: raw.dailyStats.songs || {}
      };
    }
  } catch {
    // ignore corrupt state file
  }
}
let lateNightAlertedHour = -1;
let herdrConnected = false;
let activeJumpTarget: JumpTarget | null = null;
const lastHerdrBlockedSet = new Set<string>();

let lastJumpTarget: JumpTarget | null = null;

function getFocusedWindowState() {
  return { appName: focusedAppName, bundleId: focusedBundleId || undefined };
}

function collectRunningAgentJumps(): RunningAgentJump[] {
  const out: RunningAgentJump[] = [];
  for (const a of agents.values()) {
    if ((a.status === "working" || a.status === "blocked") && a.jump) {
      out.push({
        id: a.id,
        status: a.status,
        updatedAt: a.lastUpdatedAt,
        focusedPane: a.focused,
        target: a.jump
      });
    }
  }
  return out;
}

function getActiveJumpTarget(): JumpTarget | null {
  if (!activeJumpTarget) return null;
  if (Date.now() >= activeJumpTarget.expiresAt) {
    activeJumpTarget = null;
    return null;
  }
  return activeJumpTarget;
}

function resolveFocusJumpTarget(allowRecent: boolean): JumpTarget | null {
  return pickFocusJumpTarget({
    active: getActiveJumpTarget(),
    running: collectRunningAgentJumps(),
    lastJump: lastJumpTarget,
    lastWorkWindow,
    focused: getFocusedWindowState(),
    allowRecent
  });
}

function isFocusedOnAppHints(appHints: string[], bundleId?: string): boolean {
  return matchesFocusedWindow({ appHints, bundleId }, getFocusedWindowState());
}

function recordRunningJumpTarget(agentId: string, target: ResolvedJumpDescriptor, status: "working" | "blocked" = "working") {
  if (target.appHints.length === 0 && !target.herdrPaneId) return;
  const now = Date.now();
  const suffix = status === "blocked" ? "等审批" : "思考中";
  const base = target.displayName.trim() || "Agent";
  lastJumpTarget = {
    id: `running:${agentId}`,
    label: (base.includes(suffix) ? base : `${base} ${suffix}`).slice(0, 26),
    reason: status === "blocked" ? "blocked" : "working",
    appHints: target.appHints,
    bundleId: target.bundleId,
    titleHint: target.titleHint ? target.titleHint.slice(0, 40) : undefined,
    herdrPaneId: target.herdrPaneId,
    createdAt: now,
    expiresAt: now + 60_000
  };
}

function armJumpTarget(params: {
  label: string;
  reason: "done" | "blocked" | "error";
  appHints: string[];
  bundleId?: string;
  titleHint?: string;
  herdrPaneId?: string;
  alreadyFocusedPane?: boolean;
  ttlMs?: number;
}) {
  if (params.appHints.length === 0 && !params.herdrPaneId) return;

  const now = Date.now();
  const target: JumpTarget = {
    id: `${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    label: params.label.slice(0, 26),
    reason: params.reason,
    appHints: params.appHints,
    bundleId: params.bundleId,
    titleHint: params.titleHint ? params.titleHint.slice(0, 40) : undefined,
    herdrPaneId: params.herdrPaneId,
    createdAt: now,
    expiresAt: now + (params.ttlMs ?? 45000)
  };
  // Always remember the latest AI target for Cmd+. even if the user was watching it finish!
  lastJumpTarget = target;

  // Don't pop the floating alert pill if the user is already looking at that exact window/pane
  if (params.herdrPaneId) {
    if (params.alreadyFocusedPane && isFocusedOnAppHints(params.appHints, params.bundleId)) return;
  } else if (isFocusedOnAppHints(params.appHints, params.bundleId)) {
    return;
  }

  activeJumpTarget = target;
}

// Magpie gateway auto-discovery & telemetry state
let magpieStatus: MagpieStatusSnapshot = {
  installed: false,
  connected: false,
  version: "",
  gatewayUrl: "",
  latestAgent: "",
  latestModel: "",
  todayCostUsd: 0,
  todayInputTokens: 0,
  todayOutputTokens: 0,
  lowQuotas: []
};
let magpieUsageSeeded = false;
const seenMagpieReqKeys = new Set<string>();
const alertedMagpieQuotas = new Set<string>();
let lastMagpieBubbleAt = 0;
let lastDirectBridgeTurnAt = 0;

// Anti-sedentary tracking
let codingSeconds = 0;
let lastActivityAt = Date.now();
let wiggleActive = false;
let wiggleMessage = "";
let wiggleSnoozeUntil = 0;

// Music integration state
let musicEnabled = userSettings.musicEnabled;
let musicState: NowPlayingInfo | null = null;
let musicMockUntil = 0;
let lastAnnouncedTrack = "";
let lastMusicBubbleAt = 0;
let musicPausedSinceAt = Date.now();

// Focused-app scene awareness, AFK sleep/wake & deep-flow protection
type AppScene = "coding" | "review" | "research" | "chat" | "browser" | "media" | "design_write" | "game" | "other";
let focusedAppName = "";
let focusedBundleId = "";
let focusedWindowTitle = "";
let focusedAppScene: AppScene = "other";
let lastWorkWindow: WorkWindowOrigin | null = null;
let lastTerminalWindow: WorkWindowOrigin | null = null;
let lastSceneBubbleAt = 0;
let userIdleSec = 0;
let isUserAfk = false;
let isScreenLocked = false;
let lastUnlockGreetAt = 0;
let continuousTypingSec = 0;
let lastAutonomousSipAt = Date.now();
let lastDrunkTier: "sober" | "tipsy" | "drunk" | "lifewater" = drunkTier();
let lastTierTransitionAt = 0;
let lastDrunkAutonomyAt = Date.now();
let lastDrunkSpeechAt = 0;
let lifewaterEnteredAt = bac >= 90 ? Date.now() : 0;

function afkThresholdForTier(tier = drunkTier()): number {
  switch (tier) {
    case "lifewater": return 45;  // 99.5% life-water: passes out quickly when idle
    case "drunk":     return 85;  // drunk: easily nods off on the bar edge
    case "tipsy":     return 140; // tipsy: relaxes faster
    default:          return 180; // sober: normal 3 min AFK threshold
  }
}
// Durable SQLite store (WAL): timers, pomodoro workflows, todos, timeline checkpoints & outbox
const durable = new DurableStore(path.join(DATA_DIR, "durable.sqlite"));
const bootRecovery = durable.recoverOnBoot();
if (bootRecovery.interruptedRuns > 0 || bootRecovery.activeTimers > 0) {
  console.log(`[durable] recovered: interrupted=${bootRecovery.interruptedRuns}, activeTimers=${bootRecovery.activeTimers}, openTodos=${bootRecovery.openTodos}`);
}

// System health monitor (battery / network / headphones)
let sysHealth: SystemHealthSnapshot = { hasBattery: false, batteryPct: null, charging: false, onAC: true, online: true };
let lowBatteryAlerted = false;
let wasOffline = false;
let sysSeeded = false;
let lastHeadphoneAlertAt = 0;

// Daily Tavern Closing Receipt counters (auto-resets at midnight)
function todayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

let dailyStats = {
  date: todayKey(),
  activeSeconds: 0,
  drinks: 0,
  lifeWaterShots: 0,
  commits: 0,
  errors: 0,
  successes: 0,
  peakBac: 0,
  timersDone: 0,
  songs: {} as Record<string, { title: string; artist: string; count: number }>
};

function ensureTodayStats() {
  const k = todayKey();
  if (dailyStats.date !== k) {
    dailyStats = {
      date: k,
      activeSeconds: 0,
      drinks: 0,
      lifeWaterShots: 0,
      commits: 0,
      errors: 0,
      successes: 0,
      peakBac: 0,
      timersDone: 0,
      songs: {}
    };
  }
}

function buildDailyReceipt() {
  ensureTodayStats();
  const nb = getNotebook();
  const totalTokens = Math.max(totalTokensToday, magpieStatus.todayInputTokens + magpieStatus.todayOutputTokens);
  const activeMins = Math.max(Math.floor(dailyStats.activeSeconds / 60), Math.floor(codingSeconds / 60));

  // Top song today (fallback to notebook favorites)
  const todaySongs = Object.values(dailyStats.songs).sort((a, b) => b.count - a.count);
  const topSong = todaySongs[0] || (nb.habits.favoriteSongs[0] ? { title: nb.habits.favoriteSongs[0].title, artist: nb.habits.favoriteSongs[0].artist, count: nb.habits.favoriteSongs[0].plays } : null);

  // Top model from notebook or Magpie
  const modelEntries = Object.entries(nb.habits.favoriteModels || {}).sort((a, b) => b[1] - a[1]);
  const topModel = magpieStatus.latestModel || (modelEntries[0]?.[0] ?? "");

  // Top projects
  const topProjects = Object.entries(nb.habits.recentProjects || {})
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, 3)
    .map(([name]) => name);

  // Compute fun Tavern Rank & stamp
  const hour = new Date().getHours();
  let rank = "🍷 微醺常客";
  let stamp = "微醺";
  let remark = "今天节奏稳稳的，收工前记得喝杯温水早点休息～";
  if (dailyStats.lifeWaterShots > 0 || dailyStats.peakBac >= 90) {
    rank = "🧪 生命之水战神";
    stamp = "99.5%";
    remark = "今天直接拉满 99.5% 生命之水！强度拉爆，今晚一定要好好睡一觉～";
  } else if (hour >= 0 && hour <= 4) {
    rank = "🌙 深夜酒馆守夜人";
    stamp = "深夜";
    remark = "这么晚还在发光发热，梵醺儿给你留了最后一盏暖灯，快收工睡吧～";
  } else if (dailyStats.successes >= 5 && dailyStats.errors <= 2) {
    rank = "✨ 全绿优雅大师";
    stamp = "全绿";
    remark = "今天顺得离谱，全绿干杯！这份战绩值得珍藏进小酒本～";
  } else if (dailyStats.errors >= 5) {
    rank = "🔥 拆弹硬核老友";
    stamp = "硬核";
    remark = "今天啃了不少硬骨头，虽然爆了几次红但都顶住啦，敬你一杯！";
  } else if (totalTokens >= 200000 || magpieStatus.todayCostUsd >= 3) {
    rank = "🚀 Token 豪饮大佬";
    stamp = "豪饮";
    remark = "今天 Token 畅饮如流水，AI 们都被你使唤得团团转啦～";
  } else if (activeMins < 20) {
    rank = "🍵 佛系小酌派";
    stamp = "惬意";
    remark = "今天很松弛嘛～不紧不慢小酌几口，劳逸结合最舒服！";
  }

  return {
    date: dailyStats.date,
    generatedAt: new Date().toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" }),
    totalDaysTogether: nb.stats.totalDays,
    activeMinutes: activeMins,
    totalTokens,
    todayCostUsd: magpieStatus.todayCostUsd,
    topModel: topModel ? topModel.split("/").pop() : "—",
    topProjects,
    commits: dailyStats.commits,
    successes: dailyStats.successes,
    errors: dailyStats.errors,
    drinks: dailyStats.drinks,
    lifeWaterShots: dailyStats.lifeWaterShots,
    timersDone: dailyStats.timersDone,
    peakBac: Math.round(Math.max(dailyStats.peakBac, bac)),
    topSong,
    recentNotes: nb.notes.slice(-3).reverse(),
    rank,
    stamp,
    remark
  };
}

function buildTimerSnapshot(): TimerPillView {
  return durable.getPrimaryTimerView();
}

function dispatchDueEvent(ev: DueEvent) {
  ensureTodayStats();
  dailyStats.timersDone += 1;
  const missedTag = ev.missed ? "（刚才休眠错过了）" : "";
  const tTier = drunkTier();

  if (ev.kind === "pomodoro") {
    broadcast({ type: "timer_done", label: ev.label });
    if (ev.completedAllRounds) {
      playSequence([
        { mood: "drinking", gif: "fan_03.gif", durationMs: 1370, oneShot: true },
        { mood: "success", gif: "fan_50.gif", durationMs: 2400 }
      ]);
      durable.enqueueOutbox({
        priority: "urgent",
        tone: "success",
        text: `🍅 番茄钟「${ev.label}」全部 ${ev.round} 轮完成啦${missedTag}！快歇会儿干杯～`
      });
    } else if (ev.nextPhase === "short_break" || ev.nextPhase === "long_break") {
      const breakLabel = ev.nextPhase === "long_break" ? "长休" : "短休";
      playSequence([
        { mood: "drinking", gif: "fan_03.gif", durationMs: 1370, oneShot: true },
        { mood: "success", gif: "fan_48.gif", durationMs: 2400 }
      ]);
      durable.enqueueOutbox({
        priority: "urgent",
        tone: "success",
        text: `🍅 第 ${ev.round} 轮「${ev.label}」结束啦${missedTag}，进入${breakLabel}时间，起来喝口水吧～`
      });
    } else {
      playSequence([{ mood: "thinking", gif: "fan_34.gif", durationMs: 1800 }]);
      durable.enqueueOutbox({
        priority: "urgent",
        tone: "normal",
        text: `🍅 休息结束啦${missedTag}，开始第 ${ev.round} 轮「${ev.label}」专注！`
      });
    }
    return;
  }

  if (ev.kind === "follow_up") {
    void generateLivingLine(getLlmConfig(), {
      eventType: "醺儿自设的跟进闹钟到点",
      eventDetail: `${ev.label}${ev.note ? `（${ev.note}）` : ""}${missedTag}`,
      durableHeader: durable.buildContextHeader(),
      bac,
      mood: currentMood,
      focusedApp: focusedAppName,
      focusedScene: focusedAppScene,
      playingSong: musicState?.playing ? musicState.title : "",
      codingMinutes: Math.floor(codingSeconds / 60),
      todayCostUsd: magpieStatus.todayCostUsd,
      latestModel: magpieStatus.latestModel
    }).then((line) => {
      durable.enqueueOutbox({
        priority: "normal",
        tone: "normal",
        text: line || `⏰ 达令，之前约好跟进「${ev.label}」的时间到啦～`
      });
    });
    return;
  }

  broadcast({ type: "timer_done", label: ev.label });
  if (tTier === "drunk" || tTier === "lifewater") {
    playSequence([
      { mood: "idle_drunk", gif: "fan_40.gif", durationMs: 1100 },
      { mood: "drinking", gif: "fan_03.gif", durationMs: 1400, oneShot: true }
    ]);
    durable.enqueueOutbox({
      priority: "urgent",
      tone: "success",
      text: lineFor("timer_done_drunk", { label: ev.label }) || `⏰ 差点喝迷糊睡过头！「${ev.label}」时间到啦${missedTag}～`
    });
  } else {
    playSequence([
      { mood: "drinking", gif: "fan_03.gif", durationMs: 1370, oneShot: true },
      { mood: "success", gif: "fan_48.gif", durationMs: 2400 }
    ]);
    durable.enqueueOutbox({
      priority: "urgent",
      tone: "success",
      text: `⏰ 达令，「${ev.label}」时间到啦${missedTag}♪`
    });
  }
}

function tickDurableRuntime(now = Date.now()) {
  const due = durable.tick(now);
  for (const ev of due) {
    dispatchDueEvent(ev);
  }
  const quietMode = focusedAppScene === "media" || focusedAppScene === "game";
  const outbound = durable.flushOutbox({ quietMode, now });
  for (const item of outbound) {
    sendBubble(item.text, item.tone || "normal", item.priority === "urgent" ? 7000 : 5200);
  }
  const pill = durable.getPrimaryTimerView(now);
  if (due.length > 0 || (pill.active && !pill.paused)) {
    broadcastSnapshot();
  }
}

function makeToolPorts(): ToolPorts {
  return {
    durable,
    onTimersChanged: () => broadcastSnapshot(),
    memory: {
      save: (text) => {
        const note = addMemoryNote("user", text);
        queueLlmMemoryDelta(text);
        return { id: note.id, text: note.text };
      },
      search: (query) => {
        const q = query.trim().toLowerCase();
        const nb = getNotebook();
        if (!q) return nb.notes.slice(-6).reverse();
        const tokens = q.split(/\s+/).filter(Boolean);
        return nb.notes
          .filter((n) => {
            const hay = `${n.text} ${n.tag} ${n.date}`.toLowerCase();
            return tokens.every((tok) => hay.includes(tok));
          })
          .reverse()
          .slice(0, 8);
      },
      listRecent: (limit = 6) => getNotebook().notes.slice(-limit).reverse(),
      forget: (idOrQuery) => {
        const q = idOrQuery.trim().toLowerCase();
        if (!q) return { ok: false };
        const nb = getNotebook();
        const hit = nb.notes.find((n) => n.id.toLowerCase() === q)
          || nb.notes.slice().reverse().find((n) => n.text.toLowerCase().includes(q));
        if (!hit) return { ok: false };
        const ok = deleteMemoryNote(hit.id);
        if (ok) resetLlmSession();
        return { ok, removed: hit.text };
      }
    },
    inspect: {
      workers: () => [...agents.values()].map((a) => ({
        label: a.label,
        source: a.source,
        status: a.status,
        detail: a.detail
      })),
      today: () => ({
        codingMinutes: Math.floor(codingSeconds / 60),
        totalTokensToday,
        todayCostUsd: magpieStatus.todayCostUsd,
        bac,
        mood: currentMood,
        focusedApp: focusedAppName,
        songsPlayed: dailyStats.songsPlayed
      }),
      music: () => ({
        playing: Boolean(musicEnabled && musicState?.playing),
        title: musicState?.title || "",
        artist: musicState?.artist || "",
        app: musicState?.app || ""
      })
    },
    desktop: {
      controlMedia: async (action) => {
        const ok = await controlPlayer(action, musicState?.app);
        setTimeout(() => { void syncMusic(); }, 450);
        return ok;
      },
      focusWindow: async (appName) => {
        const requested = String(appName || "").trim();
        if (requested) {
          const target = { label: requested, appHints: inferAppHintsForAgent(requested, requested) };
          broadcast({ type: "focus_window", target });
          return { ok: true, summary: `正在切到 ${requested}` };
        }
        const jt = getActiveJumpTarget();
        if (!jt) return { ok: false, summary: "最近没有刚完工的后台窗口" };
        activeJumpTarget = null;
        if (jt.herdrPaneId) await focusHerdrPane(jt.herdrPaneId);
        broadcast({ type: "focus_window", target: jt });
        broadcastSnapshot();
        return { ok: true, summary: `已切回 ${jt.label}` };
      }
    },
    computer: computerRuntime,
    pet: {
      perform: (action) => {
        if (action === "drink") {
          handleEvent({ type: "drink", source: "chat_tool", silent: true });
          return { ok: true, summary: `倒了一杯招牌红酒，当前醉酒度 ${Math.round(bac)}%` };
        }
        if (action === "cola_mix" || action === "iced_tea" || action === "hell_martini") {
          const res = orderCocktail(action, { silent: true, source: "chat_tool" });
          return { ok: res.ok, summary: res.ok ? `调了一杯${res.cocktail.name}，当前醉酒度 ${Math.round(bac)}%` : "调酒失败" };
        }
        if (action === "life_water") {
          handleEvent({ type: "ethanol_shot", source: "chat_tool", silent: true });
          return { ok: true, summary: "灌了一瓶 99.5% 生命之水" };
        }
        if (action === "sober") {
          handleEvent({ type: "sober_up", source: "chat_tool", silent: true });
          return { ok: true, summary: "喝了冰水醒酒，醉酒度清零" };
        }
        if (action === "dance_tv") {
          recordSeenGif("fan_59.gif");
          broadcast({ type: "dance_tv", durationMs: 14000 });
          return { ok: true, summary: "打开小电视开始跳舞" };
        }
        if (action === "open_roulette") {
          broadcast({ type: "open_window", window: "roulette" });
          return { ok: true, summary: "已打开万魔殿轮盘拼酒小酒局" };
        }
        if (action === "open_gallery") {
          broadcast({ type: "open_window", window: "gallery" });
          return { ok: true, summary: "已打开 63 张醺儿表情图鉴与酒馆成就" };
        }
        if (action === "open_receipt") {
          broadcast({ type: "open_window", window: "receipt" });
          return { ok: true, summary: "已打开今日收工账单" };
        }
        return { ok: false, summary: "未知动作" };
      }
    }
  };
}

let lastHeadpatAt = 0;

function isInDeepFlow(): boolean {
  // User has been actively typing/clicking continuously without pausing -> stay calm & non-intrusive!
  return userIdleSec < 4 && continuousTypingSec >= 18;
}

function classifyAppScene(appName: string, bundleId: string, title: string): AppScene {
  const hay = `${appName} ${bundleId}`.toLowerCase();
  const titleLow = title.toLowerCase();

  // Check if a browser tab is actually playing video / PR review / docs research
  const isBrowser = /\b(chrome|safari|arc|firefox|edge|brave|vivaldi|orion|zen|dia|chromium)\b/.test(hay) ||
    /com\.google\.chrome|com\.apple\.safari|company\.thebrowser\.browser|org\.mozilla\.firefox/.test(hay);
  if (isBrowser) {
    if (/(bilibili|哔哩哔哩|youtube|netflix|twitch|iqiyi|youku|爱奇艺|腾讯视频|抖音|douyin|斗鱼|虎牙)/.test(titleLow)) {
      return "media";
    }
    if (/(pull request|pr #|merge request|github\.com\/.*\/pull|gitlab|code review|diff)/.test(titleLow)) {
      return "review";
    }
    if (/(mdn|stack overflow|stackoverflow|documentation|docs\.|developer\.apple|readthedocs|man7|wikipedia|arxiv)/.test(titleLow)) {
      return "research";
    }
  }

  // Coding / terminals / IDEs (also detect PR review tabs inside IDE!)
  if (/\b(kitty|wezterm|iterm|terminal|ghostty|warp|alacritty|hyper|cursor|vscode|visual studio code|antigravity|windsurf|xcode|zed|neovide|sublime|nova|trae|intellij|pycharm|webstorm|goland|clion|android studio|t3 code|t3code)\b/.test(hay) ||
      /net\.kovidgoyal\.kitty|com\.microsoft\.vscode|com\.todesktop\.230313mzl4w4u92|com\.apple\.dt\.xcode|com\.jetbrains\.|com\.t3tools\.t3code/.test(hay)) {
    if (/(pull request|code review|diff)/.test(titleLow)) return "review";
    return "coding";
  }

  // Chat / messaging / email
  if (/\b(wechat|微信|feishu|lark|飞书|slack|discord|telegram|messages|信息|qq|dingtalk|钉钉|whatsapp|mail|邮件|spark|mimestream|line)\b/.test(hay) ||
      /xinwechat|bytedance\.feishu|electron\.lark|tinyspeck\.slackmacgap|hnc\.discord|ru\.keepcoder\.telegram|com\.apple\.mobilesms/.test(hay)) {
    return "chat";
  }

  // Media / video / music players
  if (/\b(iina|vlc|quicktime|infuse|potplayer|bilibili|spotify|music|音乐|neteasemusic|网易云|qqmusic|qq音乐|apple tv|plex|mpv|douyin)\b/.test(hay) ||
      /com\.apple\.music|com\.spotify\.client|com\.netease\.163music|com\.tencent\.qqmusic|com\.colliderli\.iina|org\.videolan\.vlc/.test(hay)) {
    return "media";
  }

  // Design / notes / writing / docs
  if (/\b(figma|sketch|photoshop|illustrator|premiere|after effects|blender|affinity|obsidian|notion|typora|bear|craft|pages|keynote|word|linear|notes|备忘录|freeform|logseq|roam)\b/.test(hay) ||
      /com\.figma\.desktop|md\.obsidian|notion\.id|com\.adobe\./.test(hay)) {
    return "design_write";
  }

  // Games
  if (/\b(steam|epic|league of legends|genshin|honkai|minecraft|balatro|factorio|hollow knight|stardew|hades|valorant|dota|cs2|cyberpunk)\b/.test(hay) ||
      /com\.valvesoftware\.steam/.test(hay)) {
    return "game";
  }

  if (isBrowser) return "browser";
  return "other";
}

function pick<T>(arr: T[], fallback: T): T {
  if (!Array.isArray(arr) || arr.length === 0) return fallback;
  return arr[Math.floor(Math.random() * arr.length)];
}

function gifForState(stateKey: string): string {
  if (stateKey === "music_rock") {
    return pick<string>(userSettings.musicHypeGifs, "fan_28.gif");
  }
  if (stateKey === "music_groove" || stateKey === "music_chill" || stateKey === "music_emo") {
    return pick<string>(userSettings.musicIdleGifs, "fan_26.gif");
  }
  return pick<string>(config.states[stateKey] || config.states.idle_sober, "fan_33.gif");
}

const recentLines = new Map<string, string[]>();

function lineFor(key: string, vars: Record<string, string | number> = {}): string {
  const pool: string[] = Array.isArray(config.lines[key]) ? config.lines[key] : [];
  if (pool.length === 0) return "";
  const history = recentLines.get(key) || [];
  const candidates = pool.filter((s) => !history.includes(s));
  const chosen = pick<string>(candidates.length > 0 ? candidates : pool, pool[0]);
  history.push(chosen);
  while (history.length > Math.min(3, Math.max(1, pool.length - 1))) {
    history.shift();
  }
  recentLines.set(key, history);
  let tpl = chosen;
  for (const [k, v] of Object.entries(vars)) {
    tpl = tpl.replaceAll(`{${k}}`, String(v));
  }
  return tpl;
}

function greetForTimeOfDay(): string {
  const h = new Date().getHours();
  if (h >= 6 && h < 12) return lineFor("greet_morning") || lineFor("greet");
  if (h >= 12 && h < 18) return lineFor("greet_afternoon") || lineFor("greet");
  if (h >= 18 && h < 24) return lineFor("greet_evening") || lineFor("greet");
  return lineFor("greet_night") || lineFor("greet");
}

function broadcast(payload: unknown) {
  const msg = JSON.stringify(payload);
  for (const ws of clients) {
    try {
      ws.send(msg);
    } catch {
      clients.delete(ws);
    }
  }
}

function sendBubble(text: string, tone: "normal" | "error" | "success" | "ethanol" = "normal", durationMs = 5200) {
  if (!text || !userSettings.bubblesEnabled) return;
  recordSpokenLine(text);
  broadcast({ type: "bubble", text, tone, durationMs });
}

function getLlmConfig(): LlmConfig {
  return {
    enabled: Boolean(userSettings.llmEnabled),
    baseUrl: String(userSettings.llmBaseUrl || ""),
    apiKey: String(userSettings.llmApiKey || ""),
    model: String(userSettings.llmModel || "").trim(),
    magpieUrl: magpieStatus.connected ? (magpieStatus.gatewayUrl || "") : ""
  };
}

function getComputerUseLlmConfig(): LlmConfig {
  return {
    enabled: Boolean(userSettings.llmEnabled && userSettings.computerUseEnabled),
    baseUrl: String(userSettings.computerUseBaseUrl || userSettings.llmBaseUrl || ""),
    apiKey: String(userSettings.computerUseApiKey || userSettings.llmApiKey || ""),
    model: String(userSettings.computerUseModel || userSettings.llmModel || "").trim(),
    magpieUrl: magpieStatus.connected ? (magpieStatus.gatewayUrl || "") : ""
  };
}

// Living speech helper: animations fire immediately (0ms lag); LLM crafts a fresh, memory-aware,
// BAC-flavored line asynchronously, falling back cleanly to local curated lines if offline/unconfigured/busy!
function speakLiving(
  eventType: string,
  eventDetail: string,
  fallbackText: string,
  tone: "normal" | "error" | "success" | "ethanol" = "normal",
  durationMs = 5200,
  bypassRateLimit = false
) {
  if (!userSettings.bubblesEnabled) return;
  const llmCfg = getLlmConfig();
  if (!isLlmConfigured(llmCfg)) {
    if (fallbackText) sendBubble(fallbackText, tone, durationMs);
    return;
  }
  const playingSong = musicState?.playing && musicState.title
    ? (musicState.artist ? `${musicState.title} - ${musicState.artist}` : musicState.title)
    : "";

  void generateLivingLine(
    getLlmConfig(),
    {
      eventType,
      eventDetail,
      bac,
      mood: currentMood,
      focusedApp: focusedAppName,
      focusedScene: focusedAppScene,
      playingSong,
      codingMinutes: Math.floor(codingSeconds / 60),
      todayCostUsd: magpieStatus.todayCostUsd,
      latestModel: magpieStatus.latestModel
    },
    { bypassRateLimit }
  ).then((line) => {
    const finalLine = line || fallbackText;
    if (finalLine) {
      broadcast({ type: "bubble", text: finalLine, tone, durationMs });
      if (!line) recordSpokenLine(finalLine);
    }
  });
}

function markActivity() {
  lastActivityAt = Date.now();
}

function cancelSequence() {
  seqToken += 1;
  if (seqTimer) {
    clearTimeout(seqTimer);
    seqTimer = null;
  }
  currentIsOneShot = false;
}

// Play an ordered sequence of one-shot/hold animations, then seamlessly settle into the steady-state mood!
function playSequence(steps: AnimStep[]) {
  cancelSequence();
  if (steps.length === 0) {
    overrideMood = null;
    overrideUntil = 0;
    refreshMood(true);
    broadcastSnapshot();
    return;
  }
  const myToken = seqToken;
  const totalMs = steps.reduce((acc, s) => acc + Math.max(250, s.durationMs), 0);
  overrideUntil = Date.now() + totalMs + 100;

  const runStep = (idx: number) => {
    if (myToken !== seqToken) return;
    if (idx >= steps.length) {
      seqTimer = null;
      overrideMood = null;
      overrideUntil = 0;
      currentIsOneShot = false;
      refreshMood(true);
      broadcastSnapshot();
      return;
    }
    const step = steps[idx];
    overrideMood = step.mood;
    currentMood = step.mood;
    currentGif = step.gif;
    recordSeenGif(step.gif);
    currentIsOneShot = Boolean(step.oneShot);
    if (currentIsOneShot) {
      animSeq += 1;
    }
    broadcastSnapshot();
    seqTimer = setTimeout(() => runStep(idx + 1), Math.max(250, step.durationMs));
  };

  runStep(0);
}

function setMoodOverride(mood: string, durationMs: number, customGif?: string) {
  playSequence([{ mood, gif: customGif || gifForState(mood), durationMs, oneShot: false }]);
}

function addBac(delta: number, silentTier = false) {
  bac = Math.min(99.5, Math.max(0, bac + delta));
  ensureTodayStats();
  if (bac > dailyStats.peakBac) dailyStats.peakBac = bac;
  scheduleSaveBacState();
  checkEthanolThreshold();
  syncDrunkTierTransition(!silentTier);
}

function syncDrunkTierTransition(allowAnnounce: boolean) {
  const next = drunkTier();
  const now = Date.now();
  if (next === "lifewater") {
    if (lifewaterEnteredAt === 0) lifewaterEnteredAt = now;
  } else {
    lifewaterEnteredAt = 0;
  }

  if (next === lastDrunkTier) return;
  const prev = lastDrunkTier;
  lastDrunkTier = next;

  if (!allowAnnounce || isScreenLocked || isUserAfk || wiggleActive || seqTimer || isInDeepFlow()) return;
  if (now - lastTierTransitionAt < 90_000) return;

  if (prev === "sober" && next === "tipsy") {
    lastTierTransitionAt = now;
    playSequence([{ mood: "idle_tipsy", gif: "fan_35.gif", durationMs: 2200 }]);
    speakLiving("酒劲刚上来进入微醺状态", `BAC 刚升到 ${Math.round(bac)}%，脸颊开始发热有点微醺`, lineFor("tier_to_tipsy"), "normal", 4600);
  } else if ((prev === "tipsy" || prev === "sober") && next === "drunk") {
    lastTierTransitionAt = now;
    playSequence([
      { mood: "dizzy", gif: "fan_12.gif", durationMs: 2200, oneShot: true },
      { mood: "idle_drunk", gif: "fan_46.gif", durationMs: 2000 }
    ]);
    speakLiving("酒劲上头进入醉酒状态", `BAC 刚升到 ${Math.round(bac)}%，开始醉眼朦胧有点大舌头`, lineFor("tier_to_drunk"), "normal", 5000);
  } else if ((prev === "drunk" || prev === "lifewater") && next === "sober") {
    lastTierTransitionAt = now;
    playSequence([{ mood: "idle_sober", gif: "fan_34.gif", durationMs: 2000 }]);
    speakLiving("酒劲自然散去重新清醒过来", "慢慢醒酒了，松了口气恢复精神", lineFor("tier_sobered"), "success", 4400);
  }
}

function maybeRunDrunkAutonomy(idleSec: number, hasActiveAgent: boolean): boolean {
  const now = Date.now();
  if (isScreenLocked || isUserAfk || hasActiveAgent || wiggleActive || seqTimer || isInDeepFlow()) {
    return false;
  }
  const tier = drunkTier();

  // Lifewater survival instinct: after ~3.5 min stuck at >=90%, autonomously pours herself ice water!
  if (tier === "lifewater") {
    if (lifewaterEnteredAt > 0 && now - lifewaterEnteredAt >= 210_000) {
      lastDrunkAutonomyAt = now;
      lastDrunkSpeechAt = now;
      bac = Math.max(70, bac - 18);
      lifewaterEnteredAt = 0;
      lastDrunkTier = drunkTier();
      ethanolToastUntil = 0;
      scheduleSaveBacState();
      playSequence([
        { mood: "drinking", gif: "fan_07.gif", durationMs: 1250, oneShot: true },
        { mood: "idle_drunk", gif: "fan_34.gif", durationMs: 2200 }
      ]);
      speakLiving("喝太猛自己偷喝冰水缓一缓", `99.5%生命之水顶太久了，自己倒了杯冰水降到 ${Math.round(bac)}%`, lineFor("auto_self_sober"), "normal", 5200);
      return true;
    }
    if (idleSec >= 6 && now - lastDrunkAutonomyAt >= 85_000) {
      lastDrunkAutonomyAt = now;
      playSequence([{ mood: "ethanol", gif: Math.random() < 0.5 ? "fan_16.gif" : "fan_46.gif", durationMs: 2000 }]);
      if (now - lastDrunkSpeechAt >= 200_000) {
        lastDrunkSpeechAt = now;
        speakLiving("99.5%生命之水醉醺醺自言自语", "天旋地转打酒嗝，晕乎乎胡言乱语或念叨想喝水", lineFor("auto_drunk_truth"), "ethanol", 4800);
      }
      return true;
    }
    return false;
  }

  // Drunk (70-89%): periodic micro-nap startle-awake OR drunk truth/hiccup
  if (tier === "drunk") {
    if (idleSec >= 8 && now - lastDrunkAutonomyAt >= 120_000) {
      lastDrunkAutonomyAt = now;
      if (Math.random() < 0.52) {
        playSequence([
          { mood: "sleepy", gif: "fan_25.gif", durationMs: 2100 },
          { mood: "idle_drunk", gif: "fan_40.gif", durationMs: 1700 }
        ]);
        if (now - lastDrunkSpeechAt >= 210_000) {
          lastDrunkSpeechAt = now;
          sendBubble(lineFor("auto_drunk_nod"), "normal", 4400);
        }
      } else {
        playSequence([{ mood: "idle_drunk", gif: "fan_46.gif", durationMs: 2000 }]);
        if (now - lastDrunkSpeechAt >= 210_000) {
          lastDrunkSpeechAt = now;
          speakLiving("喝醉了酒后吐真言", `当前醉酒度 ${Math.round(bac)}%，忍不住对朋友说一句软软的酒话或真心话`, lineFor("auto_drunk_truth"), "normal", 5000);
        }
      }
      return true;
    }
    return false;
  }

  // Tipsy (35-69%): cozy raised glass or warm candid remark
  if (tier === "tipsy") {
    if (idleSec >= 10 && idleSec <= 115 && now - lastDrunkAutonomyAt >= 240_000) {
      lastDrunkAutonomyAt = now;
      playSequence([{ mood: "drinking", gif: "fan_03.gif", durationMs: 1370, oneShot: true }]);
      if (now - lastDrunkSpeechAt >= 300_000) {
        lastDrunkSpeechAt = now;
        speakLiving("微醺放松主动搭话", `微醺 ${Math.round(bac)}%，顺着当前窗口或音乐轻松地搭一句暖心闲聊`, lineFor("auto_tipsy"), "normal", 4800);
      }
      return true;
    }
    return false;
  }

  return false;
}

function checkEthanolThreshold() {
  const thresh = config.bac?.ethanolThreshold ?? 85;
  const pct = latestContextPct ?? Math.round(bac);
  if ((bac >= thresh || (latestContextPct !== null && latestContextPct >= thresh)) && !ethanolAlerted) {
    ethanolAlerted = true;
    ethanolToastUntil = Date.now() + 6500;
    sendBubble(lineFor("ethanol_warning", { pct: Math.round(pct) }), "ethanol", 6500);
  } else if (bac < thresh - 15 && (latestContextPct === null || latestContextPct < thresh - 15)) {
    ethanolAlerted = false;
  }
}

function cloneGifForStatus(status: AgentRecord["status"]): string {
  switch (status) {
    case "working": return gifForState("clone_working");
    case "blocked": return gifForState("clone_blocked");
    case "done":    return gifForState("clone_done");
    case "error":   return gifForState("clone_error");
    default:        return gifForState("clone_idle");
  }
}

function shortLabel(raw?: string, fallback = "agent"): string {
  if (!raw) return fallback;
  const base = raw.includes("/") ? path.basename(raw) : raw;
  return base.slice(0, 16);
}

const LONG_THINK_USER_IDLE_SEC = 45;

function computePrimaryMood(): string {
  const now = Date.now();
  if (overrideMood && now < overrideUntil) {
    return overrideMood;
  }
  overrideMood = null;

  const live = [...agents.values()];
  // Priority 1: blocked / waiting approval
  const blocked = live.find((a) => a.status === "blocked");
  if (blocked) return "waiting_approval";

  // Priority 2: working (calm desk-chin-rest fan_25 -> fan_27; only crawl on long_thinking when BOTH thinking long AND user has been idle >= 45s!)
  const working = live.find((a) => a.status === "working");
  if (working) {
    const elapsedSec = working.startedWorkingAt ? (now - working.startedWorkingAt) / 1000 : 0;
    const longThinkSec = userSettings.longThinkingSeconds ?? 45;
    if (elapsedSec >= longThinkSec && userIdleSec >= LONG_THINK_USER_IDLE_SEC) {
      return "long_thinking";
    }
    if (working.detail && /tool:|bash|edit|write|run/i.test(working.detail)) {
      return "tool_calling";
    }
    if (elapsedSec >= 8) {
      return "thinking_deep";
    }
    return "thinking";
  }

  // Priority 3: error streak dizzy
  if (errorStreak >= 3) return "dizzy";

  // Priority 3.2: User stepped away (AFK > 3 min) -> peacefully doze off!
  if (isUserAfk) {
    return "afk_sleep";
  }

  // Priority 3.5: Music vibe when coding is idle & music is playing!
  if (musicEnabled && musicState?.playing) {
    return `music_${musicState.vibe}`;
  }

  // Priority 4: late night sleepy or high-BAC drunk
  const hour = new Date().getHours();
  if (hour >= 0 && hour <= 4 && bac < 75) {
    return "sleepy";
  }
  if (bac >= (config.bac?.drunkThreshold ?? 70) || (latestContextPct ?? 0) >= (config.bac?.ethanolThreshold ?? 85)) {
    return "idle_drunk";
  }

  // Priority 5: Focused application scene (when user is not drunk / not in active AI turn / not listening to music)
  if (userSettings.appSceneSync && focusedAppScene !== "other") {
    if (focusedAppScene === "coding" && bac >= (config.bac?.tipsyThreshold ?? 35)) {
      return "idle_tipsy";
    }
    return `scene_${focusedAppScene}`;
  }

  if (bac >= (config.bac?.tipsyThreshold ?? 35)) {
    return "idle_tipsy";
  }
  return "idle_sober";
}

function refreshMood(forceNewGif = false) {
  const next = computePrimaryMood();
  if (next !== currentMood || forceNewGif) {
    const prev = currentMood;
    currentMood = next;
    currentGif = gifForState(next);
    if (next === "long_thinking" && prev !== "long_thinking") {
      sendBubble(lineFor("long_thinking"), "normal", 4800);
    }
  }
}

function buildSnapshot(): PetSnapshot {
  const live = [...agents.values()].sort((a, b) => {
    // Active / blocked first, then most recently updated
    const rank = (s: string) => (s === "blocked" ? 0 : s === "error" ? 1 : s === "working" ? 2 : s === "done" ? 3 : 4);
    return rank(a.status) - rank(b.status) || b.lastUpdatedAt - a.lastUpdatedAt;
  });

  // Keep only ONE global Fan Xun'er on screen (multi-agent telemetry still drives her primary mood/BAC/bubbles)
  const showClones: AgentRecord[] = [];

  recordSeenGif(currentGif);
  const memeCard = getActiveMemeCard();
  return {
    mood: currentMood,
    gif: currentGif,
    animSeq,
    isOneShot: currentIsOneShot,
    bac: Math.round(bac * 10) / 10,
    drunkTier: drunkTier(),
    contextPct: latestContextPct,
    codingMinutes: Math.floor(codingSeconds / 60),
    ethanolWarning: Date.now() < ethanolToastUntil,
    memeCard,
    wiggleActive,
    wiggleMessage,
    clones: showClones.map((a) => ({
      id: a.id,
      label: a.label,
      status: a.status,
      detail: a.detail,
      gif: a.gif
    })),
    herdrConnected,
    totalTokensToday,
    music: {
      enabled: musicEnabled,
      playing: Boolean(musicEnabled && musicState?.playing),
      app: musicState?.app || "",
      title: musicState?.title || "",
      artist: musicState?.artist || "",
      genre: musicState?.genre || "",
      vibe: musicState?.vibe || "groove",
      bpm: musicState?.bpm || 114
    },
    focusedApp: {
      name: focusedAppName,
      scene: focusedAppScene
    },
    magpie: magpieStatus,
    timer: buildTimerSnapshot(),
    system: sysHealth,
    jumpTarget: getActiveJumpTarget(),
    update: (() => {
      const u = appUpdater.getState();
      return {
        currentVersion: u.currentVersion,
        latestVersion: u.latestVersion,
        hasUpdate: u.hasUpdate,
        status: u.status
      };
    })(),
    computerUse: computerRuntime.getUiState(),
    llmReady: isLlmConfigured(getLlmConfig()),
    settings: userSettings
  };
}

function broadcastSnapshot() {
  broadcast({ type: "snapshot", state: buildSnapshot() });
}

function upsertAgent(id: string, patch: Partial<AgentRecord> & { label?: string; source?: string }) {
  const now = Date.now();
  const prev = agents.get(id);
  const nextStatus = patch.status ?? prev?.status ?? "idle";
  const statusChanged = !prev || prev.status !== nextStatus;
  const rec: AgentRecord = {
    id,
    label: patch.label || prev?.label || id,
    source: patch.source || prev?.source || "unknown",
    status: nextStatus,
    detail: patch.detail !== undefined ? patch.detail : prev?.detail,
    startedWorkingAt:
      nextStatus === "working"
        ? (prev?.status === "working" ? prev.startedWorkingAt || now : now)
        : undefined,
    lastUpdatedAt: now,
    contextPct: patch.contextPct ?? prev?.contextPct,
    focused: patch.focused ?? prev?.focused,
    fromHerdr: patch.fromHerdr ?? prev?.fromHerdr,
    fromMagpie: patch.fromMagpie ?? prev?.fromMagpie,
    jump: patch.jump ?? prev?.jump,
    gif: statusChanged ? cloneGifForStatus(nextStatus) : (prev?.gif || cloneGifForStatus(nextStatus))
  };
  agents.set(id, rec);
  if ((nextStatus === "working" || nextStatus === "blocked") && rec.jump) {
    recordRunningJumpTarget(id, rec.jump, nextStatus);
  }
  return { prev, rec, statusChanged };
}

function triggerWiggleBreak(customMsg?: string) {
  wiggleActive = true;
  const mins = Math.max(1, Math.floor(codingSeconds / 60));
  const tier = drunkTier();
  const fallbackKey = (tier === "drunk" || tier === "lifewater") ? "sedentary_drunk" : "sedentary";
  wiggleMessage = customMsg || lineFor(fallbackKey, { mins }) || lineFor("sedentary", { mins });
  currentMood = "wiggle_break";
  currentGif = gifForState("wiggle_break");
  broadcastSnapshot();
}

function handleEvent(ev: Record<string, any>) {
  const type = String(ev.type || "");
  const source = String(ev.source || "external");
  const agentId = String(ev.paneId || ev.sessionId || ev.agentId || source);
  const label = ev.label || `${source}${ev.project ? "·" + shortLabel(ev.project) : ""}`;
  markActivity();

  switch (type) {
    case "session_start": {
      upsertAgent(agentId, { label, source, status: "idle", detail: "在线" });
      refreshMood();
      broadcastSnapshot();
      break;
    }

    case "session_end": {
      agents.delete(agentId);
      refreshMood();
      broadcastSnapshot();
      break;
    }

    case "agent_start":
    case "thinking": {
      const wasIdle = ![...agents.values()].some((a) => a.status === "working");
      const prevRec = agents.get(agentId);
      const hookOrigin = ev.app
        ? {
            appName: String(ev.app),
            bundleId: ev.bundleId ? String(ev.bundleId) : undefined,
            titleHint: ev.cwd ? shortLabel(String(ev.cwd)) : (ev.title ? String(ev.title) : undefined),
            capturedAt: Date.now()
          }
        : captureSessionOrigin(currentFocusedWindowSnapshot(), lastWorkWindow, Date.now(), 35_000, source || label, lastTerminalWindow);
      const jump = prevRec?.jump ?? {
        ...resolveJumpTargetForAgent(source || label, hookOrigin),
        herdrPaneId: ev.paneId ? String(ev.paneId) : undefined
      };
      upsertAgent(agentId, { label, source, status: "working", detail: ev.detail || "思考中", jump });
      if (wasIdle && !seqTimer) {
        // Wake up lift-head one-shot (fan_02) -> settles smoothly into desk chin-rest thinking (fan_25)!
        playSequence([{ mood: "thinking", gif: "fan_02.gif", durationMs: 1430, oneShot: true }]);
      } else {
        refreshMood();
        broadcastSnapshot();
      }
      if (Math.random() < 0.35) {
        sendBubble(lineFor("thinking"), "normal", 3600);
      }
      break;
    }

    case "tool_start": {
      const toolName = String(ev.toolName || "tool");
      const prevRec = agents.get(agentId);
      const hookOrigin = ev.app
        ? {
            appName: String(ev.app),
            bundleId: ev.bundleId ? String(ev.bundleId) : undefined,
            titleHint: ev.cwd ? shortLabel(String(ev.cwd)) : (ev.title ? String(ev.title) : undefined),
            capturedAt: Date.now()
          }
        : captureSessionOrigin(currentFocusedWindowSnapshot(), lastWorkWindow, Date.now(), 35_000, source || label, lastTerminalWindow);
      const jump = prevRec?.jump ?? {
        ...resolveJumpTargetForAgent(source || label, hookOrigin),
        herdrPaneId: ev.paneId ? String(ev.paneId) : undefined
      };
      if (toolName === "ask") {
        upsertAgent(agentId, { label, source, status: "blocked", detail: ev.detail || "等待回答", jump });
        refreshMood(true);
        sendBubble(lineFor("waiting_approval"), "normal", 6500);
      } else {
        upsertAgent(agentId, { label, source, status: "working", detail: `tool:${toolName}`, jump });
        refreshMood();
        if (currentMood !== "tool_calling") {
          currentMood = "tool_calling";
          currentGif = gifForState("tool_calling");
        }
      }
      broadcastSnapshot();
      break;
    }

    case "tool_end": {
      const toolName = String(ev.toolName || "tool");
      const isError = Boolean(ev.isError);
      if (toolName === "ask") {
        upsertAgent(agentId, { label, source, status: "working", detail: "继续施工" });
      }
      if (isError) {
        errorStreak += 1;
        addBac(3);
        upsertAgent(agentId, { label, source, status: "error", detail: `${toolName} 报错` });
        if (errorStreak >= 3) {
          playSequence([
            { mood: "dizzy", gif: "fan_21.gif", durationMs: 1540, oneShot: true },
            { mood: "dizzy", gif: "fan_46.gif", durationMs: 3600 }
          ]);
          sendBubble(lineFor("error_streak"), "error", 5800);
        } else {
          playSequence([
            { mood: "error", gif: "fan_47.gif", durationMs: 1800 },
            { mood: "error", gif: "fan_52.gif", durationMs: 1800 }
          ]);
          sendBubble(ev.message ? `报错啦：${String(ev.message).slice(0, 48)}` : lineFor("error"), "error", 4800);
        }
      } else if (ev.testPassed) {
        errorStreak = 0;
        playSequence([
          { mood: "success", gif: "fan_29.gif", durationMs: 960, oneShot: true },
          { mood: "success", gif: "fan_50.gif", durationMs: 2800 }
        ]);
        sendBubble(lineFor("success"), "success", 4800);
      } else {
        refreshMood();
        broadcastSnapshot();
      }
      break;
    }

    case "approval_requested": {
      const prevRec = agents.get(agentId);
      const { rec } = upsertAgent(agentId, { label, source, status: "blocked", detail: ev.detail || "等你点 Approve" });
      const jump = prevRec?.jump ?? rec.jump;
      armJumpTarget({
        label: `${label} 等审批`,
        reason: "blocked",
        appHints: jump?.appHints?.length ? jump.appHints : inferAppHintsForAgent(source || label, ev.app),
        bundleId: ev.bundleId ? String(ev.bundleId) : jump?.bundleId,
        titleHint: ev.cwd ? shortLabel(String(ev.cwd)) : (ev.title ? String(ev.title) : jump?.titleHint),
        herdrPaneId: ev.paneId ? String(ev.paneId) : jump?.herdrPaneId,
        ttlMs: 60000
      });
      playSequence([{ mood: "waiting_approval", gif: "fan_17.gif", durationMs: 660, oneShot: true }]);
      sendBubble(ev.detail ? `审批请求：${String(ev.detail).slice(0, 44)}` : lineFor("waiting_approval"), "normal", 7000);
      break;
    }

    case "approval_resolved": {
      upsertAgent(agentId, { label, source, status: "working", detail: "已批准" });
      refreshMood();
      broadcastSnapshot();
      break;
    }

    case "turn_end":
    case "agent_end": {
      lastDirectBridgeTurnAt = Date.now();
      const tokens = Number(ev.tokens || 0);
      if (tokens > 0) {
        totalTokensToday += tokens;
        const perPct = config.bac?.tokensPerPercent ?? 45000;
        // Gentle cap per AI turn and soft ceiling (65%) so background AI usage never spikes her straight to 99.5%!
        if (bac < 65) {
          addBac(Math.min(2.5, Math.max(0, 65 - bac), tokens / perPct));
        }
      }
      if (typeof ev.contextPct === "number" && Number.isFinite(ev.contextPct)) {
        latestContextPct = Math.min(100, Math.max(0, ev.contextPct));
        // Only jump to life-water zone when Context is genuinely overloaded (>= 85%)
        if (latestContextPct >= 85 && latestContextPct * 0.9 > bac) {
          bac = Math.min(95, latestContextPct * 0.9);
        }
        checkEthanolThreshold();
      }

      if (ev.isError) {
        errorStreak += 1;
        const { rec } = upsertAgent(agentId, { label, source, status: "error", detail: ev.errorMessage || "执行出错", contextPct: latestContextPct ?? undefined });
        const jump = rec.jump;
        armJumpTarget({
          label: `${label} 报错`,
          reason: "error",
          appHints: jump?.appHints?.length ? jump.appHints : inferAppHintsForAgent(source || label, ev.app),
          bundleId: ev.bundleId ? String(ev.bundleId) : jump?.bundleId,
          titleHint: ev.cwd ? shortLabel(String(ev.cwd)) : (ev.title ? String(ev.title) : jump?.titleHint),
          herdrPaneId: ev.paneId ? String(ev.paneId) : jump?.herdrPaneId
        });
        if (errorStreak >= 3) {
          playSequence([
            { mood: "dizzy", gif: "fan_21.gif", durationMs: 1540, oneShot: true },
            { mood: "dizzy", gif: "fan_46.gif", durationMs: 3800 }
          ]);
          sendBubble(lineFor("error_streak"), "error", 5800);
        } else {
          playSequence([
            { mood: "error", gif: "fan_47.gif", durationMs: 1900 },
            { mood: "error", gif: "fan_20.gif", durationMs: 1370, oneShot: true },
            { mood: "error", gif: "fan_46.gif", durationMs: 1600 }
          ]);
          sendBubble(lineFor("error"), "error", 5000);
        }
      } else {
        errorStreak = 0;
        const { rec } = upsertAgent(agentId, { label, source, status: "done", detail: "刚完工", contextPct: latestContextPct ?? undefined });
        if (type === "agent_end") {
          const jump = rec.jump;
          armJumpTarget({
            label: `${label} 完工`,
            reason: "done",
            appHints: jump?.appHints?.length ? jump.appHints : inferAppHintsForAgent(source || label, ev.app),
            bundleId: ev.bundleId ? String(ev.bundleId) : jump?.bundleId,
            titleHint: ev.cwd ? shortLabel(String(ev.cwd)) : (ev.title ? String(ev.title) : jump?.titleHint),
            herdrPaneId: ev.paneId ? String(ev.paneId) : jump?.herdrPaneId
          });
          playSequence([
            { mood: "success", gif: "fan_29.gif", durationMs: 960, oneShot: true },
            { mood: "success", gif: "fan_50.gif", durationMs: 2800 }
          ]);
          sendBubble(ev.summary || lineFor("success"), "success", 4800);
        } else {
          refreshMood();
          broadcastSnapshot();
        }
      }
      break;
    }

    case "git_commit": {
      ensureTodayStats();
      dailyStats.commits += 1;
      const msg = String(ev.message || "").trim();
      const ins = Number(ev.insertions || 0);
      const del = Number(ev.deletions || 0);
      const diffStat = String(ev.diffStat || "").trim().slice(0, 220);
      const project = ev.project ? shortLabel(String(ev.project)) : "";
      const isSloppy = msg.length <= 4 || /^(wip|fix|test|tmp|update|asdf|111|aaa|misc|save|commit)\b/i.test(msg);
      recordCommit(msg, ins, del, isSloppy, project);

      const tier = drunkTier();
      const detail = `项目:${project || "当前仓库"}, commit:"${msg}", +${ins}/-${del}行${diffStat ? `, 改动:${diffStat}` : ""}`;
      if (isSloppy) {
        addBac(4, true);
        playSequence([
          { mood: "deadpan", gif: bac >= 55 ? "fan_16.gif" : "fan_14.gif", durationMs: 620, oneShot: true },
          { mood: "deadpan", gif: "fan_44.gif", durationMs: 3600 }
        ]);
        speakLiving("敷衍提交吐槽", detail, lineFor("sloppy_commit", { msg: msg || "(空)" }), "normal", 5800);
      } else if (del > ins + 20) {
        addBac(6, true);
        playSequence(
          tier === "drunk" || tier === "lifewater"
            ? [
                { mood: "drinking", gif: "fan_03.gif", durationMs: 1370, oneShot: true },
                { mood: "ethanol", gif: "fan_01.gif", durationMs: 2200 }
              ]
            : [
                { mood: "success", gif: "fan_06.gif", durationMs: 3430, oneShot: true },
                { mood: "success", gif: "fan_50.gif", durationMs: 2200 }
              ]
        );
        speakLiving("漂亮重构净删代码庆祝", detail, lineFor("clean_refactor", { net: del - ins }), "success", 5800);
      } else {
        addBac(3, true);
        playSequence(
          tier === "drunk" || tier === "lifewater"
            ? [
                { mood: "drinking", gif: "fan_03.gif", durationMs: 1370, oneShot: true },
                { mood: "idle_drunk", gif: "fan_15.gif", durationMs: 1800 }
              ]
            : [
                { mood: "drinking", gif: "fan_04.gif", durationMs: 2000, oneShot: true },
                { mood: "success", gif: "fan_38.gif", durationMs: 1800 }
              ]
        );
        const fallback = tier === "drunk" || tier === "lifewater"
          ? `嗝～提交「${msg.slice(0, 22)}」成功！这把必须满上！🍷`
          : `提交成功「${msg.slice(0, 26)}」，喝一小口庆祝～`;
        speakLiving("新提交完成庆祝", detail, fallback, "success", 4800);
      }
      break;
    }

    case "shell_cmd": {
      const cmd = String(ev.cmd || "");
      const code = Number(ev.exitCode ?? 0);
      const dur = Number(ev.durationSec ?? 0);

      if (/git\s+push.*(--force|\s-f\b)/i.test(cmd) || /rm\s+-rf\s+/i.test(cmd)) {
        addBac(18);
        playSequence([
          { mood: "fatal", gif: "fan_43.gif", durationMs: 1200 },
          { mood: "fatal", gif: "fan_24.gif", durationMs: 3800 }
        ]);
        sendBubble(lineFor("force_push"), "ethanol", 6000);
        break;
      }

      const isTestOrBuild = /\b(test|vitest|jest|pytest|cargo\s+test|bun\s+test|npm\s+run\s+build|tsc|cargo\s+build|swiftc)\b/i.test(cmd);
      if (code !== 0) {
        errorStreak += 1;
        addBac(3);
        if (isTestOrBuild || dur >= 3) {
          armJumpTarget({
            label: `终端报错 (${cmd.slice(0, 14)})`,
            reason: "error",
            appHints: inferAppHintsForAgent("shell", ev.app),
            titleHint: ev.cwd ? shortLabel(String(ev.cwd)) : undefined,
            herdrPaneId: ev.paneId ? String(ev.paneId) : undefined
          });
        }
        if (errorStreak >= 3) {
          playSequence([
            { mood: "dizzy", gif: "fan_21.gif", durationMs: 1540, oneShot: true },
            { mood: "dizzy", gif: "fan_46.gif", durationMs: 3200 }
          ]);
          sendBubble(lineFor("error_streak"), "error", 5200);
        } else if (isTestOrBuild || dur >= 3) {
          playSequence([
            { mood: "error", gif: "fan_47.gif", durationMs: 1800 },
            { mood: "error", gif: "fan_52.gif", durationMs: 1800 }
          ]);
          sendBubble(`命令翻车了 (exit ${code})：${cmd.slice(0, 32)}`, "error", 4800);
        }
      } else if (isTestOrBuild || dur >= 10) {
        errorStreak = 0;
        armJumpTarget({
          label: `命令跑完 (${cmd.slice(0, 14)})`,
          reason: "done",
          appHints: inferAppHintsForAgent("shell", ev.app),
          titleHint: ev.cwd ? shortLabel(String(ev.cwd)) : undefined,
          herdrPaneId: ev.paneId ? String(ev.paneId) : undefined
        });
        playSequence([
          { mood: "success", gif: "fan_29.gif", durationMs: 960, oneShot: true },
          { mood: "success", gif: "fan_50.gif", durationMs: 2600 }
        ]);
        sendBubble(isTestOrBuild ? lineFor("success") : `耗时 ${Math.round(dur)}s 的命令跑完啦！🍷`, "success", 4600);
      }
      break;
    }

    case "drink": {
      if (ev.cocktailId && typeof ev.cocktailId === "string" && ev.cocktailId !== "house_wine") {
        orderCocktail(ev.cocktailId, { silent: Boolean(ev.silent), source });
        break;
      }
      ensureTodayStats();
      dailyStats.drinks += 1;
      const prevTier = drunkTier();
      addBac(8, true);
      recordDrink(false);
      recordCocktailOrder("house_wine");
      if (prevTier === "lifewater" || prevTier === "drunk") {
        playSequence([
          { mood: "dizzy", gif: "fan_12.gif", durationMs: 2600, oneShot: true },
          { mood: "idle_drunk", gif: "fan_37.gif", durationMs: 1800 }
        ]);
        if (!ev.silent) {
          speakLiving(
            "已经很醉了还被喂了一杯酒",
            `当前醉酒度 ${Math.round(bac)}%，醉眼朦胧地念叨喝太高啦`,
            lineFor("drink_drunk") || "唔…已经喝得够高啦…再喝就真趴桌了…🍷",
            "normal",
            4800
          );
        }
      } else if (prevTier === "tipsy") {
        playSequence([
          { mood: "drinking", gif: "fan_10.gif", durationMs: 2620, oneShot: true }
        ]);
        if (!ev.silent) {
          speakLiving("微醺状态下又喝了一杯酒", `当前醉酒度 ${Math.round(bac)}%，微醺开心有点上头`, lineFor("drink_tipsy") || lineFor("drink"), "normal", 4800);
        }
      } else {
        playSequence([
          { mood: "drinking", gif: "fan_03.gif", durationMs: 1370, oneShot: true },
          { mood: "drinking", gif: "fan_08.gif", durationMs: 3290, oneShot: true }
        ]);
        if (!ev.silent) {
          speakLiving("清醒时喝了一杯酒", `刚喝完一杯，当前醉酒度 ${Math.round(bac)}%`, lineFor("drink"), "normal", 4800);
        }
      }
      checkAndAnnounceAchievements(2800);
      break;
    }

    case "cocktail": {
      const cid = String(ev.cocktailId || ev.id || "house_wine");
      orderCocktail(cid, { silent: Boolean(ev.silent), source });
      break;
    }

    case "ethanol_shot": {
      ensureTodayStats();
      dailyStats.lifeWaterShots += 1;
      addBac(38, true);
      ethanolToastUntil = Date.now() + 6500;
      showMemeCard("fan_62.jpg", "🧪 99.5% 无水乙醇生命之水 · +38% 暴击！", 6500);
      if (bac >= 90) {
        ethanolAlerted = true;
        lifewaterEnteredAt = Date.now();
      }
      recordDrink(true);
      recordCocktailOrder("life_water");
      if (Math.random() < 0.5) {
        const hypeGif = Math.random() < 0.5 ? "fan_09.gif" : "fan_11.gif";
        const hypeDur = hypeGif === "fan_09.gif" ? 3580 : 2930;
        playSequence([
          { mood: "ethanol", gif: hypeGif, durationMs: hypeDur, oneShot: true },
          { mood: "ethanol", gif: "fan_01.gif", durationMs: 2600 }
        ]);
      } else {
        playSequence([
          { mood: "ethanol", gif: "fan_13.gif", durationMs: 4330, oneShot: true },
          { mood: "ethanol", gif: "fan_01.gif", durationMs: 1800 }
        ]);
      }
      if (!ev.silent) {
        speakLiving("被灌了一整瓶99.5%生命之水", "瞬间上头起飞，说一句醉醺醺又好笑的话", lineFor("ethanol_shot"), "ethanol", 6500);
      }
      checkAndAnnounceAchievements(2800);
      break;
    }

    case "ethanol_dismiss": {
      ethanolToastUntil = 0;
      activeMemeCard = null;
      broadcastSnapshot();
      break;
    }

    case "sober_up": {
      bac = 0;
      errorStreak = 0;
      ethanolAlerted = false;
      ethanolToastUntil = 0;
      activeMemeCard = null;
      lifewaterEnteredAt = 0;
      lastDrunkTier = "sober";
      codingSeconds = 0;
      wiggleActive = false;
      wiggleSnoozeUntil = 0;
      scheduleSaveBacState();
      recordSoberUp();
      playSequence([
        { mood: "drinking", gif: "fan_07.gif", durationMs: 1250, oneShot: true },
        { mood: "idle_sober", gif: "fan_31.gif", durationMs: 780, oneShot: true }
      ]);
      if (!ev.silent) {
        speakLiving("被达令喂了冰水醒酒（清水局）", "先炸毛抱怨「你该不会光让我喝水吧」，又勉强承认头清醒多了", lineFor("sober_up"), "success", 4400);
      }
      checkAndAnnounceAchievements(2800);
      break;
    }

    case "pet": {
      recordPat();
      checkAndAnnounceAchievements(2200);
      const tier = drunkTier();
      if (ev.doubleClick) {
        if (tier === "lifewater") {
          playSequence([{ mood: "ethanol", gif: "fan_01.gif", durationMs: 2200 }]);
          speakLiving("99.5%生命之水超醉状态下被达令双击干杯", "疯批亢奋地大笑举杯，想把达令永远留进万魔殿", lineFor("pet_lifewater") || "哈哈哈！！99.5% 生命之水上头啦达令！快看万魔殿都在转圈圈！🔥", "ethanol", 4000);
        } else if (tier === "drunk") {
          playSequence([
            { mood: "dizzy", gif: "fan_13.gif", durationMs: 2600, oneShot: true },
            { mood: "idle_drunk", gif: "fan_46.gif", durationMs: 1500 }
          ]);
          speakLiving("醉醺醺时被达令双击干杯", "大舌头迷糊举杯，黏人撒娇又嘴硬说自己没醉", lineFor("pet_drunk") || "嗝…再碰一下杯达令…但我真快把灵魂喝吐出来啦…🍷", "normal", 4000);
        } else if (tier === "tipsy") {
          playSequence([{ mood: "drinking", gif: "fan_08.gif", durationMs: 2400, oneShot: true }]);
          speakLiving("微醺状态下被达令双击干杯", "脸红甜腻地小酌一口，撩人邀请再喝一杯", lineFor("pet_tipsy") || "微醺的时候跟达令碰杯最犯规了♪ 再来一口嘛！🍷", "success", 3800);
        } else {
          playSequence([{ mood: "success", gif: "fan_04.gif", durationMs: 2100, oneShot: true }]);
          speakLiving("清醒时被达令双击干杯", "游刃有余的酒之恶魔开心举杯，甜俏调戏达令", lineFor("double_click") || "哇——干杯达令♪ 🍷✨", "success", 3600);
        }
      } else {
        if (tier === "lifewater") {
          playSequence([
            { mood: "ethanol", gif: "fan_16.gif", durationMs: 1200 },
            { mood: "ethanol", gif: "fan_01.gif", durationMs: 1600 }
          ]);
          speakLiving("喝了99.5%生命之水超醉时被达令戳", "粉切癫又可爱的酒疯感，粘着达令胡言乱语", lineFor("pet_lifewater") || "嘿嘿嘿亲爱的…灵魂都要烧起来啦！干脆永远留在这里跟我干杯吧！🔥", "ethanol", 3800);
        } else if (tier === "drunk") {
          playSequence([
            { mood: "idle_drunk", gif: "fan_37.gif", durationMs: 1500 },
            { mood: "idle_drunk", gif: "fan_46.gif", durationMs: 1400 }
          ]);
          speakLiving("喝醉时被达令戳了一下", "晕乎乎眼神发飘，直球病娇黏人撒娇", lineFor("pet_drunk") || "唔…达令怎么变成两个了…别乱晃呀，让我靠一下嘛…嗝…", "normal", 3600);
        } else if (tier === "tipsy") {
          playSequence([
            { mood: "idle_tipsy", gif: "fan_35.gif", durationMs: 1200 },
            { mood: "petted", gif: "fan_36.gif", durationMs: 1400 }
          ]);
          speakLiving("微醺状态被达令戳了一下", "恶魔架子松动、脸红爱撒娇地回应", lineFor("pet_tipsy") || "诶嘿…脸颊热热的被达令戳到了，你手好暖呀…再来一口嘛♪", "normal", 3500);
        } else {
          const r = Math.random();
          if (r < 0.45) {
            playSequence([
              { mood: "petted", gif: "fan_49.gif", durationMs: 950, oneShot: true },
              { mood: "petted", gif: "fan_38.gif", durationMs: 1450 }
            ]);
          } else if (r < 0.75) {
            playSequence([{ mood: "petted", gif: "fan_26.gif", durationMs: 1900 }]);
          } else {
            playSequence([{ mood: "petted", gif: "fan_48.gif", durationMs: 1900 }]);
          }
          speakLiving("清醒状态被达令戳了戳", "甜俏调戏达令，半开玩笑威胁再戳就把你抓进万魔殿罚酒", lineFor("petted"), "normal", 3400);
        }
      }
      break;
    }

    case "poke_combo": {
      addBac(4);
      recordPat();
      checkAndAnnounceAchievements(2200);
      const tier = drunkTier();
      if (tier === "drunk" || tier === "lifewater") {
        playSequence([
          { mood: "dizzy", gif: "fan_21.gif", durationMs: 1540, oneShot: true },
          { mood: "dizzy", gif: "fan_46.gif", durationMs: 2400 }
        ]);
        speakLiving("醉醺醺时被连续戳了4下", "头晕目眩抗议别晃了酒要洒了", lineFor("poke_drunk") || "别、别连戳啦…本来就醉着呢，天旋地转要晕啦！💫", "normal", 4400);
      } else {
        playSequence([
          { mood: "dizzy", gif: "fan_56.gif", durationMs: 1000, oneShot: true },
          { mood: "deadpan", gif: "fan_45.gif", durationMs: 2400 }
        ]);
        speakLiving("连续快速戳了醺儿4下把她戳扁成小饼", "又气又好笑地抱怨一句", lineFor("poke_combo") || "哇别连戳啦！！把醺儿戳成扁扁小饼了！！💫", "normal", 4400);
      }
      break;
    }

    case "app_focus": {
      const appName = String(ev.app || "").trim();
      const bundleId = String(ev.bundleId || "").trim();
      const title = String(ev.title || "").trim();
      if (!appName) break;

      const prevApp = focusedAppName;
      const prevScene = focusedAppScene;
      const nextScene = classifyAppScene(appName, bundleId, title);
      focusedAppName = appName;
      focusedBundleId = bundleId;
      focusedWindowTitle = title;
      focusedAppScene = nextScene;
      if (isAgentHostApp(appName, bundleId)) {
        const snap: WorkWindowOrigin = {
          appName,
          bundleId: bundleId || undefined,
          titleHint: title || undefined,
          capturedAt: Date.now()
        };
        lastWorkWindow = snap;
        if (isTerminalApp(appName, bundleId)) {
          lastTerminalWindow = snap;
        }
      }
      if (appName !== prevApp) {
        recordFocusedApp(appName);
      }
      // If user manually switched to the target window, dismiss the jump badge automatically
      if (activeJumpTarget && !activeJumpTarget.herdrPaneId && isFocusedOnAppHints(activeJumpTarget.appHints, activeJumpTarget.bundleId)) {
        activeJumpTarget = null;
      }

      if (!userSettings.appSceneSync) {
        broadcastSnapshot();
        break;
      }

      const sceneChanged = nextScene !== prevScene;
      const now = Date.now();
      const hasActiveAgent = [...agents.values()].some((a) => a.status === "working" || a.status === "blocked");
      const canReact = sceneChanged && nextScene !== "other" && !wiggleActive && !seqTimer && !hasActiveAgent && !isInDeepFlow() && !isUserAfk;

      if (canReact && (now - lastSceneBubbleAt >= 45000)) {
        lastSceneBubbleAt = now;
        const fallback = lineFor(`scene_${nextScene}`, { app: appName.slice(0, 18) });
        const detail = `对方刚切到「${appName}」${title ? `（标题：${title.slice(0, 36)}）` : ""}，场景分类：${nextScene}`;
        speakLiving("对方切换了当前聚焦的软件", detail, fallback, nextScene === "game" ? "success" : "normal", 4600);

        // Brief fitting 1-shot transition when switching into a new scene (never spammy!)
        if (nextScene === "coding") {
          playSequence([{ mood: "scene_coding", gif: "fan_02.gif", durationMs: 1430, oneShot: true }]);
          break;
        } else if (nextScene === "chat") {
          playSequence([{ mood: "scene_chat", gif: "fan_31.gif", durationMs: 780, oneShot: true }]);
          break;
        } else if (nextScene === "media" && !musicState?.playing) {
          playSequence([{ mood: "scene_media", gif: "fan_03.gif", durationMs: 1370, oneShot: true }]);
          break;
        } else if (nextScene === "game") {
          playSequence([{ mood: "scene_game", gif: "fan_29.gif", durationMs: 960, oneShot: true }]);
          break;
        }
      }

      refreshMood(sceneChanged);
      broadcastSnapshot();
      break;
    }

    case "audio_output_changed": {
      if (!userSettings.systemAlertsEnabled) break;
      const device = String(ev.device || "").trim();
      const isHeadphones = Boolean(ev.isHeadphones);
      const now = Date.now();
      if (isHeadphones && device && !musicState?.playing && now - lastHeadphoneAlertAt > 45000 && !isInDeepFlow()) {
        lastHeadphoneAlertAt = now;
        const tier = drunkTier();
        if (!seqTimer && !wiggleActive) {
          playSequence([{ mood: tier === "drunk" || tier === "lifewater" ? "idle_drunk" : "idle_sober", gif: tier === "drunk" || tier === "lifewater" ? "fan_46.gif" : "fan_02.gif", durationMs: 1430, oneShot: tier === "sober" || tier === "tipsy" }]);
        }
        const msg = tier === "drunk" || tier === "lifewater"
          ? `🎧 连上「${device.slice(0, 20)}」啦…醉醺醺的放首微醺小曲一起摇好不好～`
          : `🎧 连上「${device.slice(0, 22)}」啦，要不要放首歌陪你？`;
        sendBubble(msg, "normal", 4400);
      }
      break;
    }

    case "screen_locked": {
      isScreenLocked = true;
      continuousTypingSec = 0;
      break;
    }

    case "screen_unlocked": {
      isScreenLocked = false;
      isUserAfk = false;
      userIdleSec = 0;
      lastUnlockGreetAt = Date.now();
      markActivity();
      tickDurableRuntime(Date.now());

      const awaySec = Math.max(0, Number(ev.awaySec ?? 0));
      const awayMins = Math.max(1, Math.round(awaySec / 60));
      if (awaySec >= 480) {
        codingSeconds = 0;
        bac = Math.max(0, bac - Math.min(25, awayMins * 0.8));
        syncDrunkTierTransition(false);
        scheduleSaveBacState();
      }

      const tier = drunkTier();
      const hour = new Date().getHours();
      let greetLine: string;
      if (tier === "drunk" || tier === "lifewater") {
        greetLine = lineFor("unlock_drunk") || "唔…！你回来啦？我没睡着、我真没喝多…嗝～";
      } else if (tier === "tipsy" && awaySec < 1800) {
        greetLine = lineFor("unlock_tipsy") || "回来啦～醺儿正微醺着等你呢，要不要碰一杯？🍷";
      } else if (hour >= 0 && hour <= 4) {
        greetLine = lineFor("unlock_night", { hour }) || `深夜 ${hour} 点欢迎回来～记得早点休息哦 🌙`;
      } else if (awaySec >= 1800) {
        greetLine = lineFor("unlock_long", { mins: awayMins }) || `好久不见，欢迎回来～🍷`;
      } else if (awaySec >= 480) {
        greetLine = lineFor("unlock_rest", { mins: awayMins }) || `休息了 ${awayMins} 分钟回来啦～久坐计时已清零！🍷`;
      } else {
        greetLine = lineFor("unlock_short", { mins: awayMins }) || "解锁回来啦～梵醺儿一直乖乖守着呢 🍷";
      }

      const hasActiveAgent = [...agents.values()].some((a) => a.status === "working" || a.status === "blocked");
      if (!wiggleActive && !hasActiveAgent) {
        if (tier === "drunk" || tier === "lifewater") {
          playSequence([
            { mood: "idle_drunk", gif: "fan_46.gif", durationMs: 1200 },
            { mood: "idle_drunk", gif: "fan_40.gif", durationMs: 1700 }
          ]);
        } else if (tier === "tipsy") {
          playSequence([
            { mood: "idle_tipsy", gif: "fan_02.gif", durationMs: 1430, oneShot: true },
            { mood: "idle_tipsy", gif: "fan_35.gif", durationMs: 1700 }
          ]);
        } else if (awaySec >= 480) {
          playSequence([
            { mood: "idle_sober", gif: "fan_02.gif", durationMs: 1430, oneShot: true },
            { mood: "drinking", gif: "fan_03.gif", durationMs: 1600, oneShot: true }
          ]);
        } else {
          playSequence([
            { mood: "idle_sober", gif: "fan_02.gif", durationMs: 1430, oneShot: true },
            { mood: "idle_sober", gif: "fan_38.gif", durationMs: 1700 }
          ]);
        }
      }
      sendBubble(greetLine, tier === "drunk" || tier === "lifewater" ? "normal" : "success", 4800);
      broadcastSnapshot();
      break;
    }

    case "user_activity": {
      const idleSec = Number(ev.idleSec ?? 0);
      const prevIdle = Number(ev.prevIdleSec ?? userIdleSec);
      userIdleSec = idleSec;

      if (idleSec < 4) {
        continuousTypingSec = Math.min(600, continuousTypingSec + 2);
        markActivity();
      } else if (idleSec >= 10) {
        continuousTypingSec = 0;
      }

      const afkThresh = afkThresholdForTier();
      const wasAfk = isUserAfk;
      const nowAfk = idleSec >= afkThresh;
      isUserAfk = nowAfk;

      const hasActiveAgent = [...agents.values()].some((a) => a.status === "working" || a.status === "blocked");

      // Just returned from an AFK doze -> wake up naturally (drunk startles awake vs sober lift-head!)
      if (wasAfk && !nowAfk && prevIdle >= afkThresh && (Date.now() - lastUnlockGreetAt > 8000)) {
        if (prevIdle >= 480) {
          codingSeconds = 0; // Reward real 8+ min break by resetting sedentary timer
        }
        if (!wiggleActive && !seqTimer && !hasActiveAgent) {
          const tier = drunkTier();
          if (tier === "drunk" || tier === "lifewater") {
            playSequence([
              { mood: "idle_drunk", gif: "fan_46.gif", durationMs: 1100 },
              { mood: "idle_drunk", gif: "fan_40.gif", durationMs: 1700 }
            ]);
            speakLiving("喝醉打盹时被达令动鼠标惊醒", `醉酒度 ${Math.round(bac)}%，迷糊睁眼嘴硬说自己没睡着、绝对能走直线`, lineFor("unlock_drunk"), "normal", 4600);
          } else {
            playSequence([
              { mood: "idle_sober", gif: "fan_02.gif", durationMs: 1430, oneShot: true },
              { mood: tier === "tipsy" ? "idle_tipsy" : "idle_sober", gif: tier === "tipsy" ? "fan_35.gif" : "fan_34.gif", durationMs: 1800 }
            ]);
            speakLiving("达令离开一会儿终于回到屏幕前", `达令离开了约 ${Math.max(1, Math.round(prevIdle / 60))} 分钟刚刚回来，甜腻撒娇又带点微吃醋`, lineFor("welcome_back"), "success", 4600);
          }
          break;
        }
      }

      if (wasAfk !== nowAfk) {
        refreshMood(true);
        broadcastSnapshot();
        break;
      }

      // React promptly when user resumes input during long_thinking crawl, or crosses idle threshold while AI is thinking
      if (hasActiveAgent) {
        const shouldLongCrawl = userIdleSec >= LONG_THINK_USER_IDLE_SEC;
        if ((currentMood === "long_thinking" && !shouldLongCrawl) || (currentMood !== "long_thinking" && shouldLongCrawl)) {
          const prevMood = currentMood;
          refreshMood();
          if (currentMood !== prevMood) {
            broadcastSnapshot();
          }
        }
      }

      // Drunk-state autonomous micro-behaviors (lifewater self-sober, drunk micro-nap/truth, tipsy toast)
      if (maybeRunDrunkAutonomy(idleSec, hasActiveAgent)) {
        break;
      }

      // Autonomous quiet evening sip when relaxed (between 12s..120s pause, low BAC, every ~14 min)
      const now = Date.now();
      const hour = new Date().getHours();
      if (
        !nowAfk &&
        !hasActiveAgent &&
        !wiggleActive &&
        !seqTimer &&
        !musicState?.playing &&
        (hour >= 19 || hour <= 3) &&
        bac < 28 &&
        idleSec >= 12 &&
        idleSec <= 120 &&
        now - lastAutonomousSipAt >= 14 * 60 * 1000
      ) {
        lastAutonomousSipAt = now;
        addBac(4);
        playSequence([{ mood: "drinking", gif: "fan_07.gif", durationMs: 1250, oneShot: true }]);
        break;
      }
      break;
    }

    case "headpat": {
      const now = Date.now();
      if (now - lastHeadpatAt < 3800) break;
      lastHeadpatAt = now;
      recordPat();
      checkAndAnnounceAchievements(2200);
      const tier = drunkTier();
      if (tier === "lifewater") {
        playSequence([
          { mood: "ethanol", gif: "fan_01.gif", durationMs: 1400 },
          { mood: "idle_drunk", gif: "fan_37.gif", durationMs: 1600 }
        ]);
        speakLiving("99.5%生命之水上头时被摸头", "亢奋又迷糊地蹭蹭手", lineFor("headpat_drunk") || "嘿嘿…摸得头顶冒泡泡啦…99.5% 好上头…✨", "ethanol", 3800);
      } else if (tier === "drunk") {
        playSequence([
          { mood: "idle_drunk", gif: "fan_37.gif", durationMs: 1400 },
          { mood: "idle_drunk", gif: "fan_46.gif", durationMs: 1400 }
        ]);
        speakLiving("喝醉时被轻轻摸头", "软绵绵晕乎乎地撒娇犯困", lineFor("headpat_drunk") || "唔嗯…摸得好舒服…醺儿都要直接睡着咯…", "normal", 3800);
      } else if (tier === "tipsy") {
        playSequence([
          { mood: "petted", gif: "fan_49.gif", durationMs: 1100, oneShot: true },
          { mood: "idle_tipsy", gif: "fan_35.gif", durationMs: 1500 }
        ]);
        speakLiving("微醺状态被摸头", "脸红微醺爱撒娇，小声咕哝", lineFor("headpat_tipsy") || "微醺的时候被顺毛…犯规啦你～💗", "normal", 3800);
      } else {
        playSequence([
          { mood: "petted", gif: "fan_38.gif", durationMs: 1200 },
          { mood: "petted", gif: "fan_48.gif", durationMs: 1500 }
        ]);
        speakLiving("清醒时山羊角和头发被达令轻轻顺毛", "表面装作恶魔傲娇实则超级受用，甜腻撒娇说只准达令这么摸", lineFor("headpat"), "normal", 3800);
      }
      break;
    }

    case "dance_tv": {
      recordSeenGif("fan_59.gif");
      broadcast({ type: "dance_tv", durationMs: 14000 });
      sendBubble("📺 醺儿小电视时间到～跳一段给你看！", "success", 4200);
      checkAndAnnounceAchievements(2800);
      break;
    }

    case "wiggle_break": {
      cancelSequence();
      triggerWiggleBreak(ev.message);
      break;
    }

    case "wiggle_dismiss": {
      wiggleActive = false;
      if (ev.action === "snooze") {
        wiggleSnoozeUntil = Date.now() + 10 * 60 * 1000;
        playSequence([
          { mood: "deadpan", gif: "fan_14.gif", durationMs: 620, oneShot: true },
          { mood: "deadpan", gif: "fan_45.gif", durationMs: 2800 }
        ]);
        sendBubble("哼，再给你苟 10 分钟！等下继续沿着底边提醒你！", "normal", 4400);
      } else {
        codingSeconds = 0;
        wiggleSnoozeUntil = 0;
        bac = Math.max(0, bac - 15);
        playSequence([
          { mood: "drinking", gif: "fan_04.gif", durationMs: 2000, oneShot: true },
          { mood: "success", gif: "fan_48.gif", durationMs: 1800 }
        ]);
        sendBubble("干杯！喝水拉伸真棒，继续优雅 Vibe Coding～🍷", "success", 4800);
      }
      break;
    }

    case "bubble": {
      if (ev.mood) setMoodOverride(String(ev.mood), Number(ev.durationMs || 4500));
      sendBubble(String(ev.text || ""), ev.tone || "normal", Number(ev.durationMs || 5000));
      break;
    }

    case "sensor_lid_closing": {
      if (!userSettings.physicalSensorsEnabled) break;
      const angle = Number(ev.angle || 65);
      playSequence([{ mood: "peek", gif: "fan_42.gif", durationMs: 3200 }]);
      speakLiving(
        "达令正在把笔记本屏幕缓缓合低",
        `当前屏幕开合角约 ${angle}°，醺儿缩着身子扒着屏边依依不舍地偷看`,
        `屏幕都压到 ${angle}° 啦…达令该不会要合盖丢下醺儿吧？👀`,
        "normal",
        4600
      );
      break;
    }

    case "sensor_lid_opened": {
      if (!userSettings.physicalSensorsEnabled) break;
      const angle = Number(ev.angle || 105);
      playSequence([
        { mood: "petted", gif: "fan_49.gif", durationMs: 950, oneShot: true },
        { mood: "idle_sober", gif: "fan_31.gif", durationMs: 1400, oneShot: true }
      ]);
      speakLiving(
        "达令突然掀开了笔记本屏幕盖子",
        `屏幕一下掀到了 ${angle}°，醺儿被吓一小跳后开心地挥手迎候`,
        "哇呀！突然掀盖吓我一跳～回来陪醺儿啦达令♪ 🍷",
        "success",
        4600
      );
      break;
    }

    case "sensor_overheat": {
      if (!userSettings.physicalSensorsEnabled) break;
      const tempText = ev.tempC ? `电池温度约 ${ev.tempC}°C` : `系统热状态 ${ev.thermalState || "serious"}`;
      playSequence([
        { mood: "dizzy", gif: "fan_46.gif", durationMs: 2200 },
        { mood: "idle_drunk", gif: "fan_37.gif", durationMs: 2200 }
      ]);
      speakLiving(
        "达令的 Mac 机身明显发烫了",
        `${tempText}，醺儿热得脸红冒汗，调侃这温度都能温热红酒了`,
        ev.tempC
          ? `呜哇已经 ${ev.tempC}°C 啦！这台铁板烧都能给醺儿温热红酒了🥵`
          : "呜哇电脑好烫！再烧下去万魔殿的冰块都要化光啦🥵",
        "ethanol",
        5400
      );
      break;
    }

    case "sensor_cooled": {
      if (!userSettings.physicalSensorsEnabled) break;
      playSequence([{ mood: "petted", gif: "fan_38.gif", durationMs: 2200 }]);
      speakLiving(
        "刚才发烫的 Mac 终于降温凉快下来了",
        "醺儿舒了口气，觉得凉爽下来很惬意",
        "呼～电脑终于凉快下来啦，冰块加满继续干杯🧊",
        "success",
        4200
      );
      break;
    }

    case "sensor_dim_ambient": {
      if (!userSettings.physicalSensorsEnabled) break;
      const pct = Number(ev.brightnessPct ?? 15);
      playSequence([{ mood: "idle_tipsy", gif: "fan_35.gif", durationMs: 2400 }]);
      speakLiving(
        "达令把屏幕调得很暗，周围进入暗夜模式",
        `当前屏幕亮度仅 ${pct}%，万魔殿霓虹微光亮起，氛围慵懒微醺`,
        "光线暗下来啦…万魔殿的暗夜微醺氛围刚刚好哦，达令♪ 🌙",
        "normal",
        4800
      );
      break;
    }

    case "sensor_bright_flash": {
      if (!userSettings.physicalSensorsEnabled) break;
      playSequence([
        { mood: "error", gif: "fan_47.gif", durationMs: 1200 },
        { mood: "deadpan", gif: "fan_44.gif", durationMs: 2000 }
      ]);
      speakLiving(
        "达令突然把屏幕亮度拉满，强光晃眼",
        "酒之恶魔怕强光，眯眼吐槽自己快被晒化了",
        "哇好刺眼！！酒之恶魔要被强光晒化啦，达令轻点调亮度☀️",
        "normal",
        4600
      );
      break;
    }

    case "sensor_force_squish": {
      if (!userSettings.physicalSensorsEnabled) break;
      recordPat();
      checkAndAnnounceAchievements(2200);
      playSequence([
        { mood: "petted", gif: "fan_49.gif", durationMs: 1200 },
        { mood: "petted", gif: "fan_48.gif", durationMs: 1800 }
      ]);
      speakLiving(
        "达令用触控板 Force Touch 用力深按把醺儿按扁了",
        "像被按成扁扁软绵小饼一样又羞又气地撒娇抗议",
        "啪唧！！别再用力深按啦，要把醺儿按成扁扁酒饼了！！💫",
        "normal",
        4200
      );
      break;
    }

    case "music_toggle": {
      const nextEnabled = ev.enabled !== undefined ? Boolean(ev.enabled) : !musicEnabled;
      saveUserSettings({ musicEnabled: nextEnabled });
      if (!musicEnabled) {
        sendBubble("🎵 已暂停音乐联动，专注安静监工～", "normal", 3200);
      } else {
        sendBubble("🎵 音乐联动已开启！放首歌让醺儿摇起来～", "success", 3600);
        void syncMusic();
      }
      refreshMood(true);
      broadcastSnapshot();
      break;
    }

    case "music_mock": {
      if (ev.playing === false) {
        musicMockUntil = 0;
        musicState = null;
        lastAnnouncedTrack = "";
        refreshMood(true);
        broadcastSnapshot();
        break;
      }
      const title = String(ev.title || "夜に駆ける");
      const artist = String(ev.artist || "YOASOBI");
      const genre = String(ev.genre || "J-Pop");
      const rawBpm = Number(ev.bpm || 0);
      const { vibe, bpm } = classifyTrack(title, artist, genre, rawBpm);
      const effectiveVibe = ev.vibe || vibe;
      musicState = {
        playing: true,
        app: String(ev.app || "Music"),
        title,
        artist,
        album: String(ev.album || ""),
        genre,
        vibe: effectiveVibe,
        bpm: rawBpm > 0 ? rawBpm : bpm,
        position: 0,
        duration: 210
      };
      musicMockUntil = Date.now() + Number(ev.durationMs || 25000);
      announceTrackIfChanged(musicState, true);
      refreshMood(true);
      broadcastSnapshot();
      break;
    }

    case "t3code_badge": {
      const badgeCount = Number(ev.badgeCount || 1);
      notifyT3CodeTransition(
        "done",
        badgeCount > 1 ? `T3 Code (${badgeCount}条待看)` : "T3 Code 完工",
        "T3 Code 后台任务刚跑完或有新回复"
      );
      break;
    }

    case "t3code_badge_cleared": {
      if (activeJumpTarget?.bundleId === "com.t3tools.t3code") {
        activeJumpTarget = null;
        broadcastSnapshot();
      }
      break;
    }

    default: {
      refreshMood();
      broadcastSnapshot();
    }
  }
}

// Poll Herdr socket every 2s for live multi-agent discovery ("酒桌开趴分身术")
async function syncHerdr() {
  const snap = await pollHerdrAgents();
  herdrConnected = snap.connected;
  if (!snap.connected) return;

  const seenPaneIds = new Set<string>();
  for (const a of snap.agents) {
    seenPaneIds.add(a.paneId);
    const prev = agents.get(a.paneId);
    const label = a.workspaceLabel
      ? `${a.agent}·${shortLabel(a.workspaceLabel)}`
      : `${a.agent}·${a.paneId}`;

    const mappedStatus: AgentRecord["status"] =
      a.status === "working" ? "working" :
      a.status === "blocked" ? "blocked" :
      a.status === "done" ? "done" : "idle";

    // Detect fresh Herdr completion transition
    if (typeof a.completionSeq === "number") {
      const prevSeq = lastHerdrCompletionSeq.get(a.paneId);
      if (prevSeq !== undefined && a.completionSeq > prevSeq) {
        markActivity();
        armJumpTarget({
          label: `${label} 完工`,
          reason: "done",
          appHints: inferAppHintsForAgent("herdr"),
          titleHint: a.workspaceLabel || (a.cwd ? shortLabel(a.cwd) : undefined),
          herdrPaneId: a.paneId,
          alreadyFocusedPane: a.focused,
          ttlMs: 55000
        });
        const hTier = drunkTier();
        playSequence(
          hTier === "drunk" || hTier === "lifewater"
            ? [
                { mood: "drinking", gif: "fan_03.gif", durationMs: 1370, oneShot: true },
                { mood: "idle_drunk", gif: "fan_15.gif", durationMs: 2400 }
              ]
            : [
                { mood: "success", gif: "fan_29.gif", durationMs: 960, oneShot: true },
                { mood: "success", gif: "fan_50.gif", durationMs: 2600 }
              ]
        );
        sendBubble(
          hTier === "drunk" || hTier === "lifewater" ? `${label} 完工啦！！嗝——必须满上！🍷` : `${label} 完工啦！🍷`,
          "success",
          4800
        );
      }
      lastHerdrCompletionSeq.set(a.paneId, a.completionSeq);
    }

    // Detect fresh Herdr blocked/approval transition
    if (mappedStatus === "blocked") {
      if (!lastHerdrBlockedSet.has(a.paneId)) {
        lastHerdrBlockedSet.add(a.paneId);
        armJumpTarget({
          label: `${label} 等审批`,
          reason: "blocked",
          appHints: inferAppHintsForAgent("herdr"),
          titleHint: a.workspaceLabel || (a.cwd ? shortLabel(a.cwd) : undefined),
          herdrPaneId: a.paneId,
          alreadyFocusedPane: a.focused,
          ttlMs: 65000
        });
      }
    } else {
      lastHerdrBlockedSet.delete(a.paneId);
    }
    // Auto-clear Herdr jump target if user already focused that pane
    if (activeJumpTarget?.herdrPaneId === a.paneId && a.focused && isFocusedOnAppHints(activeJumpTarget.appHints)) {
      activeJumpTarget = null;
    }

    // Don't clobber rich tool detail from pi/omp extension if it updated in the last 3s
    const recentlyUpdatedByBridge = prev && !prev.fromHerdr && (Date.now() - prev.lastUpdatedAt < 3000);
    const herdrJump: ResolvedJumpDescriptor = {
      displayName: label,
      appHints: inferAppHintsForAgent("herdr"),
      titleHint: a.workspaceLabel || (a.cwd ? shortLabel(a.cwd) : undefined),
      herdrPaneId: a.paneId
    };
    if (!recentlyUpdatedByBridge) {
      upsertAgent(a.paneId, {
        label,
        source: "herdr",
        status: mappedStatus,
        detail: a.title || (mappedStatus === "blocked" ? "等你审批" : undefined),
        focused: a.focused,
        fromHerdr: true,
        jump: herdrJump
      });
    } else if (prev) {
      prev.focused = a.focused;
      prev.label = label;
      if (!prev.jump) prev.jump = herdrJump;
    }

    if (mappedStatus === "working" || mappedStatus === "blocked") {
      markActivity();
    }
  }

  // Prune closed Herdr panes
  for (const [id, rec] of agents.entries()) {
    if (rec.fromHerdr && !seenPaneIds.has(id)) {
      agents.delete(id);
    }
  }

  refreshMood();
  broadcastSnapshot();
}

// 1-second heartbeat: sedentary timer, BAC gentle decay, stale non-herdr prune, late-night check
setInterval(() => {
  const now = Date.now();
  const hasActiveAgent = [...agents.values()].some((a) => a.status === "working" || a.status === "blocked");
  const idleSinceSec = (now - lastActivityAt) / 1000;

  if (!isScreenLocked && (hasActiveAgent || idleSinceSec < 180)) {
    codingSeconds += 1;
    ensureTodayStats();
    dailyStats.activeSeconds += 1;
    if (bac > dailyStats.peakBac) dailyStats.peakBac = bac;
  } else if (idleSinceSec > 480) {
    // Auto-reset sedentary timer if user actually took an 8+ min break
    codingSeconds = 0;
  }

  // Durable timers, pomodoro workflow & attention-budgeted outbox tick
  tickDurableRuntime(now);

  // Natural sobering metabolism per second (faster recovery when very drunk!)
  if (bac > 0) {
    const basePerMin = config.bac?.decayPerMinute ?? 1.8;
    const ratePerMin = bac >= 70 ? basePerMin * 1.45 : (hasActiveAgent ? basePerMin * 0.6 : basePerMin);
    bac = Math.max(0, bac - ratePerMin / 60);
    syncDrunkTierTransition(true);
  }

  // Trigger anti-sedentary tactical wiggle when threshold reached
  const targetSec = (userSettings.sedentaryMinutes ?? 45) * 60;
  if (!wiggleActive && codingSeconds >= targetSec && now >= wiggleSnoozeUntil) {
    triggerWiggleBreak();
  }

  // Prune stale non-herdr agents (4 min for Magpie clones, 30 min for direct bridges)
  for (const [id, rec] of agents.entries()) {
    if (rec.fromMagpie && now - rec.lastUpdatedAt > 4 * 60 * 1000) {
      agents.delete(id);
    } else if (!rec.fromHerdr && !rec.fromMagpie && now - rec.lastUpdatedAt > 30 * 60 * 1000) {
      agents.delete(id);
    }
  }

  // Late-night gentle reminder once per hour between 00:00 and 04:59
  const hour = new Date().getHours();
  if (hour >= 0 && hour <= 4 && hour !== lateNightAlertedHour && idleSinceSec < 120) {
    lateNightAlertedHour = hour;
    sendBubble(lineFor("late_night", { hour }), "normal", 6000);
  }

  const prevMood = currentMood;
  const hadJump = Boolean(activeJumpTarget);
  const liveJump = getActiveJumpTarget();
  const ethanolJustExpired = ethanolToastUntil > 0 && now >= ethanolToastUntil;
  if (ethanolJustExpired) ethanolToastUntil = 0;
  refreshMood();
  if (codingSeconds % 20 === 0 && (bac > 0 || dailyStats.activeSeconds > 0)) {
    scheduleSaveBacState();
  }
  if (prevMood !== currentMood || (hadJump && !liveJump) || ethanolJustExpired || codingSeconds % 15 === 0) {
    broadcastSnapshot();
  }
}, 1000);

// Warm-cache autonomous diary reflection check (runs every 15s; only fires in the 3m20s~4m24s idle sweet spot before 5m KV-cache TTL)
setInterval(() => {
  if (!userSettings.llmEnabled || isScreenLocked) return;
  void maybeReflectWarmSession(getLlmConfig()).then((note) => {
    if (note && !isUserAfk && !wiggleActive) {
      broadcast({ type: "bubble", text: `📓 醺儿偷偷记了一笔：${note.text}`, tone: "normal", durationMs: 5200 });
    }
  });
}, 15000);

// Scheduled daily Memory GC + periodic LLM consolidation (runs 20s after boot & every 30 min)
setTimeout(() => {
  if (!isScreenLocked) {
    void maybeAutoConsolidateMemory(getLlmConfig());
  }
}, 20_000);

setInterval(() => {
  if (isScreenLocked) return;
  void maybeAutoConsolidateMemory(getLlmConfig());
}, 30 * 60 * 1000);

function announceTrackIfChanged(info: NowPlayingInfo, isMock = false, resumedFromLongSilence = false) {
  const key = `${info.app}:${info.title}:${info.artist}`;
  if (key === lastAnnouncedTrack) return;
  lastAnnouncedTrack = key;
  if (!isMock) {
    const trackMood = classifyTrack(info);
    recordSongPlay(info.title, info.artist, trackMood.vibe);
    ensureTodayStats();
    const sk = `${info.title}||${info.artist}`;
    dailyStats.songs[sk] = {
      title: info.title,
      artist: info.artist,
      count: (dailyStats.songs[sk]?.count || 0) + 1
    };
  }
  // Routine playlist track changes stay silent (she just grooves to the new BPM/vibe!).
  // Only occasionally comment when explicitly testing, or starting a fresh music session after >=20m quiet,
  // or very rarely (>=30m cooldown & not in deep flow / AFK / locked).
  const now = Date.now();
  const canChatter =
    isMock ||
    (
      !isScreenLocked &&
      !isUserAfk &&
      !wiggleActive &&
      !isInDeepFlow() &&
      now - lastMusicBubbleAt >= 30 * 60 * 1000 &&
      (resumedFromLongSilence || Math.random() < 0.2)
    );
  if (!canChatter) return;
  lastMusicBubbleAt = now;
  const lineKey = `music_${info.vibe}`;
  const artistStr = info.artist ? ` — ${info.artist}` : "";
  const fallback = lineFor(lineKey, { title: info.title.slice(0, 24), artist: artistStr });
  speakLiving(
    "正在播放的音乐切歌了",
    `歌名《${info.title}》${artistStr}，氛围：${info.vibe}`,
    fallback,
    "normal",
    5000
  );
}

async function syncMusic() {
  if (!musicEnabled) return;
  if (Date.now() < musicMockUntil) return;

  const info = await pollNowPlaying();
  const prevPlaying = Boolean(musicState?.playing);
  const prevKey = musicState ? `${musicState.app}:${musicState.title}:${musicState.artist}` : "";
  musicState = info;

  if (info?.playing) {
    const resumedFromLongSilence = !prevPlaying && (Date.now() - musicPausedSinceAt >= 20 * 60 * 1000);
    const nextKey = `${info.app}:${info.title}:${info.artist}`;
    if (nextKey !== prevKey) {
      announceTrackIfChanged(info, false, resumedFromLongSilence);
      refreshMood(true);
      broadcastSnapshot();
    } else if (!prevPlaying) {
      refreshMood(true);
      broadcastSnapshot();
    }
  } else if (prevPlaying) {
    musicPausedSinceAt = Date.now();
    // Keep lastAnnouncedTrack intact across pause/resume so resuming the same track never double-counts!
    refreshMood(true);
    broadcastSnapshot();
  }
}

// Poll local battery & network health every 15s (zero permissions, zero external requests)
async function syncSystemHealth() {
  const next = await pollSystemHealth();
  const prev = sysHealth;
  sysHealth = next;

  if (!sysSeeded) {
    sysSeeded = true;
    lowBatteryAlerted = Boolean(next.hasBattery && !next.onAC && (next.batteryPct ?? 100) <= 15);
    wasOffline = !next.online;
    return;
  }

  if (!userSettings.systemAlertsEnabled || isScreenLocked) return;

  // Battery low alert (once per discharge cycle)
  if (next.hasBattery && next.batteryPct !== null) {
    if (!next.onAC && next.batteryPct <= 15 && !lowBatteryAlerted) {
      lowBatteryAlerted = true;
      if (!seqTimer && !wiggleActive) {
        playSequence([{ mood: "sleepy", gif: "fan_40.gif", durationMs: 2200 }]);
      }
      sendBubble(`🔋 电量只剩 ${next.batteryPct}% 啦，快插上电源吧，别半路黑屏咯～`, "error", 6200);
    } else if (next.onAC && !prev.onAC && (lowBatteryAlerted || (prev.batteryPct ?? 100) <= 25)) {
      lowBatteryAlerted = false;
      if (!seqTimer && !wiggleActive) {
        playSequence([{ mood: "success", gif: "fan_48.gif", durationMs: 2000 }]);
      }
      sendBubble("⚡ 插上电源啦！满血回电，继续愉快整活～", "success", 4200);
    } else if (next.onAC && next.batteryPct >= 30) {
      lowBatteryAlerted = false;
    }
  }

  // Network offline / back online
  if (!next.online && !wasOffline) {
    wasOffline = true;
    if (!seqTimer && !wiggleActive) {
      playSequence([{ mood: "error", gif: "fan_47.gif", durationMs: 2000 }]);
    }
    sendBubble("📡 欸，断网啦！要是 Agent 一直转圈不是模型卡了，是网掉了～", "error", 6200);
  } else if (next.online && wasOffline) {
    wasOffline = false;
    if (!seqTimer && !wiggleActive) {
      playSequence([{ mood: "idle_sober", gif: "fan_38.gif", durationMs: 1800 }]);
    }
    sendBubble("🌐 网络恢复啦！又满格复活咯～", "success", 4200);
  }
}

setInterval(() => {
  void syncSystemHealth();
}, 15000);

// Poll Magpie gateway (auto-discovered on host; completely silent no-op if Magpie isn't installed/running)
async function syncMagpieStatusAndQuota() {
  if (!userSettings.magpieEnabled) {
    if (magpieStatus.connected) {
      magpieStatus = { ...magpieStatus, connected: false, lowQuotas: [] };
      broadcastSnapshot();
    }
    return;
  }

  const probe = await probeMagpieStatus();
  magpieStatus.installed = probe.installed;
  magpieStatus.connected = probe.running;
  magpieStatus.version = probe.version;
  magpieStatus.gatewayUrl = probe.url;
  if (!probe.running) return;

  const [today, lows] = await Promise.all([
    pollMagpieTodaySummary(),
    pollMagpieLowQuotas(15)
  ]);

  if (today) {
    magpieStatus.todayCostUsd = Math.round(today.costUsd * 1000) / 1000;
    magpieStatus.todayInputTokens = today.inputTokens;
    magpieStatus.todayOutputTokens = today.outputTokens;
    const sumTokens = today.inputTokens + today.outputTokens;
    if (sumTokens > totalTokensToday) {
      totalTokensToday = sumTokens;
    }
  }

  magpieStatus.lowQuotas = lows.slice(0, 4);

  // One-time gentle alert per low-quota provider/window (never spams!)
  const now = Date.now();
  if (!isInDeepFlow() && !isUserAfk && !wiggleActive) {
    for (const q of lows) {
      const qKey = `${q.provider}:${q.window}`;
      if (!alertedMagpieQuotas.has(qKey) && now - lastMagpieBubbleAt >= 25000) {
        alertedMagpieQuotas.add(qKey);
        lastMagpieBubbleAt = now;
        sendBubble(
          lineFor("magpie_quota_low", { provider: q.provider, window: q.window, rem: q.remainingPct }),
          "ethanol",
          6000
        );
        break;
      }
    }
  }

  broadcastSnapshot();
}

interface PendingMagpieSession {
  key: string;
  agent: string;
  session: string;
  model: string;
  firstAt: number;
  lastRowAt: number;
  calls: number;
  totalDurationMs: number;
  lastStop: string;
  origin?: WorkWindowOrigin;
}

const pendingMagpieSessions = new Map<string, PendingMagpieSession>();
const alertedAgKeyBySession = new Map<string, string>();
let settlingMagpie = false;

function currentFocusedWindowSnapshot(now = Date.now()): WorkWindowOrigin | null {
  if (!focusedAppName) return null;
  return {
    appName: focusedAppName,
    bundleId: focusedBundleId || undefined,
    titleHint: focusedWindowTitle || undefined,
    capturedAt: now
  };
}

function finalizeMagpieSessionDone(s: PendingMagpieSession) {
  const shortSess = s.session ? s.session.slice(0, 4) : "live";
  const agentId = `magpie:${s.agent}:${shortSess}`;
  upsertAgent(agentId, {
    label: `${s.agent}·${shortSess}`,
    source: "magpie",
    status: "done",
    detail: s.model,
    fromMagpie: true
  });

  const target = resolveJumpTargetForAgent(s.agent, s.origin);
  armJumpTarget({
    label: `${target.displayName} 完工`,
    reason: "done",
    appHints: target.appHints,
    bundleId: target.bundleId,
    titleHint: target.titleHint,
    ttlMs: 60000
  });

  const now = Date.now();
  const canSpeak = !wiggleActive && !seqTimer && !isUserAfk && (now - lastMagpieBubbleAt >= 18000);
  if (!isFocusedOnAppHints(target.appHints, target.bundleId) && canSpeak && !isInDeepFlow()) {
    lastMagpieBubbleAt = now;
    const totalSec = Math.max(1, Math.round(s.totalDurationMs / 1000));
    playSequence([
      { mood: "success", gif: "fan_29.gif", durationMs: 960, oneShot: true },
      { mood: "success", gif: "fan_48.gif", durationMs: 1800 }
    ]);
    speakLiving(
      "后台AI助手终于把任务全部跑完了",
      `${target.displayName} 刚把一整轮任务跑完（共 ${s.calls} 步，累计耗时 ${totalSec} 秒），自然提醒朋友点一下醺儿切回去看看`,
      `🍷 ${target.displayName} 终于跑完啦！点我一下切回去验收～`,
      "success",
      5200
    );
  }
  refreshMood();
  broadcastSnapshot();
}

function settleMagpieAgentStatus(s: PendingMagpieSession, status: "done" | "idle" = "done") {
  const shortSess = s.session ? s.session.slice(0, 4) : "live";
  const agentId = `magpie:${s.agent}:${shortSess}`;
  upsertAgent(agentId, {
    label: `${s.agent}·${shortSess}`,
    source: "magpie",
    status,
    detail: s.model,
    fromMagpie: true
  });
  refreshMood();
  broadcastSnapshot();
}

async function checkSettledMagpieSessions() {
  if (settlingMagpie || pendingMagpieSessions.size === 0) return;
  settlingMagpie = true;
  try {
    const now = Date.now();
    const TOOL_STOPS = new Set(["tool_use", "tool_calls", "function_call"]);
    const FINAL_STOPS = new Set(["end_turn", "stop"]);
    const hasOfficialAgApi = Boolean(
      process.env.ANTIGRAVITY_LS_ADDRESS?.trim() && process.env.ANTIGRAVITY_CSRF_TOKEN?.trim()
    );

    const activeAgCount = [...pendingMagpieSessions.values()].filter(
      (x) => isAntigravityFamilyAgent(x.agent) && (now - x.lastRowAt < 35_000)
    ).length;

    for (const [key, s] of [...pendingMagpieSessions.entries()]) {
      const quietMs = now - s.lastRowAt;
      const isAg = isAntigravityFamilyAgent(s.agent);

      if (isAg && s.session) {
        const st = await checkAntigravityStatus(s.session);
        if (st.state === "done") {
          if (st.isSubagent) {
            pendingMagpieSessions.delete(key);
            settleMagpieAgentStatus(s, "done");
            continue;
          }
          // Standalone fallback (no ConversationService env): wait while other Antigravity sessions are active
          if (!hasOfficialAgApi && activeAgCount > 1 && quietMs < 15 * 60_000) {
            continue;
          }
          const prevKey = alertedAgKeyBySession.get(s.session) ?? "";
          pendingMagpieSessions.delete(key);
          if (st.changeKey && st.changeKey !== prevKey) {
            alertedAgKeyBySession.set(s.session, st.changeKey);
            finalizeMagpieSessionDone(s);
          } else {
            settleMagpieAgentStatus(s, "done");
          }
          continue;
        }
        if (st.state === "working") {
          const maxQuiet = hasOfficialAgApi ? 15 * 60_000 : 180_000;
          if (quietMs > maxQuiet) {
            pendingMagpieSessions.delete(key);
            settleMagpieAgentStatus(s, "idle");
          }
          continue;
        }
        if (quietMs >= 28_000) {
          pendingMagpieSessions.delete(key);
          finalizeMagpieSessionDone(s);
        }
        continue;
      }

      // Non-Antigravity Magpie agents (Cursor / Claude / Codex / Zed / etc.)
      if (TOOL_STOPS.has(s.lastStop)) {
        if (quietMs > 150_000) {
          pendingMagpieSessions.delete(key);
          settleMagpieAgentStatus(s, "idle");
        }
        continue;
      }
      if (FINAL_STOPS.has(s.lastStop) && quietMs >= 3500) {
        pendingMagpieSessions.delete(key);
        finalizeMagpieSessionDone(s);
        continue;
      }
      if (!s.lastStop && quietMs >= 25_000) {
        pendingMagpieSessions.delete(key);
        if (s.totalDurationMs >= 4000 || s.calls >= 2) {
          finalizeMagpieSessionDone(s);
        } else {
          settleMagpieAgentStatus(s, "idle");
        }
      }
    }
  } finally {
    settlingMagpie = false;
  }
}

async function syncMagpieUsage() {
  if (!userSettings.magpieEnabled || !magpieStatus.connected) return;
  const rows = await pollMagpieRecentUsage("10m");
  if (rows.length === 0) {
    magpieUsageSeeded = true;
    return;
  }

  // First poll: seed seen keys without firing retro-bubbles, just capture latest model & recent active sessions
  if (!magpieUsageSeeded) {
    magpieUsageSeeded = true;
    const now = Date.now();
    for (const r of rows) {
      seenMagpieReqKeys.add(r.key);
    }
    const latest = rows[rows.length - 1];
    if (latest) {
      magpieStatus.latestAgent = latest.agent;
      magpieStatus.latestModel = latest.servedModel || latest.model;
    }
    // Seed active clones from last 2 minutes
    for (const r of rows) {
      if (now - r.timeMs <= 2 * 60 * 1000 && r.agent) {
        const shortSess = r.session ? r.session.slice(0, 4) : "live";
        const id = `magpie:${r.agent}:${shortSess}`;
        upsertAgent(id, {
          label: `${r.agent}·${shortSess}`,
          source: "magpie",
          status: r.isError ? "error" : "done",
          detail: r.servedModel || r.model,
          fromMagpie: true
        });
      }
    }
    broadcastSnapshot();
    return;
  }

  // Prevent unbounded set growth
  if (seenMagpieReqKeys.size > 600) {
    const recent = rows.map((r) => r.key);
    seenMagpieReqKeys.clear();
    for (const k of recent) seenMagpieReqKeys.add(k);
  }

  let anyNew = false;
  const now = Date.now();
  for (const r of rows) {
    if (seenMagpieReqKeys.has(r.key)) continue;
    seenMagpieReqKeys.add(r.key);

    // CRITICAL: Skip 醺儿's own internal LLM brain calls so she NEVER self-loops!
    if (isRecentInternalLlmCall(r.servedModel || r.model, r.timeMs, r.outputTokens, r.agent)) {
      continue;
    }

    anyNew = true;

    magpieStatus.latestAgent = r.agent;
    magpieStatus.latestModel = r.servedModel || r.model;
    recordModelUse(r.servedModel || r.model);
    magpieStatus.todayCostUsd = Math.round((magpieStatus.todayCostUsd + r.costUsd) * 1000) / 1000;
    markActivity();

    // Update BAC gently from Magpie tokens (capped at +1.5%/req and soft ceiling 65% so AI chatter never pins her at 99%!)
    const turnTokens = r.inputTokens + r.outputTokens + r.reasoningTokens;
    if (turnTokens > 0 && now - lastDirectBridgeTurnAt > 2500 && bac < 65) {
      totalTokensToday += turnTokens;
      const perPct = (config.bac?.tokensPerPercent ?? 45000) * 1.3;
      addBac(Math.min(1.5, Math.max(0, 65 - bac), turnTokens / perPct));
    }

    // Track cross-agent live state: while requests arrive, agent is WORKING (unless delayed Antigravity log for an already-settled step!)
    const shortSess = r.session ? r.session.slice(0, 4) : "live";
    const id = `magpie:${r.agent}:${shortSess}`;
    const isAgRow = isAntigravityFamilyAgent(r.agent);
    let alreadySettledAg = false;
    if (!r.isError && isAgRow && r.session) {
      const stNow = await checkAntigravityStatus(r.session);
      const prevKey = alertedAgKeyBySession.get(r.session) ?? "";
      if (stNow.state === "done" && stNow.changeKey && stNow.changeKey === prevKey) {
        alreadySettledAg = true;
      }
    }
    const prevSess = pendingMagpieSessions.get(id);
    const sessionOrigin =
      prevSess?.origin ??
      captureSessionOrigin(currentFocusedWindowSnapshot(now), lastWorkWindow, now, 35_000, r.agent, lastTerminalWindow);
    const sessionJump = resolveJumpTargetForAgent(r.agent, sessionOrigin);
    upsertAgent(id, {
      label: `${r.agent}·${shortSess}`,
      source: "magpie",
      status: r.isError ? "error" : (alreadySettledAg ? "done" : "working"),
      detail: r.servedModel || r.model,
      fromMagpie: true,
      jump: sessionJump
    });

    // Smart non-spammy reactions to meaningful Magpie events
    const canSpeak = !wiggleActive && !seqTimer && !isUserAfk && (now - lastMagpieBubbleAt >= 20000);
    if (r.isError) {
      errorStreak += 1;
      recordError();
      pendingMagpieSessions.delete(id);
      const errTarget = sessionJump;
      armJumpTarget({
        label: `${errTarget.displayName} 报错`,
        reason: "error",
        appHints: errTarget.appHints,
        bundleId: errTarget.bundleId,
        titleHint: errTarget.titleHint
      });
      if (canSpeak) {
        lastMagpieBubbleAt = now;
        const errShort = (r.errorType || r.errorMessage || "请求失败").slice(0, 28);
        playSequence([
          { mood: "error", gif: "fan_47.gif", durationMs: 1800 },
          { mood: "error", gif: "fan_46.gif", durationMs: 1600 }
        ]);
        speakLiving(
          "AI助手请求出错了",
          `助手 ${errTarget.displayName} 报错：${errShort}`,
          lineFor("magpie_error", { agent: errTarget.displayName, err: errShort }),
          "error",
          5200
        );
      }
    } else if (!alreadySettledAg) {
      errorStreak = 0;
      // Record active turn into pendingMagpieSessions — completion is ONLY announced once the full task truly settles!
      pendingMagpieSessions.set(id, {
        key: id,
        agent: r.agent,
        session: r.session,
        model: r.servedModel || r.model,
        firstAt: prevSess ? prevSess.firstAt : now,
        lastRowAt: now,
        calls: (prevSess?.calls || 0) + 1,
        totalDurationMs: (prevSess?.totalDurationMs || 0) + r.durationMs,
        lastStop: r.upstreamStop || "",
        origin: sessionOrigin
      });

      if (r.swapped && canSpeak && !isInDeepFlow()) {
        lastMagpieBubbleAt = now;
        playSequence([{ mood: "idle_sober", gif: "fan_40.gif", durationMs: 1400 }]);
        speakLiving(
          "Magpie自动切换了模型",
          `${r.agent} 被无缝切换到了 ${r.servedModel || r.model}`,
          lineFor("magpie_swap", { agent: r.agent, model: r.servedModel || r.model }),
          "normal",
          4800
        );
      } else if (r.costUsd >= 0.35 && canSpeak && !isInDeepFlow()) {
        lastMagpieBubbleAt = now;
        speakLiving(
          "这一轮AI调用花了不少钱",
          `${r.agent} 这一轮消耗了 $${r.costUsd.toFixed(2)}`,
          lineFor("magpie_costly", { agent: r.agent, cost: r.costUsd.toFixed(2) }),
          "ethanol",
          4800
        );
      }
    }
  }

  if (anyNew) {
    refreshMood();
    broadcastSnapshot();
  }
}

let lastT3NotifyAt = 0;

function notifyT3CodeTransition(kind: "done" | "blocked" | "error", label: string, detail?: string) {
  const now = Date.now();
  // Deduplicate if SQLite + trace + Dock badge fire within 4s for the same completion
  if (now - lastT3NotifyAt < 4000) return;
  lastT3NotifyAt = now;

  markActivity();
  const suffix = kind === "blocked" ? "等审批" : kind === "error" ? "报错" : "完工";
  const jumpLabel = label.includes(suffix) || label.includes("待看") ? label : `${label} ${suffix}`;
  armJumpTarget({
    label: jumpLabel,
    reason: kind,
    appHints: ["T3 Code (Beta)", "T3 Code"],
    bundleId: "com.t3tools.t3code",
    ttlMs: 65000
  });

  // If user is already focused on T3 Code, don't nag with a jump-back bubble
  if (isFocusedOnAppHints(["T3 Code (Beta)", "T3 Code"])) {
    broadcastSnapshot();
    return;
  }

  if (kind === "blocked") {
    playSequence([{ mood: "waiting_approval", gif: "fan_17.gif", durationMs: 660, oneShot: true }]);
    sendBubble(`⏳ ${jumpLabel}！点醺儿立刻切回 T3 Code～`, "normal", 6500);
  } else if (kind === "error") {
    playSequence([
      { mood: "error", gif: "fan_47.gif", durationMs: 1800 },
      { mood: "error", gif: "fan_46.gif", durationMs: 1600 }
    ]);
    speakLiving(
      "T3 Code 后台任务报错了",
      `${label} 出错了：${detail || "执行失败"}，提醒朋友点醺儿切回 T3 Code 看看`,
      `⚠️ ${jumpLabel}！点醺儿切回 T3 Code 瞅瞅～`,
      "error",
      5800
    );
  } else {
    const tTier = drunkTier();
    playSequence(
      tTier === "drunk" || tTier === "lifewater"
        ? [
            { mood: "drinking", gif: "fan_03.gif", durationMs: 1370, oneShot: true },
            { mood: "idle_drunk", gif: "fan_15.gif", durationMs: 2400 }
          ]
        : [
            { mood: "success", gif: "fan_29.gif", durationMs: 960, oneShot: true },
            { mood: "success", gif: "fan_50.gif", durationMs: 2600 }
          ]
    );
    speakLiving(
      "T3 Code 后台任务完工了",
      `${label} 刚跑完（${detail || "任务完成"}），自然提醒朋友点一下醺儿就能切回 T3 Code`,
      `🍷 ${jumpLabel}啦！点我一下直接切回 T3 Code～`,
      "success",
      6000
    );
  }
  broadcastSnapshot();
}

function syncT3Code() {
  const snap = pollT3Code();
  if (!snap.installed) return;

  const activeIds = new Set<string>();
  let changed = false;
  for (const a of snap.active) {
    const id = `t3code:${a.threadId}`;
    activeIds.add(id);
    const { statusChanged } = upsertAgent(id, {
      label: a.label,
      source: "t3code",
      status: a.kind === "blocked" ? "blocked" : "working",
      detail: a.detail,
      jump: {
        displayName: a.label || "T3 Code",
        appHints: ["T3 Code (Beta)", "T3 Code"],
        bundleId: "com.t3tools.t3code"
      }
    });
    if (statusChanged) changed = true;
    markActivity();
  }

  for (const [id, rec] of agents.entries()) {
    if (rec.source === "t3code" && !activeIds.has(id)) {
      agents.delete(id);
      changed = true;
    }
  }

  for (const tr of snap.transitions) {
    if (tr.kind === "done" || tr.kind === "blocked" || tr.kind === "error") {
      notifyT3CodeTransition(tr.kind, tr.label, tr.detail);
    }
  }

  if (changed) {
    refreshMood();
    broadcastSnapshot();
  }
}

setInterval(() => {
  void syncHerdr();
  syncT3Code();
  void checkSettledMagpieSessions();
}, 2000);

setInterval(() => {
  void syncMusic();
}, 2200);

setInterval(() => {
  void syncMagpieUsage();
}, 4500);

setInterval(() => {
  void syncMagpieStatusAndQuota();
}, 45000);

// Auto-check GitHub releases shortly after launch and every 12 hours
setTimeout(() => {
  if (userSettings.autoCheckUpdates) {
    void runBackgroundUpdateCheck(false);
  }
}, 15000);

setInterval(() => {
  if (userSettings.autoCheckUpdates) {
    void runBackgroundUpdateCheck(true);
  }
}, 12 * 60 * 60 * 1000);

// Periodically vary idle/music/scene base expression every 22s (only within seamless Live2D loops, never during sequences!)
setInterval(() => {
  if (!wiggleActive && !overrideMood && !seqTimer && (currentMood.startsWith("idle_") || currentMood.startsWith("music_") || currentMood.startsWith("scene_"))) {
    currentGif = gifForState(currentMood);
    broadcastSnapshot();
  }
}, 22000);

function mimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".html") return "text/html; charset=utf-8";
  if (ext === ".css") return "text/css; charset=utf-8";
  if (ext === ".js") return "application/javascript; charset=utf-8";
  if (ext === ".gif") return "image/gif";
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  if (ext === ".png") return "image/png";
  if (ext === ".json") return "application/json; charset=utf-8";
  return "application/octet-stream";
}

function serveFile(filePath: string): Response {
  const resolved = path.resolve(filePath);
  if (!resolved.startsWith(WEB_DIR) && !resolved.startsWith(ASSETS_DIR)) {
    return new Response("Forbidden", { status: 403 });
  }
  if (!fs.existsSync(resolved) || fs.statSync(resolved).isDirectory()) {
    return new Response("Not Found", { status: 404 });
  }
  const file = Bun.file(resolved);
  return new Response(file, {
    headers: {
      "Content-Type": mimeType(resolved),
      "Cache-Control": resolved.includes("/gifs/") ? "public, max-age=86400" : "no-cache"
    }
  });
}

const GH_CANDIDATE_BINS = [
  "/opt/homebrew/bin/gh",
  "/usr/local/bin/gh",
  "/usr/bin/gh"
];

let cachedGhBin: string | null | undefined = undefined;
let cachedStarStatus: { at: number; available: boolean; starred: boolean } | null = null;

function findGhBinary(): string | null {
  if (cachedGhBin !== undefined) return cachedGhBin;
  for (const p of GH_CANDIDATE_BINS) {
    try {
      if (fs.existsSync(p)) {
        cachedGhBin = p;
        return p;
      }
    } catch {
      // ignore
    }
  }
  const which = Bun.which("gh");
  cachedGhBin = which || null;
  return cachedGhBin;
}

function hasGhAuthConfig(): boolean {
  try {
    const cfgDir = process.env.GH_CONFIG_DIR || path.join(os.homedir(), ".config", "gh");
    const hostsPath = path.join(cfgDir, "hosts.yml");
    if (!fs.existsSync(hostsPath)) return false;
    const raw = fs.readFileSync(hostsPath, "utf8");
    return raw.includes("github.com");
  } catch {
    return false;
  }
}

async function runGhCommand(args: string[], timeoutMs = 4500): Promise<{ ok: boolean; code: number; stdout: string; stderr: string }> {
  const bin = findGhBinary();
  if (!bin || !hasGhAuthConfig()) return { ok: false, code: -1, stdout: "", stderr: "" };
  try {
    const proc = Bun.spawn([bin, ...args], {
      stdout: "pipe",
      stderr: "pipe",
      env: {
        ...process.env,
        GH_PROMPT_DISABLED: "1",
        GH_NO_UPDATE_NOTIFIER: "1",
        NO_COLOR: "1"
      }
    });
    const timer = setTimeout(() => {
      try { proc.kill(); } catch {}
    }, timeoutMs);
    const [stdout, stderr, code] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited
    ]);
    clearTimeout(timer);
    return { ok: code === 0, code, stdout: stdout.trim(), stderr: stderr.trim() };
  } catch {
    return { ok: false, code: -1, stdout: "", stderr: "" };
  }
}

async function getGithubStarStatus(force = false): Promise<{ available: boolean; starred: boolean }> {
  const now = Date.now();
  if (!force && cachedStarStatus && now - cachedStarStatus.at < 120_000) {
    return { available: cachedStarStatus.available, starred: cachedStarStatus.starred };
  }
  if (!findGhBinary() || !hasGhAuthConfig()) {
    cachedStarStatus = { at: now, available: false, starred: false };
    return { available: false, starred: false };
  }
  const res = await runGhCommand(["api", "-X", "GET", `user/starred/${GITHUB_REPO}`], 3500);
  if (res.ok) {
    cachedStarStatus = { at: now, available: true, starred: true };
    return { available: true, starred: true };
  }
  if (/404|Not Found/i.test(res.stderr) || /404|Not Found/i.test(res.stdout)) {
    cachedStarStatus = { at: now, available: true, starred: false };
    return { available: true, starred: false };
  }
  cachedStarStatus = { at: now, available: false, starred: false };
  return { available: false, starred: false };
}

async function starGithubRepoIdempotent(): Promise<{
  ok: boolean;
  starred: boolean;
  alreadyStarred: boolean;
  fallbackUrl?: string;
}> {
  try {
    // 1. Check current status first so already-starred repos are NEVER toggled or unstarred
    const status = await getGithubStarStatus(true);
    if (status.available && status.starred) {
      return { ok: true, starred: true, alreadyStarred: true };
    }
    if (!status.available) {
      return { ok: false, starred: false, alreadyStarred: false, fallbackUrl: GITHUB_REPO_URL };
    }

    // 2. GitHub REST PUT /user/starred/{owner}/{repo} is strictly idempotent (adds star, never unstars)
    const put = await runGhCommand(["api", "-X", "PUT", `user/starred/${GITHUB_REPO}`], 5000);
    if (put.ok) {
      cachedStarStatus = { at: Date.now(), available: true, starred: true };
      return { ok: true, starred: true, alreadyStarred: false };
    }
  } catch {
    // Silently fall back to browser without ever throwing or logging noisy errors
  }
  return {
    ok: false,
    starred: false,
    alreadyStarred: false,
    fallbackUrl: GITHUB_REPO_URL
  };
}

const server = Bun.serve({
  hostname: "127.0.0.1",
  port: PORT,
  async fetch(req, srv) {
    const url = new URL(req.url);

    if (url.pathname === "/ws") {
      if (srv.upgrade(req, { data: { role: "ui" as const } })) return undefined;
      return new Response("Upgrade failed", { status: 400 });
    }

    if (url.pathname === "/host-ws") {
      if (srv.upgrade(req, { data: { role: "host" as const } })) return undefined;
      return new Response("Upgrade failed", { status: 400 });
    }

    if (url.pathname === "/health" || url.pathname === "/status") {
      return Response.json({ ok: true, port: PORT, state: buildSnapshot() });
    }

    if (url.pathname === "/event" && req.method === "POST") {
      try {
        const body = await req.json();
        handleEvent(body || {});
        return Response.json({ ok: true, state: buildSnapshot() });
      } catch (err) {
        return Response.json({ ok: false, error: String(err) }, { status: 400 });
      }
    }

    if (url.pathname === "/music/control" && req.method === "POST") {
      try {
        const body = await req.json();
        const action = String(body?.action || "playpause");
        if (action === "toggle") {
          handleEvent({ type: "music_toggle" });
          return Response.json({ ok: true, state: buildSnapshot() });
        }
        if (action === "playpause" || action === "next" || action === "previous") {
          const ok = await controlPlayer(action, musicState?.app);
          setTimeout(() => { void syncMusic(); }, 450);
          return Response.json({ ok, state: buildSnapshot() });
        }
        return Response.json({ ok: false, error: "unknown action" }, { status: 400 });
      } catch (err) {
        return Response.json({ ok: false, error: String(err) }, { status: 400 });
      }
    }

    if (url.pathname === "/settings" && req.method === "GET") {
      return Response.json({
        ok: true,
        focusedApp: {
      name: focusedAppName,
      scene: focusedAppScene
    },
    magpie: magpieStatus,
    settings: userSettings,
        defaults: DEFAULT_SETTINGS,
        wiggleChoices: [
          { gif: "fan_57.gif", name: "贴边平滑小幅蠕动（推荐）" },
          { gif: "fan_58.gif", name: "贴边宽幅巡游蠕动" },
          { gif: "fan_51.gif", name: "贴边探头抖动" },
          { gif: "fan_00.gif", name: "冒头滑行再钻回" }
        ],
        musicIdleChoices: [
          { gif: "fan_26.gif", name: "闭眼开心点头（推荐）" },
          { gif: "fan_38.gif", name: "闭眼弯笑享受（推荐）" },
          { gif: "fan_29.gif", name: "举双手欢呼跃起（推荐）" },
          { gif: "fan_35.gif", name: "半眯眼微醺陶醉" },
          { gif: "fan_33.gif", name: "清醒微笑轻晃" },
          { gif: "fan_39.gif", name: "闭眼轻叹（慢歌）" },
          { gif: "fan_46.gif", name: "迷糊微脸红（抒情）" },
          { gif: "fan_54.gif", name: "摇滚手势打 Call" }
        ],
        musicHypeChoices: [
          { gif: "fan_26.gif", name: "闭眼开心点头（衔接锚点）" },
          { gif: "fan_28.gif", name: "张嘴兴奋跟唱（推荐）" },
          { gif: "fan_29.gif", name: "举双手欢呼跃起（推荐）" },
          { gif: "fan_50.gif", name: "双拳左右打 Call（推荐）" },
          { gif: "fan_48.gif", name: "笑眼元气大笑（推荐）" },
          { gif: "fan_34.gif", name: "明亮睁眼元气" },
          { gif: "fan_01.gif", name: "张臂狂笑炸场（重燃）" },
          { gif: "fan_54.gif", name: "摇滚手势打 Call" }
        ]
      });
    }

    if (url.pathname === "/settings" && req.method === "POST") {
      try {
        const body = await req.json();
        const patch = body?.reset ? { ...DEFAULT_SETTINGS } : (body || {});
        const updated = saveUserSettings(patch);
        refreshMood(Boolean(patch.musicIdleGifs || patch.musicHypeGifs));
        broadcastSnapshot();
        return Response.json({ ok: true, settings: updated });
      } catch (err) {
        return Response.json({ ok: false, error: String(err) }, { status: 400 });
      }
    }

    if (url.pathname === "/update/status" && req.method === "GET") {
      return Response.json({ ok: true, update: appUpdater.getState() });
    }

    if (url.pathname === "/update/check" && req.method === "POST") {
      let force = true;
      try {
        const body = await req.json();
        if (typeof body?.force === "boolean") force = body.force;
      } catch {
        // empty body defaults to force=true
      }
      const state = await runBackgroundUpdateCheck(force);
      return Response.json({ ok: state.status !== "error", update: state, error: state.error });
    }

    if (url.pathname === "/update/install" && req.method === "POST") {
      const result = await appUpdater.downloadAndInstall();
      broadcastSnapshot();
      return Response.json(result, { status: result.ok ? 200 : 400 });
    }

    if (url.pathname === "/github/star" && req.method === "GET") {
      try {
        const status = await getGithubStarStatus(false);
        return Response.json({
          ok: true,
          repo: GITHUB_REPO,
          repoUrl: GITHUB_REPO_URL,
          available: status.available,
          starred: status.starred
        });
      } catch {
        return Response.json({
          ok: true,
          repo: GITHUB_REPO,
          repoUrl: GITHUB_REPO_URL,
          available: false,
          starred: false
        });
      }
    }

    if (url.pathname === "/github/star" && req.method === "POST") {
      try {
        const result = await starGithubRepoIdempotent();
        return Response.json({
          ...result,
          repo: GITHUB_REPO,
          repoUrl: GITHUB_REPO_URL
        });
      } catch {
        return Response.json({
          ok: false,
          starred: false,
          alreadyStarred: false,
          fallbackUrl: GITHUB_REPO_URL,
          repo: GITHUB_REPO,
          repoUrl: GITHUB_REPO_URL
        });
      }
    }

    if (url.pathname === "/memory" && req.method === "GET") {
      return Response.json({
        ok: true,
        notebook: getNotebook(),
        graph: getUnifiedProfileGraph(userSettings.macosKnowledgeGraphEnabled),
        cacheStats: getLlmCacheStats()
      });
    }

    if (url.pathname === "/memory/note" && req.method === "POST") {
      try {
        const body = await req.json();
        const text = String(body?.text || "").trim();
        if (!text) return Response.json({ ok: false, error: "empty note" }, { status: 400 });
        const note = addMemoryNote(body?.tag || "user", text);
        // Append delta on next turn instead of busting live KV-cache prefix!
        queueLlmMemoryDelta(text);
        return Response.json({ ok: true, note, notebook: getNotebook(), cacheStats: getLlmCacheStats() });
      } catch (err) {
        return Response.json({ ok: false, error: String(err) }, { status: 400 });
      }
    }

    if (url.pathname === "/memory/note" && req.method === "DELETE") {
      const id = url.searchParams.get("id") || "";
      const deleted = deleteMemoryNote(id);
      if (deleted) resetLlmSession();
      return Response.json({ ok: deleted, notebook: getNotebook(), cacheStats: getLlmCacheStats() });
    }

    if (url.pathname === "/memory/clear" && req.method === "POST") {
      try {
        const body = await req.json().catch(() => ({}));
        clearMemoryNotes(Boolean(body?.keepUser));
        resetLlmSession();
        return Response.json({ ok: true, notebook: getNotebook(), cacheStats: getLlmCacheStats() });
      } catch (err) {
        return Response.json({ ok: false, error: String(err) }, { status: 400 });
      }
    }

    if (url.pathname === "/memory/reflect" && req.method === "POST") {
      try {
        const body = await req.json().catch(() => ({}));
        const force = body?.force !== false;
        const result = await reflectIntoNotebook(getLlmConfig(), { force });
        if (result.note) {
          broadcast({ type: "bubble", text: `📓 醺儿在小酒本记了一笔：${result.note.text}`, tone: "success", durationMs: 5600 });
        }
        return Response.json({
          ...result,
          notebook: getNotebook(),
          cacheStats: getLlmCacheStats()
        });
      } catch (err) {
        return Response.json({ ok: false, error: String(err) }, { status: 500 });
      }
    }

    if (url.pathname === "/memory/consolidate" && req.method === "POST") {
      try {
        const body = await req.json().catch(() => ({}));
        const result = await consolidateMemoryNotebook(getLlmConfig(), {
          force: body?.force !== false,
          forceDecay: Boolean(body?.forceDecay)
        });
        if (result.ok && result.summary && !wiggleActive) {
          broadcast({ type: "bubble", text: `🧹 小酒本整理好了达令：${result.summary}`, tone: "success", durationMs: 5200 });
        }
        return Response.json({
          ...result,
          notebook: getNotebook(),
          cacheStats: getLlmCacheStats()
        });
      } catch (err) {
        return Response.json({ ok: false, error: String(err) }, { status: 500 });
      }
    }

    if (url.pathname === "/memory/profile" && req.method === "DELETE") {
      const idx = Number(url.searchParams.get("index"));
      const deleted = deleteProfileItem(idx);
      if (deleted) resetLlmSession();
      return Response.json({
        ok: deleted,
        notebook: getNotebook(),
        graph: getUnifiedProfileGraph(userSettings.macosKnowledgeGraphEnabled),
        cacheStats: getLlmCacheStats()
      });
    }

    if (url.pathname === "/memory/iknow/sync" && req.method === "POST") {
      if (userSettings.macosKnowledgeGraphEnabled) {
        const snap = scanMacOsKnowledgeGraph();
        setMacOsKnowledgeSnapshot(snap);
        resetLlmSession();
      } else {
        setMacOsKnowledgeSnapshot(null);
      }
      return Response.json({
        ok: true,
        notebook: getNotebook(),
        graph: getUnifiedProfileGraph(userSettings.macosKnowledgeGraphEnabled),
        cacheStats: getLlmCacheStats()
      });
    }

    if (url.pathname === "/memory/iknow/clear" && req.method === "POST") {
      setMacOsKnowledgeSnapshot(null);
      resetLlmSession();
      return Response.json({
        ok: true,
        notebook: getNotebook(),
        graph: getUnifiedProfileGraph(userSettings.macosKnowledgeGraphEnabled),
        cacheStats: getLlmCacheStats()
      });
    }

    if (url.pathname === "/memory/fact" && req.method === "DELETE") {
      const id = url.searchParams.get("id") || "";
      const dismissed = dismissProfileFact(id);
      if (dismissed) resetLlmSession();
      return Response.json({
        ok: dismissed,
        notebook: getNotebook(),
        graph: getUnifiedProfileGraph(userSettings.macosKnowledgeGraphEnabled),
        cacheStats: getLlmCacheStats()
      });
    }

    if (url.pathname === "/memory/fact/restore" && req.method === "POST") {
      const restored = restoreDismissedProfileFacts();
      if (restored > 0) resetLlmSession();
      return Response.json({
        ok: true,
        restored,
        notebook: getNotebook(),
        graph: getUnifiedProfileGraph(userSettings.macosKnowledgeGraphEnabled),
        cacheStats: getLlmCacheStats()
      });
    }

    if (url.pathname === "/llm/stats" && req.method === "GET") {
      return Response.json({ ok: true, cacheStats: getLlmCacheStats() });
    }

    if (url.pathname === "/llm/models" && req.method === "GET") {
      const cfg = getLlmConfig();
      const base = userSettings.llmBaseUrl.trim();
      const hasKey = Boolean(userSettings.llmApiKey.trim());
      const isLocalUrl = /^https?:\/\/(127\.0\.0\.1|localhost|0\.0\.0\.0|\[::1\])(?::\d+)?/i.test(base);
      const needsKey = Boolean(base && !isLocalUrl && !hasKey);
      const configured = isLlmConfigured(cfg) && !needsKey;
      const source = base ? "custom" : (magpieStatus.connected ? "magpie" : "none");
      const models = isLlmConfigured(cfg) ? await fetchAvailableLlmModels(cfg) : [];
      return Response.json({ ok: true, configured, needsKey, source, models, activeModel: userSettings.llmModel });
    }

    if (url.pathname === "/llm/test" && req.method === "POST") {
      const body = await req.json().catch(() => ({}));
      const cfg = getLlmConfig();
      const base = userSettings.llmBaseUrl.trim();
      const isLocalUrl = /^https?:\/\/(127\.0\.0\.1|localhost|0\.0\.0\.0|\[::1\])(?::\d+)?/i.test(base);
      if (base && !isLocalUrl && !userSettings.llmApiKey.trim()) {
        return Response.json({
          ok: false,
          needsKey: true,
          error: "还差一步：把你的 API 密钥粘贴到上面的输入框里，再点一次「试说一句」即可",
          cacheStats: getLlmCacheStats()
        }, { status: 400 });
      }
      if (!isLlmConfigured(cfg)) {
        const localLine = greetForTimeOfDay();
        broadcast({ type: "bubble", text: localLine, tone: "normal", durationMs: 5200 });
        return Response.json({
          ok: true,
          localOnly: true,
          line: localLine,
          hint: "未配置 AI 也能直接用本地台词～想解锁自由聊天，上面点选一个 AI 服务并填入密钥即可",
          cacheStats: getLlmCacheStats()
        });
      }
      const promptHint = String(body?.hint || "像熟络的酒友一样随口打个招呼，可以结合当前时间或小酒本里的记忆");
      const line = await generateLivingLine(
        cfg,
        {
          eventType: "达令想听醺儿随口说一句",
          eventDetail: promptHint,
          bac,
          mood: currentMood,
          focusedApp: focusedAppName,
          focusedScene: focusedAppScene,
          playingSong: musicState?.playing ? musicState.title : "",
          codingMinutes: Math.floor(codingSeconds / 60),
          todayCostUsd: magpieStatus.todayCostUsd,
          latestModel: magpieStatus.latestModel
        },
        { bypassRateLimit: true, timeoutMs: 8500 }
      );
      if (line) {
        broadcast({ type: "bubble", text: line, tone: "success", durationMs: 5600 });
        return Response.json({ ok: true, line, cacheStats: getLlmCacheStats() });
      }
      return Response.json({ ok: false, error: "模型未响应（请检查接口地址、API 密钥或模型名称）", cacheStats: getLlmCacheStats() }, { status: 502 });
    }

    if (url.pathname === "/timer" && req.method === "POST") {
      try {
        const body = await req.json();
        const action = String(body?.action || "start");
        if (action === "cancel" || action === "stop") {
          const cancelled = durable.cancelTimer(typeof body?.id === "string" ? body.id : "");
          if (cancelled) {
            sendBubble(`已取消「${cancelled.label}」～`, "normal", 2800);
            broadcastSnapshot();
          }
          return Response.json({ ok: true, timer: buildTimerSnapshot() });
        }
        if (action === "pause") {
          durable.pausePomodoro();
          broadcastSnapshot();
          return Response.json({ ok: true, timer: buildTimerSnapshot() });
        }
        if (action === "resume") {
          durable.resumePomodoro();
          broadcastSnapshot();
          return Response.json({ ok: true, timer: buildTimerSnapshot() });
        }
        if (action === "skip") {
          durable.skipPomodoroPhase();
          broadcastSnapshot();
          return Response.json({ ok: true, timer: buildTimerSnapshot() });
        }
        if (action === "start_pomodoro") {
          const pomo = durable.startPomodoro({
            goal: body?.goal || body?.label,
            focusMinutes: typeof body?.focusMinutes === "number" ? body.focusMinutes : 25,
            breakMinutes: typeof body?.breakMinutes === "number" ? body.breakMinutes : 5
          });
          sendBubble(`🍅 已开启番茄钟「${pomo.label}」（${Math.round(pomo.focusSec / 60)} 分钟专注），到点叫你～`, "normal", 3800);
          broadcastSnapshot();
          return Response.json({ ok: true, timer: buildTimerSnapshot() });
        }
        const seconds = Math.max(5, Math.min(12 * 3600, Math.round(Number(body?.seconds || 0))));
        const label = String(body?.label || "倒计时").trim().slice(0, 24) || "倒计时";
        durable.addTimer({ kind: "once", label, delaySeconds: seconds });
        sendBubble(`⏱ 已开始「${label}」倒计时（${formatDurationZh(seconds)}），到点梵醺儿叫你～`, "normal", 3800);
        broadcastSnapshot();
        return Response.json({ ok: true, timer: buildTimerSnapshot() });
      } catch (err) {
        return Response.json({ ok: false, error: String(err) }, { status: 400 });
      }
    }

    if (url.pathname === "/todos" && req.method === "GET") {
      return Response.json({ ok: true, todos: durable.listTodos("all"), timers: durable.listActiveTimers() });
    }

    if (url.pathname === "/receipt" && req.method === "GET") {
      return Response.json({ ok: true, receipt: buildDailyReceipt() });
    }

    if (url.pathname === "/receipt/comment" && req.method === "POST") {
      const rec = buildDailyReceipt();
      const line = await generateLivingLine(
        getLlmConfig(),
        {
          eventType: "准备收工，给今天写一句简短的酒馆收工点评",
          eventDetail: `今日活跃${rec.activeMinutes}分钟，Token ${rec.totalTokens}，花费$${rec.todayCostUsd}，提交${rec.commits}次，报错${rec.errors}次，喝酒${rec.drinks}杯，最常听《${rec.topSong?.title || "无"}》，称号：${rec.rank}`,
          bac,
          mood: currentMood,
          focusedApp: focusedAppName,
          focusedScene: focusedAppScene,
          playingSong: rec.topSong?.title || "",
          codingMinutes: rec.activeMinutes,
          todayCostUsd: rec.todayCostUsd,
          latestModel: rec.topModel
        },
        { bypassRateLimit: true, timeoutMs: 7500 }
      );
      return Response.json({ ok: Boolean(line), comment: line || rec.remark });
    }

    if (url.pathname === "/chat" && req.method === "POST") {
      try {
        const body = await req.json();
        const text = String(body?.text || "").trim();
        if (!text) return Response.json({ ok: false, error: "empty text" }, { status: 400 });

        markActivity();
        const ports = makeToolPorts();
        const result = await chatWithTools(
          getLlmConfig(),
          {
            eventType: "达令主动找醺儿说话",
            eventDetail: text,
            durableHeader: durable.buildContextHeader(),
            bac,
            mood: currentMood,
            focusedApp: focusedAppName,
            focusedScene: focusedAppScene,
            playingSong: musicState?.playing ? musicState.title : "",
            codingMinutes: Math.floor(codingSeconds / 60),
            todayCostUsd: magpieStatus.todayCostUsd,
            latestModel: magpieStatus.latestModel
          },
          text,
          (toolName, toolArgs) => executeTool(toolName, toolArgs, ports),
          durable,
          {
            enabled: Boolean(userSettings.computerUseEnabled),
            cfg: getComputerUseLlmConfig(),
            isAborted: () => computerRuntime.isAborted(),
            beginRun: () => computerRuntime.beginRun(),
            endRun: () => computerRuntime.endRun()
          }
        );

        if (result.ok && result.line) {
          const compactActions = (result.toolActions || []).map((a) => ({
            name: a.name,
            ok: a.ok,
            summary: String(a.summary || "").split("\n")[0].slice(0, 140)
          }));
          broadcast({
            type: "chat_reply",
            text: result.line,
            toolActions: compactActions,
            tone: "success"
          });
        }
        return Response.json({ ...result, reply: result.line, cacheStats: getLlmCacheStats() });
      } catch (err) {
        return Response.json({ ok: false, error: String(err) }, { status: 500 });
      }
    }

    if (url.pathname === "/jump/focus" && req.method === "POST") {
      const body = await req.json().catch(() => ({}));
      const target = resolveFocusJumpTarget(Boolean(body?.allowRecent));
      if (!target) {
        return Response.json({ ok: false, error: "no active jump target" });
      }
      if (activeJumpTarget && activeJumpTarget.id === target.id) {
        activeJumpTarget = null;
      }
      let herdrFocused = false;
      if (target.herdrPaneId) {
        herdrFocused = await focusHerdrPane(target.herdrPaneId);
      }
      broadcastSnapshot();
      return Response.json({ ok: true, target, herdrFocused });
    }

    if (url.pathname === "/jump/clear" && req.method === "POST") {
      activeJumpTarget = null;
      broadcastSnapshot();
      return Response.json({ ok: true });
    }

    // === Bar / Cocktails / Gallery / Achievements / Pandemonium Roulette ===
    if (url.pathname === "/bar/menu" && req.method === "GET") {
      const nb = getNotebook();
      return Response.json({
        ok: true,
        bac: Math.round(bac * 10) / 10,
        cocktails: COCKTAILS.map((c) => ({
          id: c.id,
          name: c.name,
          emoji: c.emoji,
          subtitle: c.subtitle,
          bacDelta: c.bacDelta,
          memeFile: c.memeFile || null,
          orderedCount: nb.collection.orderedCocktails[c.id] || 0
        }))
      });
    }

    if (url.pathname === "/bar/order" && req.method === "POST") {
      try {
        const body = await req.json();
        const cid = String(body?.cocktailId || body?.id || "house_wine");
        const res = orderCocktail(cid, { silent: Boolean(body?.silent), source: "api" });
        return Response.json(res, { status: res.ok ? 200 : 400 });
      } catch (err) {
        return Response.json({ ok: false, error: String(err) }, { status: 400 });
      }
    }

    if (url.pathname === "/gallery" && req.method === "GET") {
      evaluateAchievements();
      return Response.json({ ok: true, gallery: buildGalleryPayload() });
    }

    if (url.pathname === "/gallery/preview" && req.method === "POST") {
      try {
        const body = await req.json();
        const file = String(body?.file || "").trim();
        const item = GALLERY_BY_FILE.get(file);
        if (!item) return Response.json({ ok: false, error: "未找到该图鉴资源" }, { status: 404 });
        recordSeenGif(file);
        if (file === "fan_59.gif") {
          broadcast({ type: "dance_tv", durationMs: 14000 });
          sendBubble(`📺 现场表演「${item.title}」～`, "success", 3800);
        } else if (item.isMeme) {
          showMemeCard(file, `🖼️ ${item.title}`, 6200);
          playSequence([{ mood: "petted", gif: "fan_48.gif", durationMs: 2400 }]);
          sendBubble(`✨ 端出限定梗图「${item.title}」！`, "normal", 4200);
          broadcastSnapshot();
        } else if (item.mainSafe) {
          playSequence([{ mood: item.category === "drunk" ? "idle_drunk" : "petted", gif: file, durationMs: 3600, oneShot: false }]);
          sendBubble(`✨ 现场演绎「${item.title}」— ${item.caption}`, "normal", 4000);
        } else {
          sendBubble(`✨ 「${item.title}」：${item.caption}`, "normal", 4000);
        }
        checkAndAnnounceAchievements(2200);
        return Response.json({ ok: true, item });
      } catch (err) {
        return Response.json({ ok: false, error: String(err) }, { status: 400 });
      }
    }

    if (url.pathname === "/gallery/unlock-all" && req.method === "POST") {
      const added = unlockAllGalleryGifs(GALLERY_CATALOG.map((g) => g.file));
      const newlyUnlocked = checkAndAnnounceAchievements(600);
      return Response.json({ ok: true, added, newlyUnlocked, gallery: buildGalleryPayload() });
    }

    if (url.pathname === "/roulette/state" && req.method === "GET") {
      const nb = getNotebook();
      return Response.json({
        ok: true,
        match: sanitizeRouletteForClient(activeRoulette),
        career: nb.roulette,
        bac: Math.round(bac * 10) / 10
      });
    }

    if (url.pathname === "/roulette/start" && req.method === "POST") {
      activeRoulette = createRouletteMatch();
      recordSeenGifs(["fan_32.gif", "fan_55.gif"]);
      playSequence([{ mood: "petted", gif: "fan_32.gif", durationMs: 2200 }]);
      sendBubble("🎲 万魔殿轮盘拼酒开局啦！达令敢不敢接这第一杯？♪", "normal", 4500);
      broadcastSnapshot();
      return Response.json({
        ok: true,
        match: sanitizeRouletteForClient(activeRoulette),
        career: getNotebook().roulette
      });
    }

    if (url.pathname === "/roulette/action" && req.method === "POST") {
      try {
        const body = await req.json();
        const action = String(body?.action || "");
        if (!activeRoulette) {
          return Response.json({ ok: false, error: "请先开一局轮盘拼酒" }, { status: 400 });
        }

        const applyEffect = (effect: ReturnType<typeof stepPetRouletteTurn>) => {
          if (!effect) return;
          if (effect.seenGifs.length > 0) recordSeenGifs(effect.seenGifs);
          if (effect.bacDelta !== 0) {
            addBac(effect.bacDelta, true);
          }
          if (effect.petSeq && effect.petSeq.length > 0) {
            playSequence(effect.petSeq);
          } else {
            playSequence([{ mood: effect.petMood, gif: effect.petGif, durationMs: 2400 }]);
          }
          sendBubble(effect.bubbleText, effect.bubbleTone, 4600);
          if (effect.matchEnded) {
            recordRouletteResult(effect.matchEnded);
            if (effect.matchEnded === "user") {
              speakLiving(
                "轮盘拼酒输给了达令，彻底被灌翻滚在吧台上",
                "不甘心撒娇嘴硬，说下次一定要把达令喝回来",
                activeRoulette?.petLine || "呜哇…输给达令了，下局一定要喝回来！💫",
                "success",
                5600,
                true
              );
            } else {
              speakLiving(
                "轮盘拼酒赢了达令，把达令灌倒在万魔殿吧台",
                "得意又病娇甜腻地笑，说今晚的灵魂要押在万魔殿陪自己",
                activeRoulette?.petLine || "嘻嘻～赢啦！今晚达令就乖乖留在我身边吧♪ 🍷",
                "ethanol",
                5600,
                true
              );
            }
          }
          checkAndAnnounceAchievements(2200);
          broadcastSnapshot();
        };

        if (action === "use_item") {
          const item = String(body?.item || "") as RouletteItemType;
          const res = applyUserRouletteItem(activeRoulette, item);
          if (!res.ok) return Response.json({ ok: false, error: res.error, match: sanitizeRouletteForClient(activeRoulette) }, { status: 400 });
          if (res.effect) applyEffect(res.effect);
        } else if (action === "drink_self" || action === "drink_pet") {
          const res = applyUserRouletteDrink(activeRoulette, action === "drink_self" ? "self" : "pet");
          if (!res.ok) return Response.json({ ok: false, error: res.error, match: sanitizeRouletteForClient(activeRoulette) }, { status: 400 });
          if (res.effect) applyEffect(res.effect);
        } else if (action === "pet_step") {
          const eff = stepPetRouletteTurn(activeRoulette, bac);
          if (eff) applyEffect(eff);
        } else {
          return Response.json({ ok: false, error: "未知轮盘操作" }, { status: 400 });
        }

        return Response.json({
          ok: true,
          match: sanitizeRouletteForClient(activeRoulette),
          career: getNotebook().roulette
        });
      } catch (err) {
        return Response.json({ ok: false, error: String(err) }, { status: 400 });
      }
    }

    if (url.pathname === "/roulette/decide" && req.method === "POST") {
      try {
        const body = await req.json();
        const topic = String(body?.topic || "纠结决断").trim().slice(0, 40) || "纠结决断";
        const rawOptions = Array.isArray(body?.options) ? body.options : [];
        const options = rawOptions
          .map((x: unknown) => String(x || "").trim().slice(0, 32))
          .filter(Boolean)
          .slice(0, 8);
        if (options.length < 2) {
          return Response.json({ ok: false, error: "至少输入 2 个选项才能转轮盘哦" }, { status: 400 });
        }
        const winnerIndex = Math.floor(Math.random() * options.length);
        const winner = options[winnerIndex];
        recordRouletteDecision(winner);
        recordSeenGifs(["fan_50.gif", "fan_55.gif"]);
        playSequence([
          { mood: "drinking", gif: "fan_06.gif", durationMs: 1400, oneShot: true },
          { mood: "success", gif: "fan_50.gif", durationMs: 2400 }
        ]);
        const fallbackVerdict = `🍷 万魔殿轮盘拍板啦——就选「${winner}」！达令不许反悔哦♪`;
        let verdict = fallbackVerdict;
        if (userSettings.llmEnabled) {
          const line = await generateLivingLine(
            getLlmConfig(),
            {
              eventType: "达令用万魔殿决断轮盘选出了结果",
              eventDetail: `主题：${topic}；候选：${options.join(" / ")}；轮盘最终选定：「${winner}」。请替达令拍板并俏皮点评一句`,
              bac,
              mood: currentMood,
              focusedApp: focusedAppName,
              focusedScene: focusedAppScene,
              playingSong: musicState?.playing ? musicState.title : "",
              codingMinutes: Math.floor(codingSeconds / 60),
              todayCostUsd: magpieStatus.todayCostUsd,
              latestModel: magpieStatus.latestModel
            },
            { bypassRateLimit: true, timeoutMs: 4500 }
          );
          if (line) verdict = line;
        }
        sendBubble(verdict, "success", 5400);
        const newlyUnlocked = checkAndAnnounceAchievements(2200);
        broadcastSnapshot();
        return Response.json({
          ok: true,
          topic,
          options,
          winnerIndex,
          winner,
          verdict,
          newlyUnlocked,
          career: getNotebook().roulette
        });
      } catch (err) {
        return Response.json({ ok: false, error: String(err) }, { status: 400 });
      }
    }

    if (url.pathname === "/roulette.html") {
      return serveFile(path.join(WEB_DIR, "roulette.html"));
    }

    if (url.pathname === "/gallery.html") {
      return serveFile(path.join(WEB_DIR, "gallery.html"));
    }

    if (url.pathname === "/receipt.html") {
      return serveFile(path.join(WEB_DIR, "receipt.html"));
    }

    if (url.pathname === "/settings.html") {
      return serveFile(path.join(WEB_DIR, "settings.html"));
    }

    if (url.pathname === "/" || url.pathname === "/index.html") {
      return serveFile(path.join(WEB_DIR, "index.html"));
    }

    if (url.pathname === "/open-url" && req.method === "POST") {
      try {
        const body = await req.json();
        const raw = String(body?.url || "").trim();
        if (!/^https?:\/\/\S+$/i.test(raw)) {
          return Response.json({ ok: false, error: "invalid url" }, { status: 400 });
        }
        Bun.spawn(["open", raw], { stdout: "ignore", stderr: "ignore" });
        return Response.json({ ok: true });
      } catch (err) {
        return Response.json({ ok: false, error: String(err) }, { status: 400 });
      }
    }

    if (url.pathname === "/style.css" || url.pathname === "/app.js" || url.pathname === "/gif-player.js" || url.pathname === "/answer-card.js") {
      return serveFile(path.join(WEB_DIR, url.pathname.slice(1)));
    }

    if (url.pathname.startsWith("/assets/")) {
      const rel = url.pathname.slice("/assets/".length);
      return serveFile(path.join(ASSETS_DIR, rel));
    }

    // Computer Use local API (shared by built-in pet UI & future external agent / MCP adapters)
    if (url.pathname === "/computer/status" && req.method === "GET") {
      return Response.json(await computerRuntime.status());
    }

    if (url.pathname === "/computer/observe" && req.method === "POST") {
      const body = await req.json().catch(() => ({}));
      const res = await computerRuntime.observe({
        app: typeof body?.app === "string" ? body.app : undefined,
        with_screenshot: body?.with_screenshot === true,
        limit: typeof body?.limit === "number" ? body.limit : 80
      });
      return Response.json(res);
    }

    if (url.pathname === "/computer/act" && req.method === "POST") {
      const body = await req.json().catch(() => ({}));
      const res = await computerRuntime.act(body || {});
      return Response.json(res);
    }

    if (url.pathname === "/computer/confirm" && req.method === "POST") {
      const body = await req.json().catch(() => ({}));
      const id = String(body?.id || "");
      const allow = body?.allow === true || body?.decision === "allow";
      const ok = computerRuntime.resolveConfirmation(id, allow);
      return Response.json({ ok });
    }

    if (url.pathname === "/computer/abort" && req.method === "POST") {
      const body = await req.json().catch(() => ({}));
      const res = await computerRuntime.abort(String(body?.reason || "api_stop"));
      return Response.json(res);
    }

    if (url.pathname === "/computer/bench" && req.method === "POST") {
      const body = await req.json().catch(() => ({}));
      const res = await computerRuntime.bench(
        typeof body?.rounds === "number" ? body.rounds : 15,
        typeof body?.app === "string" ? body.app : undefined
      );
      return Response.json(res);
    }

    return new Response("Not Found", { status: 404 });
  },
  websocket: {
    open(ws: ServerWebSocket<WsRole>) {
      if (ws.data?.role === "host") {
        hostWs = ws;
        computerRuntime.onHostConnected();
        return;
      }
      clients.add(ws);
      if (!seqTimer && !wiggleActive && currentMood.startsWith("idle_")) {
        playSequence([{ mood: "idle_sober", gif: "fan_31.gif", durationMs: 780, oneShot: true }]);
      } else {
        ws.send(JSON.stringify({ type: "snapshot", state: buildSnapshot() }));
      }
      if (!userSettings.onboardingSeen) {
        // Gentle, non-blocking one-time welcome for brand-new users (waits ~2.2s so Magpie probe finishes first)
        setTimeout(() => {
          if (userSettings.onboardingSeen) return;
          saveUserSettings({ onboardingSeen: true });
          if (!isLlmConfigured(getLlmConfig())) {
            sendBubble(
              "初次见面达令♪ 听歌、轮盘、喝酒现在就能玩～想解锁 AI 自由聊天，右键点「偏好设置」填个密钥就行（不填也不影响）🍷",
              "success",
              8500
            );
          } else {
            speakLiving("刚在屏幕边迎候达令上线", "像万魔殿的酒之恶魔见到最爱的达令一样甜俏打招呼，可结合当前时段或小酒本记忆", greetForTimeOfDay(), "normal", 5000);
          }
        }, 2200);
      } else {
        speakLiving("刚在屏幕边迎候达令上线", "像万魔殿的酒之恶魔见到最爱的达令一样甜俏打招呼，可结合当前时段或小酒本记忆", greetForTimeOfDay(), "normal", 5000);
      }
    },
    close(ws: ServerWebSocket<WsRole>) {
      if (ws.data?.role === "host") {
        if (hostWs === ws) hostWs = null;
        for (const [id, pending] of hostPendingRpc.entries()) {
          clearTimeout(pending.timer);
          pending.resolve({ ok: false, error: "host_disconnected" });
          hostPendingRpc.delete(id);
        }
        computerRuntime.onHostDisconnected();
        return;
      }
      clients.delete(ws);
    },
    message(ws: ServerWebSocket<WsRole>, raw) {
      if (ws.data?.role !== "host") return;
      try {
        const text = typeof raw === "string" ? raw : Buffer.from(raw as Uint8Array).toString("utf8");
        const msg = JSON.parse(text);
        if (msg?.type === "cu_res" && msg?.id) {
          const pending = hostPendingRpc.get(String(msg.id));
          if (pending) {
            clearTimeout(pending.timer);
            hostPendingRpc.delete(String(msg.id));
            pending.resolve({ ok: Boolean(msg.ok), data: msg.data, error: msg.error });
          }
          return;
        }
        if (msg?.type === "cu_abort") {
          computerRuntime.onHostAbort(String(msg.reason || "double_escape"), typeof msg.elapsedMs === "number" ? msg.elapsedMs : undefined);
          broadcast({ type: "bubble", text: "收到双击 Esc，立刻停手啦♪", tone: "normal", durationMs: 3200 });
          return;
        }
        if (msg?.type === "cu_hello") {
          computerRuntime.onHostConnected();
        }
      } catch {
        // ignore malformed frame
      }
    }
  }
});

loadBacState();
refreshMood(true);
console.log(`[fan-soule] daemon listening on http://127.0.0.1:${server.port} (restored BAC: ${bac}%)`);
void syncHerdr();
syncT3Code();
void syncMusic();
void syncSystemHealth();
void syncMagpieStatusAndQuota().then(() => syncMagpieUsage());
