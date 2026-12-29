# EMBERICE — curling on a frozen lake over a magma heart

The sheet is cut into lake ice above a burning ember core, and the house
rings glow around it. You are team EMBER (orange) against team FROST
(blue) in full 8-end curling matches — and sweeping is real: hold sweep
and your two sweepers melt a glowing liquid road in front of the stone,
cutting friction and curl while it lasts. Stop, and the road refreezes.

- Real stone physics: rotation-driven curl that bites harder as the stone
  slows, equal-mass collisions with momentum and spin transfer, pebbled-ice
  friction with micro-wobble, and the melt-trail sweeping model
- 4 shot calls — draw, guard, takeout, freeze — with aim, power and handle
  controls, an aim-preview ghost simulated through the same physics, and a
  skip's-call card that reads the board every stone
- AI skips that plan honestly: they simulate dozens of candidate deliveries
  on a cloned sheet, score the resulting board, and release with an aim
  error scaled by their skill
- Full match structure: 8 ends, hammer rule, blank ends, steals, extra end
  if tied, live scoreboard, stones-remaining pips, shot-stone readout
- 3 rinks with genuinely different ice — Ember Lake, Aurora Shelf (fast,
  glassy, curls hard) and Obsidian Deep (slow, rough, melt refreezes fast)
- 5-skip tournament ladder from Pippa Vale to the Emberkeeper, unlocked by
  winning, persisted between sessions
- Painterly canvas art with one light source (the ember core): brush-filled
  surfaces, aurora and mountain parallax, breathing sweepers with streaming
  scarves, squash-and-flash collisions, ice-crack bursts, steam, snow,
  floating call-outs, screen shake, vignette and film grain
- Synthesised WebAudio sound, zero assets: slide noise tracking stone
  speed, brush hiss while sweeping, granite-crack takeouts, scoring bells
- Last-shot trail replay (R), speed toggle (F), mute (M), keyboard + mouse,
  fully offline static game

Play: `node serve.ts` then open http://localhost:8080 — or serve `game/`
with any static server. Controls: 1–4 shot, A/D aim, W/S power, Q/E
handle, Enter deliver, hold Space (or mouse) to sweep.

[![make.fun · best-curling-game-20261228-2125](https://make.fun/badge/best-curling-game-20261228-2125.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![rank](https://make.fun/badge/best-curling-game-20261228-2125/ragnardellinger/emberice-curling/rank.svg)](https://make.fun/bounty/best-curling-game-20261228-2125/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![reward](https://make.fun/badge/best-curling-game-20261228-2125/ragnardellinger/emberice-curling/reward.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
