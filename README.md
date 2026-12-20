# Crowndoku

A calm, procedurally generated logic puzzle. Place one crown in every row, every column and every colored region – and crowns may never touch, not even diagonally. Every puzzle has exactly one solution, and every puzzle can be solved by logic alone.

Play it at **https://kjeksfjes.github.io/crowndoku/**.

Built with Vue 3 (`<script setup>`), TypeScript and Vite. No backend, no runtime dependencies besides Vue, no audio files.

## Commands

```sh
npm install          # installs from public npm (pinned in .npmrc)
npm run dev          # dev server on http://localhost:5173
npm run build        # type-check + production build into dist/
npm run preview      # serve the production build

npm test             # Vitest: engine, generator, session, gestures, persistence, hints
npm run test:e2e     # Playwright: real gestures in desktop Chrome and Pixel 7 touch emulation
npm run bench        # generator surveys in scripts/ (difficulty supply, long level runs)
```

**Dev tools.** Opening the game with `?dev` in the address (any build) turns on the dev tools until `?dev=0`; the device remembers it apart from the save (`testMode.ts`). Settings then has a *Test mode* switch (below) and a *Dev tools* section, loaded as its own chunk only then. It shows the current puzzle's seed, requested vs. measured difficulty and technique counts. It can jump the progression to any level, or generate a custom puzzle by size, difficulty and seed. Custom puzzles run in a sandbox: they aren't saved, don't count as progress, and finishing one (or reloading) returns you to your level. *Reset today's daily* makes the daily puzzle unsolved and unstarted again, and *Reset everything* clears all saved data and reloads, to see the game as a first-time player.

Playwright uses the system Google Chrome (`channel: 'chrome'`) and starts its own dev server on port 5179.

## Releases

A published GitHub Release deploys the game to GitHub Pages (`.github/workflows/pages.yml`: unit tests, then a build under `/crowndoku/`). The version in `package.json` is the one the bug report shows, so bump it first:

```sh
npm version 0.2.0 --no-git-tag-version   # package.json and package-lock.json
git commit -am "chore: 🔖 release 0.2.0"
git tag v0.2.0 && git push && git push --tags
gh release create v0.2.0 --title "0.2.0" --notes "…"
```

The workflow can also be run by hand from the Actions tab to redeploy without a release.

## How to play

| Input | Action |
| --- | --- |
| Tap / click | Toggle a cross (✕) on a cell |
| Drag | Cross out every cell you pass (starting on a ✕ erases instead). A drag that starts along a row or column keeps to it, even if your finger drifts, and moving back along it undoes what it marked, down to the start cell, and the start cell too if the drag ends there (an erasing drag puts its crosses back) |
| Double-tap / double-click | Place a crown |
| Arrow keys, Space/X, Enter/C, Backspace | Keyboard play on the board |
| Ctrl/⌘+Z or U, H | Undo, hint |

**First level.** A first-time player learns by doing: level 1 starts with a short walkthrough (`walkthrough.ts`) instead of a rules sheet. A card in the hint card's place asks for one move at a time, ringed on the board like a hint: place the first crown, cross out the rest of its row (a drag), its column and the cell touching it (a tap), then place the crown those crosses force. Level 1 is picked by hand (`levels.ts`), not generated, so every step has a move and generator changes can't break it. Each step is worked out from the board, so the walkthrough resumes after a reload and steps back with undo. Auto-cross is held off meanwhile, since crossing out is the lesson. *Skip* ends it and says where help lives; *How to play* in Settings has the rules and can run the walkthrough again, as a replay of level 1 once the player has moved on.

Regions are told apart by color on an even grid. For players who find the colors hard to tell apart, **Settings → Accessibility → Region spacing** groups each region's tiles, with wider gaps at region borders, so regions read as shapes without relying on color.

The theme follows the device's light or dark appearance; **Settings → Appearance → Theme** can pin Light or Dark instead. Dark mode is its own warm palette, not an inversion: a brown-black page, a sunk board tray, and region colors re-tuned in OKLCH (same hues, mid-tone lightness) so they stay distinct, with warm white crosses on them. Each board picks its colors by its seed from the sets with the fewest look-alike pairs (closer than 0.05 in OKLab, in whichever theme they're closer): none up to 7×7, as few as the 12 colors allow from 8×8, and those never side by side.

A crown is checked against the solution the instant it is placed, and either way the result is final. A correct crown stays for good. A wrong crown never stays on the board: it flashes red and leaves a permanent **miss**, a muted red ✕. No tap, drag, undo or restart removes either one. *Auto-cross* shows every cell a correct crown rules out, over any cross you put there yourself, and those cells are settled too. It unlocks when level 25 is solved (`autoCross.ts`, the last of the Easy-only levels), so new players first learn by hand what a crown rules out; the completion card says so, and Settings shows the switch locked until then. It stays off until switched on.

