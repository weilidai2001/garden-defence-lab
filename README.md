# Garden Defence Lab

A garden-defence game for children (made for an 8-year-old) that is really a lab for
experiments and a first taste of programming. You don't fight the battle with quick taps.
You **write a plan**, **run it**, and then **scrub through the replay** to find out why it
worked or didn't.

**Play it:** https://weilidai2001.github.io/garden-defence-lab/
(add `?eink` to the address for the black-and-white e-ink version)

Everything runs in the browser: no account, no server, nothing sent anywhere. It works
offline once it has loaded.

## How it plays

1. **Predict.** Read the question, look at the wave plan and guess: will the garden be safe?
2. **Plan.** Pick a plant and tap the lawn. Each plant becomes a block in your program.
3. **Run.** The battle plays out on its own. The same plan always gives the same battle.
4. **Observe.** Drag the timeline backwards and forwards, step one tick (1/20 s) at a time,
   and tap any plant or invader to look closer. The debugger shows which block is running
   and why it is waiting ("waiting for 25 more sun").
5. **Improve.** Copy the plan to Plan B, change one thing, and compare the two battles side
   by side. The compare screen finds the first moment they differ.

Three kinds of experiments, one chapter each:

| Chapter | Mode | What it teaches |
| --- | --- | --- |
| 1. Where to stand | **Formation**: everything is planted at the start | Placement, budget |
| 2. Sun and order | **Planting queue**: a strict list, bought top to bottom when affordable | Order, economy, a queue |
| 3. Waiting and choosing | **Program**: `WAIT`, `WAIT UNTIL`, `IF / ELSE`, `AND / OR / NOT` | Conditions, timing, branching |

Levels 9–11 have mystery rows: the plan is tested in 2 or 4 battles where the invaders
come in different rows, and it must win all of them. That's where `IF` earns its keep.

All characters are original: Sunbloom, Seed Spitter, Hedge, Puffball, Boom Berry and Frost
Spitter against Slugs, Snails and Beetles.

## Music and sound

Three pieces of music and a sound for what happens in the battle, all original and all made by
the page as it plays (Web Audio): there are no audio files, so nothing to license, credit or
download, and the offline copy stays small.

- **Morning in the garden** on the list of experiments, **Thinking it over** (slow, no drums)
  while you plan or compare, and **Snail parade** while a battle plays.
- The battle is heard as it plays forward: seeds hitting (higher for the top rows), sun arriving,
  plants sprouting, Puffballs getting ready and bursting, Boom Berries, invaders defeated (each
  kind its own), plants eaten, a horn for each wave and an alarm for a breach. The program is
  heard too: a blip up or down when an IF chooses, a ding when a WAIT UNTIL comes true. A battle
  ends with a jingle, a bigger one the first time an experiment is solved.
- Busy moments are thinned out (`js/cues.js`): the same sound never repeats faster than a set
  gap, the big moments win, and at 10× only the big moments sound. Playing backwards or dragging
  the timeline only ticks.
- **Music** and **Sounds** switch separately on the home page; the speaker button on an
  experiment turns both off or on. Nothing plays until the first tap (browsers require one), and
  sound pauses while the page is hidden. On an iPad, silent mode mutes it.
- [`tools/sounds.html`](tools/sounds.html) is a sound board: play any piece, jingle or effect,
  and measure their levels.

## Difficulty

The brief was: the best plan should definitely win, a plan about 80% as good should still
win, and a child should neither always win nor always lose. Each level was tuned by
simulation (`tools/balance.mjs`):

- A search (simulated annealing, seeded with "thoughtful" hand-style plans) finds the
  strongest plan it can.
- **Best** is how tough the invaders can get before that plan fails: 1.30 means it still wins
  when every invader has 30% more health. A target of about 1.2–1.5 means a plan 70–80% as
  good still wins.
- **One change** is how often the best plan still wins after a single random change (move,
  swap, replace or remove one block).

Ranges are over two or four independent search seeds.

| # | Level | Mode | Best | One change still wins |
| --- | --- | --- | --- | --- |
| 1 | First Sprout | Formation | 1.20 | 55–61% |
| 2 | Three Lanes | Formation | 1.40 | 68–79% |
| 3 | Shell Shock | Formation | 1.20 | 45–53% |
| 4 | Sunrise | Queue | 1.46–1.50 | 61–69% |
| 5 | Rush Hour | Queue | 1.40–1.57 | 87–88% |
| 6 | Frozen Lane | Queue | 1.28 | 65–73% |
| 7 | Beetle Boss | Queue | 1.20–1.71 | 68–88% |
| 8 | Wait For It | Program | 1.30–1.40 | 46–81% |
| 9 | Mystery Lane | Program (2 battles) | 1.20–1.38 | 75–91% |
| 10 | Double Trouble | Program (4 battles) | 1.40 | 53–69% |
| 11 | The General | Program (4 battles) | 1.20–1.57 | 75–85% |

Random plans almost never win (0–18% on level 1, 0% from level 3 on). The best plan found
for every level is saved in `tools/solutions.json`, and the tests check that each one still
wins with 15% tougher invaders.

## Screens

- **iPad (Pro 11")**: landscape puts the lawn on the left and the program on the right;
  portrait stacks them.
- **E-ink (Boox Note Air 2 and similar)**: tap *E-ink screen* on the home page, or open the
  page with `?eink`. Black and white only, no idle animation, and playback steps one whole
  second at a time so the panel isn't refreshing constantly. The layout avoids newer CSS
  (flex `gap`, `inset`, `aspect-ratio`) that older Android WebViews lack.

## Running it locally

No build step: plain ES modules.

```bash
npm start        # http://127.0.0.1:8671
npm test         # engine, program editing, every level's saved best plan, music and sound cues
```

Re-tune a level after changing it:

```bash
node tools/balance.mjs 4 --seed 1 --iters 3000    # by number or id; add --save to keep the best plan
```

## Files

- `js/engine.js` – the deterministic simulation (50 ms ticks, no randomness except seeded
  mystery rows), the program interpreter, replay snapshots
- `js/levels.js` – the eleven levels as data
- `js/art.js`, `js/lawn.js` – all drawing, in colour and in black and white
- `js/app.js` – screens, the program editor, the replay player and compare
- `js/explain.js` – plain-language results, observations and the code view
- `js/sound.js` – the synthesiser, the sound effects and the music player; `js/tracks.js` – the
  music, written out bar by bar; `js/cues.js` – which battle events are heard
- `tools/lab.mjs`, `tools/balance.mjs` – the balancing search; `tools/sounds.html` – the sound board
- `docs/design.md` – rules and design notes

## Licence

MIT
