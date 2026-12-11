# Seasonal theme (winter)

All of it lives in `src/theme/` and `src/assets/season/`. Only `season.js` reads dates.

## Turn it off

In `src/theme/season.js` set `ACTIVE_SEASON = null`. The UI is then identical
to the non-season app; the season CSS and assets are never loaded.

## Change the dates

Edit `SEASONS.winter.start` / `.end` (`YYYY-MM-DD`, device local time).
`end` is inclusive: active through the end of that day.

## Preview

`localStorage.fahhkit_season = 'on'` forces it on, `'off'` forces it off
(read only in `season.js`). Remove the key to follow the dates.

## What the season changes

- HUD level badge + XP bar: red candy-cane look (`season-winter.css`, scoped to `.game-hud-level`).
- Popups: candy-cane frame on `GameModal`/`GameSheet` (`.gm-dialog`) and the run result card (`.run-report-card`), with a snow drift on the ribbon (`SnowDrift` in `seasonArt.jsx`).
- Menu header (the tab dropdown bar, plus the PvP header): red gradient, candy-cane frame, snow drift and holly sprig (`MenuHeaderArt` in `seasonArt.jsx`).
- Holly ring on the big round menu button, gift box for the daily reward, winter loading screen.

## Remove it completely

1. Delete `src/theme/` and `src/assets/season/`.
2. `src/main.jsx`: remove the `initSeason` import and call.
3. `src/pages/GamePage.jsx`: remove the `<HollyRing>` line inside `.game-menu-btn`, and the two `theme` imports.
   4b. `src/components/DailyChest.jsx`: restore the plain chest `<img>` in `DailyHudChest` and drop the `GiftBox`/`isSeasonActive` imports.
   4c. `src/game/ui/GameModal.jsx`: remove the `snow` prop, the `{snow && ...<SnowDrift />}` line and the two `theme` imports (and `snow` on the `<TitleRibbon>` in `Layer`).
   4d. `src/components/RunReportCard.jsx`: remove the `{isSeasonActive() && <SnowDrift />}` line and the two `theme` imports.
   4e. `src/pages/GamePage.jsx`: remove the two `{isSeasonActive() && <MenuHeaderArt />}` lines (and `MenuHeaderArt` from the import).
4. `src/components/GameLoadingBackdrop.jsx`: remove the season image branch.
