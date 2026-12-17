// Feature flags. Flip a flag here (or set the env var at build time) to bring a
// hidden feature back - nothing behind it is deleted.
//
// PvP: the Play-menu option, the PvP tab, the incoming-challenge pop-ups, the
// idle-nudge "battle" lines and the walkthrough mention. All PvP code, API calls
// and screens stay in the app; this only controls the ways INTO them.
// ON by default. To hide it again set `false` here, or build with
// VITE_SHOW_PVP=false.
export const SHOW_PVP_ENTRY = import.meta.env?.VITE_SHOW_PVP
  ? import.meta.env.VITE_SHOW_PVP !== 'false'
  : true

// PvP as a row in the menu's section DROP-DOWN (the picker that lists
// Leaderboard / Club / Mail / Me / Shop / Settings on phones). Off: PvP is
// reached from the round Play menu (SHOW_PVP_ENTRY above) instead. The PvP
// tab/screen itself is unchanged. Turn on: `true` here, or
// VITE_SHOW_PVP_IN_DROPDOWN=true.
export const SHOW_PVP_IN_DROPDOWN = import.meta.env?.VITE_SHOW_PVP_IN_DROPDOWN
  ? import.meta.env.VITE_SHOW_PVP_IN_DROPDOWN === 'true'
  : false

// Heading-up map rotation (the map turns to face the way you face: GPS course
// while moving, phone compass otherwise - hooks/useHeading.js): the whole
// feature - rotation, the follow / heading-up recenter cycle, north indicator,
// first-time hint, the "Rotate map while running" setting, the hidden debug
// panel and the shared RUN / IDLE view used for the hero animation. OFF: the map stays north-up exactly as before,
// nothing of it is mounted (no listeners, timers, oversized rotor or extra
// tiles) and any stored setting value is ignored. All the code stays in the
// app. ON by default; turn off with VITE_MAP_ROTATION=false.
export const MAP_ROTATION_ENABLED = import.meta.env?.VITE_MAP_ROTATION
  ? import.meta.env.VITE_MAP_ROTATION === 'true'
  : true

// Boss raid (co-op boss fight): the main-screen chip, the raid screen, the
// one-run fight and its rewards. ON by default. With no raid (or a backend
// without the endpoint) it stays invisible: one small request, then one every
// 5 minutes - no chip, no toast, no socket topic, no image. Kill switch: build
// with VITE_RAID=false and nothing of it is mounted, no request is made and no
// socket topic is opened.
export const parseRaidFlag = (value) =>
  String(value ?? '')
    .trim()
    .toLowerCase() !== 'false'
export const RAID_ENABLED = parseRaidFlag(import.meta.env?.VITE_RAID)
