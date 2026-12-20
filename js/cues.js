// Which battle events make a sound as the replay plays forward. The engine records every event
// (js/engine.js); this picks the ones to hear for the stretch of battle a frame of playback
// covers, so a seed hit or a sun pays out as it happens. It never plays anything itself.
//
// A busy battle has dozens of seed hits a second at 4x speed, so each sound has a shortest gap
// between two of the same, the more important sounds win when too many land at once, and the
// small ones drop out at 10x. Playing backwards or dragging the timeline makes no event sounds.

import { TICK_MS } from './data.js';

// rank: higher wins a crowded moment. gap: shortest real time, in ms, between two of the same.
// small: dropped when playing faster than FAST.
export const EVENT_SOUND = {
  breach: { sfx: 'breach', rank: 10, gap: 0 },
  boom: { sfx: (e) => (e.plant === 'boomberry' ? 'boom' : 'puff'), rank: 9, gap: 120 },
  lost: { sfx: 'eaten', rank: 8, gap: 250 },
  defeat: { sfx: 'defeat', rank: 7, gap: 90 },
  wave: { sfx: 'wave', rank: 6, gap: 800 },
  armed: { sfx: 'armed', rank: 5, gap: 200 },
  plant: { sfx: 'sprout', rank: 5, gap: 90 },
  slow: { sfx: 'freeze', rank: 4, gap: 250, small: true },
  until: { sfx: 'until', rank: 3, gap: 120, small: true },
  if: { sfx: 'branch', rank: 3, gap: 120, small: true },
  skip: { sfx: 'skip', rank: 3, gap: 120, small: true },
  sun: { sfx: 'sun', rank: 2, gap: 200, small: true },
  hit: { sfx: (e) => (e.frost ? 'frostHit' : 'hit'), rank: 1, gap: 90, small: true },
};

export const FAST = 4; // above this speed only the big moments sound
export const MAX_AT_ONCE = 5; // sounds started by one frame of playback
const MAX_DELAY = 1.2; // seconds

// The index of the first event after `tick` (events are in tick order).
export function firstAfter(events, tick) {
  let lo = 0;
  let hi = events.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (events[mid].tick <= tick) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export function sfxFor(e) {
  const rule = EVENT_SOUND[e.kind];
  if (!rule) return null;
  return typeof rule.sfx === 'function' ? rule.sfx(e) : rule.sfx;
}

export class BattleSounds {
  constructor() {
    this.last = {};
  }

  // Sounds for the events after fromMs up to and including toMs of battle time, played at
  // `speed`; `now` is the real time in ms. Each comes with a delay in seconds, so that when a
  // frame covers a long stretch (e-ink playback jumps a second at a time) the sounds are spread
  // out as they happened instead of landing in one clump.
  between(events, fromMs, toMs, speed, now) {
    if (!events || !(toMs > fromMs) || !(speed > 0)) return [];
    const from = Math.floor(fromMs / TICK_MS);
    const to = Math.floor(toMs / TICK_MS);
    if (to <= from) return [];
    const picked = [];
    for (let i = firstAfter(events, from); i < events.length && events[i].tick <= to; i++) {
      const e = events[i];
      const rule = EVENT_SOUND[e.kind];
      if (!rule || (rule.small && speed > FAST)) continue;
      const delay = Math.min(MAX_DELAY, Math.max(0, (e.tick * TICK_MS - fromMs) / speed / 1000));
      picked.push({ e, rule, delay });
    }
    picked.sort((a, b) => b.rule.rank - a.rule.rank || a.delay - b.delay);
    const out = [];
    for (const p of picked) {
      if (out.length >= MAX_AT_ONCE) break;
      const name = sfxFor(p.e);
      const at = now + p.delay * 1000;
      if (this.last[name] !== undefined && Math.abs(at - this.last[name]) < p.rule.gap) continue;
      this.last[name] = at;
      out.push({ name, delay: p.delay, opts: { row: p.e.row, inv: p.e.inv, branch: p.e.branch } });
    }
    return out.sort((a, b) => a.delay - b.delay);
  }
}