**Crowns per level.** Every mistake and every hint is a slip. A solve earns 3 crowns with no slips, 2 with one or two, and 1 otherwise. The crowns still at stake show next to the level number. Solving a board plays a short win sequence: a brief hold so the winning crown lands, then region by region, in a wave from the top left, the marks clear, the region merges into one solid shape and lights up with a note as it settles, and then the crowns you kept fly from the top bar into the completion card. Any tap or key skips to the end, and reduced motion starts there. Tap the level number to see every reached level with its crowns and replay any of them; a replay keeps your best result and never moves you back in the progression. A sheen sweeps across the region of each crown you place, and a quieter one, with a soft note, runs along a row, column or region the moment your own crossing finishes it (its crown placed and every other cell ruled out). Below the completion card's button, the next level's size and difficulty are shown, calling out a first of either, when solving it opens an Endless tier, and when a new difficulty starts within a few levels.

**Daily puzzle.** Each calendar day (the player's local date) has one puzzle, found at the top of the levels sheet; a gold dot on the level number shows while it's unsolved. It takes the size and difficulty of the level five ahead of yours, with a seed from the date, so players at the same stage share it. Its game is saved apart from the progression and its puzzle is fixed once opened, so leaving, reloading or moving on a few levels doesn't change it. Solving it records its crowns and time for the day and returns you to your level; earlier days can't be played.

**Endless.** Fresh random puzzles in one tier per difficulty: Easy (6×6–7×7), Medium (7×7–8×8), Hard (8×8–9×9), Expert (9×9–10×10) and Master (10×10). A tier unlocks the first time you solve a level of its difficulty (Easy at level 8, then 27, 65, 102 and 152), and once open it stays open, even if the progression later changes. The completion card announces each unlock, the first one in full, and the Endless tab in the levels sheet marks new tiers until you've seen them. Each tier keeps its own game in progress, with a random seed saved so a reload resumes the same puzzle, and the next puzzle is generated in the background. Endless puzzles show your crowns but don't move your level or count toward your level crowns. Each tier counts its solves and keeps a best time, set by flawless solves only; these are stored as running totals, since endless solves are unlimited.

## Architecture

```
src/
  engine/            pure TypeScript, no DOM, runs in the worker and in tests
    rng.ts           seeded PRNG (mulberry32) + seed mixing
    rules.ts         geometry, region connectivity, rule validation
    solver.ts        exact solution counter (proves uniqueness)
    logic.ts         human-style deduction engine (difficulty + hints)
    difficulty.ts    rating → label
    generator.ts     generation pipeline, GENERATOR_VERSION
    progression.ts   level number → size, target difficulty, seed
    hints.ts         next helpful step from the player's board
  game/
    session.ts       framework-free board state: marks, transactions, undo
    gestures.ts      tap / double-tap / drag recognizer (DOM-free)
    persistence.ts   versioned localStorage save + validation
    audio.ts         Web Audio synthesis, haptics
    levels.ts        generateLevel(level): level 1 by hand, the rest generated
    walkthrough.ts   the first level's guided steps, worked out from the board
    store.ts         Vue store: wires session to sound, timer, hints, saves
  worker/            generator Web Worker + promise client with prefetch cache
  components/        Vue UI (board, cells, bars, sheets, completion)
  ui/palette.ts      region colors: no look-alikes, maximum neighbour contrast
```

The layers depend one way: `engine` knows nothing about the game, `game/session` knows nothing about Vue, and only `store.ts` and the components touch Vue.

**State model.** The session stores only player intent: a mark per cell (empty, cross, crown, miss) and a transaction history. Crowns and misses live outside the history, so undo can never touch them. Automatic crosses are *derived* from the crowns whenever the setting is on, so toggling the setting or reloading can never leave stale auto-crosses behind. Every cross action is one transaction (`tap`, `drag`, `hint`); undo reverts exactly one.

**Gestures.** A tap acts on pointer-down, so crosses appear with no delay. A second press on the same cell within 320 ms is a double tap: the session rolls back the provisional cross from the first press and toggles the crown, so a double tap never leaves an ✕ behind. Crossing into another cell (past an 8 px slop) turns the press into a drag; fast swipes are sampled along the segment so no cell is skipped, and the start cell's tap is folded into the drag's transaction. Pointer capture keeps a drag alive outside the board, and cancellation commits what was drawn. Hit-testing is arithmetic on the grid's bounding box, not `elementFromPoint`.

## Puzzle generation

`generatePuzzle({ size, seed, difficulty })` runs up to a fixed number of attempts. Attempt *k* uses its own RNG seeded from `(seed, size, difficulty, k, GENERATOR_VERSION)`, so results are reproducible.

1. **Solution.** Randomised backtracking places one crown per row and column with no two in adjacent rows within one column of each other.
2. **Regions.** Each crown seeds a region. Regions grow one cell at a time, picked with weights that favour small regions (balance), using a random growth rate per region (size variety) and a random "snakiness" that prefers frontier cells with few same-region neighbours (arms and bends instead of blobs).
3. **Uniqueness.** The exact solver (`solver.ts`) searches row by row with column/region bitmasks, the touch rule and a reachability prune, stopping at two solutions. While a second solution S′ exists, the generator takes a crown cell of S′ that is not an intended crown and hands it to a neighbouring region, which then contains two S′ crowns, so S′ dies. If that cell is a cut vertex, the orphaned piece goes with it; both regions stay connected and the intended solution survives every move. The loop is bounded (12·N steps).
4. **Shape filter.** Rejects boards with too many single-cell regions, an oversized region, or a straight full-length stripe.
5. **Logical rating.** The board must be solvable by the deduction engine without guessing, otherwise it is rejected.
6. **Final gate.** `verifyPuzzle` re-checks every invariant independently (connected regions, valid solution, exactly one solution, and that solution equals the stored one) before anything leaves the generator.

If no attempt matches the requested difficulty, the closest valid puzzle is returned with its **true** label and `fallback: true`. If no valid puzzle was produced at all, a `GenerationError` is thrown, and `generateLevel` then tries up to three derived backup seeds (still deterministic). `generatePuzzle` also accepts an optional `timeLimitMs`, but the game doesn't use it: a wall-clock limit would make the puzzle depend on device speed, and the fixed attempt budget already bounds the work.

Typical cost: 0.3 ms per attempt at 5×5 and about 2 ms at 10×10. Levels 1–260 all generate at their target difficulty with zero fallbacks; the slowest took about 0.2 s on a laptop, in the worker, usually prefetched while you solve the previous level.

`GENERATOR_VERSION` must be bumped whenever a change alters output. Saves record the version; a save from another version starts that level fresh instead of restoring marks onto a different board. While a level is still loading, the pending save is kept, and saves are deferred until a drag finishes.

## Difficulty rating

`logic.ts` solves on a candidate grid, always applying the easiest technique that makes progress:

1. **single** – a row, column or region has one open cell left.
2. **confinement** – a region's open cells lie in one row/column (so the rest of that line is out), or a line's open cells lie in one region (so the rest of that region is out).
3. **neighborhood** – a crown on a cell would wipe out every open cell of another row, column or region, so that cell is out. The solver takes the most visible one: a probe that *touches* every wiped-out cell beats one that also *lines up* with some, which beats one that needs its own *region*; then fewer cells win. A step that needs the region, or lines up across more than three cells, is *hidden* and only used once no two-unit hall set is left. The solver rules out one such cell per step, but a hint marks every cell that wipes out the same unit the same way (both cells touching a pair, say), since one piece of reasoning covers them all.
4. **hallSet** – *k* regions whose open cells fit in *k* rows (or columns) own those lines, so everything else in them is out. The same applies in mirror form. Only *k* ≤ half the open units is searched, because a group of size *k* in one direction is the complement of a group of size *m − k* in the other.
5. **forcing** – assume a crown, propagate techniques 1–4, find a contradiction, and so eliminate the cell. The solver takes the shortest chain (then the easiest techniques along it) and keeps it, so the hint can walk through it.

The label (`difficulty.ts`) comes from the hardest technique needed and how often:

| Label | Requirement |
| --- | --- |
| intro | ≤ 6×6, singles and at most two confinement steps |
| easy | singles and confinement only: the basic patterns |
| medium | one to six neighborhood steps and at most one hall set, of two units |
| hard | more neighborhood steps, a hidden one, several hall sets, or a hall set of three |
| expert | a hall set of four or more |
| master | at least one forcing step |

This is a documented approximation of human difficulty. Neighborhood steps are weighed by how *visible* they are, and forcing steps by their chain length (recorded as `longestChain`; any forcing step makes a puzzle master, however short its chain); a hall set counts the same however spread out it is. New techniques slot into `FINDERS` in `logic.ts`, and thresholds were tuned with `npm run bench`.

**Progression** (`progression.ts`): one change at a time, so a new difficulty first comes on a board size the player knows and a new size first comes at a difficulty they know. 5×5 intro → 6×6 intro → 6/7 easy from 8 → 7×7 easy from 16 → the first medium (7×7) every third level from 26 → 8×8 arrives as easy from 35 → medium on 8×8 from 45 → 9×9 arrives as easy from 55 → 8×8 hard and 9×9 medium from 65 → 9×9 hard and medium alternating from 80 → expert every fifth level from 100 → from level 120 a mix of 9×9 and 10×10 hard/expert → from level 150 expert with one master in five → from level 200 expert and master (two in six) throughout, mostly 10×10, with one hard breather in six, repeating forever. Each stage cycles a short pattern with breather levels. Boards stop at 10×10 because an 11×11 expert puzzle takes about ten times longer to generate (median 0.5 s, up to 3 s on a fast laptop), too slow for cold loads on a phone. Level seeds are `mixSeed(salt, level)`, so level *n* is the same puzzle for everyone.

**Tips.** A few one-time cards appear in the hint card's place and stay until one of their buttons is pressed; only that counts a tip as given, so one left open when the board changes comes back the next time it's due. Each solving pattern beyond singles has its own tip, shown once the board has been still for a moment, the first time the pattern can be used on a puzzle whose solution needs its technique, even if the solver would take an easier step first (`hintsOfEachKind` in `hints.ts`): a confinement either way (a region's cells in one line, a line's cells in one region), two open cells and the cells touching both, a cell touching three or more, a cell that rules out a whole unit by lining up, a hall set either way, and forcing (`tips.ts`, from the `pattern` the hint reports). *Show me* opens that step as a hint without costing a crown. Once auto-cross is unlocked it is offered on the next puzzle, or later to a player who keeps crossing out by hand what crowns rule out, at a moment no pattern tip is due. Which tips have been given is saved; a save from before tips counts as having met the patterns of the levels already passed, and a save that kept tips by technique as having seen the patterns those cards described.

**Home screen app.** Crowndoku installs as a home screen web app (`public/manifest.webmanifest`; icons rendered from `public/icon.svg` by `node scripts/make-icons.mjs`), which opens without the browser's bars: the closest thing to full screen on an iPhone. A phone browser that can install suggests it once, on an untouched board after the first solve (iPhone: Share → Add to Home Screen; Android: an Install button), and Settings keeps a *Home screen app* row. On an iPhone the installed app has storage of its own, so progress travels as a code (`transfer.ts`): while the install card is open the address carries it, and an installed app opened from that address with nothing played takes it in; otherwise a fresh installed app asks first whether to paste progress copied in Safari (*Settings → Move progress → Copy / Paste*), which also moves progress between devices. On a page without the Clipboard API (plain http, such as the dev server opened from a phone) copying falls back to the older copy command, or shows the code to copy by hand, and pasting offers a field (`ui/clipboard.ts`).

**Full screen in the browser.** On a phone, *Settings → Full screen* hides the browser's bars without installing (`ui/fullScreen.ts`). Where the browser offers the Fullscreen API (Android's Chrome) it asks for it directly. Safari on iPhone doesn't offer it to pages, but it minimises its bars when the page is swiped up, so there the page grows taller than the screen with the game stuck to the top, keeping the board's bars-out size and place as the bars tuck away while the controls and help cards below take the freed space (turning the phone returns to normal play), and an overlay asks for one swipe up. Once the window is taller than the page's viewport (Safari) or has grown since the overlay opened (iPhone browsers that resize the whole page, such as Vivaldi) the bars are tucked away, the page stops taking swipes, and the bars stay away until the player taps the address bar, which returns the page to normal play. In a browser that shows neither, the overlay still goes once a swipe has scrolled the page and settled, and the page scrolls freely until it is back at the top. The game is sticky rather than fixed because Safari hit-tests fixed elements off target with its bars minimised, and the page is far taller than the bars need because near its end Safari lets the visible area run past it.

