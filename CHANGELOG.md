# Changelog

All notable changes to **Fan Soule** are documented in this file.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [0.4.0] - 2026-12-19

### Added
- **Durable Personal Agent Core (SQLite WAL)**: Persistent Pomodoro focus/break timers, absolute & recurring scheduled reminders, local todos, restart recovery watchdog, and a clean 6-tool orthogonal router layer.
- **Local Behavioral Knowledge Graph & Opt-in macOS iKnow**: Zero-permission local habit & rhythm facts with PII stripping and dismiss/restore controls, plus opt-in macOS iKnow knowledge reader.
- **Safety-Gated Computer Use**: Optional desktop automation support with hard-deny rules for destructive commands/auth apps, physical confirmation prompts for sensitive actions, and a `RepeatGuard` loop breaker.
- **Origin-Window Binding & Smart `⌘.` Jump-Back**: Binds CLI/agent runs (including `agy` CLI, Ghostty/terminals, T3 Code, and Antigravity GUI) to their origin window with per-agent host isolation so `⌘.` jumps right back to running or finished tasks without misbinding.
- **Music Choreography Rock-Hand Call (`fan_54.gif`)**: Optional rock-hand call GIF with beat-synced calibration.

### Changed
- **Optional AI Onboarding**: Removed hardcoded default LLM model and added clearer optional AI configuration onboarding in Settings.
- **Unified Window Anchor Modes**: Removed legacy Kitty-specific anchor mode and automatically migrate existing configs to `focused`.

### Fixed
- **Spotlight Quick-Chat & IME Layering**: Fixed single-press hotkey activation and IME candidate window layering in the Spotlight chat bar.
- **Active T3 Code & `agy` CLI Detection**: Preserved active T3 Code working state and included `agy` CLI in Antigravity turn-settle detection.

## [0.3.0] - 2026-12-18

### Added
- **In-App Auto-Updater (`检查更新与原地静默安装`)**: Checks GitHub Releases (`SHA256SUMS.txt` verified), downloads architecture-matched `.zip`, atomically swaps `FanSoule.app`, and relaunches seamlessly from Settings (`关于`) or the menu bar.
- **Restrained One-Click GitHub Star**: Compact `wakaka6/fan-soule` link + subtle Star button in Settings sidebar & About pane — idempotently stars via local `gh` (never unstars if already starred; zero errors or prompts if `gh` is unavailable, silently falls back to opening the repo in browser).
- **Music Choreography Cheer (`fan_29.gif`)**: Added hands-up cheer motion with 2-beat rhythm sync; music expression pool toggles now apply live without restart.

### Fixed
- **Left-Edge Disappearance & Overlay Layout**: Switched non-sidewall `#pet-overlays` to absolute positioning so HUD/bubbles never shift `#main-pet-wrap` width off-screen near the left window edge.
- **Smooth Window-Edge Dragging**: Fixed jittery edge dragging by keeping `patrolX` stable while dragging, attaching macOS RunLoop timers to `.common` mode, and aligning `patrolX` with panel snap on lift/drop.
- **Public Release Signing**: `scripts/package-mac.sh` no longer auto-signs public packages with a personal `Apple Development` certificate.

## [0.2.0] - 2026-12-15

### Added
- **In-Overlay Pandemonium Bar Counter (`万魔殿轮盘拼酒`)**: Hover over Fan Soule and click `🍸 升起吧台 · 拼酒` to raise a transparent floating wooden neon bar counter directly on your desktop — featuring glass shot cups, `fan_55.gif` cup-toss animations, 4 tabletop items (`🔍 窥酒镜` / `🥃 加倍烈度` / `🔄 偷梁换柱` / `🧊 冰块醒神`), direct cup/dealer clicking, and an inline Decision Wheel (`🔮 决断转盘`).
- **Signature Cocktail Menu & 63-GIF Collection Gallery (`特调酒单与63张图鉴成就`)**: 6 signature drinks with meme card popups (`fan_60.jpg` 百事×可口双拼, `fan_61.jpg` 冰红茶, `fan_62.jpg` 99.5% 生命之水), complete 63-asset catalog with live desktop performance preview, and 13 unlockable bar achievements.
- **Living KV-Cache LLM & Wine Notebook (`活人感引擎与万魔殿小酒本`)**: Sticky prompt-cached LLM persona, automatic warm-cache diary reflection, periodic memory GC & profile consolidation, and Quick Chat (`⌥⇧Space`) with local tool calling.
- **Daily Bar Receipt (`今日酒馆收工账单`)**: Dedicated summary window with daily coding/AI/music stats, bar title, and LLM remark.
- **Global Jump-Back Hotkey (`⌘.`)**: Jump straight back to the latest finished or approval-blocked agent window.
- **Standalone macOS Packaging & CI/Release**: `scripts/package-mac.sh` compiles the Bun daemon into `FanSoule.app/Contents/Resources/` for zero-dependency double-click `.dmg`/`.zip` releases, plus `bun test` suite and GitHub Actions CI/Release workflows.

### Changed
- Rebalanced BAC curve: reduced AI token BAC gain (with a 65% soft cap), changed 99.5% Life Water to a `+38%` crit instead of forcing instant `99.5%`, and sped up natural sobering metabolism to `1.8%/min`.
- Added 10-minute cooldown deduplication to `recordSongPlay` and stricter factual rules for memory profile consolidation.

## [0.1.0] - 2026-12-14

### Added
- Initial macOS native `NSPanel` + transparent `WKWebView` floating desktop pet for **梵·醺儿 (Fan Soule)**.
- Window-sticky tracking (`focused` / `kitty` / `edge_right` / `dock_bottom` / `free`), fullscreen policies, screen-share stealth (`sharingType = .none`), and boss key (`⇧⌘.`).
- Vibe Coding integrations for **Pi**, **OMP**, **Herdr**, **Magpie**, **Zsh**, and **Git**.
- Beat-synced music choreography (Apple Music / Spotify / Chrome music tabs + CoreAudio energy meter) and anti-sedentary tactical wiggle mode.
