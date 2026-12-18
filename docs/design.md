# Design notes

## The loop

Predict, plan, run, observe, improve. The battle can't be changed once it starts, so the
plan is the only thing that decides the result, and changing one thing in Plan B is a fair
experiment.

## Rules

The lawn is 5 rows by 9 columns. Invaders walk in from the right at a quarter of a tile a
second (one tile every 4 seconds) and eat what is in their way at 100 damage a second.
One that reaches the house ends the battle. The garden wins when every invader is defeated.

| Plant | Cost | What it does |
| --- | --- | --- |
| Sunbloom | 50 | Makes 25 sun every 24 s |
| Seed Spitter | 100 | 20 damage every 1.5 s along its row |
| Hedge | 50 | 3600 health: a wall |
| Puffball | 25 | Gets ready in 15 s, then bursts for 1800 on the first invader to touch it |
| Boom Berry | 150 | Bursts 1 s after planting: 1800 to everything in the 3 x 3 square |
| Frost Spitter | 175 | Like a Seed Spitter, and slows what it hits to half speed for 10 s |

| Invader | Health |
| --- | --- |
| Slug | 200 |
| Snail | 560 (360 of it shell) |
| Beetle | 1300 (1100 of it armour) |

Plants have 300 health unless stated, and each kind has a seed cooldown (7.5 s; 30 s for Hedge
and Puffball; 50 s for Boom Berry). In queue and program levels you get 25 sun every 10 s.

## Modes

- **Formation**: every plant goes in at 0:00 with a fixed budget; cooldowns don't apply.
- **Planting queue**: plant blocks only. The list is strict: the top block waits until it can
  be bought (sun, cooldown, a free tile) and nothing below it can jump ahead. A block can be
  switched to "skip if blocked".
- **Program**: adds `WAIT n seconds`, `WAIT UNTIL condition` and `IF condition / ELSE`.
  Conditions compare sun, time, invaders in a row, invaders on the lawn, the column of the
  closest invader in a row, invaders defeated or plants of a kind, joined with AND / OR and
  flipped with NOT.

## Engine

A fixed 50 ms tick, the same in the browser and in Node, with no `Math.random` and no clock.
Each tick:

1. spawn invaders, passive sun
2. run the program (at most one purchase a tick)
3. plants act: sun, arming, fuses, shots
4. seeds fly (swept, so nothing is skipped); invaders walk or bite
5. bursts, clean-up
6. check the outcome (reaching the house beats winning on the same tick)

Every tick is recorded as a compact snapshot plus the program cursor and the reason it is
waiting, so the replay can jump anywhere, in either direction, and the debugger can explain
any moment.

Mystery rows come from a seeded shuffle. Trial *n* picks rows by counting in mixed radix
over the mystery groups, so the trials cover every combination exactly once.

## Balance method

`tools/balance.mjs` searches for the strongest plan for a level and measures:

- **best**: the largest invader-health multiplier the plan still beats in every trial
  (binary search)
- **one change**: the win rate of 150 single-change neighbours of the best plan
- **random / thoughtful**: win rates of random plans and of plans built the way a careful child
  might (Sunblooms first, shooters in the rows threatened first, traps for heavy rows), with
  some noise

The target is best ≈ 1.2–1.5: the best plan wins with room to spare, a plan 70–80% as good
still wins, and random plans lose.

## Artwork

All drawing is code (canvas paths). There are no image files apart from the app icon, and
no copied sprites. Every sprite has a colour version and a black-and-white version for
e-ink.