**Test mode.** For testers, with the dev tools on: a switch in Settings, kept on the device apart from the save so it survives *Reset everything*. Switching it on sets the save aside; switching it off reloads the page with the save put back as it was (`crowndoku:pre-test`, `loadSave`). It adds a bar above the board to step or jump through the progression. A jump plays as a player who just reached that level: every level before it solved with 3 crowns (in the tester's own time, else 100:00), none after it, only the Endless tiers those levels open, and the tips such a player has had (each pattern's whose first level is behind them, auto-cross's past its unlock). The bar can also restart the board from empty (mistakes, hints and time too), or solve it at once for 3, 2 or 1 crowns. Settings then also offer *Copy bug report* (version and commit, board with regions and marks, settings, device), an overview of the tips (given or not, and the first level whose solution needs each pattern, which opens empty or played up to the step that needs it so the tip shows; `PATTERN_FIRST_LEVEL` in `tips.ts`, checked against the engine by `tips.test.ts`; any tip, or all of them, can be shown again), and a reset of every one-time thing (tips, the walkthrough, Endless's New marker) that keeps progress.

## Hints

A hint comes in two stages. The first only rings the row, column or region to look at and asks the question that finds the step; *Show me* (or Hint again) gives the full explanation. A hint never guesses. First, if one of your crosses covers a crown cell, it says so by **row**, without revealing the cell. Otherwise the deduction engine runs from your board (correct crowns plus your crosses) and the easiest available step is highlighted and explained in words. For a forcing step, the crowns its chain would place are shown as numbered ghost crowns, and the row, column or region left without room is highlighted. *Apply* performs it as one undoable step. Only if no deduction exists, which hasn't been observed since every puzzle is logically solvable, is a crown revealed. Hint use is counted once per board state, at the first stage.

