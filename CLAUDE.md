# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A web "Snakes and Ladders" game with extra special squares, items, and (later) online multiplayer with ladder/ranking. `README.md` is the source of truth for requirements. It separates the full-game requirements from the **MVP section** and a list of **deferred decisions**. Read the MVP section before adding features: anything outside it is out of scope until the user says otherwise. Do not invent rules; if a rule is a deferred decision, ask.

The MVP is built: 2–6 players (any mix of humans and AI, at least one human) on the 42-square starter map, desktop browser, placeholder 3D graphics, no sound, no server. Several humans play hot-seat on one screen.

## Commands

```bash
npm run dev          # Vite dev server (http://localhost:5173)
npm test             # all tests (Vitest, run once)
npx vitest run src/rules/game.test.ts           # one test file
npx vitest run -t "chain effects"               # tests matching a name
npm run typecheck    # tsc for the whole project + tsc -p tsconfig.rules.json
npm run build        # typecheck + production build
```

There is no linter configured.

## Architecture

- **`src/rules/`**: the game rules, pure TypeScript with **no browser code**. `tsconfig.rules.json` compiles it with only the ES2022 lib (no DOM), and `npm run typecheck` runs it, so accidental DOM use fails the check. This module is meant to move to a server later (the server will be authoritative for dice, moves, effects, and rewards).
  - `game.ts`: `createGame`, `playTurn(state, rng)` returning `{ state, events }`, `ranking`. State is immutable; `playTurn` returns a new state. The UI replays the returned `GameEvent`s as animations and log messages.
  - `rng.ts`: the `Rng` interface. Randomness is always injected (dice and Min Square). Tests use `fixedRng([...])` for exact rolls and `seededRng`.
  - `map.ts`: `parseMap(yamlText)` (YAML, zod schema, then `checkMapRules`). Throws `MapValidationError` listing every problem.
  - `layout.ts`: grid coordinates for the two layouts (`zigzag` and `spiral`, see `cellOf`/`spiralCells`; a spiral must fill its grid, checked in `checkMapRules`; `wallsOf` says where a spiral's walls go: between squares that are neighbours on the grid but not along the path, plus the outer wall. The board draws them in `Board.buildWalls`). `setup.ts`: the seat setup (`Seats`: one Human/AI/Empty slot per character), validation (`seatProblems`, 2–6 players, one per character, at least one human), `playersFromSeats`, `shuffleSeats`.
- **`maps/*.yaml`**: the map data (ladders, snakes, special squares, items). Maps are data, not code. `src/client/maps.ts` (`loadMaps`) imports every file in the folder with `import.meta.glob` and calls `parseMap`; any invalid map shows an error screen instead of starting. Each map needs its own `id` and `name`; the New Game window lists them sorted by `name` (`starter-42.yaml` is "Map 42", `spiral-49.yaml` is "Spiral"), with a hint worked out from the map by `summarizeMap` in `squareInfo.ts` (counts of every kind of square, so new maps and new square kinds need no list to update).
- **`src/client/`**: Vite + Three.js client. `itemBar.ts` (the active player's 3 item squares), `itemArt.ts` (item names, descriptions and pictures) and `itemTooltip.ts` (hover pop-up), `board.ts` (orthographic isometric scene, placeholder boxes, token tweens, per-square token spacing, `pickSquare` for choosing a target square and `fireCannon`), `cannonFx.ts` (the cannon shot animation), `particles.ts` (shared puffs and flying bits), `theme/` (the visual styles: `types.ts` is the contract, `wooden.ts` and `classic.ts` are the themes, `index.ts` is the registry; the board only asks the theme how things look), `squareView.ts` (one square: tile, picture, hover lift and glow, press spring), `squareFx.ts` (idle animations per kind of square, the same in all themes), `faceTexture.ts` (the picture on a square, painted by the theme), `mouseFx.ts` (the Mice Square visit: one animation when the mouse steals, another when there is nothing to steal), `squareInfo.ts` and `squareTip.ts` (square descriptions) and `threeUtils.ts` (`tween`, `disposeTree`), `figureArt.ts` (the six characters drawn as SVG strings, cut out of a paper outline by an SVG filter; a character with wings has a wider drawing, see `figureViewBox`). A seventh character, Taras, is drawn but switched off: he is in `DISABLED_LOOKS`, not in `CHARACTERS`, so he cannot be picked (turning him on is described at `CHARACTERS` in `rules/types.ts`; he is waiting for a redesign) and `figures.ts` (SVG → canvas texture, cached and preloaded; a figure is a flat cylinder stand plus a camera-facing paper plane). The SVG is loaded as an `<img>`, so it must be strict XML (no duplicate attributes); `figureArt.test.ts` checks that, `hud.ts` (side panel, dice, log), `screens.ts` (start menu, the New Game pop-up with seats, character heads and map choice, result, map error, dev item list), `maps.ts` (loads all map files), `hotkeys.ts` (the hotkey actions, defaults, rules for choosing a key, and saving in localStorage; the roll key in `hud.ts`, the item keys and the key shown on each slot go through `getHotkeys()`, never a hard-coded key; the Settings and Hotkeys screens are in `screens.ts`), `controller.ts` (runs a game: waits for the human roll, auto-plays the AI, replays events in order), `main.ts` (wiring).

## Rules that are easy to get wrong

- Positions: the start is **0**, squares are **1..squares**, and reaching or passing the last square finishes (no exact roll needed).
- Turn order is the fixed character order (Lila, Luna, May, Jake, Alex, Zoro), not "human first".
- The game ends when only one player has not finished; that player takes the last place.
- Items (`src/rules/items.ts`): 3 slots per player (`PlayerState.items`, free slot = `null`), everyone starts with `lucky_eight`. `useItem(state, slot, rng, { square? })` is called by the client *before* `playTurn`; it frees the slot, sets `state.turn` (one item per turn, dice sides) and `playTurn` resets `turn` when the turn passes. `giveItem` picks up an item (full stash: drop by default, or replace a slot). Item definitions have a `timing` (only `before_roll` exists) and a `targeting` (`'occupied_square'` for `timos_cannon`, which needs `{ square }` from `cannonTargets(state)`; `canUseItem` is false when there is no target). Items that react to rolls or squares need new pause points in the turn. Names, descriptions and art live in the client, not the rules.
- `src/rules/effects.ts` holds what `playTurn` and the cannon share: `arrive` (move a player, finish at the last square, resolve the snake/ladder/special chain), `endIfOver` (the game ends when at most one player has not finished; a cannon shot can finish several at once) and `nextUnfinished`. A cannon shot (`cannon_fired` + `move` events with reason `cannon`) can finish the shooter, in which case `useItem` passes the turn itself, or end the game.
- Maps list their items (`MapDef.items`, `items:` in the YAML, default = every item). The dev-only **I** key opens a list of them (`itemPickerScreen`) and adds the picked item to the current player.
- Effects chain (snake, ladder, special square), limited to 10 per turn (`MAX_CHAIN_EFFECTS`). At the limit a `chain_limit` event is emitted and the player stays where they are.
- The Mice Square (`mice`): stopping on it (also by being pushed or climbing onto it) makes a mouse steal one random held item (`mouse_stole` event, `rng.int(0, held - 1)`, the item is gone) or find nothing (`mouse_found_nothing`, no rng used). It is resolved in `effects.ts` with the other effects and does not move the player.
- `squareKind(map, square)` (`src/rules/squares.ts`) says what a square is. The client has a description for every kind (`SQUARE_INFO` in `squareInfo.ts` is a `Record<SquareKind, ...>`, so a new special square type does not compile without one, and a test checks it); the board shows it on hover in the top left corner (`squareTip.ts`, `Board.onHover`).
- Special squares not in the MVP (`little_story`, `helper`, ...) are accepted in map files but currently have no effect (`resolveEffect` in `game.ts`).
- The map checks reject: out-of-range squares, ladders going down, snakes going up, a square with two roles, and snakes/special squares on the last square.

## Visual styles (themes)

Everything about how the board looks lives in a `Theme` (`src/client/theme/types.ts`). `Board` and `SquareView` never hard-code a color, material or picture; they ask the theme. To add a style: add its id to `THEME_IDS`, write `theme/<name>.ts` (copy `classic.ts` for the simplest example, `wooden.ts` for a full one), and add it to `THEMES` in `theme/index.ts` (both are `Record`s over the ids, so the compiler points at what is missing). `Theme.emblems` is a `Record<SquareKind, string | null>`, so a new kind of square must be given a picture (or null) in every theme, and a new special square type must also get its description in `squareInfo.ts`. `theme/theme.test.ts` checks every registered theme. The wooden theme draws its wood grain with code (`woodTexture.ts`), no image files. The page address `?theme=classic` picks a theme for trying out (`themeFromLocation`); there is no Settings > Theme yet.

Animations are not part of a theme: `SquareView` (hover lift and glow, press spring) and `squareFx.ts` (idle animations per kind of square) work the same for every theme and only take their colors from it (`Theme.fx`, `Theme.props`).

The picture on top of a square (`paintFace`) covers `FACE_UNITS` (1.34) tile units, not one tile: the tile is a diamond on screen, and a picture of the tile's own size would leave the corners of the diamond uncovered, so text placed near a corner (like a number) would end up off the tile. Place things with `at(right, up)` from the middle of the tile and keep |right| + |up| under 0.66.
