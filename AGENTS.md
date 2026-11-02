# Working in Crowndoku

Principles for agents (and people) changing this repo. The README explains how the game and the engine work; read it first. This file is about *how to work* here.

## Diagnose before you tune

Player feedback describes a symptom, not a cause. "This is too hard", "this sounds wrong", "the reset didn't work" are where an investigation starts, not instructions to change a number.

- **Reproduce the exact case.** A screenshot of a board is enough to rebuild it: read the regions, crowns and crosses off the image, check the regions against `generateLevel(n)`, and run the solver or `findHint` on that state.
- **Find out what the code did and why** before deciding what to change. Example: a 7×7 medium felt far too hard. Lowering the difficulty would have looked like a fix. The real cause was that the solver took the *first* neighborhood step it found instead of the most visible one, so the hint showed a step that was hard to see while a simple one was on the board.
- **Say so when the request treats a symptom.** Propose the fix for the cause, and keep the requested change as an option if it still makes sense.
- For anything larger than a small fix, **assess and suggest first**: findings, options, a recommendation, and what it would change for existing players. Then build.

## Measure with the engine, don't guess

- The generator and solver are deterministic, so questions about difficulty, supply and speed have exact answers. Write a throwaway probe in `scripts/` (run with `npx vitest run --config vitest.bench.config.ts scripts/<file> --silent=false`), read the output, and delete the probe.
- `scripts/levels.test.ts` (`FROM`/`TO` env vars) checks a range of levels for fallbacks and slow generation. Run it after any change to the engine or the progression.
- Generation must stay fast enough for a phone: puzzles are generated in a worker and usually prefetched, but a cold load still waits for one. Report timing alongside any engine change.

## The solver is the model of the player

- `logic.ts` decides both the difficulty label and the hints. A change there changes both.
- It should reason the way a person does: take the deduction that is *easiest to see*, not merely the first valid one. When a puzzle feels harder than its label, suspect the solver's choices before the thresholds.
- Labels are an approximation. Thresholds in `difficulty.ts` should rest on surveys and the owner's playtesting; call new ones provisional until they have been played.

## Determinism is a contract

Level *n* is the same puzzle for everyone, and the daily puzzle is the same for everyone at the same stage.

- Anything that changes which puzzle a seed produces (solver step order, grading thresholds, region growth, attempt seeding) needs a `GENERATOR_VERSION` bump in `generator.ts`.
- Changing `progression.ts` stages changes which puzzle a level number gets.
- Both mean: a game in progress restarts (a level's save carries its difficulty, so a stage change is caught even when the board size stays), and completed levels keep their records but point to new puzzles. State this in the proposal before doing it.
- Never change `SEED_SALT` or the daily salt.

## Derived, not stored

Ratings (crowns) are computed from the stored mistake and hint counts every time, never saved. Changing `rating.ts` re-rates every past result. Prefer the same pattern for new features: store the facts, derive the presentation.

## Tone and feel

- Crowndoku is calm. No guilt mechanics, nagging, countdown pressure or punishing streak losses; rewards should feel earned and satisfying.
- Sounds are soft and woody (`audio.ts`), never plinky. UI sounds are subtler than game sounds.
- All motion respects `prefers-reduced-motion`, and any tap skips the win sequence.
- Colours are tokens in `style.css` using `light-dark()`; region colours come from `regionColor()`. Don't hardcode colours in components, and check both themes.

## Verifying

- The owner judges visuals, animation and sound by eye and ear. Use Playwright for behaviour and "does it render" smoke checks, and say what you could not verify instead of claiming it looks right.
- Test behaviour this project owns. A real bug gets a regression test built from the reproduced case.
- Before handing over: `npm test`, `npm run build`, and `npm run test:e2e` when the UI changed.

## Gotchas

- **HMR and saving:** stale store instances from hot reloads still write the save on `pagehide`. That's why *Reset everything* sets a sessionStorage flag and clears the save on the next load instead of clearing it directly.
- **e2e types:** the e2e tsconfig has no DOM types; assert styles with `toHaveCSS` instead of reading them in `page.evaluate`.
- **e2e saves:** to plant a save, use an init script guarded by a sessionStorage flag, or the page's own `pagehide` save overwrites it.

## Backlog

Work is tracked with beads (`bd`), local to the owner's machine. Run `bd list` to see the backlog and `bd show <id>` for a task's details and notes.