## Persistence

One versioned JSON document in `localStorage` holds settings, the current level, completed levels (time, mistakes, hints) and the active game: level, seed, generator version, marks as a digit string, compact undo history, counters and elapsed time. The daily puzzle and each Endless tier keep their own game in the same form, and Endless also stores which tiers you've seen. The tips already given are kept too. The puzzle itself is not stored; it is regenerated from its seed and the save is validated against it. Crowns must be solution cells, marks must fit the board, and the history must replay back consistently. A broken history is dropped on its own; anything else invalid starts the level fresh. Storage failures (private mode, quota) are logged and the game keeps running.

## Sound

Every effect is synthesised with the Web Audio API, in two sound sets the player picks between in Settings (*Sound set*; changing it plays a cross, an erase and a crown as a preview) while one is settled on. Both share the same notes and pacing. **Bubble** (the default) is crisp: a pen-like check for a cross (a short scratch and click, then a firmer woody click a third up as it lands; quicker, quieter and rate-limited while dragging), a bubble pop for erasing, a low bloop under a ringing bubble note for a correct crown, a sinking note for a miss, a pop in reverse for undo, bubble notes for hints, regions and the crowns on the card, rising bubbles over a soft low C for completion, and dry clicks and small bubbles for controls. **Felt** is wood and felt: a soft tock for crosses (quieter and rate-limited while dragging), a knuckle knocking on wood for erasing, a wooden knock with a warm mallet note for a correct crown, a muted low thud for a miss, a soft reversed whoosh for undo, a quiet low note per region resolving into a warm chord for completion, and a rising mallet note per crown as it lands on the card; mallet notes darken as they fade. In both, a press that is held or dragged ends with a soft note as it lifts (a bubble note in Bubble, a mallet note in Felt). Both play through a small, soft room. Controls outside the board are quieter still: in Felt a tock for buttons and a two-tock click for switches, in both a soft breath as sheets open and close, a dull knock on a cell that can't change, and a preview at the new volume when the slider is released. The audio context starts on the first input a browser lets start audio: a tap's lift, a click or a key, but not a touch press, nor (on iOS) the lift that ends a drag, so a drag right after a reload is silent until the next tap. Sounds made before then aren't saved up: only the latest plays, if still fresh. A context the system paused (another app, the lock screen) is asked to resume on return and on the next press, and one that still won't run is rebuilt on the next tap. The bug report ends with a log of recent audio events. Volume, mute and the sound set are saved, and haptics (Vibration API) are used where available.

## Known limitations

- **iOS:** Safari has no Vibration API, so there are no haptics. Web Audio is silenced by the hardware mute switch.
- **WebKit not tested automatically:** the Playwright WebKit browser isn't installed here, so touch is covered by Chrome's mobile emulation and real CDP touch events. Real-device testing on iPhone is still worth doing.
- **Color-only by default:** with Region spacing off, regions are distinguished by color alone. Region spacing is the non-color alternative.
- **No dark theme yet.** The palette is tuned for a warm light theme.
- **Generation time on slow devices:** the worst level seen took about 0.6 s on a laptop. A low-end phone may take a few seconds for an occasional 9×9 or 10×10 expert level, but this happens in the worker, usually while you solve the previous level, and a spinner covers any wait.
- **Difficulty is an approximation:** see above. Expert puzzles depend on hall sets of four or more regions, which are rare on small boards, so expert and master appear only from 9×9.
- **Undo history** is capped at 400 steps per level.
