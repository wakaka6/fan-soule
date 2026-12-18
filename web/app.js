(() => {
  const $ = (id) => document.getElementById(id);

  const stage = $("stage");
  const mainPetWrap = $("main-pet-wrap");
  const petOverlays = $("pet-overlays");
  const mainPet = $("main-pet");
  const petClip = $("pet-clip");
  const petRig = $("pet-rig");
  const petSprite = $("pet-sprite");
  const petCanvas = $("pet-canvas");
  const petCanvasCtx = petCanvas ? petCanvas.getContext("2d") : null;
  const barLedge = $("bar-ledge");
  const bubble = $("bubble");
  const bubbleText = $("bubble-text");
  const hudBacVal = $("hud-bac-val");
  const hudBacFill = $("hud-bac-fill");
  const hudCtx = $("hud-ctx");
  const hudSit = $("hud-sit");
  const hudStateBadge = $("hud-state-badge");
  const hudMagpie = $("hud-magpie");
  const hudMagpieModel = $("hud-magpie-model");
  const hudMagpieCost = $("hud-magpie-cost");
  const clonesBar = $("clones-bar");
  const ethanolCard = $("ethanol-card");
  const ethanolImg = $("ethanol-img");
  const ethanolTag = ethanolCard?.querySelector(".ethanol-tag");
  const danceTv = $("dance-tv");
  const danceTvImg = $("dance-tv-img");
  const btnDanceClose = $("btn-dance-close");
  const particlesEl = $("particles");
  const contextMenu = $("context-menu");
  const musicPill = $("music-pill");
  const musicTitle = $("music-title");
  const btnMusicPlay = $("btn-music-play");
  const btnMusicNext = $("btn-music-next");
  const timerPill = $("timer-pill");
  const timerIcon = $("timer-icon");
  const timerCountdown = $("timer-countdown");
  const timerLabel = $("timer-label");
  const btnTimerToggle = $("btn-timer-toggle");
  const btnTimerSkip = $("btn-timer-skip");
  const btnTimerCancel = $("btn-timer-cancel");
  const jumpPill = $("jump-pill");
  const jumpLabel = $("jump-label");
  const btnJumpDismiss = $("btn-jump-dismiss");
  const chatBar = $("chat-bar");
  const chatInput = $("chat-input");
  const btnChatSetup = $("btn-chat-setup");

  // Center-screen Full-Body Chat Spotlight elements
  const chatSpotlight = $("chat-spotlight");
  const spotlightBubble = $("spotlight-bubble");
  const spotlightBubbleText = $("spotlight-bubble-text");
  const btnSpotlightSetup = $("btn-spotlight-setup");
  const spotlightHero = $("spotlight-hero");
  const spotlightSprite = $("spotlight-sprite");
  const spotlightForm = $("spotlight-form");
  const spotlightInput = $("spotlight-input");
  const btnSpotlightSend = $("btn-spotlight-send");
  const btnSpotlightClose = $("btn-spotlight-close");

  const wiggleOverlay = $("wiggle-overlay");
  const wiggleRunner = $("wiggle-runner");
  const wiggleSprite = $("wiggle-sprite");
  const wiggleText = $("wiggle-text");
  const btnWiggleDrink = $("btn-wiggle-drink");
  const btnWiggleSnooze = $("btn-wiggle-snooze");

  // In-overlay Pandemonium Bar Counter elements
  const hudEl = $("hud");
  const btnHudBar = $("btn-hud-bar");
  const barStage = $("bar-stage");
  const btnBarTabDuel = $("btn-bar-tab-duel");
  const btnBarTabDecide = $("btn-bar-tab-decide");
  const barCareerBadge = $("bar-career-badge");
  const btnBarGallery = $("btn-bar-gallery");
  const btnBarClose = $("btn-bar-close");
  const barSpeechText = $("bar-speech-text");
  const barWingLeft = $("bar-wing-left");
  const barWingRight = $("bar-wing-right");
  const barUserTurn = $("bar-user-turn");
  const barPetTurn = $("bar-pet-turn");
  const barUserHp = $("bar-user-hp");
  const barPetHp = $("bar-pet-hp");
  const barUserItems = $("bar-user-items");
  const barBacVal = $("bar-bac-val");
  const barBacFill = $("bar-bac-fill");
  const barPetItemsBadge = $("bar-pet-items-badge");
  const barDealerWrap = $("bar-dealer-wrap");
  const barPetSprite = $("bar-pet-sprite");
  const barTossFx = $("bar-toss-fx");
  const barParticles = $("bar-particles");
  const barDuelView = $("bar-duel-view");
  const barDecideView = $("bar-decide-view");
  const barRoundLabel = $("bar-round-label");
  const barCntLive = $("bar-cnt-live");
  const barCntBlank = $("bar-cnt-blank");
  const barCupsRow = $("bar-cups-row");
  const barStartWrap = $("bar-start-wrap");
  const btnBarStart = $("btn-bar-start");
  const barActionWrap = $("bar-action-wrap");
  const btnBarSelf = $("btn-bar-self");
  const btnBarPet = $("btn-bar-pet");
  const barOutcome = $("bar-outcome");
  const barWheelSvg = $("bar-wheel-svg");
  const barDecOptions = $("bar-dec-options");
  const btnBarSpin = $("btn-bar-spin");
  const barDecVerdict = $("bar-dec-verdict");

  let barOpen = false;
  let barMatch = null;
  let barBusy = false;
  let barLastRound = 0;
  let barWheelAngle = 0;
  let barTossTimer = null;

  let chatSpotlightOpen = false;
  let spotlightBusy = false;
  let spotlightReadyFallbackTimer = null;
  let spotlightAutoCloseTimer = null;

  // Live Mac physical sensor state pushed from native Swift PhysicalSensorHub
  const sensors = {
    enabled: true,
    lidAngle: null,
    brightness: null,
    thermalState: "nominal",
    batteryTempC: null,
    isDimAmbient: false,
    isOverheating: false,
    forcePressure: 0,
    forceStage: 0,
    nextHeatParticleAt: 0
  };

  const STATE_LABELS = {
    peek: "偷窥中",
    idle_sober: "清醒监工",
    idle_tipsy: "微醺摸鱼",
    idle_drunk: "喝上头了",
    thinking: "托腮思考",
    thinking_deep: "托腮犯困",
    long_thinking: "贴边蠕动",
    tool_calling: "疯狂施工",
    waiting_approval: "等你审批",
    success: "全绿干杯",
    error: "爆红雷劈",
    deadpan: "死鱼眼",
    fatal: "灵魂出窍",
    dizzy: "看醉了",
    drinking: "咕嘟喝酒",
    ethanol: "生命之水!",
    petted: "诶嘿嘿",
    sleepy: "熬夜劝睡",
    wiggle_break: "防久坐蠕动",
    music_rock: "摇滚打call",
    music_chill: "微醺听歌",
    music_emo: "深夜听歌",
    music_groove: "踩点摇摆",
    scene_coding: "代码监工",
    scene_review: "审查 PR",
    scene_research: "查资料中",
    scene_chat: "吃瓜围观",
    scene_browser: "摸鱼冲浪",
    scene_media: "追剧听歌",
    scene_design_write: "静静欣赏",
    scene_game: "游戏助威",
    afk_sleep: "打盹中"
  };

  let state = {
    mood: "idle_sober",
    gif: "fan_33.gif",
    animSeq: 1,
    isOneShot: false,
    bac: 0,
    contextPct: null,
    codingMinutes: 0,
    ethanolWarning: false,
    wiggleActive: false,
    wiggleMessage: "",
    clones: [],
    music: { enabled: true, playing: false, app: "", title: "", artist: "", vibe: "groove", bpm: 114 },
    effectiveMode: "focused_bar",
    anchorMode: "focused",
    fullscreenPolicy: "bottom_peek",
    hasSupport: true,
    surface: "window_outer_top",
    settings: {
      anchorMode: "focused",
      fullscreenPolicy: "bottom_peek",
      scale: 1.0,
      wigglePatrol: false,
      crawlSpeed: 48,
      crawlIntervalSec: 45,
      wiggleGifs: ["fan_57.gif", "fan_58.gif"],
      dragEffects: true,
      musicEnabled: true,
      musicGrooveIntensity: 1.0,
      bubblesEnabled: true
    }
  };

  // Same-scale upright flustered/surprised expressions only — zero jarring shape morph while dragging!
  const DRAG_GIFS = ["fan_49.gif", "fan_40.gif"];
  const DRAG_LINES = [
    "诶诶，达令突然拎着我要去哪呀～？",
    "别晃嘛亲爱的，我手里的烈酒要洒啦♪",
    "嘿嘿，达令想把我藏到哪个窗口边上呀？"
  ];
  // GIFs that require a horizontal desk/floor edge (never on a vertical side wall!)
  const HORIZONTAL_ONLY_GIFS = new Set([
    "fan_12.gif", "fan_13.gif", "fan_20.gif", "fan_21.gif",
    "fan_25.gif", "fan_27.gif", "fan_30.gif", "fan_52.gif",
    "fan_56.gif", "fan_57.gif", "fan_58.gif", "fan_51.gif", "fan_00.gif"
  ]);
  // Real edge-wiggle GIFs — STRICTLY allowed ONLY while actively crawling along a real supported horizontal edge!
  const WIGGLE_ONLY_GIFS = new Set(["fan_57.gif", "fan_58.gif", "fan_51.gif", "fan_00.gif"]);
  // Disembodied props / opaque-bg video — NEVER allowed on main transparent sprite!
  const NEVER_MAIN_GIFS = new Set(["fan_55.gif", "fan_59.gif"]);
  let activeCrawlGif = null;
  let activeDragGif = null;
  let hostSettingsSynced = false;
  let lastAppliedOneShotSeq = 0;
  let danceTvTimer = null;

  let bubbleTimer = null;
  let bubbleVisible = false;
  let wiggleRaf = null;
  let wiggleX = 40;
  let wiggleDir = 1;
  let wigglePhase = 0;
  let lastHitReport = 0;
  let lastHitSignature = "";

  // ===========================
  // Grounded Half-Body Spring Physics
  // ===========================
  class Spring {
    constructor(val, stiffness = 240, damping = 18) {
      this.val = val;
      this.target = val;
      this.vel = 0;
      this.stiffness = stiffness;
      this.damping = damping;
    }
    step(dt) {
      const force = (this.target - this.val) * this.stiffness;
      const damp = -this.vel * this.damping;
      this.vel += (force + damp) * dt;
      this.val += this.vel * dt;
      return this.val;
    }
    impulse(v) {
      this.vel += v;
    }
  }

  const phys = {
    y: new Spring(0, 260, 17),       // micro-bounce (clamped inside bottom bleed!)
    duckY: new Spring(0, 170, 19),   // duck behind bottom/wall bezel (0 = full, +88 = tucked)
    sx: new Spring(1, 280, 17),
    sy: new Spring(1, 280, 17),
    rot: new Spring(0, 190, 15),
    facing: new Spring(1, 260, 21)
  };

  const life = {
    patrolX: 0,
    patrolTargetX: 0,
    patrolState: "rest",   // "rest" | "walk" | "crawl"
    patrolDir: -1,
    wigglePatrol: false,
    nextPatrolAt: performance.now() + 28000,
    stepPhase: 0,
    walkSpeed: 48,

    // Bezel tuck / peek state (shared by bottom_peek, side_peek, edge_right!)
    isHovered: false,
    popoutUntil: 0,
    curiousPeekUntil: 0,
    nextCuriousPeekAt: performance.now() + 14000,
    isTucked: false,

    // Playful duck-and-pop-up ("藏猫猫钻底冒头")
    peekabooUntil: 0,
    shyDuckUntil: 0,

    // Cursor tracking from native host
    cursorX: -9999,
    cursorY: -9999,
    cursorVx: 0,
    cursorVy: 0,
    cursorInside: false,
    cursorSeenAt: 0,

    // Dragging dangle state
    dragging: false,
    dragTiltTarget: 0,
    dragStretchY: 0,
    lastDragParticleAt: 0,
    lastDragBubbleAt: 0,

    // Periodic attention bobs, hiccups & natural autonomous glances
    nextApprovalBobAt: 0,
    nextHiccupAt: performance.now() + 7000,
    nextIdleQuirkAt: performance.now() + 14000,
    nextGlanceAt: performance.now() + 9000,
    glanceUntil: 0,
    glanceTilt: 0,

    // Hover head-pat ("摸头杀") stroke tracking
    patLastX: 0,
    patLastDir: 0,
    patStrokes: [],
    patCooldownUntil: 0,

    // Real-time CoreAudio BTrack (vDSP FFT + Comb-Filter) beat clock state
    musicPlayingSent: false,
    audioLive: false,
    audioSeenAt: 0,
    audioLevel: 0,
    audioBass: 0,
    audioBeat: 0,
    audioBpm: 120,
    audioConfidence: 0,
    audioEnergySmooth: 0,
    audioSwayPhase: 0,
    beatIntervals: [],
    liveBeatMs: 500,
    beatPhase: 0,
    beatCount: 0,
    beatEnv: 0,
    lastBeatHitAt: 0,
    lastMusicTrackKey: "",
    audioHypeUntil: 0,
    audioHypeGif: null,
    musicStage: "anchor",    // "anchor" | "bridge" | "hype"
    musicStageUntil: 0,
    musicPhraseIdx: 0,
    musicNextFlipAt: 0,
    musicNextSwapAt: 0,
    musicPendingBeat: false,
    lastBeatImpulseAt: 0,
    lastAudioParticleAt: 0,

    // Poke combo tracking
    pokeTimes: [],
    lastClickAt: 0
  };

  function postBridge(msg) {
    try {
      window.webkit?.messageHandlers?.fanBridge?.postMessage(msg);
    } catch {
      // Browser preview fallback
    }
  }

  function postEvent(type, extra = {}) {
    fetch("/event", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type, source: "ui", ...extra })
    }).catch(() => {});
  }

  function spawnParticles(emojis = ["🍷", "✨"], count = 4) {
    const sideMode = isSideWallMode();
    for (let i = 0; i < count; i++) {
      const span = document.createElement("span");
      span.className = "particle";
      span.textContent = emojis[Math.floor(Math.random() * emojis.length)];
      if (sideMode) {
        span.style.left = `${16 + Math.random() * 68}px`;
        span.style.bottom = `${74 + Math.random() * 64}px`;
      } else {
        span.style.left = `${44 + Math.random() * 92}px`;
        span.style.bottom = `${58 + Math.random() * 52}px`;
      }
      span.style.setProperty("--drift-x", `${Math.round((Math.random() - 0.5) * 46)}px`);
      span.style.setProperty("--drift-rot", `${Math.round((Math.random() - 0.5) * 34)}deg`);
      span.style.animationDelay = `${i * 55}ms`;
      particlesEl.appendChild(span);
      setTimeout(() => span.remove(), 1100);
    }
  }

  // Grounded squash & stretch (waist always stays hidden below clip horizon!)
  function triggerSquash(sx = 1.13, sy = 0.88, liftVel = -95, rotImpulse = 0) {
    phys.sx.val = sx;
    phys.sy.val = sy;
    phys.y.impulse(liftVel);
    if (rotImpulse) phys.rot.impulse(rotImpulse);
  }

  // Cute duck-down behind desk/bezel then pop right back up!
  function triggerPeekaboo(diveMs = 240) {
    life.peekabooUntil = performance.now() + diveMs;
    setTimeout(() => {
      triggerSquash(0.92, 1.12, -120, (Math.random() - 0.5) * 90);
      spawnParticles(["🍷", "✨", "🌟", "💗"], 6);
    }, diveMs + 30);
  }

  function summonPeekPopout(durationMs = 5200) {
    const until = performance.now() + durationMs;
    if (until > life.popoutUntil) {
      life.popoutUntil = until;
    }
  }

  function syncOverlayPlacement() {
    if (!petOverlays || isSideWallMode()) {
      document.body.classList.remove("overlays-beside");
      return;
    }
    const vh = window.innerHeight || 320;
    const vw = window.innerWidth || 450;
    const petH = mainPet ? Math.max(136, mainPet.offsetHeight) : 158;
    const availAbove = vh - petH - 6;
    const overlaysH = petOverlays.offsetHeight || 0;
    const canFitBeside = vw >= 330;
    const wasBeside = document.body.classList.contains("overlays-beside");
    // Hysteresis prevents layout flip-flopping when overlaysH sits near availAbove
    const thresh = wasBeside ? Math.max(0, availAbove - 24) : availAbove;
    const needBeside = canFitBeside && (vh < 252 || (overlaysH > 0 && overlaysH > thresh));
    if (needBeside !== wasBeside) {
      document.body.classList.toggle("overlays-beside", needBeside);
    }
  }

  function showBubble(text, tone = "normal", durationMs = 5200) {
    if (!text) return;
    bubbleText.textContent = text;
    bubble.className = "";
    if (tone && tone !== "normal") {
      bubble.classList.add(`tone-${tone}`);
    }
    bubble.classList.remove("hidden");
    bubbleVisible = true;
    summonPeekPopout(Math.max(durationMs, 4200));
    triggerSquash(1.06, 0.95, -55);

    clearTimeout(bubbleTimer);
    bubbleTimer = setTimeout(() => {
      bubble.classList.add("hidden");
      bubbleVisible = false;
      syncOverlayPlacement();
      reportHitRects(true);
    }, durationMs);
    syncOverlayPlacement();
    requestAnimationFrame(() => {
      syncOverlayPlacement();
      reportHitRects(true);
    });
  }

  function hideBubble() {
    clearTimeout(bubbleTimer);
    bubble?.classList.add("hidden");
    bubbleVisible = false;
  }

  function applyState(snap) {
    const prevMood = state.mood;
    const prevGif = state.gif;
    const prevWiggle = state.wiggleActive;
    state = { ...state, ...snap };

    if (snap.settings) {
      const prevBossKey = state.settings?.bossHotkey;
      const prevChatKey = state.settings?.chatHotkey;
      const prevJumpKey = state.settings?.jumpHotkey;
      const prevWindowEdge = state.settings?.windowEdge;
      const prevPhys = state.settings?.physicalSensorsEnabled;
      const prevSpot = state.settings?.chatSpotlight;
      const prevIdleGifs = Array.isArray(state.settings?.musicIdleGifs) ? [...state.settings.musicIdleGifs] : [];
      const prevHypeGifs = Array.isArray(state.settings?.musicHypeGifs) ? [...state.settings.musicHypeGifs] : [];
      const wasSynced = hostSettingsSynced;
      state.settings = { ...state.settings, ...snap.settings };
      const nextIdleGifs = Array.isArray(state.settings?.musicIdleGifs) ? state.settings.musicIdleGifs : [];
      const nextHypeGifs = Array.isArray(state.settings?.musicHypeGifs) ? state.settings.musicHypeGifs : [];
      const idlePoolChanged = wasSynced && prevIdleGifs.join(",") !== nextIdleGifs.join(",");
      const hypePoolChanged = wasSynced && prevHypeGifs.join(",") !== nextHypeGifs.join(",");
      if (idlePoolChanged || hypePoolChanged) {
        prewarmMusicGifs();
        if (state.music?.playing && state.mood.startsWith("music_") && !activeDragGif && !activeCrawlGif) {
          const addedIdle = idlePoolChanged ? nextIdleGifs.filter((g) => !prevIdleGifs.includes(g)) : [];
          const addedHype = hypePoolChanged ? nextHypeGifs.filter((g) => !prevHypeGifs.includes(g)) : [];
          const previewGif = addedHype[0] || addedIdle[0] || null;
          if (previewGif) {
            // Immediately preview the newly checked expression so user gets instant visual confirmation!
            life.musicStage = addedHype.length > 0 ? "hype" : "anchor";
            life.musicStageUntil = performance.now() + 6500;
            life.musicNextSwapAt = performance.now() + 5500;
            setMusicHypeGif(previewGif, { forceRestart: true, flipSide: false });
          } else {
            // If current sprite was just unchecked from the active pool, switch away immediately!
            const activePool = life.musicStage === "hype" ? getMusicHypePool() : getMusicIdlePool();
            if (life.audioHypeGif && !activePool.includes(life.audioHypeGif)) {
              life.musicNextSwapAt = performance.now() + 5500;
              setMusicHypeGif(activePool[0] || getMusicAnchorGif(), { forceRestart: true, flipSide: false });
            }
          }
        }
      }
      life.wigglePatrol = Boolean(state.settings.wigglePatrol);
      sensors.enabled = state.settings.physicalSensorsEnabled !== false;
      if (!sensors.enabled) {
        document.body.classList.remove("sensor-dim-ambient", "sensor-overheat");
      }
      if (typeof snap.settings.windowXRatio === "number" && Number.isFinite(snap.settings.windowXRatio)) {
        const nextRatio = Math.min(1, Math.max(0, snap.settings.windowXRatio));
        const changed = !wasSynced || Math.abs(nextRatio - (life.preferredXRatio ?? 1)) > 0.02;
        life.preferredXRatio = nextRatio;
        if (changed && !life.dragging && life.patrolState === "rest" && isWidePatrolMode()) {
          window.__fanSnapRatio?.(nextRatio);
        }
      }
      if (
        !hostSettingsSynced ||
        (typeof snap.settings.physicalSensorsEnabled === "boolean" && snap.settings.physicalSensorsEnabled !== prevPhys) ||
        (typeof snap.settings.chatSpotlight === "boolean" && snap.settings.chatSpotlight !== prevSpot) ||
        (typeof snap.settings.windowEdge === "string" && snap.settings.windowEdge !== prevWindowEdge) ||
        (typeof snap.settings.bossHotkey === "string" && snap.settings.bossHotkey !== prevBossKey) ||
        (typeof snap.settings.chatHotkey === "string" && snap.settings.chatHotkey !== prevChatKey) ||
        (typeof snap.settings.jumpHotkey === "string" && snap.settings.jumpHotkey !== prevJumpKey)
      ) {
        hostSettingsSynced = true;
        postBridge({ type: "applySettings", settings: state.settings });
      }
    }

    if (snap.computerUse) {
      renderComputerUseState(snap.computerUse);
    }

    // Only touch src when changed (or force Frame-0 restart for new one-shot sequences!)
    const musicHypeOverride = (state.mood.startsWith("music_") && life.audioHypeGif) ? life.audioHypeGif : null;
    const desiredGif = activeDragGif || activeCrawlGif || musicHypeOverride || state.gif || "fan_33.gif";
    const forceOneShotSeq = (!activeDragGif && !activeCrawlGif && state.isOneShot && state.animSeq !== lastAppliedOneShotSeq)
      ? state.animSeq
      : null;
    if (applySprite(desiredGif, forceOneShotSeq)) {
      if (forceOneShotSeq) lastAppliedOneShotSeq = forceOneShotSeq;
      if (prevGif !== state.gif && !activeCrawlGif && !activeDragGif) {
        triggerSquash(1.04, 0.96, -24);
      }
    }
    if (chatSpotlightOpen && !spotlightBusy && snap.gif && spotlightSprite) {
      const nextUrl = `/assets/gifs/${snap.gif}`;
      if (!spotlightSprite.src.endsWith(nextUrl)) {
        spotlightSprite.src = nextUrl;
        bounceSpotlightHero();
      }
    }

    document.body.classList.remove("bac-tipsy", "bac-drunk", "bac-lifewater", "state-error", "state-fatal", "state-success");
    if (state.bac >= 90) document.body.classList.add("bac-lifewater", "bac-drunk");
    else if (state.bac >= 70) document.body.classList.add("bac-drunk");
    else if (state.bac >= 35) document.body.classList.add("bac-tipsy");

    if (state.mood === "error") document.body.classList.add("state-error");
    if (state.mood === "fatal") document.body.classList.add("state-fatal");
    if (state.mood === "success") document.body.classList.add("state-success");

    // HUD
    const bacRounded = Math.min(99.5, Math.max(0, Number(state.bac || 0)));
    hudBacVal.textContent = `${bacRounded.toFixed(bacRounded >= 99 ? 1 : 0)}%`;
    hudBacFill.style.width = `${Math.min(100, bacRounded)}%`;
    if (bacRounded >= 85) {
      hudBacFill.style.background = "linear-gradient(90deg, #ffb86c, #ff5555)";
    } else if (bacRounded >= 35) {
      hudBacFill.style.background = "linear-gradient(90deg, #ff79c6, #ffb86c)";
    } else {
      hudBacFill.style.background = "linear-gradient(90deg, #ff9ece, #bd93f9)";
    }
    hudCtx.textContent = state.contextPct != null ? `Ctx ${Math.round(state.contextPct)}%` : "Ctx --";
    hudSit.textContent = `⏱ ${Math.floor(state.codingMinutes || 0)}m`;
    hudStateBadge.textContent = STATE_LABELS[state.mood] || state.mood;

    // Magpie live gateway row in Hover HUD (hidden when Magpie isn't running)
    if (hudMagpie) {
      const mp = state.magpie;
      if (mp && mp.connected) {
        const modelShort = (mp.latestModel || "Magpie").split("/").pop().slice(0, 14);
        hudMagpieModel.textContent = `🐦 ${modelShort}`;
        const low = Array.isArray(mp.lowQuotas) && mp.lowQuotas.length > 0 ? mp.lowQuotas[0] : null;
        if (low) {
          hudMagpieCost.textContent = `⚠️${low.remainingPct}%`;
          hudMagpie.classList.add("quota-warn");
        } else {
          hudMagpieCost.textContent = `$${Number(mp.todayCostUsd || 0).toFixed(2)}`;
          hudMagpie.classList.remove("quota-warn");
        }
        hudMagpie.classList.remove("hidden");
      } else {
        hudMagpie.classList.add("hidden");
      }
    }

    // Floating Meme Card (99.5% life water / cola mix / iced tea / gallery meme preview)
    const mc = state.memeCard || (state.ethanolWarning ? { file: "fan_62.jpg", tag: "🧪 生命之水 99.5% · 该醒酒了!" } : null);
    if (mc && mc.file) {
      const targetSrc = `/assets/gifs/${mc.file}`;
      if (ethanolImg && ethanolImg.dataset.file !== mc.file) {
        ethanolImg.dataset.file = mc.file;
        ethanolImg.src = targetSrc;
      }
      if (ethanolTag) ethanolTag.textContent = mc.tag || "生命之水 99.5% · 该醒酒了!";
      ethanolCard.dataset.file = mc.file;
      ethanolCard.classList.remove("hidden");
    } else {
      ethanolCard.classList.add("hidden");
    }

    // Mood-change grounded physical reactions
    if (prevMood !== state.mood) {
      if (state.mood === "success") {
        triggerSquash(0.93, 1.11, -110, 95);
        spawnParticles(["🎉", "🍷", "✨"], 6);
        summonPeekPopout(5000);
      } else if (state.mood === "drinking") {
        triggerSquash(1.1, 0.91, -75, -55);
        spawnParticles(["🍷", "🫧", "💗"], 5);
        summonPeekPopout(4600);
      } else if (state.mood === "ethanol") {
        triggerSquash(1.18, 0.84, -120, 140);
        spawnParticles(["🔥", "🧪", "⚡"], 7);
        summonPeekPopout(6800);
      } else if (state.mood === "error" || state.mood === "fatal") {
        // Sudden startled recoil down into the edge, then shiver!
        triggerSquash(1.18, 0.84, 95, -180);
        spawnParticles(["⚡", "💥", "💦"], 5);
        summonPeekPopout(5600);
      } else if (state.mood === "waiting_approval") {
        triggerSquash(0.94, 1.09, -105);
        summonPeekPopout(7500);
      } else if (state.mood === "petted") {
        triggerSquash(1.14, 0.87, -85, 65);
        spawnParticles(["💗", "✨", "🌸"], 5);
      } else if (state.mood === "dizzy") {
        triggerSquash(1.14, 0.88, -60, 170);
        spawnParticles(["💫", "🍷"], 5);
        summonPeekPopout(5200);
      }
    }

    renderClones(state.clones || []);

    // Music sync visual state
    const m = state.music || { playing: false };
    const isNowPlaying = Boolean(m.playing && m.title);
    if (isNowPlaying !== life.musicPlayingSent) {
      life.musicPlayingSent = isNowPlaying;
      postBridge({ type: "musicPlaying", playing: isNowPlaying });
      if (!isNowPlaying) {
        life.audioLive = false;
        life.audioEnergySmooth = 0;
        life.audioHypeGif = null;
        life.musicStage = "anchor";
        life.musicStageUntil = 0;
        life.musicPhraseIdx = 0;
        life.musicPendingBeat = false;
        deactivateMusicCanvas();
        document.body.classList.remove("audio-live");
        document.documentElement.style.setProperty("--audio-glow", "0");
      } else {
        prewarmMusicGifs();
      }
    }
    document.body.classList.remove("music-playing", "music-rock", "music-chill", "music-emo", "music-groove");
    if (isNowPlaying) {
      const bpm = Math.min(180, Math.max(60, Number(m.bpm || 114)));
      const beatMs = Math.round(60000 / bpm);
      const trackKey = `${m.app || ""}:${m.title || ""}:${m.artist || ""}`;
      if (trackKey !== life.lastMusicTrackKey) {
        life.lastMusicTrackKey = trackKey;
        life.beatIntervals = [];
        life.liveBeatMs = beatMs;
        life.beatPhase = 0;
        life.beatEnv = 0;
      }
      document.documentElement.style.setProperty("--beat-ms", `${beatMs}ms`);
      document.body.classList.add("music-playing", `music-${m.vibe || "groove"}`);
      musicTitle.textContent = m.artist ? `${m.title} · ${m.artist}` : m.title;
      musicPill.classList.remove("hidden");
    } else {
      life.lastMusicTrackKey = "";
      musicPill.classList.add("hidden");
    }

    // Durable bubble countdown & Pomodoro workflow pill
    const tm = state.timer || { active: false };
    if (timerPill && tm.active && (tm.remainingSec > 0 || tm.paused)) {
      const s = Math.max(0, Math.floor(tm.remainingSec || 0));
      const h = Math.floor(s / 3600);
      const m = Math.floor((s % 3600) / 60);
      const sec = s % 60;
      timerCountdown.textContent = h > 0
        ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`
        : `${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;

      const isPomo = tm.kind === "pomodoro";
      if (timerIcon) {
        timerIcon.textContent = !isPomo ? "⏱" : tm.paused ? "⏸" : (tm.phase === "focus" ? "🍅" : "☕");
      }
      const phaseTag = isPomo
        ? (tm.phase === "focus" ? `专注#${tm.round || 1}` : (tm.phase === "long_break" ? "长休" : "休息"))
        : "";
      const extraTag = tm.extraCount > 0 ? ` +${tm.extraCount}` : "";
      const baseLbl = tm.label && tm.label !== "番茄钟" ? `${phaseTag}·${tm.label}` : (phaseTag || tm.label || "");
      timerLabel.textContent = `${baseLbl}${extraTag}`;
      if (btnTimerToggle) {
        btnTimerToggle.classList.toggle("hidden", !isPomo);
        btnTimerToggle.textContent = tm.paused ? "▶" : "⏸";
        btnTimerToggle.title = tm.paused ? "继续番茄钟" : "暂停番茄钟";
      }
      if (btnTimerSkip) {
        btnTimerSkip.classList.toggle("hidden", !isPomo);
      }
      timerPill.classList.remove("hidden");
    } else if (timerPill) {
      timerPill.classList.add("hidden");
    }

    // 1-click jump-to-finished-window pill
    const jt = state.jumpTarget || null;
    if (jumpPill) {
      jumpPill.classList.remove("reason-done", "reason-blocked", "reason-error");
      if (jt && jt.label) {
        jumpLabel.textContent = `点我切回 · ${jt.label}`;
        jumpPill.classList.add(`reason-${jt.reason || "done"}`);
        jumpPill.classList.remove("hidden");
        document.body.classList.add("has-jump-target");
        summonPeekPopout(8000);
      } else {
        jumpPill.classList.add("hidden");
        document.body.classList.remove("has-jump-target");
      }
    }

    if (state.wiggleActive !== prevWiggle) {
      setWiggleActive(Boolean(state.wiggleActive), state.wiggleMessage);
    } else if (state.wiggleActive && state.wiggleMessage) {
      wiggleText.textContent = state.wiggleMessage;
    }

    if (snap.update) {
      const updKey = `${snap.update.hasUpdate ? 1 : 0}:${snap.update.latestVersion || ""}`;
      if (updKey !== window.__fanLastUpdateBadgeKey) {
        window.__fanLastUpdateBadgeKey = updKey;
        postBridge({
          type: "updateState",
          hasUpdate: Boolean(snap.update.hasUpdate),
          latestVersion: snap.update.latestVersion || ""
        });
      }
    }

    reportHitRects(true);
  }

  function renderClones() {
    // Global single-pet mode: never render duplicate mini Fan Xun'er clones
    if (clonesBar && clonesBar.children.length > 0) {
      clonesBar.innerHTML = "";
    }
  }

  // ===========================
  // Mode Helpers & Visible Rect Math
  // ===========================
  function isWidePatrolMode() {
    return state.effectiveMode === "focused_bar" || state.effectiveMode === "kitty_bar" || state.effectiveMode === "dock_bottom";
  }

  // Wiggling / crawling is STRICTLY allowed ONLY on a real horizontal window/dialog/dock support rim!
  function canCrawlOnSupport() {
    if (!state.hasSupport) return false;
    if (!isWidePatrolMode()) return false;
    if (state.effectiveMode === "free") return false;
    if (maxPatrolLeftPx() < 110) return false;
    return true;
  }

  function resolveContextSafeGif(candidate) {
    let g = candidate || "fan_33.gif";
    // Permanently block disembodied hands & opaque-bg video from main sprite
    if (NEVER_MAIN_GIFS.has(g)) {
      return "fan_33.gif";
    }
    // NEVER show wiggle GIFs when standing still or when there is no real window/dialog support!
    if (WIGGLE_ONLY_GIFS.has(g) && (life.patrolState !== "crawl" || !canCrawlOnSupport())) {
      if (state.mood === "long_thinking" || state.mood === "thinking" || state.mood === "thinking_deep") {
        return isSideWallMode() ? "fan_42.gif" : "fan_27.gif";
      }
      return state.bac >= 70 ? "fan_37.gif" : "fan_33.gif";
    }
    // On vertical side walls, never show flat-on-desk / floor-fall / pancake sprites!
    if (isSideWallMode() && HORIZONTAL_ONLY_GIFS.has(g)) {
      if (state.mood === "thinking" || state.mood === "thinking_deep" || state.mood === "long_thinking" || state.mood === "tool_calling") {
        return "fan_42.gif";
      }
      if (state.mood === "scene_design_write" || state.mood === "scene_research") {
        return "fan_38.gif";
      }
      if (state.mood === "error" || state.mood === "dizzy") {
        return "fan_46.gif";
      }
      return state.bac >= 70 ? "fan_37.gif" : "fan_33.gif";
    }
    return g;
  }

  // Variable-speed Canvas GIF frame player (active during music so GIF frame rate scales with real audio!)
  const canvasPlayer = {
    active: false,
    url: "",
    decoded: null,
    frameIdx: 0,
    elapsedMs: 0,
    speedSmooth: 0.6,
    beatBoostUntil: 0,
    loadSeq: 0
  };

  function drawCanvasFrame(decoded, idx) {
    if (!petCanvas || !petCanvasCtx || !decoded || !decoded.frames.length) return;
    const f = decoded.frames[idx % decoded.frames.length];
    if (petCanvas.width !== decoded.width || petCanvas.height !== decoded.height) {
      petCanvas.width = decoded.width;
      petCanvas.height = decoded.height;
    }
    petCanvasCtx.clearRect(0, 0, decoded.width, decoded.height);
    petCanvasCtx.drawImage(f.canvas, 0, 0);
  }

  function deactivateMusicCanvas() {
    if (!canvasPlayer.active) return;
    canvasPlayer.active = false;
    canvasPlayer.url = "";
    canvasPlayer.decoded = null;
    if (petCanvas) petCanvas.classList.add("hidden");
    if (petSprite) petSprite.classList.remove("hidden");
  }

  function activateMusicCanvas(basePath, restart = false) {
    if (!petCanvas || !petCanvasCtx || !window.FanGifPlayer) {
      deactivateMusicCanvas();
      return false;
    }
    if (canvasPlayer.active && canvasPlayer.url === basePath && canvasPlayer.decoded) {
      if (restart) {
        canvasPlayer.frameIdx = 0;
        canvasPlayer.elapsedMs = 0;
        drawCanvasFrame(canvasPlayer.decoded, 0);
      }
      return true;
    }

    const cached = window.FanGifPlayer.getCached(basePath);
    if (cached && cached.frames.length > 0) {
      canvasPlayer.url = basePath;
      canvasPlayer.decoded = cached;
      canvasPlayer.frameIdx = 0;
      canvasPlayer.elapsedMs = 0;
      canvasPlayer.active = true;
      drawCanvasFrame(cached, 0);
      petSprite.classList.add("hidden");
      petCanvas.classList.remove("hidden");
      return true;
    }

    // Load asynchronously; keep <img> visible until decoded (~4ms), then swap cleanly to Canvas!
    const seq = ++canvasPlayer.loadSeq;
    canvasPlayer.url = basePath;
    window.FanGifPlayer.load(basePath).then((decoded) => {
      if (seq !== canvasPlayer.loadSeq || !decoded || !decoded.frames.length) return;
      if (!state.music?.playing || !state.mood.startsWith("music_") || activeDragGif || activeCrawlGif || state.wiggleActive) {
        return;
      }
      canvasPlayer.decoded = decoded;
      canvasPlayer.frameIdx = 0;
      canvasPlayer.elapsedMs = 0;
      canvasPlayer.active = true;
      drawCanvasFrame(decoded, 0);
      petSprite.classList.add("hidden");
      petCanvas.classList.remove("hidden");
    });
    return false;
  }

  // Calibrated rhythm-loop GIFs (measured via per-frame vertical/horizontal centroid analysis):
  // beats = musical beats per full GIF cycle; anchorFrac = fraction of loop where visual downbeat lands!
  const RHYTHM_GIF_META = {
    "fan_26.gif": { beats: 1, anchorFrac: 0.17 }, // 6f 540ms, peakDown=frame 1
    "fan_28.gif": { beats: 1, anchorFrac: 0.17 }, // 6f 540ms, peakDown=frame 1
    "fan_29.gif": { beats: 2, anchorFrac: 0.25 }, // 8f 960ms, 2-beat hands-up cheer bounce
    "fan_50.gif": { beats: 1, anchorFrac: 0.33 }, // 6f 500ms, peakDown=frame 2
    "fan_54.gif": { beats: 2, anchorFrac: 0.25 }, // 8f 1000ms, 2-beat rock-hand left/right swing (apex f2 & f6)
    "fan_01.gif": { beats: 1, anchorFrac: 0.00 }, // 4f 500ms, peakDown=frame 0
    "fan_18.gif": { beats: 1, anchorFrac: 0.50 }, // 4f 330ms, peakDown=frame 2
    "fan_19.gif": { beats: 1, anchorFrac: 0.50 }  // 4f 330ms, peakDown=frame 2
  };

  function currentMusicGifName() {
    if (!canvasPlayer.url) return "";
    const parts = canvasPlayer.url.split("/");
    return parts[parts.length - 1] || "";
  }

  // gif-to-the-beat phase-locked renderer:
  // - Calibrated dance GIFs lock their exact frame index to the continuous BTrack beat clock
  //   so the character's own drawn bounce/pump hits ON THE BEAT!
  // - Calm blinking portraits keep their natural blink tempo (0.9x) without frantic speeding.
  function renderMusicCanvasFrame(dtSec, beatCount, beatPhase, energy) {
    if (!canvasPlayer.active || !canvasPlayer.decoded || !canvasPlayer.decoded.frames.length) return false;
    const gifName = currentMusicGifName();
    const meta = RHYTHM_GIF_META[gifName];
    if (meta) {
      if (energy < 0.03) {
        // Nearly silent pause: gently drift at slow idle speed
        stepMusicCanvasFrames(dtSec, 0.22);
        return true;
      }
      const frames = canvasPlayer.decoded.frames;
      const beatPos = beatCount + beatPhase;
      const loopPhase = (((beatPos / meta.beats) + meta.anchorFrac) % 1 + 1) % 1;
      const targetIdx = Math.floor(loopPhase * frames.length) % frames.length;
      if (targetIdx !== canvasPlayer.frameIdx) {
        canvasPlayer.frameIdx = targetIdx;
        drawCanvasFrame(canvasPlayer.decoded, targetIdx);
      }
      return true;
    }
    // Calm expression GIF (fan_38, fan_48, fan_35, etc.): preserve natural blinking pace!
    stepMusicCanvasFrames(dtSec, energy < 0.04 ? 0.5 : 0.92);
    return false;
  }

  function stepMusicCanvasFrames(dtSec, speedTarget) {
    if (!canvasPlayer.active || !canvasPlayer.decoded || !canvasPlayer.decoded.frames.length) return;
    canvasPlayer.speedSmooth += (speedTarget - canvasPlayer.speedSmooth) * 0.14;
    const speed = Math.max(0.18, Math.min(1.45, canvasPlayer.speedSmooth));
    canvasPlayer.elapsedMs += dtSec * 1000 * speed;

    const frames = canvasPlayer.decoded.frames;
    let curDelay = frames[canvasPlayer.frameIdx].delayMs || 60;
    let advanced = false;
    let guard = 0;
    while (canvasPlayer.elapsedMs >= curDelay && guard < 4) {
      canvasPlayer.elapsedMs -= curDelay;
      canvasPlayer.frameIdx = (canvasPlayer.frameIdx + 1) % frames.length;
      curDelay = frames[canvasPlayer.frameIdx].delayMs || 60;
      advanced = true;
      guard++;
    }
    if (advanced) {
      drawCanvasFrame(canvasPlayer.decoded, canvasPlayer.frameIdx);
    }
  }

  function prewarmMusicGifs() {
    if (!window.FanGifPlayer) return;
    const all = new Set([
      ...getMusicIdlePool(),
      ...getMusicHypePool(),
      "fan_18.gif",
      "fan_19.gif"
    ]);
    for (const g of all) {
      void window.FanGifPlayer.load(`/assets/gifs/${g}`);
    }
  }

  function applySprite(gifName, oneShotSeq = null) {
    const safeGif = resolveContextSafeGif(gifName);
    const basePath = `/assets/gifs/${safeGif}`;

    // During music mode (when not dragging/crawling/wiggling), route through variable-speed Canvas GIF player!
    const useAudioCanvas =
      Boolean(state.music?.playing) &&
      state.mood.startsWith("music_") &&
      !activeDragGif &&
      !activeCrawlGif &&
      !state.wiggleActive &&
      Boolean(window.FanGifPlayer);

    if (useAudioCanvas) {
      const readyNow = activateMusicCanvas(basePath, Boolean(oneShotSeq));
      if (readyNow) {
        // Keep img src synced silently as fallback
        const currentPath = petSprite.getAttribute("src")?.split("?")[0] || "";
        if (currentPath !== basePath) petSprite.src = basePath;
        return true;
      }
    } else {
      deactivateMusicCanvas();
    }

    const targetSrc = oneShotSeq ? `${basePath}?s=${oneShotSeq}` : basePath;
    if (oneShotSeq) {
      petSprite.src = targetSrc;
      return true;
    }
    // Compare ignoring query string so loops keep running smoothly without resetting
    const currentPath = petSprite.getAttribute("src")?.split("?")[0] || "";
    if (currentPath !== basePath) {
      petSprite.src = basePath;
      return true;
    }
    return false;
  }

  function pickWiggleGif() {
    const pool = (state.settings?.wiggleGifs && state.settings.wiggleGifs.length > 0)
      ? state.settings.wiggleGifs.filter((g) => WIGGLE_ONLY_GIFS.has(g))
      : [];
    const safePool = pool.length > 0 ? pool : ["fan_57.gif", "fan_58.gif"];
    return safePool[Math.floor(Math.random() * safePool.length)];
  }

  function openDanceTv(durationMs = 14000) {
    if (!danceTv || !danceTvImg) return;
    danceTvImg.src = `/assets/gifs/fan_59.gif?t=${Date.now()}`;
    danceTv.classList.remove("hidden");
    summonPeekPopout(durationMs);
    clearTimeout(danceTvTimer);
    danceTvTimer = setTimeout(closeDanceTv, durationMs);
    reportHitRects(true);
  }

  function closeDanceTv() {
    if (!danceTv) return;
    clearTimeout(danceTvTimer);
    danceTv.classList.add("hidden");
    if (danceTvImg) danceTvImg.src = "";
    reportHitRects(true);
  }

  const DEFAULT_MUSIC_IDLE_GIFS = ["fan_26.gif", "fan_38.gif", "fan_29.gif"];
  const DEFAULT_MUSIC_HYPE_GIFS = ["fan_26.gif", "fan_28.gif", "fan_29.gif", "fan_50.gif", "fan_48.gif"];
  function getMusicIdlePool() {
    const pool = state.settings?.musicIdleGifs;
    return Array.isArray(pool) && pool.length > 0 ? pool : DEFAULT_MUSIC_IDLE_GIFS;
  }
  function getMusicHypePool() {
    const pool = state.settings?.musicHypeGifs;
    return Array.isArray(pool) && pool.length > 0 ? pool : DEFAULT_MUSIC_HYPE_GIFS;
  }
  function getMusicAnchorGif() {
    const idle = getMusicIdlePool();
    if (idle.includes("fan_26.gif")) return "fan_26.gif";
    return idle[0] || "fan_26.gif";
  }
  const eqSpans = musicPill ? Array.from(musicPill.querySelectorAll(".eq-bars span")) : [];

  window.__fanAudioMeter = (level, bass, beat, phase, bpm, conf, b0, b1, b2) => {
    const now = performance.now();
    life.audioLive = true;
    life.audioSeenAt = now;
    life.audioLevel = Math.min(1, Math.max(0, Number(level) || 0));
    life.audioBass = Math.min(1, Math.max(0, Number(bass) || 0));
    life.audioBeat = Math.min(1, Math.max(0, Number(beat) || 0));
    const liveBpm = Number(bpm);
    const liveConf = Math.min(1, Math.max(0, Number(conf) || 0));
    life.audioConfidence = liveConf;

    if (Number.isFinite(liveBpm) && liveBpm >= 65 && liveBpm <= 185) {
      life.audioBpm = liveBpm;
      const targetMs = 60000 / liveBpm;
      life.liveBeatMs = life.liveBeatMs * 0.78 + targetMs * 0.22;
    }

    // Track Swift's BTrack predictive beatPhase continuously via circular shortest-path pull (zero stutter!)
    const swiftPhase = Number(phase);
    if (Number.isFinite(swiftPhase) && swiftPhase >= 0 && swiftPhase < 1) {
      let diff = swiftPhase - life.beatPhase;
      if (diff > 0.5) diff -= 1.0;
      if (diff < -0.5) diff += 1.0;
      const pull = liveConf >= 0.25 ? 0.28 : 0.16;
      const nextP = life.beatPhase + diff * pull;
      if (nextP >= 1.0) {
        life.beatCount += 1;
        life.beatPhase = nextP - 1.0;
      } else if (nextP < 0.0) {
        life.beatPhase = nextP + 1.0;
      } else {
        life.beatPhase = nextP;
      }
    }

    if (!document.body.classList.contains("audio-live")) {
      document.body.classList.add("audio-live");
    }
    if (eqSpans.length === 3) {
      const bands = [b0, b1, b2];
      for (let i = 0; i < 3; i++) {
        const h = Math.round(3 + Math.min(1, Math.max(0, Number(bands[i]) || 0)) * 12);
        eqSpans[i].style.height = `${h}px`;
      }
    }

    const grooveScale = Number(state.settings?.musicGrooveIntensity ?? 1.0);
    if (!state.music?.playing || grooveScale <= 0.01 || life.dragging || state.wiggleActive) return;

    // Clean predicted/onset downbeat marker for choreography swaps & restrained bass breath
    const minBeatGapMs = Math.max(280, Math.min(480, life.liveBeatMs * 0.65));
    if (life.audioBeat >= 0.30 && now - life.lastBeatImpulseAt >= minBeatGapMs) {
      life.lastBeatHitAt = now;
      life.lastBeatImpulseAt = now;
      life.musicPendingBeat = true;
      const strength = Math.min(0.82, 0.30 + life.audioBeat * 0.45);
      life.beatEnv = Math.max(life.beatEnv, strength);
    }

    // Chorus / heavy beat drop -> music/fire particle burst!
    if ((life.audioBeat >= 0.72 || (life.audioLevel >= 0.76 && life.audioBass >= 0.66)) && now - life.lastAudioParticleAt >= 1350) {
      life.lastAudioParticleAt = now;
      const icons = life.audioLevel >= 0.76 ? ["🔥", "🎵", "✨", "🎶"] : ["🎵", "🎶", "✨"];
      spawnParticles(icons, 2);
    }
  };

  function setMusicHypeGif(gifName, opts = {}) {
    const changed = life.audioHypeGif !== gifName;
    life.audioHypeGif = gifName;
    if (activeDragGif || activeCrawlGif) return;
    if (changed || opts.forceRestart) {
      applySprite(gifName || state.gif || "fan_33.gif", opts.forceRestart ? Date.now() : null);
      if (opts.squash !== false) {
        const dir = opts.flipSide ? -phys.facing.target : phys.facing.target;
        triggerSquash(1.08, 0.93, -34, dir * 18);
      }
    }
    if (opts.flipSide && !isSideWallMode() && !life.isHovered) {
      phys.facing.target = phys.facing.target >= 0 ? -1 : 1;
    }
  }

  function pickNextInPool(pool, currentGif) {
    if (!Array.isArray(pool) || pool.length === 0) return getMusicAnchorGif();
    if (pool.length === 1) return pool[0];
    const idx = pool.indexOf(currentGif);
    if (idx >= 0) {
      return pool[(idx + 1) % pool.length];
    }
    return pool[life.musicPhraseIdx % pool.length];
  }

  // BV12yyNzXE5w-inspired graduated phrase choreography (relaxed, musical 8-beat phrasing):
  // Anchor (idlePool) -> Finger-Gun Bridge (fan_18/19, 680ms) -> Mirrored Chorus Pump (hypePool) -> Anchor Reset!
  function stepMusicChoreography(now, energy, onBeat, sideMode, drunkTier) {
    const canSwap = state.mood.startsWith("music_") && !activeDragGif && !activeCrawlGif;
    if (!canSwap) {
      if (life.audioHypeGif) {
        life.musicStage = "anchor";
        setMusicHypeGif(null, { squash: false });
      }
      return;
    }

    const idlePool = getMusicIdlePool();
    const hypePool = getMusicHypePool();
    const anchorGif = getMusicAnchorGif();
    const activeHypeOnly = hypePool.filter((g) => g !== anchorGif);
    const dynamicHypeList = activeHypeOnly.length > 0 ? activeHypeOnly : hypePool;

    // 1. Finish Finger-Gun transition bridge (680ms) right into Hype Chorus!
    if (life.musicStage === "bridge") {
      if (now >= life.musicStageUntil) {
        life.musicStage = "hype";
        life.musicStageUntil = now + 6200;
        life.musicNextSwapAt = now + 5200;
        life.musicNextFlipAt = now + 3800;
        const firstHype = dynamicHypeList[life.musicPhraseIdx % dynamicHypeList.length];
        life.musicPhraseIdx += 1;
        setMusicHypeGif(firstHype, { flipSide: true });
      }
      return;
    }

    // 2. Escalate from Anchor/Verse into Chorus via Finger-Gun Bridge on a beat!
    if (life.musicStage === "anchor") {
      if (energy >= 0.44 && onBeat) {
        life.musicStage = "bridge";
        life.musicStageUntil = now + 680;
        const bridgeGif = (drunkTier === "drunk" || drunkTier === "lifewater") ? "fan_19.gif" : "fan_18.gif";
        setMusicHypeGif(bridgeGif, { forceRestart: true, flipSide: false });
        return;
      }
      // Calm verse: strictly stay within user's musicIdleGifs and cycle cleanly without repeating the same GIF twice
      if (!life.audioHypeGif || !idlePool.includes(life.audioHypeGif)) {
        setMusicHypeGif(anchorGif, { squash: false });
        life.musicNextSwapAt = now + 6200;
      } else if (idlePool.length > 1 && onBeat && now >= life.musicNextSwapAt) {
        const nextIdle = pickNextInPool(idlePool, life.audioHypeGif);
        life.musicPhraseIdx += 1;
        life.musicNextSwapAt = now + 6200;
        setMusicHypeGif(nextIdle, { flipSide: false });
      }
      return;
    }

    // 3. Hype Chorus stage: smooth pendulum mirroring + relaxed phrase cycling strictly within user's musicHypeGifs!
    if (life.musicStage === "hype") {
      if (!life.audioHypeGif || !hypePool.includes(life.audioHypeGif)) {
        setMusicHypeGif(dynamicHypeList[0] || hypePool[0], { squash: false });
        life.musicNextSwapAt = now + 5200;
        return;
      }
      if (energy >= 0.38) {
        life.musicStageUntil = Math.max(life.musicStageUntil, now + 4500);
      }
      // Cool down cleanly on a beat back into user's idle anchor!
      if (energy < 0.28 && now >= life.musicStageUntil && onBeat) {
        life.musicStage = "anchor";
        life.musicNextSwapAt = now + 6200;
        setMusicHypeGif(anchorGif, { flipSide: false });
        return;
      }

      // Smooth left <-> right mirror on musical 8-beat sub-phrases (3.6s ~ 4.8s)
      if (!sideMode && !life.isHovered && onBeat && now >= life.musicNextFlipAt) {
        life.musicNextFlipAt = now + (energy >= 0.68 ? 3600 : 4600);
        phys.facing.target = phys.facing.target >= 0 ? -1 : 1;
        triggerSquash(1.07, 0.94, -28, phys.facing.target * 16);
      }

      // Advance choreography pose on musical phrase boundary (~5.2s)
      if (onBeat && now >= life.musicNextSwapAt) {
        life.musicNextSwapAt = now + 5200;
        const stepInPhrase = life.musicPhraseIdx % 3;
        life.musicPhraseIdx += 1;
        if (stepInPhrase === 2 && hypePool.includes(anchorGif) && life.audioHypeGif !== anchorGif) {
          life.musicNextSwapAt = now + 3800;
          setMusicHypeGif(anchorGif, { flipSide: false });
        } else {
          const nextHype = pickNextInPool(dynamicHypeList, life.audioHypeGif);
          setMusicHypeGif(nextHype, { flipSide: true });
        }
      }
    }
  }

  function setCrawlGif(gifName) {
    if (activeCrawlGif === gifName) return;
    activeCrawlGif = gifName;
    if (activeDragGif) return;
    applySprite(gifName || state.gif || "fan_33.gif");
  }

  function setDragGif(gifName) {
    if (activeDragGif === gifName) return;
    activeDragGif = gifName;
    applySprite(gifName || activeCrawlGif || state.gif || "fan_33.gif");
  }

  function isBottomBezelMode() {
    return state.effectiveMode === "fullscreen_bottom_peek";
  }

  function isSideWallMode() {
    return state.effectiveMode === "fullscreen_side_peek" || state.effectiveMode === "edge_right";
  }

  function isAutoTuckMode() {
    return isBottomBezelMode() || isSideWallMode();
  }

  function getVisiblePetRect() {
    const rr = petRig.getBoundingClientRect();
    const cr = petClip.getBoundingClientRect();
    const left = Math.max(rr.left, cr.left, 0);
    const top = Math.max(rr.top, cr.top, 0);
    const right = Math.min(rr.right, cr.right, window.innerWidth);
    const bottom = Math.min(rr.bottom, cr.bottom, window.innerHeight);
    if (right <= left + 2 || bottom <= top + 2) return null;
    return { left, top, right, bottom, width: right - left, height: bottom - top };
  }

  function maxPatrolLeftPx() {
    const vw = window.innerWidth || 640;
    const petW = mainPet.offsetWidth || 190;
    const clonesW = clonesBar.children.length > 0 ? (clonesBar.offsetWidth + 24) : 0;
    return Math.max(0, vw - petW - clonesW - 24);
  }

  // ===========================
  // Main 60fps Grounded Life Loop
  // ===========================
  let lastFrameTime = performance.now();

  function updateLifeLoop(now) {
    const dt = Math.min(0.05, Math.max(0.004, (now - lastFrameTime) / 1000));
    lastFrameTime = now;

    if (state.wiggleActive || barOpen || chatSpotlightOpen || state.effectiveMode === "fullscreen_hidden") {
      requestAnimationFrame(updateLifeLoop);
      return;
    }

    const t = now / 1000;
    const wideMode = isWidePatrolMode();
    const sideMode = isSideWallMode();
    const autoTuck = isAutoTuckMode();

    // 1. Autonomous Wiggle-Crawl Patrolling (Focused Dialog / Kitty Bar / Bottom Dock)
    const maxLeft = wideMode ? maxPatrolLeftPx() : 0;
    const isBusyMood =
      state.mood === "error" ||
      state.mood === "fatal" ||
      state.mood === "waiting_approval" ||
      state.mood === "thinking" ||
      state.mood === "tool_calling" ||
      state.mood === "ethanol" ||
      state.mood === "drinking" ||
      state.mood === "petted";

    if (life.dragging) {
      // During active drag, __fanSlideOnBar / __fanDragLift exclusively owns patrolX — NEVER pull it back to 0!
      life.patrolState = "rest";
      if (activeCrawlGif) setCrawlGif(null);
      if (wideMode) {
        if (life.patrolX < -maxLeft) life.patrolX = -maxLeft;
        if (life.patrolX > 0) life.patrolX = 0;
      }
    } else if (canCrawlOnSupport()) {
      if (state.mood === "long_thinking" && !life.isHovered && contextMenu.classList.contains("hidden")) {
        if (life.patrolState !== "crawl") {
          // Pick an inward crawl direction so starting near the left edge crawls right instead of hugging the wall
          if (life.patrolX <= -maxLeft + 60) {
            life.patrolDir = 1;
          } else if (life.patrolX >= -60) {
            life.patrolDir = -1;
          }
        }
        life.patrolState = "crawl";
        life.wasLongThinkingCrawl = true;
        if (!activeCrawlGif) setCrawlGif(pickWiggleGif());
        const spd = Math.max(22, Number(state.settings?.crawlSpeed || 48) * 0.55);
        life.patrolX += life.patrolDir * spd * dt;
        life.stepPhase += dt * 7.2;
        if (life.patrolX < -maxLeft) {
          life.patrolX = -maxLeft;
          life.patrolDir = 1;
        } else if (life.patrolX > 0) {
          life.patrolX = 0;
          life.patrolDir = -1;
        }
        phys.facing.target = life.patrolDir < 0 ? 1 : -1;
      } else if (life.isHovered || !contextMenu.classList.contains("hidden") || isBusyMood || state.music?.playing) {
        life.patrolState = "rest";
        life.patrolTargetX = life.patrolX;
        if (activeCrawlGif) setCrawlGif(null);
      } else if (life.wigglePatrol) {
        const tier = state.drunkTier || (state.bac >= 90 ? "lifewater" : state.bac >= 70 ? "drunk" : state.bac >= 35 ? "tipsy" : "sober");
        if (tier === "lifewater") {
          // Too drunk on 99.5% life-water to patrol — stays slumped resting on the edge!
          life.patrolState = "rest";
          life.patrolTargetX = life.patrolX;
          if (activeCrawlGif) setCrawlGif(null);
        } else {
          const baseIntervalMs = Math.max(10000, Number(state.settings?.crawlIntervalSec || 45) * 1000) * (tier === "drunk" ? 1.45 : tier === "tipsy" ? 0.9 : 1.0);
          const baseSpeed = Math.max(24, Number(state.settings?.crawlSpeed || 48)) * (tier === "drunk" ? 0.68 : tier === "tipsy" ? 1.12 : 1.0);
          if (life.patrolState === "rest" && now >= life.nextPatrolAt) {
            // Short, calm crawl hop (drunk takes shorter tired hops!)
            const maxHop = Math.min(maxLeft, tier === "drunk" ? 145 : 240);
            const dir = life.patrolX <= -maxLeft + 60 ? 1 : (life.patrolX >= -60 ? -1 : (Math.random() < 0.5 ? -1 : 1));
            const delta = dir * Math.round(75 + Math.random() * Math.max(35, maxHop - 75));
            const target = Math.min(0, Math.max(-maxLeft, life.patrolX + delta));
            if (Math.abs(target - life.patrolX) > 50) {
              life.patrolTargetX = target;
              life.patrolState = "crawl";
              life.walkSpeed = baseSpeed;
              life.patrolDir = target < life.patrolX ? -1 : 1;
              phys.facing.target = life.patrolDir < 0 ? 1 : -1;
              setCrawlGif(pickWiggleGif());
              triggerSquash(1.06, 0.94, -25);
            } else {
              life.nextPatrolAt = now + baseIntervalMs * (0.9 + Math.random() * 0.4);
            }
          } else if (life.patrolState === "crawl" || life.patrolState === "walk") {
            const diff = life.patrolTargetX - life.patrolX;
            const drunkStagger = tier === "drunk" ? (0.72 + 0.45 * Math.sin(t * 4.2)) : 1.0;
            const step = Math.sign(diff) * life.walkSpeed * drunkStagger * dt;
            life.stepPhase += dt * (tier === "drunk" ? 7.2 : 9.5);
            if (Math.abs(diff) <= Math.abs(step) + 1) {
              life.patrolX = life.patrolTargetX;
              life.patrolState = "rest";
              setCrawlGif(null);
              life.nextPatrolAt = now + baseIntervalMs * (0.85 + Math.random() * 0.5);
              triggerSquash(1.05, 0.95, -20);
            } else {
              life.patrolX += step;
            }
          }
        }
      } else {
        life.patrolState = "rest";
        if (activeCrawlGif) setCrawlGif(null);
        // Smoothly glide back to user's anchored X position after long_thinking crawl finishes
        if (life.wasLongThinkingCrawl && typeof life.preferredXRatio === "number") {
          const homeX = -Math.round((1 - life.preferredXRatio) * maxLeft);
          const diffHome = homeX - life.patrolX;
          if (Math.abs(diffHome) <= 2) {
            life.patrolX = homeX;
            life.patrolTargetX = homeX;
            life.wasLongThinkingCrawl = false;
          } else {
            life.patrolX += diffHome * Math.min(1, dt * 6);
            life.patrolTargetX = life.patrolX;
          }
        }
      }
      if (life.patrolX < -maxLeft) {
        life.patrolX = -maxLeft;
        life.patrolTargetX = Math.max(life.patrolTargetX, -maxLeft);
      }
      if (life.patrolX > 0) life.patrolX = 0;
    } else {
      life.patrolX += (0 - life.patrolX) * Math.min(1, dt * 10);
      life.patrolState = "rest";
      if (activeCrawlGif) setCrawlGif(null);
    }

    // Flip HUD / bubble side based on real left vs right available room so overlays NEVER clip off-edge!
    const vw = window.innerWidth || 640;
    const petW = mainPet.offsetWidth || 190;
    const petRightApprox = vw - 12 + life.patrolX;
    const petLeftApprox = petRightApprox - petW;
    const spaceLeft = Math.max(0, petLeftApprox - 10);
    const spaceRight = Math.max(0, vw - petRightApprox - 10);
    const wasHudRight = mainPetWrap.classList.contains("hud-right");
    const wantHudRight = wideMode && (wasHudRight
      ? (spaceLeft < 265 && spaceRight + 20 > spaceLeft)
      : (spaceLeft < 245 && spaceRight > spaceLeft));
    mainPetWrap.classList.toggle("hud-right", wantHudRight);
    const besideAvail = wantHudRight ? spaceRight : spaceLeft;
    const clampedBesideW = Math.max(140, Math.min(252, Math.floor(besideAvail)));
    document.documentElement.style.setProperty("--overlay-beside-max-w", `${clampedBesideW}px`);
    const aboveAvail = wantHudRight ? (vw - petLeftApprox - 12) : (petRightApprox - 12);
    const clampedAboveW = Math.max(160, Math.min(264, Math.floor(aboveAvail)));
    document.documentElement.style.setProperty("--overlay-max-w", `${clampedAboveW}px`);

    // 2. Unified Bezel Duck / Pop-Out (Bottom Bezel OR Sideways Right Wall!)
    const visRect = getVisiblePetRect();
    const cursorFresh = (now - life.cursorSeenAt) < 2500;
    let cursorNearVisible = false;
    if (cursorFresh && life.cursorInside && visRect) {
      const pad = life.isTucked ? 20 : 32;
      cursorNearVisible =
        life.cursorX >= visRect.left - pad &&
        life.cursorX <= visRect.right + pad &&
        life.cursorY >= visRect.top - pad &&
        life.cursorY <= visRect.bottom + pad;
    }

    let targetDuckY = 0;
    if (now < life.peekabooUntil) {
      // Double-click peekaboo dive behind the horizon!
      targetDuckY = 86;
    } else if (sensors.enabled && sensors.lidAngle != null && sensors.lidAngle < 78 && !sideMode && !life.dragging) {
      // Smooth continuous lid-angle peek: gently ducks down as MacBook lid closes!
      targetDuckY = Math.min(76, Math.max(0, (78 - sensors.lidAngle) * 1.45));
    } else if (autoTuck) {
      const isUrgent =
        life.isHovered ||
        cursorNearVisible ||
        life.dragging ||
        bubbleVisible ||
        !contextMenu.classList.contains("hidden") ||
        state.mood === "waiting_approval" ||
        state.mood === "error" ||
        state.mood === "fatal" ||
        state.mood === "ethanol" ||
        now < life.popoutUntil;

      // Spontaneous curious half-peek every 18-32s when calmly tucked in fullscreen!
      if (!isUrgent && now >= life.nextCuriousPeekAt) {
        life.curiousPeekUntil = now + 2600;
        life.nextCuriousPeekAt = now + 18000 + Math.random() * 15000;
        if (Math.random() < 0.45) {
          spawnParticles([state.music?.playing ? "🎵" : "✨"], 1);
        }
      }

      const isCurious = now < life.curiousPeekUntil;
      if (state.effectiveMode === "fullscreen_bottom_peek") {
        targetDuckY = isUrgent ? 0 : (isCurious ? 46 : 86);
      } else if (state.effectiveMode === "fullscreen_side_peek") {
        targetDuckY = isUrgent ? 0 : (isCurious ? 42 : 82);
      } else {
        // Desktop edge_right (non-fullscreen): cozy shallow wall-peek
        targetDuckY = isUrgent ? 0 : (isCurious ? 12 : 34);
      }

      const nextTucked = !isUrgent && (state.effectiveMode === "fullscreen_bottom_peek" || state.effectiveMode === "fullscreen_side_peek");
      if (nextTucked !== life.isTucked) {
        life.isTucked = nextTucked;
        document.body.classList.toggle("is-tucked", nextTucked);
      }
      if (sideMode) {
        phys.facing.target = 1; // Keep natural orientation when peeking horizontally from right wall
      }
    } else {
      if (life.isTucked) {
        life.isTucked = false;
        document.body.classList.remove("is-tucked");
      }
      // Subtle playful shy-duck on Kitty bar occasionally, or heavy drunk slump when lifewater!
      const slumpY = (state.bac >= 90 && !life.isHovered && !life.dragging && !bubbleVisible && state.mood !== "waiting_approval") ? 9 : 0;
      targetDuckY = now < life.shyDuckUntil ? 26 : slumpY;
    }

    phys.duckY.target = targetDuckY;
    const duckOffset = phys.duckY.step(dt);

    // 3. Global Cursor Gaze, Curious Perking & Autonomous Subtle Glances (modulated by drunkenness!)
    let gazeTilt = 0;
    let perkY = 0;
    const drunkTier = state.drunkTier || (state.bac >= 90 ? "lifewater" : state.bac >= 70 ? "drunk" : state.bac >= 35 ? "tipsy" : "sober");
    const isSleeping = state.mood === "afk_sleep" || state.mood === "sleepy";
    if (cursorFresh && !life.dragging && !isSleeping && visRect) {
      const cx = (visRect.left + visRect.right) * 0.5;
      const cy = (visRect.top + visRect.bottom) * 0.5;
      const dx = life.cursorX - cx;
      const dy = life.cursorY - cy;
      const dist = Math.hypot(dx, dy);

      // Lifewater: heavy drowsy eyelids — only reacts if mouse comes very close!
      // Drunk: sluggish narrow reaction radius; Tipsy: dreamy slightly wider tilt; Sober: crisp tracking!
      const gazeMult = drunkTier === "lifewater" ? (dist < 135 ? 0.5 : 0.12) : drunkTier === "drunk" ? 0.62 : drunkTier === "tipsy" ? 1.2 : 1.0;
      const turnRadius = drunkTier === "lifewater" ? 130 : drunkTier === "drunk" ? 240 : 480;

      if (sideMode) {
        // At -90deg on right wall, +rot tilts her head UP toward cursor above her!
        gazeTilt = Math.max(-7, Math.min(7, (-dy / 290) * 6.5 * gazeMult));
        if (dist < 170 && drunkTier !== "lifewater") perkY = -2.5;
      } else {
        gazeTilt = Math.max(-6.5, Math.min(6.5, (dx / 280) * 5.8 * gazeMult));
        if (dist < 170 && drunkTier !== "lifewater") perkY = -3;
        if (life.patrolState === "rest" && dist < turnRadius && !(state.music?.playing && life.musicStage === "hype" && !life.isHovered)) {
          if (dx < -65) phys.facing.target = 1;
          else if (dx > 65) phys.facing.target = -1;
        }
      }
    } else if (!life.dragging && !isSleeping && !life.isTucked && life.patrolState === "rest") {
      // Natural autonomous subtle glance around when user isn't moving the mouse
      if (now >= life.nextGlanceAt) {
        life.glanceUntil = now + 2200 + Math.random() * 1400;
        life.glanceTilt = (Math.random() < 0.5 ? -1 : 1) * (3.2 + Math.random() * 2.2);
        if (!sideMode && drunkTier !== "lifewater" && Math.random() < 0.45) {
          phys.facing.target = life.glanceTilt < 0 ? 1 : -1;
        }
        life.nextGlanceAt = now + (drunkTier === "drunk" ? 19000 : 14000) + Math.random() * 14000;
      }
      if (now < life.glanceUntil) {
        gazeTilt = life.glanceTilt * (drunkTier === "lifewater" ? 0.45 : 1.0);
      }
    }

    // 4. Grounded Mood Micro-Animations (All waist-pivoted, NEVER exposing flat cut!)
    let animY = 0;
    let animRot = 0;
    let animSx = 1;
    let animSy = 1;

    // Organic dual-harmonic breathing (deeper & slower when dozing off or drunk!)
    const breathFreq = isSleeping ? 1.15 : drunkTier === "lifewater" ? 1.32 : drunkTier === "drunk" ? 1.52 : drunkTier === "tipsy" ? 1.76 : 1.85;
    const breath = Math.sin(t * breathFreq) * 0.68 + Math.sin(t * (breathFreq * 0.4) + 1.1) * 0.32;
    const breathAmp = isSleeping || drunkTier === "lifewater" ? 0.023 : drunkTier === "drunk" ? 0.02 : 0.017;
    animSy += breath * breathAmp;
    animSx -= breath * (breathAmp * 0.6);
    if (isSleeping) {
      animRot += Math.sin(t * 0.65) * 2.4;
    }

    // Behind-the-counter walking bob & shoulder rock (stays strictly inside bottom bleed!)
    if (life.patrolState === "walk") {
      animY += Math.sin(life.stepPhase * 2) * 3.5 - 2; // range [-5.5, +1.5]
      animRot += Math.sin(life.stepPhase) * 4.6 + life.patrolDir * 2.2;
      animSy += Math.cos(life.stepPhase * 2) * 0.03;
      animSx -= Math.cos(life.stepPhase * 2) * 0.02;
    } else if (life.patrolState === "crawl") {
      const w = Math.sin(life.stepPhase);
      animSx += w * 0.1;
      animSy -= w * 0.07;
      animY += Math.abs(w) * 3;
      animRot += w * (drunkTier === "drunk" ? 6.2 : 3.5);
    }

    // Waiting approval -> impatient waist-pivoted "tiptoe peek" double-bob!
    if (state.mood === "waiting_approval" && now >= life.nextApprovalBobAt) {
      triggerSquash(0.94, 1.09, -95, 55);
      setTimeout(() => {
        if (state.mood === "waiting_approval") triggerSquash(0.95, 1.07, -85, -55);
      }, 240);
      life.nextApprovalBobAt = now + 2600;
    }

    // Tool calling -> energetic typing upper-body groove
    if (state.mood === "tool_calling") {
      animY -= Math.abs(Math.sin(t * 10)) * 3;
      animRot += Math.sin(t * 8.5) * 2.2;
    }

    // Music groove: REAL CoreAudio energy/bass reactivity (auto-scales from calm verse to explosive chorus!),
    // with lively beat-wave fallback when audio meter isn't active yet.
    const grooveScale = Number(state.settings?.musicGrooveIntensity ?? 1.0);
    const hasLiveAudio = life.audioLive && (now - life.audioSeenAt) < 1200;
    if (state.music?.playing && grooveScale > 0.01 && state.mood !== "error" && state.mood !== "fatal" && !life.dragging) {
      const wallDamp = sideMode ? 0.55 : 1.0;
      const swayTierMult = drunkTier === "lifewater" ? 1.32 : drunkTier === "drunk" ? 1.24 : drunkTier === "tipsy" ? 1.15 : 1.0;
      const bounceTierMult = drunkTier === "lifewater" ? 0.65 : drunkTier === "drunk" ? 0.85 : drunkTier === "tipsy" ? 1.1 : 1.0;
      const g = grooveScale * wallDamp;

      if (hasLiveAudio) {
        const targetEnergy = Math.min(1, life.audioLevel * 0.54 + life.audioBass * 0.56);
        const riseAlpha = targetEnergy > life.audioEnergySmooth ? 0.16 : 0.06;
        life.audioEnergySmooth += (targetEnergy - life.audioEnergySmooth) * riseAlpha;
        const e = life.audioEnergySmooth;
        const bass = life.audioBass;

        // Advance continuous 60/120fps beat clock smoothly between 45Hz Swift BTrack updates
        const beatPeriodMs = Math.max(330, Math.min(880, life.liveBeatMs || 500));
        const prevPhase = life.beatPhase;
        life.beatPhase += (dt * 1000) / beatPeriodMs;
        if (life.beatPhase >= 1.0) {
          life.beatPhase -= Math.floor(life.beatPhase);
          life.beatCount += 1;
        }
        life.beatEnv *= Math.exp(-dt * 7.5);

        // PRIMARY BEAT SYNC (gif-to-the-beat): lock dance GIF frames directly to BTrack beat phase!
        const isDanceGif = renderMusicCanvasFrame(dt, life.beatCount, life.beatPhase, e);

        // SECONDARY POLISH (Wallpaper Engine style):
        // - If GIF already dances (fan_26/28/50/18/19), keep container motion ULTRA-RESTRAINED so
        //   it NEVER double-shakes! Only subtle bass breath + micro-tilt + aura glow!
        // - If calm portrait GIF (fan_38/48/35), give it silky low-frequency sway & gentle on-beat nod.
        const beatPos = life.beatCount + life.beatPhase;
        const slowSway = Math.sin(Math.PI * 0.5 * beatPos); // 4-beat silky pendulum
        const beatPulse = Math.max(life.beatEnv * 0.7, Math.exp(-life.beatPhase * 6.5) * e * (0.35 + life.audioConfidence * 0.5));

        if (isDanceGif) {
          // Restrained Wallpaper-Engine bass polish (lets the GIF's own beat-locked animation shine!)
          animRot += slowSway * (0.45 + e * 1.15) * g * swayTierMult;
          animY += Math.min(1.8, beatPulse * (0.6 + bass * 1.1) * g * bounceTierMult);
          const scalePulse = (bass * 0.014 + beatPulse * 0.012) * g;
          animSx += scalePulse;
          animSy -= scalePulse * 0.75;
        } else {
          // Calm portrait GIF: gentle, musical 4-beat sway + crisp subtle nod
          animRot += slowSway * (0.9 + e * 2.4 + bass * 0.6) * g * swayTierMult;
          animY += Math.min(3.4, beatPulse * (1.2 + e * 1.8 + bass * 0.7) * g * bounceTierMult);
          const scalePulse = (bass * 0.016 + beatPulse * 0.014) * g;
          animSx += scalePulse;
          animSy -= scalePulse * 0.8;
        }

        // Clean bass-driven ambient glow aura
        const glowVal = Math.max(0, Math.min(1, (bass - 0.16) * 0.95 + beatPulse * 0.35));
        document.documentElement.style.setProperty("--audio-glow", glowVal.toFixed(2));

        // Beat-aligned choreography phrase step
        const onBeat = life.musicPendingBeat || (prevPhase > 0.88 && life.beatPhase < 0.12);
        life.musicPendingBeat = false;
        stepMusicChoreography(now, e, onBeat, sideMode, drunkTier);
      } else {
        // Fallback when CoreAudio tap isn't active: gif-to-the-beat locked to track BPM!
        if (document.body.classList.contains("audio-live")) {
          document.body.classList.remove("audio-live");
        }
        const bpm = Math.min(168, Math.max(60, Number(state.music.bpm || 114)));
        const beatMs = 60000 / bpm;
        const beatPos = (t * 1000) / beatMs;
        const beatCount = Math.floor(beatPos);
        const beatFrac = beatPos - beatCount;
        const vibeMult = state.music.vibe === "rock" ? 1.1 : state.music.vibe === "emo" ? 0.45 : state.music.vibe === "chill" ? 0.68 : 0.9;

        const isDanceGif = renderMusicCanvasFrame(dt, beatCount, beatFrac, 0.65);
        const slowSway = Math.sin(Math.PI * 0.5 * beatPos);
        const downbeatPulse = Math.exp(-beatFrac * 6.5) * vibeMult;

        if (isDanceGif) {
          animRot += slowSway * 1.2 * g * swayTierMult * vibeMult;
          animY += downbeatPulse * 1.4 * g * bounceTierMult;
          animSx += downbeatPulse * 0.016 * g;
          animSy -= downbeatPulse * 0.012 * g;
        } else {
          animRot += slowSway * 2.8 * g * swayTierMult * vibeMult;
          animY += downbeatPulse * 2.6 * g * bounceTierMult;
          animSx += downbeatPulse * 0.018 * g;
          animSy -= downbeatPulse * 0.014 * g;
        }
        document.documentElement.style.setProperty("--audio-glow", (0.14 + downbeatPulse * 0.28).toFixed(2));

        const synthEnergy = state.music.vibe === "rock"
          ? (0.56 + 0.18 * Math.sin(t * 0.35))
          : state.music.vibe === "emo"
            ? 0.24
            : (0.40 + 0.16 * Math.sin(t * 0.34));
        stepMusicChoreography(now, synthEnergy, beatFrac < 0.08, sideMode, drunkTier);
      }
    } else if (life.audioHypeGif || canvasPlayer.active) {
      life.musicStage = "anchor";
      deactivateMusicCanvas();
      setMusicHypeGif(null, { squash: false });
      document.documentElement.style.setProperty("--audio-glow", "0");
    }

    // Tiered Drunk Sway & Hiccup Micro-Bob
    if (drunkTier === "lifewater") {
      animRot += Math.sin(t * 1.65) * 5.6 + Math.sin(t * 0.75 + 0.8) * 2.2;
      if (now >= life.nextHiccupAt) {
        triggerSquash(1.11, 0.9, -72, (Math.random() - 0.5) * 110);
        if (Math.random() < 0.7) spawnParticles([Math.random() < 0.5 ? "💫" : "🫧"], 1);
        life.nextHiccupAt = now + 4500 + Math.random() * 5000;
      }
    } else if (drunkTier === "drunk") {
      animRot += Math.sin(t * 2.0) * 4.6;
      if (now >= life.nextHiccupAt) {
        triggerSquash(1.09, 0.92, -65, (Math.random() - 0.5) * 80);
        if (Math.random() < 0.55) spawnParticles(["🫧"], 1);
        life.nextHiccupAt = now + 6500 + Math.random() * 7500;
      }
    } else if (drunkTier === "tipsy" && !state.music?.playing) {
      // Subtle rosy warm lounge sway when tipsy
      animRot += Math.sin(t * 1.35) * 1.6;
    }

    // Subtle idle liveliness stretch (skipped while sleeping or tucked!)
    if (life.patrolState === "rest" && !life.dragging && !life.isTucked && !isSleeping && now >= life.nextIdleQuirkAt) {
      if (state.mood.startsWith("idle_") || state.mood.startsWith("scene_")) {
        triggerSquash(0.95, 1.06, -38);
      }
      life.nextIdleQuirkAt = now + 20000 + Math.random() * 18000;
    }

    // 5. Dragging Smooth Inertia Tilt & Force Touch Trackpad Squish
    if (life.dragging && state.settings?.dragEffects !== false) {
      phys.sx.target = 0.94 - life.dragStretchY * 0.3;
      phys.sy.target = 1.07 + life.dragStretchY;
      phys.rot.target = life.dragTiltTarget;
      life.dragTiltTarget *= Math.pow(0.08, dt);
      life.dragStretchY *= Math.pow(0.06, dt);
    } else if (life.dragging) {
      phys.sx.target = 0.98;
      phys.sy.target = 1.02;
      phys.rot.target = 0;
    } else if (sensors.enabled && sensors.forcePressure > 0.03) {
      const p = Math.min(1, sensors.forcePressure + (sensors.forceStage >= 2 ? 0.32 : 0));
      phys.sx.target = 1 + p * 0.28;
      phys.sy.target = 1 - p * 0.25;
      phys.rot.target = gazeTilt * 0.4;
    } else {
      phys.sx.target = 1;
      phys.sy.target = 1;
      phys.rot.target = gazeTilt;
    }

    // Periodic sweat / heat particles when Mac is physically overheating
    if (sensors.enabled && sensors.isOverheating && !life.isTucked && now >= sensors.nextHeatParticleAt) {
      sensors.nextHeatParticleAt = now + 4800 + Math.random() * 2500;
      spawnParticles(["💦", "🔥"], 1);
    }

    // 6. Step Springs & Apply Strictly Grounded Transforms!
    const syVal = phys.y.step(dt);
    const sxVal = phys.sx.step(dt);
    const scYVal = phys.sy.step(dt);
    const rotVal = phys.rot.step(dt);
    const faceVal = phys.facing.step(dt);

    // Horizontal patrol only affects wrap in wide modes
    mainPetWrap.style.transform = wideMode
      ? `translate3d(${life.patrolX.toFixed(1)}px, 0, 0)`
      : "translate3d(0, 0, 0)";

    // CRITICAL HALF-BODY GUARD:
    // #pet-sprite has 22px bottom bleed tucked under #pet-clip's overflow:hidden horizon.
    // Clamping totalY >= -15 guarantees the flat-cut bottom edge NEVER lifts above the horizon!
    const rawY = duckOffset + syVal + animY + perkY;
    const clampedY = Math.max(-15, rawY);

    const totalRot = rotVal + animRot;
    const totalSx = sxVal * animSx * (faceVal >= 0 ? Math.max(0.15, faceVal) : Math.min(-0.15, faceVal));
    const totalSy = scYVal * animSy;

    petRig.style.transform = `translate3d(0, ${clampedY.toFixed(1)}px, 0) rotate(${totalRot.toFixed(2)}deg) scale(${totalSx.toFixed(3)}, ${totalSy.toFixed(3)})`;

    // Sync exact hit rects whenever pet moves or ducks/pops
    const sig = `${Math.round(life.patrolX / 4)}:${Math.round(duckOffset / 4)}`;
    if (sig !== lastHitSignature) {
      lastHitSignature = sig;
      reportHitRects(false);
    }

    requestAnimationFrame(updateLifeLoop);
  }

  // ===========================
  // Anti-Sedentary Full-Body Chibi Wiggle Mode
  // ===========================
  function setWiggleActive(active, message) {
    if (active) {
      if (barOpen) closeBarStage();
      if (chatSpotlightOpen) closeChatSpotlight(false);
      wiggleText.textContent = message || "坐太久啦！醺儿沿着底边蠕动提醒——快起身喝水拉伸！";
      wiggleSprite.src = `/assets/gifs/${pickWiggleGif()}`;
      stage.classList.add("hidden");
      wiggleOverlay.classList.remove("hidden");
      postBridge({ type: "setWiggle", active: true });
      wiggleX = 40;
      wiggleDir = 1;
      wigglePhase = 0;
      startWiggleLoop();
    } else {
      cancelAnimationFrame(wiggleRaf);
      wiggleRaf = null;
      wiggleOverlay.classList.add("hidden");
      stage.classList.remove("hidden");
      postBridge({ type: "setWiggle", active: false });
      reportHitRects(true);
    }
  }

  function startWiggleLoop() {
    cancelAnimationFrame(wiggleRaf);
    const step = () => {
      const vw = window.innerWidth || 1200;
      const rw = wiggleRunner.offsetWidth || 260;
      wigglePhase += 0.08;
      wiggleX += wiggleDir * 3.4;
      if (wiggleX > vw - rw - 24) {
        wiggleX = vw - rw - 24;
        wiggleDir = -1;
      } else if (wiggleX < 24) {
        wiggleX = 24;
        wiggleDir = 1;
      }
      // Strictly grounded crawl along the window/screen bottom rim — NEVER floating in mid-air!
      const squishX = 1 + Math.sin(wigglePhase * 2.2) * 0.11;
      const squishY = 1 - Math.sin(wigglePhase * 2.2) * 0.07;
      wiggleRunner.style.transform = `translate3d(${wiggleX.toFixed(1)}px, 0, 0)`;
      wiggleSprite.style.transform = `scaleX(${(wiggleDir * squishX).toFixed(3)}) scaleY(${squishY.toFixed(3)})`;
      reportHitRects(false);
      wiggleRaf = requestAnimationFrame(step);
    };
    wiggleRaf = requestAnimationFrame(step);
  }

  // ===========================
  // Pixel-Accurate Hit Rects (Strictly Visible Clipped Area!)
  // ===========================
  function reportHitRects(force) {
    const now = performance.now();
    if (!force && now - lastHitReport < 85) return;
    lastHitReport = now;

    const rects = [];

    // 0a. When Center-Screen Full-Body Chat Spotlight is open, ONLY spotlight elements are interactive
    if (chatSpotlightOpen && chatSpotlight) {
      for (const el of chatSpotlight.querySelectorAll(".hit-target")) {
        const r = el.getBoundingClientRect();
        if (r.width > 2 && r.height > 2 && r.right > 0 && r.left < window.innerWidth) {
          const cs = getComputedStyle(el);
          if (cs.display === "none" || cs.pointerEvents === "none") continue;
          rects.push({
            x: Math.round(Math.max(0, r.left - 6)),
            y: Math.round(Math.max(0, r.top - 6)),
            w: Math.round(r.width + 12),
            h: Math.round(r.height + 12)
          });
        }
      }
      postBridge({ type: "hitRects", rects });
      return;
    }

    // 0. When in-overlay Pandemonium Bar Counter is open, ONLY bar UI blocks are interactive (rest stays 100% click-through!)
    if (barOpen && barStage) {
      for (const el of barStage.querySelectorAll(".hit-target")) {
        const r = el.getBoundingClientRect();
        if (r.width > 2 && r.height > 2 && r.right > 0 && r.left < window.innerWidth) {
          const cs = getComputedStyle(el);
          if (cs.display === "none" || cs.pointerEvents === "none" || Number(cs.opacity) < 0.05) continue;
          const padX = el.id === "hud" ? 16 : 4;
          rects.push({
            x: Math.round(Math.max(0, r.left - padX)),
            y: Math.round(Math.max(0, r.top - 4)),
            w: Math.round(r.width + padX * 2),
            h: Math.round(r.height + 8)
          });
        }
      }
      postBridge({ type: "hitRects", rects });
      return;
    }

    // 1. Visible clipped slice of the pet (when tucked behind bottom/right bezel, empty space stays 100% click-through!)
    if (!state.wiggleActive) {
      const vis = getVisiblePetRect();
      if (vis) {
        rects.push({
          x: Math.round(Math.max(0, vis.left - 6)),
          y: Math.round(Math.max(0, vis.top - 6)),
          w: Math.round(vis.width + 12),
          h: Math.round(vis.height + 12)
        });
      }
    }

    // 2. Other interactive UI elements
    const selectors = [
      "#bar-ledge",
      "body.show-hud #hud",
      "#bubble:not(.hidden)",
      "#music-pill:not(.hidden)",
      "#timer-pill:not(.hidden)",
      "#jump-pill:not(.hidden)",
      "#cu-status-pill:not(.hidden)",
      "#cu-confirm-card:not(.hidden)",
      "#answer-card:not(.hidden)",
      "#chat-bar:not(.hidden)",
      "#ethanol-card:not(.hidden)",
      "#dance-tv:not(.hidden)",
      "#clones-bar .clone-item",
      "#context-menu:not(.hidden)",
      "#wiggle-overlay:not(.hidden) #wiggle-runner"
    ];
    for (const sel of selectors) {
      for (const el of document.querySelectorAll(sel)) {
        const r = el.getBoundingClientRect();
        if (r.width > 2 && r.height > 2 && r.right > 0 && r.left < window.innerWidth) {
          const cs = getComputedStyle(el);
          // Do NOT skip #hud during its 180ms fade-in transition when show-hud is already active!
          const isShowingHud = el.id === "hud" && document.body.classList.contains("show-hud");
          if (cs.display === "none" || (!isShowingHud && (cs.pointerEvents === "none" || Number(cs.opacity) < 0.05))) continue;
          const padX = el.id === "hud" ? 18 : 4;
          rects.push({
            x: Math.round(Math.max(0, r.left - padX)),
            y: Math.round(Math.max(0, r.top - 4)),
            w: Math.round(r.width + padX * 2),
            h: Math.round(r.height + 8)
          });
        }
      }
    }
    postBridge({ type: "hitRects", rects });
  }

  // ===========================
  // Native Swift Host Callbacks
  // ===========================
  window.__fanHostUpdate = (info) => {
    if (!info) return;
    const prevMode = state.effectiveMode;
    state.effectiveMode = info.effectiveMode || state.effectiveMode;
    state.anchorMode = info.anchorMode || state.anchorMode;
    state.fullscreenPolicy = info.fullscreenPolicy || state.fullscreenPolicy;
    if (typeof info.hasSupport === "boolean") state.hasSupport = info.hasSupport;
    if (info.surface) state.surface = info.surface;

    document.body.classList.remove(
      "mode-focused_bar",
      "mode-kitty_bar",
      "mode-edge_right",
      "mode-fullscreen_bottom_peek",
      "mode-fullscreen_side_peek",
      "mode-fullscreen_hidden",
      "mode-dock_bottom",
      "mode-free",
      "mode-wiggle_break"
    );
    document.body.classList.add(`mode-${state.effectiveMode}`);

    for (const btn of contextMenu.querySelectorAll("button[data-mode]")) {
      btn.classList.toggle("active", btn.dataset.mode === state.anchorMode);
    }
    for (const btn of contextMenu.querySelectorAll("button[data-fs]")) {
      btn.classList.toggle("active", btn.dataset.fs === state.fullscreenPolicy);
    }

    if (prevMode !== state.effectiveMode) {
      if (!canCrawlOnSupport() && life.patrolState === "crawl") {
        life.patrolState = "rest";
        setCrawlGif(null);
      }
      if (isWidePatrolMode() && !life.dragging && typeof life.preferredXRatio === "number") {
        const maxLeft = maxPatrolLeftPx();
        const target = -Math.round((1 - life.preferredXRatio) * maxLeft);
        life.patrolX = target;
        life.patrolTargetX = target;
        life.patrolState = "rest";
        mainPetWrap.style.transform = `translate3d(${target.toFixed(1)}px, 0, 0)`;
      }
      applySprite(activeDragGif || activeCrawlGif || state.gif || "fan_33.gif");
      triggerSquash(1.06, 0.95, -40);
      if (state.effectiveMode === "fullscreen_bottom_peek" || state.effectiveMode === "fullscreen_side_peek") {
        // Brief friendly peek when entering fullscreen, then smoothly tuck into bezel!
        summonPeekPopout(1300);
      }
    }

    setTimeout(() => reportHitRects(true), 70);
  };

  let hudHoverTimer = null;

  function hideHudNow() {
    clearTimeout(hudHoverTimer);
    hudHoverTimer = null;
    document.body.classList.remove("show-hud");
  }

  window.__fanCursor = (x, y, vx, vy, inside) => {
    life.cursorX = x;
    life.cursorY = y;
    life.cursorVx = vx;
    life.cursorVy = vy;
    life.cursorInside = Boolean(inside);
    life.cursorSeenAt = performance.now();

    // Derive true hover state from native macOS cursor (never gets stuck when ignoresMouseEvents flips!)
    let overPet = false;
    let overHud = false;
    if (life.cursorInside && !state.wiggleActive && !barOpen && !chatSpotlightOpen) {
      const vis = getVisiblePetRect();
      if (vis && x >= vis.left && x <= vis.right && y >= vis.top && y <= vis.bottom) {
        overPet = true;
      }
      if (document.body.classList.contains("show-hud") && hudEl) {
        const hr = hudEl.getBoundingClientRect();
        // Generous 24px bridge corridor on both sides so moving mouse onto "升起吧台" NEVER flickers!
        if (hr.width > 4 && x >= hr.left - 24 && x <= hr.right + 24 && y >= hr.top - 12 && y <= hr.bottom + 12) {
          overHud = true;
        }
      }
    }
    life.isHovered = overPet || overHud;

    if ((overPet || overHud) && !life.dragging && contextMenu.classList.contains("hidden")) {
      if (!document.body.classList.contains("show-hud") && !hudHoverTimer) {
        hudHoverTimer = setTimeout(() => {
          hudHoverTimer = null;
          if (life.isHovered && !life.dragging && contextMenu.classList.contains("hidden")) {
            document.body.classList.add("show-hud");
            reportHitRects(true);
            setTimeout(() => reportHitRects(true), 200);
          }
        }, 180);
      }
    } else {
      const wasShowing = document.body.classList.contains("show-hud");
      hideHudNow();
      if (wasShowing) reportHitRects(true);
    }
  };

  window.__fanFocusChanged = () => {
    // Settle quietly onto the newly focused dialog without distracting movement
    if (life.patrolState === "crawl") {
      life.patrolState = "rest";
      setCrawlGif(null);
    }
    life.nextPatrolAt = Math.max(life.nextPatrolAt, performance.now() + 20000);
  };

  window.__fanDragStart = () => {
    hideHudNow();
    life.dragging = true;
    life.slidOnBar = false;
    if (typeof life.dragStartPatrolX !== "number") {
      life.dragStartPatrolX = life.patrolX;
    }
    document.body.classList.add("is-dragging");
    if (state.settings?.dragEffects !== false) {
      const tier = state.drunkTier || (state.bac >= 90 ? "lifewater" : state.bac >= 70 ? "drunk" : state.bac >= 35 ? "tipsy" : "sober");
      let dragPool = DRAG_GIFS;
      let dragLines = DRAG_LINES;
      if (tier === "lifewater" || tier === "drunk") {
        dragPool = ["fan_46.gif", "fan_37.gif"];
        dragLines = [
          "呜哇——达令别晃了，万魔殿都在转圈圈了…嗝…",
          "放我下来啦亲爱的…再晃我真要吐出灵魂了…",
          "唔…达令拎着喝醉的恶魔甩来甩去，太过分咯…"
        ];
      } else if (tier === "tipsy") {
        dragPool = ["fan_49.gif", "fan_35.gif"];
        dragLines = [
          "嘿嘿～被达令拎起来飘呀飘的，好晕好开心♪",
          "慢点嘛亲爱的，我可是喝醉也能走直线的…大概～",
          "带微醺的我私奔去哪个窗口呀，达令？🍷"
        ];
      }
      setDragGif(dragPool[Math.floor(Math.random() * dragPool.length)]);
      triggerSquash(0.94, 1.07, -45);
      const now = performance.now();
      if (now - life.lastDragBubbleAt > 10000 && state.settings?.bubblesEnabled !== false) {
        life.lastDragBubbleAt = now;
        showBubble(dragLines[Math.floor(Math.random() * dragLines.length)], tier === "drunk" || tier === "lifewater" ? "drunk" : "normal", 2200);
      }
    }
  };

  window.__fanSlideOnBar = (dx) => {
    const maxLeft = maxPatrolLeftPx();
    const base = typeof life.dragStartPatrolX === "number" ? life.dragStartPatrolX : life.patrolX;
    const prev = life.patrolX;
    const next = Math.min(0, Math.max(-maxLeft, base + dx));
    const stepDx = next - prev;
    life.slidOnBar = true;
    life.patrolX = next;
    life.patrolTargetX = next;
    life.patrolState = "rest";
    // Apply transform immediately on the same tick for zero-lag horizontal tracking
    mainPetWrap.style.transform = `translate3d(${next.toFixed(1)}px, 0, 0)`;
    if (maxLeft > 4) {
      life.preferredXRatio = Math.min(1, Math.max(0, 1 - (-next / maxLeft)));
    }
    // Use instantaneous step direction (with deadband) instead of total dx to prevent rapid flip-flop jitter
    if (Math.abs(stepDx) > 2.5) {
      phys.facing.target = stepDx < 0 ? 1 : -1;
    }
  };

  window.__fanDragLift = () => {
    // Synchronously zero patrolX when lifting off a wide window edge into free-float panel
    life.slidOnBar = false;
    life.patrolX = 0;
    life.patrolTargetX = 0;
    life.patrolState = "rest";
    mainPetWrap.style.transform = "translate3d(0, 0, 0)";
  };

  window.__fanSnapRatio = (ratio) => {
    const r = Math.min(1, Math.max(0, Number(ratio)));
    life.preferredXRatio = r;
    if (isWidePatrolMode()) {
      const maxLeft = maxPatrolLeftPx();
      const target = -Math.round((1 - r) * maxLeft);
      life.patrolX = target;
      life.patrolTargetX = target;
      life.patrolState = "rest";
      mainPetWrap.style.transform = `translate3d(${target.toFixed(1)}px, 0, 0)`;
    }
  };

  window.__fanSnapToast = (msg) => {
    if (!msg || state.settings?.bubblesEnabled === false) return;
    showBubble(String(msg), "normal", 2800);
  };

  window.__fanJumpAck = () => {
    state.jumpTarget = null;
    if (jumpPill) jumpPill.classList.add("hidden");
    document.body.classList.remove("has-jump-target");
    triggerSquash(0.92, 1.12, -90, 45);
    spawnParticles(["⚡", "✨", "🍷"], 5);
    reportHitRects(true);
  };

  window.__fanSensorUpdate = (snap) => {
    if (!snap) return;
    if (typeof snap.enabled === "boolean") sensors.enabled = snap.enabled;
    sensors.lidAngle = typeof snap.lidAngle === "number" ? snap.lidAngle : null;
    sensors.brightness = typeof snap.brightness === "number" ? snap.brightness : null;
    sensors.thermalState = String(snap.thermalState || "nominal");
    sensors.batteryTempC = typeof snap.batteryTempC === "number" ? snap.batteryTempC : null;
    sensors.isDimAmbient = Boolean(snap.enabled && snap.isDimAmbient);
    sensors.isOverheating = Boolean(snap.enabled && snap.isOverheating);
    document.body.classList.toggle("sensor-dim-ambient", sensors.isDimAmbient);
    document.body.classList.toggle("sensor-overheat", sensors.isOverheating);
  };

  window.__fanForcePressure = (pressure, stage) => {
    const prevStage = sensors.forceStage;
    sensors.forcePressure = Math.max(0, Math.min(1, Number(pressure || 0)));
    sensors.forceStage = Number(stage || 0);
    if (sensors.forceStage >= 2 && prevStage < 2) {
      triggerSquash(1.26, 0.76, 30, (Math.random() - 0.5) * 90);
      spawnParticles(["💫", "💢", "💗"], 6);
    }
  };

  window.__fanDragVel = (vx, vy) => {
    life.dragging = true;
    if (state.settings?.dragEffects === false) return;
    const v = isSideWallMode() ? -vy : vx;
    const targetTilt = Math.max(-13, Math.min(13, -v * 0.012));
    life.dragTiltTarget = life.dragTiltTarget * 0.72 + targetTilt * 0.28;
    life.dragStretchY = Math.max(-0.03, Math.min(0.045, vy * 0.00007));

    const speed = Math.hypot(vx, vy);
    const now = performance.now();
    if (speed > 520 && now - life.lastDragParticleAt > 280) {
      life.lastDragParticleAt = now;
      spawnParticles(["✨"], 1);
    }
  };

  window.__fanDragEnd = () => {
    const didSlide = Boolean(life.slidOnBar);
    life.slidOnBar = false;
    life.dragStartPatrolX = null;
    life.dragging = false;
    life.dragTiltTarget = 0;
    life.dragStretchY = 0;
    document.body.classList.remove("is-dragging");
    setDragGif(null);
    if (didSlide && typeof life.preferredXRatio === "number") {
      const ratio = Math.round(Math.min(1, Math.max(0, life.preferredXRatio)) * 1000) / 1000;
      fetch("/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ windowXRatio: ratio })
      }).catch(() => {});
    }
    if (state.settings?.dragEffects !== false) {
      triggerSquash(1.14, 0.88, -55);
      spawnParticles(["✨"], 2);
    }
  };

  // ===========================
  // Hover, Drag, Poke Combo & Menu
  // ===========================
  mainPetWrap.addEventListener("pointerenter", () => {
    life.isHovered = true;
    if (isAutoTuckMode()) {
      triggerSquash(1.05, 0.96, -40);
    }
    reportHitRects(true);
  });

  mainPetWrap.addEventListener("pointerleave", (e) => {
    if (document.body.classList.contains("show-hud") && hudEl) {
      const hr = hudEl.getBoundingClientRect();
      if (e.clientX >= hr.left - 24 && e.clientX <= hr.right + 24 && e.clientY >= hr.top - 12 && e.clientY <= hr.bottom + 12) {
        return;
      }
    }
    life.isHovered = false;
    hideHudNow();
    reportHitRects(true);
  });

  let pointerDown = false;
  let moved = false;
  let downX = 0;
  let downY = 0;

  function attachPetInteraction(el) {
    el.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      hideMenu();
      hideHudNow();
      pointerDown = true;
      moved = false;
      downX = e.screenX;
      downY = e.screenY;
      phys.sx.val = 1.08;
      phys.sy.val = 0.92;
      el.setPointerCapture(e.pointerId);
    });

    el.addEventListener("pointermove", (e) => {
      if (!pointerDown) return;
      const dist = Math.hypot(e.screenX - downX, e.screenY - downY);
      if (!moved && dist > 6) {
        moved = true;
        life.dragging = true;
        life.dragStartPatrolX = life.patrolX;
        const pr = mainPet.getBoundingClientRect();
        const grabOffsetFromRight = Math.max(20, Math.min(260, pr.right - e.clientX));
        const grabOffsetFromBottom = Math.max(16, Math.min(220, pr.bottom - e.clientY));
        postBridge({
          type: "dragStart",
          grabOffsetFromRight: Math.round(grabOffsetFromRight),
          grabOffsetFromBottom: Math.round(grabOffsetFromBottom),
          petWidth: Math.round(pr.width || 200)
        });
      }
    });

    el.addEventListener("pointerup", () => {
      if (!pointerDown) return;
      pointerDown = false;
      if (moved) {
        postBridge({ type: "dragEnd" });
      } else {
        handlePetClick();
      }
    });

    el.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      hideHudNow();
      hideMenu();
      summonPeekPopout(4000);
      if (window.webkit?.messageHandlers?.fanBridge) {
        postBridge({ type: "showContextMenu" });
        return;
      }
      // Browser preview fallback
      const menuW = 204;
      const menuH = Math.min(340, window.innerHeight - 16);
      const x = Math.min(Math.max(8, e.clientX - menuW + 20), Math.max(8, window.innerWidth - menuW - 8));
      const y = Math.min(Math.max(8, e.clientY - menuH + 20), Math.max(8, window.innerHeight - menuH - 8));
      contextMenu.style.left = `${x}px`;
      contextMenu.style.top = `${y}px`;
      contextMenu.classList.remove("hidden");
      reportHitRects(true);
    });
  }

  attachPetInteraction(petRig);
  attachPetInteraction(barLedge);

  // Hover Head-Pat Gesture ("摸头杀"): gently rubbing mouse across her head without clicking!
  petRig.addEventListener("pointermove", (e) => {
    if (pointerDown || life.dragging || state.wiggleActive) return;
    const now = performance.now();
    if (now < life.patCooldownUntil) return;
    const r = petRig.getBoundingClientRect();
    // Top 48% of her body = head & horns zone (for side wall, left 48% is head!)
    const inHeadZone = isSideWallMode()
      ? (e.clientX <= r.left + r.width * 0.52)
      : (e.clientY <= r.top + r.height * 0.48);
    if (!inHeadZone) return;

    const axisPos = isSideWallMode() ? e.clientY : e.clientX;
    const delta = axisPos - life.patLastX;
    if (Math.abs(delta) >= 12) {
      const dir = delta > 0 ? 1 : -1;
      life.patLastX = axisPos;
      if (life.patLastDir !== 0 && dir !== life.patLastDir) {
        life.patStrokes = life.patStrokes.filter((ts) => now - ts < 1600);
        life.patStrokes.push(now);
        // Subtle happy micro-squish on each gentle stroke!
        phys.sx.val = 1.05;
        phys.sy.val = 0.96;
        if (life.patStrokes.length >= 3) {
          life.patStrokes = [];
          life.patCooldownUntil = now + 4500;
          triggerSquash(1.11, 0.9, -65, 50);
          spawnParticles(["💗", "✨", "🌸"], 5);
          postEvent("headpat");
        }
      }
      life.patLastDir = dir;
    }
  });

  function triggerJumpFocus() {
    const target = state.jumpTarget;
    if (!target) return false;
    state.jumpTarget = null;
    if (jumpPill) jumpPill.classList.add("hidden");
    document.body.classList.remove("has-jump-target");
    triggerSquash(0.92, 1.12, -90, 45);
    spawnParticles(["⚡", "✨", "🍷"], 5);
    // Tell Swift to focus & raise the exact window immediately, and tell daemon to focus Herdr pane if any
    postBridge({ type: "focusWindow", target });
    fetch("/jump/focus", { method: "POST" }).catch(() => {});
    reportHitRects(true);
    return true;
  }

  if (jumpPill) {
    jumpPill.addEventListener("click", (e) => {
      if (e.target === btnJumpDismiss) return;
      e.stopPropagation();
      triggerJumpFocus();
    });
  }
  if (btnJumpDismiss) {
    btnJumpDismiss.addEventListener("click", (e) => {
      e.stopPropagation();
      state.jumpTarget = null;
      if (jumpPill) jumpPill.classList.add("hidden");
      document.body.classList.remove("has-jump-target");
      fetch("/jump/clear", { method: "POST" }).catch(() => {});
      reportHitRects(true);
    });
  }

  function handlePetClick() {
    const now = performance.now();

    // If a task/agent just finished or requested approval in another window, 1-click jumps straight there!
    if (state.jumpTarget && (now - life.lastClickAt >= 380)) {
      life.lastClickAt = now;
      triggerJumpFocus();
      return;
    }

    life.pokeTimes = life.pokeTimes.filter((ts) => now - ts < 2200);
    life.pokeTimes.push(now);

    summonPeekPopout(4600);

    // Rapid 4+ pokes -> dizzy flustered combo!
    if (life.pokeTimes.length >= 4) {
      life.pokeTimes = [];
      triggerSquash(1.2, 0.82, -100, 190);
      spawnParticles(["💫", "💢", "🍷", "✨"], 7);
      postEvent("poke_combo");
      return;
    }

    // Fast double-click -> cute Peekaboo dive-down & pop-up cheers! (NO severed 360° spin!)
    if (now - life.lastClickAt < 380) {
      life.lastClickAt = 0;
      triggerPeekaboo(240);
      postEvent("pet", { doubleClick: true });
      return;
    }

    life.lastClickAt = now;
    triggerSquash(1.15, 0.87, -95, (Math.random() - 0.5) * 90);
    spawnParticles(["💗", "✨"], 4);
    postEvent("pet");
  }

  function hideMenu() {
    if (!contextMenu.classList.contains("hidden")) {
      contextMenu.classList.add("hidden");
      reportHitRects(true);
    }
  }

  document.addEventListener("pointerdown", (e) => {
    if (!contextMenu.contains(e.target)) hideMenu();
  });

  contextMenu.addEventListener("click", (e) => {
    const btn = e.target.closest("button");
    if (!btn) return;
    const action = btn.dataset.action;
    const mode = btn.dataset.mode;
    const fs = btn.dataset.fs;
    hideMenu();
    if (action === "drink") postEvent("drink");
    else if (action === "ethanol") postEvent("ethanol_shot");
    else if (action === "sober") postEvent("sober_up");
    else if (action === "chat_random") {
      summonPeekPopout(5600);
      fetch("/llm/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({})
      }).catch(() => {});
    }
    else if (action === "wiggle") postEvent("wiggle_break");
    else if (action === "dance_tv") postEvent("dance_tv");
    else if (action === "crawl_toggle") {
      life.wigglePatrol = !life.wigglePatrol;
      fetch("/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ wigglePatrol: life.wigglePatrol })
      }).catch(() => {});
      if (!life.wigglePatrol) {
        life.patrolState = "rest";
        setCrawlGif(null);
        showBubble("💤 已暂停自动蠕动爬行～", "normal", 3000);
      } else {
        life.nextPatrolAt = performance.now() + 300;
        showBubble("🐛 醺儿开始在你的对话框上蠕动巡逻！", "success", 3400);
      }
    }
    else if (action === "open_settings") postBridge({ type: "openSettings" });
    else if (action === "music_toggle") postEvent("music_toggle");
    else if (action === "music_next") controlMusic("next");
    else if (mode) postBridge({ type: "setMode", mode });
    else if (fs) postBridge({ type: "setFullscreenPolicy", policy: fs });
  });

  function controlMusic(action) {
    fetch("/music/control", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action })
    }).catch(() => {});
  }

  btnMusicPlay.addEventListener("click", (e) => {
    e.stopPropagation();
    controlMusic("playpause");
  });

  btnMusicNext.addEventListener("click", (e) => {
    e.stopPropagation();
    controlMusic("next");
  });

  function postTimerAction(action) {
    const id = state.timer?.id || "";
    fetch("/timer", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, id })
    }).catch(() => {});
  }

  if (btnTimerToggle) {
    btnTimerToggle.addEventListener("click", (e) => {
      e.stopPropagation();
      postTimerAction(state.timer?.paused ? "resume" : "pause");
    });
  }

  if (btnTimerSkip) {
    btnTimerSkip.addEventListener("click", (e) => {
      e.stopPropagation();
      postTimerAction("skip");
    });
  }

  if (btnTimerCancel) {
    btnTimerCancel.addEventListener("click", (e) => {
      e.stopPropagation();
      postTimerAction("cancel");
    });
  }

  setInterval(() => {
    if (state.wiggleActive || life.isTucked) return;
    if (state.mood === "afk_sleep") {
      spawnParticles(["💤"], 1);
      return;
    }
    if (state.music?.playing) {
      const notes = state.music.vibe === "chill" ? ["🎵", "🍷"] : ["🎵", "🎶"];
      spawnParticles([notes[Math.floor(Math.random() * notes.length)]], 1);
    }
  }, 4200);

  bubble.addEventListener("click", () => {
    bubble.classList.add("hidden");
    bubbleVisible = false;
    reportHitRects(true);
  });

  ethanolCard.addEventListener("click", () => {
    const file = ethanolCard.dataset.file || "fan_62.jpg";
    ethanolCard.classList.add("hidden");
    reportHitRects(true);
    if (file === "fan_62.jpg" && state.bac >= 85) {
      postEvent("sober_up");
      spawnParticles(["💧", "✨"], 5);
    } else {
      postEvent("ethanol_dismiss");
      spawnParticles(["✨", "🍷"], 4);
    }
  });

  if (danceTv) {
    danceTv.addEventListener("click", () => closeDanceTv());
  }
  if (btnDanceClose) {
    btnDanceClose.addEventListener("click", (e) => {
      e.stopPropagation();
      closeDanceTv();
    });
  }

  btnWiggleDrink.addEventListener("click", () => {
    postEvent("wiggle_dismiss", { action: "drink" });
  });

  btnWiggleSnooze.addEventListener("click", () => {
    postEvent("wiggle_dismiss", { action: "snooze" });
  });

  wiggleSprite.addEventListener("click", () => {
    postEvent("wiggle_dismiss", { action: "drink" });
  });

  let chatOpen = false;

  function bounceSpotlightHero() {
    if (!spotlightHero) return;
    spotlightHero.classList.remove("pop-bounce");
    void spotlightHero.offsetWidth;
    spotlightHero.classList.add("pop-bounce");
  }

  function clearSpotlightAutoClose() {
    clearTimeout(spotlightAutoCloseTimer);
    spotlightAutoCloseTimer = null;
  }

  function scheduleSpotlightAutoClose(ms = 6500) {
    clearSpotlightAutoClose();
    spotlightAutoCloseTimer = setTimeout(() => {
      if (chatSpotlightOpen && !spotlightBusy && !(spotlightInput && spotlightInput.value.trim().length > 0)) {
        closeChatSpotlight(true);
      }
    }, ms);
  }

  function pickSpotlightGreetingGif() {
    if (state.bac >= 70) return "fan_37.gif";
    if (state.bac >= 35) return "fan_36.gif";
    return "fan_31.gif";
  }

  const answerCard = $("answer-card");
  const answerCardBody = $("answer-card-body");
  const answerCardTrace = $("answer-card-trace");
  const btnAcCopy = $("btn-ac-copy");
  const btnAcFollowup = $("btn-ac-followup");
  const btnAcClose = $("btn-ac-close");
  const spotlightCardTools = $("spotlight-card-tools");
  const spotlightBubbleTrace = $("spotlight-bubble-trace");
  const btnSpotlightCopy = $("btn-spotlight-copy");
  let lastAnswerCardRawText = "";
  let lastAnswerCardActions = [];
  let lastSpotlightRawText = "";

  if (answerCardBody) window.FanAnswerCard?.bindCardLinks(answerCardBody);
  if (spotlightBubbleText) window.FanAnswerCard?.bindCardLinks(spotlightBubbleText);

  function hideAnswerCard() {
    answerCard?.classList.add("hidden");
    reportHitRects(true);
  }

  function showAnswerCard(text, toolActions = []) {
    if (!answerCard || !answerCardBody) {
      showBubble(text, "success", 7500);
      return;
    }
    hideBubble();
    lastAnswerCardRawText = String(text || "");
    lastAnswerCardActions = Array.isArray(toolActions) ? toolActions : [];
    answerCardBody.innerHTML = window.FanAnswerCard
      ? window.FanAnswerCard.renderMarkdownLite(lastAnswerCardRawText)
      : lastAnswerCardRawText;
    if (answerCardTrace) {
      answerCardTrace.innerHTML = "";
    }
    answerCard.classList.remove("hidden");
    summonPeekPopout(9000);
    syncOverlayPlacement();
    requestAnimationFrame(() => {
      syncOverlayPlacement();
      reportHitRects(true);
    });
  }

  btnAcCopy?.addEventListener("click", (e) => {
    e.stopPropagation();
    void window.FanAnswerCard?.copyPlainText(lastAnswerCardRawText, btnAcCopy);
  });
  btnAcClose?.addEventListener("click", (e) => {
    e.stopPropagation();
    hideAnswerCard();
  });
  btnAcFollowup?.addEventListener("click", (e) => {
    e.stopPropagation();
    const rawText = lastAnswerCardRawText;
    const actions = lastAnswerCardActions;
    hideAnswerCard();
    openChatSpotlight();
    if (rawText) {
      showSpotlightReply(rawText, false, actions, { forceRich: true });
    }
  });
  btnSpotlightCopy?.addEventListener("click", (e) => {
    e.stopPropagation();
    void window.FanAnswerCard?.copyPlainText(lastSpotlightRawText, btnSpotlightCopy);
  });

  function showSpotlightReply(text, isError = false, toolActions = [], opts = {}) {
    if (!chatSpotlightOpen || !spotlightBubble || !spotlightBubbleText) return;
    spotlightBusy = false;
    spotlightBubble.classList.remove("thinking");
    lastSpotlightRawText = String(text || "");
    const useRich = !isError && (Boolean(opts.forceRich) || Boolean(window.FanAnswerCard?.shouldUseAnswerCard(lastSpotlightRawText, toolActions)));
    spotlightBubble.classList.toggle("rich-card", useRich);
    chatSpotlight?.classList.toggle("has-rich-card", useRich);
    spotlightCardTools?.classList.toggle("hidden", !useRich);
    if (useRich && window.FanAnswerCard) {
      spotlightBubbleText.innerHTML = window.FanAnswerCard.renderMarkdownLite(lastSpotlightRawText);
      if (spotlightBubbleTrace) {
        spotlightBubbleTrace.innerHTML = window.FanAnswerCard.renderTraceHtml(toolActions);
      }
      clearSpotlightAutoClose(); // Never auto-close while the user is reading a rich summary!
    } else {
      spotlightBubbleText.textContent = lastSpotlightRawText;
      if (spotlightBubbleTrace) spotlightBubbleTrace.innerHTML = "";
      scheduleSpotlightAutoClose(6500);
    }
    if (spotlightInput) {
      spotlightInput.disabled = false;
      spotlightInput.focus();
    }
    if (btnSpotlightSend) btnSpotlightSend.disabled = false;
    if (spotlightSprite && state.gif && !isError) {
      spotlightSprite.src = `/assets/gifs/${state.gif}`;
    }
    bounceSpotlightHero();
    reportHitRects(true);
  }

  function revealChatSpotlightReady() {
    clearTimeout(spotlightReadyFallbackTimer);
    if (!chatSpotlightOpen || !chatSpotlight) return;
    chatSpotlight.classList.add("spotlight-ready");
    reportHitRects(true);
    if (spotlightInput && !spotlightInput.disabled) {
      spotlightInput.focus();
    }
  }

  window.__fanChatSpotlightReady = () => revealChatSpotlightReady();
  window.__fanFocusChatInput = () => {
    if (chatSpotlightOpen && spotlightInput && !spotlightInput.disabled) {
      spotlightInput.focus();
    } else if (chatOpen && chatInput) {
      chatInput.focus();
    }
  };

  function openChatSpotlight() {
    if (!chatSpotlight || !spotlightInput) return;
    if (chatSpotlightOpen) {
      revealChatSpotlightReady();
      spotlightInput.focus();
      return;
    }
    hideMenu();
    hideHudNow();
    if (barOpen) closeBarStage();
    clearSpotlightAutoClose();
    chatSpotlightOpen = true;
    chatOpen = true;
    spotlightBusy = false;

    if (spotlightSprite) {
      spotlightSprite.src = `/assets/gifs/${pickSpotlightGreetingGif()}`;
    }
    if (spotlightBubble && spotlightBubbleText) {
      spotlightBubble.classList.remove("thinking", "rich-card");
      spotlightCardTools?.classList.add("hidden");
      if (spotlightBubbleTrace) spotlightBubbleTrace.innerHTML = "";
      const needsSetup = state.llmReady === false;
      btnSpotlightSetup?.classList.toggle("hidden", !needsSetup);
      if (needsSetup) {
        spotlightBubbleText.textContent = "达令还没配 AI 密钥呢～平时听歌、轮盘、喝酒都能直接玩；想自由聊天点下面按钮即可（不配也不影响）♪";
      } else {
        spotlightBubbleText.textContent = state.bac >= 60
          ? "嗝～达令突然把我拉到屏幕正中间，是想说什么悄悄话嘛？"
          : "达令叫我？说吧，醺儿正看着你呢♪";
      }
    }
    spotlightInput.disabled = false;
    if (btnSpotlightSend) btnSpotlightSend.disabled = false;

    chatSpotlight.classList.remove("spotlight-ready", "has-rich-card");
    stage.classList.add("hidden");
    chatSpotlight.classList.remove("hidden");
    postBridge({ type: "setChatSpotlight", active: true });
    clearTimeout(spotlightReadyFallbackTimer);
    spotlightReadyFallbackTimer = setTimeout(revealChatSpotlightReady, 85);
  }

  function closeChatSpotlight(restoreFocus = true) {
    if (!chatSpotlightOpen) return;
    clearTimeout(spotlightReadyFallbackTimer);
    clearSpotlightAutoClose();
    chatSpotlightOpen = false;
    chatOpen = false;
    spotlightBusy = false;
    if (spotlightInput) spotlightInput.blur();
    chatSpotlight.classList.remove("spotlight-ready", "has-rich-card");
    chatSpotlight.classList.add("hidden");
    if (!state.wiggleActive && !barOpen) stage.classList.remove("hidden");
    postBridge({ type: "setChatSpotlight", active: false });
    postBridge({ type: "chatClose", restoreFocus });
    setTimeout(() => reportHitRects(true), 80);
  }

  function openChatBar() {
    if (state.settings?.chatSpotlight !== false && chatSpotlight && spotlightInput) {
      openChatSpotlight();
      return;
    }
    if (!chatBar || !chatInput) return;
    hideMenu();
    hideHudNow();
    chatOpen = true;
    const needsSetup = state.llmReady === false;
    btnChatSetup?.classList.toggle("hidden", !needsSetup);
    chatInput.placeholder = needsSetup
      ? "未配置 AI · 点右侧「配置 AI」开启自由聊天"
      : "跟醺儿说一句…（定倒计时/切歌/记事/闲聊）";
    chatBar.classList.remove("hidden");
    summonPeekPopout(30000);
    syncOverlayPlacement();
    requestAnimationFrame(() => {
      syncOverlayPlacement();
      reportHitRects(true);
    });
    setTimeout(() => {
      chatInput.focus();
      chatInput.select();
    }, 30);
  }

  function closeChatBar(restoreFocus = true) {
    if (chatSpotlightOpen) {
      closeChatSpotlight(restoreFocus);
      return;
    }
    if (!chatBar || !chatOpen) return;
    chatOpen = false;
    chatBar.classList.add("hidden");
    if (chatInput) chatInput.blur();
    syncOverlayPlacement();
    reportHitRects(true);
    postBridge({ type: "chatClose", restoreFocus });
  }

  window.__fanOpenChat = () => openChatBar();
  window.__fanCloseChat = () => closeChatBar(false);
  window.__fanAppDeactivated = () => {
    if (chatSpotlightOpen) {
      const hasDraft = Boolean(spotlightInput && spotlightInput.value.trim().length > 0);
      const hasRich = Boolean(spotlightBubble && spotlightBubble.classList.contains("rich-card"));
      if (spotlightBusy || hasDraft || hasRich) return;
      closeChatSpotlight(false);
      return;
    }
    if (chatOpen) {
      const hasDraft = Boolean(chatInput && chatInput.value.trim().length > 0);
      if (hasDraft) return;
      closeChatBar(false);
    }
  };

  if (spotlightHero) {
    spotlightHero.addEventListener("click", () => {
      bounceSpotlightHero();
      if (spotlightInput && !spotlightInput.disabled) spotlightInput.focus();
    });
  }

  if (btnSpotlightClose) {
    btnSpotlightClose.addEventListener("click", () => closeChatSpotlight(true));
  }
  btnSpotlightSetup?.addEventListener("click", (e) => {
    e.stopPropagation();
    closeChatSpotlight(false);
    postBridge({ type: "openSettings" });
  });
  btnChatSetup?.addEventListener("click", (e) => {
    e.stopPropagation();
    closeChatBar(false);
    postBridge({ type: "openSettings" });
  });

  if (spotlightForm && spotlightInput) {
    spotlightInput.addEventListener("input", () => {
      if (spotlightInput.value.trim().length > 0) {
        clearSpotlightAutoClose();
      }
    });

    spotlightForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (spotlightBusy) return;
      const text = spotlightInput.value.trim();
      spotlightInput.value = "";
      if (!text) {
        closeChatSpotlight(true);
        return;
      }
      clearSpotlightAutoClose();
      spotlightBusy = true;
      spotlightInput.disabled = true;
      if (btnSpotlightSend) btnSpotlightSend.disabled = true;
      if (spotlightBubble && spotlightBubbleText) {
        spotlightBubble.classList.remove("rich-card");
        chatSpotlight?.classList.remove("has-rich-card");
        spotlightCardTools?.classList.add("hidden");
        if (spotlightBubbleTrace) spotlightBubbleTrace.innerHTML = "";
        spotlightBubble.classList.add("thinking");
        spotlightBubbleText.textContent = "醺儿正在想怎么回你…";
      }
      if (spotlightSprite) {
        spotlightSprite.src = "/assets/gifs/fan_25.gif";
      }
      try {
        const res = await fetch("/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text })
        });
        const data = await res.json();
        if (!chatSpotlightOpen) return;
        if (!data?.ok) {
          showSpotlightReply(data?.error ? `没听清：${data.error}` : "唔，脑子喝迷糊了一下，达令再说一遍嘛～", true);
        } else if ((data.line || data.reply) && spotlightBusy) {
          showSpotlightReply(data.line || data.reply, false, data.toolActions || []);
        } else if (spotlightBusy) {
          showSpotlightReply("收到啦，达令♪", false, data.toolActions || []);
        }
      } catch {
        if (chatSpotlightOpen) {
          showSpotlightReply("唔，刚刚走神没听清，亲爱的再说一句嘛～", true);
        }
      }
    });

    spotlightInput.addEventListener("keydown", (e) => {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === "Escape") {
        e.preventDefault();
        spotlightInput.value = "";
        closeChatSpotlight(true);
      }
    });
  }

  if (chatBar && chatInput) {
    chatBar.addEventListener("submit", async (e) => {
      e.preventDefault();
      const text = chatInput.value.trim();
      chatInput.value = "";
      if (!text) {
        closeChatBar(true);
        return;
      }
      // Close input bar immediately and return focus smoothly (unless tool focuses another window)
      closeChatBar(true);
      showBubble("🍷 达令稍等一下哦，醺儿这就回你♪", "normal", 6000);
      try {
        const res = await fetch("/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text })
        });
        const data = await res.json();
        if (!data?.ok) {
          showBubble(data?.error ? `⚠️ ${data.error}` : "唔，脑子喝迷糊了一下，达令再说一遍嘛～", "normal", 3800);
        }
      } catch {
        showBubble("唔，刚刚走神没听清，亲爱的再说一句嘛～", "normal", 3600);
      }
    });

    chatInput.addEventListener("keydown", (e) => {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === "Escape") {
        e.preventDefault();
        chatInput.value = "";
        closeChatBar(true);
      }
    });
  }

  // ===========================
  // In-Overlay Pandemonium Bar Counter ("万魔殿吧台 · 轮盘拼酒")
  // ===========================
  function barSpawnParticles(symbols, count = 6) {
    if (!barParticles) return;
    for (let i = 0; i < count; i++) {
      const p = document.createElement("span");
      p.className = "particle";
      p.textContent = symbols[i % symbols.length];
      p.style.left = `${22 + Math.random() * 56}%`;
      p.style.top = `${18 + Math.random() * 44}%`;
      p.style.setProperty("--drift-x", `${Math.round((Math.random() - 0.5) * 90)}px`);
      p.style.setProperty("--drift-rot", `${Math.round((Math.random() - 0.5) * 55)}deg`);
      barParticles.appendChild(p);
      setTimeout(() => p.remove(), 1100);
    }
  }

  function playBarTossFx() {
    if (!barTossFx) return;
    barTossFx.src = `/assets/gifs/fan_55.gif?t=${Date.now()}`;
    barTossFx.classList.remove("hidden");
    postBridge({ type: "playSound", name: "Glass" });
    clearTimeout(barTossTimer);
    barTossTimer = setTimeout(() => {
      barTossFx.classList.add("hidden");
    }, 1350);
  }

  function shakeDealer() {
    if (!barPetSprite) return;
    barPetSprite.classList.remove("hit-shake");
    void barPetSprite.offsetWidth;
    barPetSprite.classList.add("hit-shake");
  }

  function renderBarHearts(hp, maxHp, filled, empty) {
    let s = "";
    for (let i = 0; i < maxHp; i++) s += i < hp ? filled : empty;
    return s;
  }

  function renderBarBac(val) {
    const b = Math.min(99.5, Math.max(0, Number(val || 0)));
    if (barBacVal) barBacVal.textContent = `${b.toFixed(b >= 99 ? 1 : 0)}%`;
    if (barBacFill) barBacFill.style.width = `${Math.min(100, b)}%`;
  }

  function renderBarMatch(m, career) {
    barMatch = m;
    if (career && barCareerBadge) {
      barCareerBadge.textContent = `${career.wins || 0}胜 ${career.losses || 0}负 · 连胜${career.streak || 0}`;
    }
    if (!m) {
      barLastRound = 0;
      if (barPetSprite) barPetSprite.src = "/assets/gifs/fan_32.gif";
      if (barStartWrap) barStartWrap.classList.remove("hidden");
      if (barActionWrap) barActionWrap.classList.add("hidden");
      if (btnBarStart) btnBarStart.textContent = "🎲 坐上吧台 · 开一局轮盘拼酒";
      if (barCupsRow) {
        barCupsRow.innerHTML = [1, 2, 3, 4].map((n) => `
          <div class="shot-slot">
            <div class="shot-glass"><div class="shot-liquid"></div><span class="shot-mark">?</span></div>
            <span class="shot-caption">第${n}杯</span>
          </div>
        `).join("");
      }
      renderBarBac(state.bac);
      reportHitRects(true);
      return;
    }

    if (m.active && m.round !== barLastRound) {
      barLastRound = m.round;
      playBarTossFx();
    }

    if (barPetSprite && m.petGif) {
      const target = `/assets/gifs/${m.petGif}`;
      if ((barPetSprite.getAttribute("src") || "").split("?")[0] !== target) {
        barPetSprite.src = target;
      }
    }
    if (barSpeechText && m.petLine) barSpeechText.textContent = m.petLine;
    renderBarBac(m.bac ?? state.bac);

    if (barUserHp) barUserHp.textContent = renderBarHearts(m.userHp, m.maxHp, "❤️", "🖤");
    if (barPetHp) barPetHp.textContent = renderBarHearts(m.petHp, m.maxHp, "😈", "💤");
    if (barWingLeft) barWingLeft.classList.toggle("is-turn", m.active && m.turn === "user");
    if (barWingRight) barWingRight.classList.toggle("is-turn", m.active && m.turn === "pet");
    if (barUserTurn) barUserTurn.classList.toggle("hidden", !(m.active && m.turn === "user"));
    if (barPetTurn) barPetTurn.classList.toggle("hidden", !(m.active && m.turn === "pet"));

    if (barRoundLabel) {
      barRoundLabel.textContent = m.active
        ? `第 ${m.round} 轮 · 剩 ${m.remainingTotal} 杯${m.doubleActive ? " · 🔥烈度×2" : ""}`
        : (m.winner === "user" ? "🏆 达令胜利！醺儿喝翻啦！" : "😈 醺儿胜利！灵魂归万魔殿啦♪");
    }
    if (barCntLive) barCntLive.textContent = `🔥 烈酒 ${m.remainingLive}`;
    if (barCntBlank) barCntBlank.textContent = `🧊 清水 ${m.remainingBlank}`;
    if (barOutcome) barOutcome.textContent = m.lastOutcome || "";
    if (barPetItemsBadge) barPetItemsBadge.textContent = `🎒 醺儿道具：${m.petItemCount || 0}`;

    const canAct = m.active && m.turn === "user" && !barBusy;
    if (barDealerWrap) {
      barDealerWrap.classList.toggle("can-pour", canAct);
      barDealerWrap.title = canAct ? "直接点击醺儿 = 敬她这杯🍷" : "";
    }

    // Render real glass shot cups
    if (barCupsRow) {
      barCupsRow.innerHTML = "";
      (m.chamber || []).forEach((c) => {
        const slot = document.createElement("div");
        const isCurrent = m.active && c.index === m.cursor;
        slot.className = "shot-slot" +
          (c.consumed ? " consumed" : "") +
          (isCurrent ? " current" : "") +
          (isCurrent && canAct ? " can-click" : "") +
          (isCurrent && m.doubleActive ? " doubled" : "") +
          (c.kind === "live" ? " kind-live" : c.kind === "blank" ? " kind-blank" : "");
        const pointer = isCurrent ? `<span class="shot-pointer">${m.doubleActive ? "🔥×2" : "▼ 当前"}</span>` : "";
        const mark = c.kind === "live" ? "🔥" : c.kind === "blank" ? "🧊" : "?";
        const cap = c.consumed
          ? (c.kind === "live" ? "已喝·烈" : "已喝·水")
          : (c.kind === "live" ? "烈酒" : c.kind === "blank" ? "清水" : `第${c.index + 1}杯`);
        slot.innerHTML = `
          ${pointer}
          <div class="shot-glass">
            <div class="shot-liquid"></div>
            <span class="shot-mark">${mark}</span>
          </div>
          <span class="shot-caption">${cap}</span>
        `;
        if (isCurrent && canAct) {
          slot.title = "点击当前杯 = 自己干了🥃";
          slot.addEventListener("click", () => void sendBarAction({ action: "drink_self" }, "self"));
        }
        barCupsRow.appendChild(slot);
      });
    }

    // Controls
    if (m.active) {
      if (barStartWrap) barStartWrap.classList.add("hidden");
      if (barActionWrap) barActionWrap.classList.remove("hidden");
    } else {
      if (barActionWrap) barActionWrap.classList.add("hidden");
      if (barStartWrap) barStartWrap.classList.remove("hidden");
      if (btnBarStart) {
        btnBarStart.textContent = m.winner === "user" ? "🥂 再开一局！（趁她微醺连庄）" : "🔥 不服！再来一局喝回来！";
      }
    }

    if (btnBarSelf) btnBarSelf.disabled = !canAct;
    if (btnBarPet) btnBarPet.disabled = !canAct;

    if (barUserItems) {
      barUserItems.innerHTML = "";
      if (!m.userItems || m.userItems.length === 0) {
        barUserItems.innerHTML = `<span class="wing-empty">本轮已用完</span>`;
      } else {
        m.userItems.forEach((it) => {
          const b = document.createElement("button");
          b.type = "button";
          b.className = "bar-item-pill";
          b.disabled = !canAct || (it.id === "ice" && m.userHp >= m.maxHp) || (it.id === "double" && m.doubleActive);
          b.title = it.desc;
          b.innerHTML = `<span>${it.icon}</span><span>${it.name}</span>`;
          b.addEventListener("click", () => sendBarAction({ action: "use_item", item: it.id }));
          barUserItems.appendChild(b);
        });
      }
    }
    reportHitRects(true);
  }

  async function runPetBarTurn(m) {
    if (!barOpen || !m || !m.active || m.turn !== "pet") return;
    barBusy = true;
    renderBarMatch(m);
    // Dealer grabs & lifts the current shot glass while deciding!
    const curCup = barCupsRow?.querySelector(".shot-slot.current");
    if (curCup) curCup.classList.add("pet-lifting");
    try {
      const prevUserHp = m.userHp;
      const prevPetHp = m.petHp;
      const [res] = await Promise.all([
        fetch("/roulette/action", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "pet_step" })
        }),
        new Promise((r) => setTimeout(r, 460))
      ]);
      if (!barOpen) { barBusy = false; return; }
      const data = await res.json();
      if (data?.ok && data.match) {
        // Animate cup flying toward target (self vs dealer) before landing outcome
        const outcomeText = String(data.match.lastOutcome || "");
        const pouredToUser = outcomeText.includes("醺儿敬你");
        if (curCup) {
          curCup.classList.remove("pet-lifting");
          curCup.classList.add(pouredToUser ? "fly-self" : "fly-pet");
          await new Promise((r) => setTimeout(r, 210));
        }
        barBusy = false;
        if (!barOpen) return;
        if (data.match.petHp < prevPetHp) {
          shakeDealer();
          barSpawnParticles(["🔥", "💫", "🍷"], 7);
          postBridge({ type: "playSound", name: "Basso" });
        } else if (data.match.userHp < prevUserHp) {
          barSpawnParticles(["💥", "🍷", "😈"], 7);
          postBridge({ type: "playSound", name: "Basso" });
        } else {
          barSpawnParticles(["🧊", "✨"], 4);
          postBridge({ type: "playSound", name: "Pop" });
        }
        renderBarMatch(data.match, data.career);
        if (data.match.active && data.match.turn === "pet") {
          void runPetBarTurn(data.match);
        }
      } else {
        barBusy = false;
      }
    } catch {
      barBusy = false;
      if (barMatch) renderBarMatch(barMatch);
    }
  }

  async function sendBarAction(payload, flyDir = null) {
    if (barBusy) return;
    barBusy = true;
    const prevPetHp = barMatch?.petHp ?? 3;
    const prevUserHp = barMatch?.userHp ?? 3;
    if (btnBarSelf) btnBarSelf.disabled = true;
    if (btnBarPet) btnBarPet.disabled = true;

    let animWait = Promise.resolve();
    if (flyDir && barCupsRow) {
      const curCup = barCupsRow.querySelector(".shot-slot.current");
      if (curCup) {
        curCup.classList.add(flyDir === "self" ? "fly-self" : "fly-pet");
        animWait = new Promise((r) => setTimeout(r, 230));
      }
    }
    try {
      const [res] = await Promise.all([
        fetch("/roulette/action", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        }),
        animWait
      ]);
      const data = await res.json();
      barBusy = false;
      if (data?.ok && data.match) {
        if (payload.action === "use_item") {
          barSpawnParticles(payload.item === "double" ? ["🔥", "⚡"] : payload.item === "ice" ? ["🧊", "💚"] : ["🔍", "✨"], 5);
          postBridge({ type: "playSound", name: "Pop" });
        } else if (data.match.petHp < prevPetHp) {
          shakeDealer();
          barSpawnParticles(["🔥", "🍷", "💫"], 8);
          postBridge({ type: "playSound", name: "Glass" });
        } else if (data.match.userHp < prevUserHp) {
          barSpawnParticles(["💥", "🍷", "😈"], 7);
          postBridge({ type: "playSound", name: "Basso" });
        } else {
          barSpawnParticles(["🧊", "✨"], 5);
          postBridge({ type: "playSound", name: "Pop" });
        }
        if (data.match.winner === "user") {
          barSpawnParticles(["🏆", "🎉", "🍷", "✨"], 10);
        }
        renderBarMatch(data.match, data.career);
        if (data.match.active && data.match.turn === "pet") {
          void runPetBarTurn(data.match);
        }
      } else {
        if (data?.error && barOutcome) barOutcome.textContent = `⚠️ ${data.error}`;
        if (data?.match) renderBarMatch(data.match);
      }
    } catch {
      barBusy = false;
      if (barMatch) renderBarMatch(barMatch);
    }
  }

  // Decision Wheel inside Bar Counter
  const BAR_DEC_PRESETS = {
    dinner: ["火锅", "烧烤", "日料拉面", "轻食沙拉", "楼下随便吃"],
    code: ["彻底重构爽一把", "先跑通明天再说", "让AI帮我重写", "先喝一杯再想"],
    rest: ["再专注20分钟", "立刻起身喝水", "直接收工睡觉", "听首歌发会儿呆"],
    drink: ["招牌红酒", "双可乐特调", "长岛冰红茶", "粉红马提尼", "生命之水"]
  };
  const BAR_WHEEL_COLORS = ["#c84b91", "#6f4ea8", "#d65a7b", "#4e6fa8", "#a84e8b", "#5989a8", "#d96b6b", "#7c5cbf"];

  function getBarDecideOptions() {
    return (barDecOptions?.value || "")
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 8);
  }

  function renderBarWheel() {
    if (!barWheelSvg) return;
    const opts = getBarDecideOptions();
    const list = opts.length >= 2 ? opts : ["选项A", "选项B"];
    const n = list.length;
    const cx = 100, cy = 100, r = 96;
    let html = "";
    for (let i = 0; i < n; i++) {
      const sDeg = (i * 360) / n - 90;
      const eDeg = ((i + 1) * 360) / n - 90;
      const a0 = (sDeg * Math.PI) / 180;
      const a1 = (eDeg * Math.PI) / 180;
      const x1 = cx + r * Math.cos(a0), y1 = cy + r * Math.sin(a0);
      const x2 = cx + r * Math.cos(a1), y2 = cy + r * Math.sin(a1);
      const large = (eDeg - sDeg) > 180 ? 1 : 0;
      const color = BAR_WHEEL_COLORS[i % BAR_WHEEL_COLORS.length];
      html += `<path d="M${cx},${cy} L${x1.toFixed(1)},${y1.toFixed(1)} A${r},${r} 0 ${large},1 ${x2.toFixed(1)},${y2.toFixed(1)} Z" fill="${color}" stroke="#190e26" stroke-width="2"/>`;
      const mDeg = (sDeg + eDeg) / 2;
      const mRad = (mDeg * Math.PI) / 180;
      const tx = cx + 60 * Math.cos(mRad), ty = cy + 60 * Math.sin(mRad);
      const lbl = list[i].length > 5 ? list[i].slice(0, 4) + "…" : list[i];
      const safeLbl = lbl.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
      html += `<text x="${tx.toFixed(1)}" y="${ty.toFixed(1)}" fill="#fff" font-size="10.5" font-weight="800" text-anchor="middle" dominant-baseline="middle" transform="rotate(${(mDeg + 90).toFixed(1)} ${tx.toFixed(1)} ${ty.toFixed(1)})">${safeLbl}</text>`;
    }
    barWheelSvg.innerHTML = html;
  }

  function setBarTab(tab) {
    const isDuel = tab === "duel";
    if (btnBarTabDuel) btnBarTabDuel.classList.toggle("active", isDuel);
    if (btnBarTabDecide) btnBarTabDecide.classList.toggle("active", !isDuel);
    if (barDuelView) barDuelView.classList.toggle("hidden", !isDuel);
    if (barDecideView) barDecideView.classList.toggle("hidden", isDuel);
    if (!isDuel) renderBarWheel();
    reportHitRects(true);
  }

  let barReadyFallbackTimer = null;

  function revealBarReady() {
    clearTimeout(barReadyFallbackTimer);
    if (!barOpen || !barStage) return;
    barStage.classList.add("bar-ready");
    reportHitRects(true);
  }

  window.__fanBarReady = () => revealBarReady();

  async function openBarStage() {
    if (!barStage) return;
    hideMenu();
    hideHudNow();
    closeChatBar(false);
    barOpen = true;
    barStage.classList.remove("bar-ready");
    stage.classList.add("hidden");
    barStage.classList.remove("hidden");
    setBarTab("duel");
    postBridge({ type: "setBarMode", active: true });
    renderBarWheel();
    clearTimeout(barReadyFallbackTimer);
    barReadyFallbackTimer = setTimeout(revealBarReady, 90);
    try {
      const res = await fetch("/roulette/state");
      const data = await res.json();
      if (data?.ok) {
        if (data.match && data.match.active) {
          renderBarMatch(data.match, data.career);
          if (data.match.turn === "pet") {
            void runPetBarTurn(data.match);
          }
        } else {
          // 1-click straight into a live game: auto-deal cups right onto the wooden bar!
          const startRes = await fetch("/roulette/start", { method: "POST" });
          const startData = await startRes.json();
          if (startData?.ok) {
            barLastRound = 0;
            renderBarMatch(startData.match, startData.career);
          } else {
            renderBarMatch(data.match || null, data.career);
          }
        }
      }
    } catch {
      renderBarMatch(null);
    }
  }

  function closeBarStage() {
    if (!barOpen) return;
    clearTimeout(barReadyFallbackTimer);
    barOpen = false;
    barBusy = false;
    barStage.classList.remove("bar-ready");
    barStage.classList.add("hidden");
    if (!state.wiggleActive) stage.classList.remove("hidden");
    postBridge({ type: "barInputFocus", focused: false });
    postBridge({ type: "setBarMode", active: false });
    setTimeout(() => reportHitRects(true), 80);
  }

  window.__fanOpenBar = () => openBarStage();
  window.__fanCloseBar = () => closeBarStage();

  if (btnHudBar) {
    btnHudBar.addEventListener("pointerdown", (e) => e.stopPropagation());
    btnHudBar.addEventListener("click", (e) => {
      e.stopPropagation();
      void openBarStage();
    });
  }
  if (barDealerWrap) {
    barDealerWrap.addEventListener("click", () => {
      if (barOpen && barMatch?.active && barMatch.turn === "user" && !barBusy && !barDuelView?.classList.contains("hidden")) {
        void sendBarAction({ action: "drink_pet" }, "pet");
      }
    });
  }
  if (btnBarClose) btnBarClose.addEventListener("click", () => closeBarStage());
  if (btnBarGallery) btnBarGallery.addEventListener("click", () => postBridge({ type: "openGallery" }));
  if (btnBarTabDuel) btnBarTabDuel.addEventListener("click", () => setBarTab("duel"));
  if (btnBarTabDecide) btnBarTabDecide.addEventListener("click", () => setBarTab("decide"));

  if (btnBarStart) {
    btnBarStart.addEventListener("click", async () => {
      if (barBusy) return;
      barBusy = true;
      try {
        const res = await fetch("/roulette/start", { method: "POST" });
        const data = await res.json();
        barBusy = false;
        if (data?.ok) {
          barLastRound = 0; // force toss FX on new game
          barSpawnParticles(["🍷", "🎲", "✨"], 6);
          renderBarMatch(data.match, data.career);
        }
      } catch {
        barBusy = false;
      }
    });
  }
  if (btnBarSelf) btnBarSelf.addEventListener("click", () => void sendBarAction({ action: "drink_self" }, "self"));
  if (btnBarPet) btnBarPet.addEventListener("click", () => void sendBarAction({ action: "drink_pet" }, "pet"));

  document.querySelectorAll(".dec-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      const list = BAR_DEC_PRESETS[chip.dataset.preset];
      if (!list || !barDecOptions) return;
      barDecOptions.value = list.join("\n");
      renderBarWheel();
    });
  });

  if (barDecOptions) {
    barDecOptions.addEventListener("input", renderBarWheel);
    barDecOptions.addEventListener("focus", () => postBridge({ type: "barInputFocus", focused: true }));
    barDecOptions.addEventListener("blur", () => postBridge({ type: "barInputFocus", focused: false }));
  }

  if (btnBarSpin) {
    btnBarSpin.addEventListener("click", async () => {
      const options = getBarDecideOptions();
      if (options.length < 2) {
        if (barSpeechText) barSpeechText.textContent = "至少写 2 个选项我才能帮你转轮盘嘛，达令～";
        return;
      }
      btnBarSpin.disabled = true;
      btnBarSpin.textContent = "🍷 轮盘飞转中…";
      renderBarWheel();
      playBarTossFx();
      try {
        const res = await fetch("/roulette/decide", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ topic: "吧台决断", options })
        });
        const data = await res.json();
        if (data?.ok) {
          const n = data.options.length;
          const sliceDeg = 360 / n;
          const targetMod = (360 - (data.winnerIndex * sliceDeg + sliceDeg / 2)) % 360;
          const currentMod = ((barWheelAngle % 360) + 360) % 360;
          let delta = targetMod - currentMod;
          if (delta <= 0) delta += 360;
          barWheelAngle += 5 * 360 + delta;
          if (barWheelSvg) barWheelSvg.style.transform = `rotate(${barWheelAngle}deg)`;
          if (data.career && barCareerBadge) {
            barCareerBadge.textContent = `${data.career.wins || 0}胜 ${data.career.losses || 0}负 · 连胜${data.career.streak || 0}`;
          }
          setTimeout(() => {
            if (barPetSprite) barPetSprite.src = "/assets/gifs/fan_50.gif";
            if (barSpeechText) barSpeechText.textContent = data.verdict || `🍷 万魔殿轮盘拍板：就选「${data.winner}」！`;
            if (barDecVerdict) {
              barDecVerdict.textContent = `✨ 天命拍板：${data.winner}`;
              barDecVerdict.classList.remove("hidden");
            }
            barSpawnParticles(["✨", "🍷", "🎉"], 8);
            postBridge({ type: "playSound", name: "Glass" });
            btnBarSpin.disabled = false;
            btnBarSpin.textContent = "🔮 再转一次吧台轮盘";
            reportHitRects(true);
          }, 2550);
          return;
        }
      } catch {}
      btnBarSpin.disabled = false;
      btnBarSpin.textContent = "🔮 转动吧台轮盘拍板";
    });
  }

  document.addEventListener("keydown", (e) => {
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === "Escape" && chatSpotlightOpen) {
      closeChatSpotlight(true);
      return;
    }
    if (e.key === "Escape" && barOpen) {
      closeBarStage();
    }
  });

  // WebSocket live connection to local daemon
  function connectWS() {
    const proto = location.protocol === "https:" ? "wss" : "ws";
    const ws = new WebSocket(`${proto}://${location.host}/ws`);
    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === "snapshot" && msg.state) {
          applyState(msg.state);
          if (barOpen && typeof msg.state.bac === "number") {
            renderBarBac(msg.state.bac);
          }
        } else if (msg.type === "chat_reply" && msg.text) {
          const actions = Array.isArray(msg.toolActions) ? msg.toolActions : [];
          if (barOpen && barSpeechText) {
            barSpeechText.textContent = msg.text;
          } else if (chatSpotlightOpen && spotlightBubbleText) {
            showSpotlightReply(msg.text, false, actions);
          } else if (window.FanAnswerCard?.shouldUseAnswerCard(msg.text, actions)) {
            showAnswerCard(msg.text, actions);
          } else {
            showBubble(msg.text, msg.tone || "success", 6000);
          }
        } else if (msg.type === "bubble") {
          if (barOpen && barSpeechText && msg.text) {
            barSpeechText.textContent = msg.text;
          } else if (chatSpotlightOpen && spotlightBubbleText && msg.text) {
            showSpotlightReply(msg.text, false);
          } else {
            showBubble(msg.text, msg.tone || "normal", msg.durationMs || 5200);
          }
        } else if (msg.type === "timer_done") {
          summonPeekPopout(7500);
          triggerSquash(1.16, 0.86, -90);
          spawnParticles(["🔔", "✨", "🍷"], 6);
          postBridge({ type: "playSound", name: "Glass" });
        } else if (msg.type === "dance_tv") {
          openDanceTv(msg.durationMs || 14000);
        } else if (msg.type === "open_window") {
          if (msg.window === "roulette") void openBarStage();
          else if (msg.window === "gallery") postBridge({ type: "openGallery" });
          else if (msg.window === "receipt") postBridge({ type: "openReceipt" });
        } else if (msg.type === "cu_state" && msg.state) {
          renderComputerUseState(msg.state);
        } else if (msg.type === "focus_window" && msg.target) {
          postBridge({ type: "focusWindow", target: msg.target });
        }
      } catch {
        // ignore malformed frames
      }
    };
    ws.onclose = () => {
      setTimeout(connectWS, 1200);
    };
    ws.onerror = () => {
      ws.close();
    };
  }

  const cuStatusPill = $("cu-status-pill");
  const cuStatusText = $("cu-status-text");
  const btnCuStop = $("btn-cu-stop");
  const cuConfirmCard = $("cu-confirm-card");
  const cuConfirmApp = $("cu-confirm-app");
  const cuConfirmSummary = $("cu-confirm-summary");
  const cuConfirmReason = $("cu-confirm-reason");
  const btnCuAllow = $("btn-cu-allow");
  const btnCuDeny = $("btn-cu-deny");
  let activeCuConfirmId = null;

  function renderComputerUseState(cu) {
    if (!cu) return;
    const isRunning = Boolean(cu.enabled && (cu.busy || cu.runActive) && cu.stepLabel && !cu.pendingConfirm);
    if (cuStatusPill && cuStatusText) {
      cuStatusPill.classList.toggle("hidden", !isRunning || chatSpotlightOpen);
      if (isRunning) cuStatusText.textContent = cu.stepLabel;
    }
    // Live-stream step progress straight inside Spotlight while waiting for a multi-step Computer Use task!
    if (chatSpotlightOpen && spotlightBusy && spotlightBubble && spotlightBubbleText && isRunning) {
      spotlightBubble.classList.remove("thinking");
      spotlightBubble.classList.add("rich-card");
      chatSpotlight?.classList.add("has-rich-card");
      spotlightCardTools?.classList.add("hidden");
      const esc = (s) => String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
      const recent = Array.isArray(cu.steps) ? cu.steps : [];
      const rows = recent
        .map((st, idx) => `<div>${idx + 1}. ${st.ok ? "✓" : "✗"} ${esc(st.label)}${typeof st.ms === "number" ? ` (${st.ms}ms)` : ""}</div>`)
        .join("");
      spotlightBubbleText.innerHTML =
        `<div class="cu-live-head"><span>🟣 ${esc(cu.stepLabel)}</span><button id="btn-spotlight-abort" class="ac-btn" type="button">■ 急停 (双击Esc)</button></div>` +
        (rows ? `<div class="cu-live-steps">${rows}</div>` : `<div class="cu-live-steps">纯后台运行中，不抢鼠标焦点…</div>`);
      $("btn-spotlight-abort")?.addEventListener("click", (e) => {
        e.stopPropagation();
        void fetch("/computer/abort", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reason: "spotlight_stop" })
        }).catch(() => {});
      });
    }
    if (cuConfirmCard) {
      const p = cu.pendingConfirm || null;
      activeCuConfirmId = p ? p.id : null;
      cuConfirmCard.classList.toggle("hidden", !p);
      if (p) {
        if (cuConfirmApp) cuConfirmApp.textContent = p.app || "桌面";
        if (cuConfirmSummary) cuConfirmSummary.textContent = p.summary || p.action || "";
        if (cuConfirmReason) cuConfirmReason.textContent = p.reason || "";
      }
    }
    syncOverlayPlacement();
    reportHitRects(true);
  }

  btnCuStop?.addEventListener("click", (e) => {
    e.stopPropagation();
    void fetch("/computer/abort", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason: "pill_stop" })
    }).catch(() => {});
  });

  function sendCuConfirmDecision(allow) {
    if (!activeCuConfirmId) return;
    const id = activeCuConfirmId;
    activeCuConfirmId = null;
    cuConfirmCard?.classList.add("hidden");
    reportHitRects(true);
    void fetch("/computer/confirm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, allow })
    }).catch(() => {});
  }

  btnCuAllow?.addEventListener("click", (e) => {
    e.stopPropagation();
    sendCuConfirmDecision(true);
  });

  btnCuDeny?.addEventListener("click", (e) => {
    e.stopPropagation();
    sendCuConfirmDecision(false);
  });

  window.addEventListener("resize", () => {
    if (!life.dragging && life.patrolState === "rest" && isWidePatrolMode() && typeof life.preferredXRatio === "number") {
      const maxLeft = maxPatrolLeftPx();
      const target = -Math.round((1 - life.preferredXRatio) * maxLeft);
      life.patrolX = target;
      life.patrolTargetX = target;
    }
    syncOverlayPlacement();
    reportHitRects(true);
  });
  setInterval(() => {
    syncOverlayPlacement();
    reportHitRects(true);
  }, 600);

  connectWS();
  requestAnimationFrame(updateLifeLoop);
})();
