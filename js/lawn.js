// The lawn: draws the garden on a canvas, either as the plan (ghost plants with their block
// numbers) or as one moment of a battle replay, and turns taps into tiles and things.
// It never changes the battle: it only reads snapshots and events.

import { COLS, INVADERS, INVADER_ORDER, PLANTS, PLANT_ORDER, ROWS, TICK_MS } from './data.js';
import { drawBurst, drawInvader, drawPlant, drawSeed, drawSunToken } from './art.js';

const HOUSE = 0.85; // house strip on the left, in tiles
const ENTRY = 0.95; // where invaders come in, on the right
const HEADER = 0.34; // column numbers along the top

export class Lawn {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.bg = null;
    this.bgKey = '';
    this.T = 60;
    this.w = 0;
    this.h = 0;
  }

  // Fit the lawn into the box the canvas sits in, keeping tiles square.
  layout(maxW, maxH) {
    const T = Math.max(20, Math.floor(Math.min(maxW / (HOUSE + COLS + ENTRY), maxH / (HEADER + ROWS))));
    const w = Math.round(T * (HOUSE + COLS + ENTRY));
    const h = Math.round(T * (HEADER + ROWS));
    const dpr = Math.min(2.5, window.devicePixelRatio || 1);
    if (T !== this.T || w !== this.w || h !== this.h || dpr !== this.dpr) {
      this.T = T;
      this.w = w;
      this.h = h;
      this.dpr = dpr;
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
      this.canvas.style.width = w + 'px';
      this.canvas.style.height = h + 'px';
      this.bgKey = '';
    }
    return { w, h, T };
  }

  X(x) {
    return (HOUSE + x) * this.T;
  }

  Y(row) {
    return (HEADER + row + 0.5) * this.T;
  }

  tileAt(px, py) {
    const col = Math.floor(px / this.T - HOUSE);
    const row = Math.floor(py / this.T - HEADER);
    if (col < 0 || col >= COLS || row < 0 || row >= ROWS) return null;
    return { row, col };
  }

  // --- the still background: house, lawn, soil, numbers ---------------------------------------

  background(level, mono) {
    const key = [this.w, this.h, this.dpr, mono, (level.rows || []).join(',')].join('|');
    if (key === this.bgKey && this.bg) return this.bg;
    const c = document.createElement('canvas');
    c.width = this.canvas.width;
    c.height = this.canvas.height;
    const g = c.getContext('2d');
    g.scale(this.dpr, this.dpr);
    const T = this.T;
    const rows = level.rows || [0, 1, 2, 3, 4];
    g.fillStyle = mono ? '#fff' : '#cfe3b4';
    g.fillRect(0, 0, this.w, this.h);
    // header with column numbers
    g.font = '600 ' + Math.round(T * 0.2) + 'px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = mono ? '#000' : '#4a6a3a';
    for (let c2 = 0; c2 < COLS; c2++) g.fillText(String(c2 + 1), this.X(c2 + 0.5), HEADER * T * 0.5);
    for (let r = 0; r < ROWS; r++) {
      const y0 = (HEADER + r) * T;
      const active = rows.indexOf(r) >= 0;
      for (let c2 = 0; c2 < COLS; c2++) {
        const x0 = this.X(c2);
        if (mono) {
          g.fillStyle = active ? '#fff' : '#fff';
          g.fillRect(x0, y0, T, T);
          g.strokeStyle = '#000';
          g.lineWidth = 1;
          g.strokeRect(x0 + 0.5, y0 + 0.5, T - 1, T - 1);
          if (!active) {
            g.save();
            g.beginPath();
            g.rect(x0, y0, T, T);
            g.clip();
            g.strokeStyle = '#000';
            for (let k = -T; k < T; k += T / 6) {
              g.beginPath();
              g.moveTo(x0 + k, y0);
              g.lineTo(x0 + k + T, y0 + T);
              g.stroke();
            }
            g.restore();
          }
          continue;
        }
        if (active) {
          const light = (r + c2) % 2 === 0;
          const grad = g.createLinearGradient(x0, y0, x0, y0 + T);
          grad.addColorStop(0, light ? '#9fd27a' : '#8cc566');
          grad.addColorStop(1, light ? '#91c86c' : '#7fba5a');
          g.fillStyle = grad;
          g.fillRect(x0, y0, T, T);
        } else {
          g.fillStyle = (r + c2) % 2 ? '#a07a52' : '#94704a';
          g.fillRect(x0, y0, T, T);
        }
      }
      if (!mono) {
        // grass tufts and pebbles, the same every time
        let seed = r * 97 + 13;
        const rnd = () => {
          seed = (seed * 16807) % 2147483647;
          return seed / 2147483647;
        };
        for (let i = 0; i < 34; i++) {
          const x = this.X(rnd() * COLS);
          const y = y0 + rnd() * T;
          if (active) {
            g.strokeStyle = rnd() < 0.5 ? 'rgba(60,120,40,0.35)' : 'rgba(200,240,160,0.4)';
            g.lineWidth = Math.max(1, T * 0.018);
            g.beginPath();
            g.moveTo(x, y);
            g.lineTo(x - T * 0.02, y - T * 0.06);
            g.moveTo(x, y);
            g.lineTo(x + T * 0.025, y - T * 0.07);
            g.stroke();
          } else {
            g.fillStyle = 'rgba(70, 50, 30, 0.35)';
            g.beginPath();
            g.ellipse(x, y, T * 0.04, T * 0.025, 0, 0, Math.PI * 2);
            g.fill();
          }
        }
        if (rows.indexOf(r) >= 0 && r % 2 === 1) {
          // a few flowers on the house side
          for (let i = 0; i < 3; i++) {
            const fx = this.X(0.15 + i * 0.3);
            const fy = y0 + T * (0.15 + 0.7 * ((i * 37 + r * 11) % 10) / 10);
            g.fillStyle = ['#ffffff', '#ffd6e8', '#fff3a8'][i];
            for (let k = 0; k < 5; k++) {
              g.beginPath();
              g.arc(fx + Math.cos(k * 1.26) * T * 0.02, fy + Math.sin(k * 1.26) * T * 0.02, T * 0.015, 0, Math.PI * 2);
              g.fill();
            }
          }
        }
      }
    }
    // the house: a cottage wall with a door in every row
    const hx = 0;
    const hw = HOUSE * T;
    if (mono) {
      g.fillStyle = '#fff';
      g.fillRect(hx, HEADER * T, hw, ROWS * T);
      g.strokeStyle = '#000';
      g.lineWidth = 2;
      g.strokeRect(hx + 1, HEADER * T + 1, hw - 2, ROWS * T - 2);
    } else {
      const wall = g.createLinearGradient(0, 0, hw, 0);
      wall.addColorStop(0, '#d9b98f');
      wall.addColorStop(1, '#f0d9b5');
      g.fillStyle = wall;
      g.fillRect(hx, HEADER * T, hw, ROWS * T);
      g.strokeStyle = 'rgba(120, 85, 50, 0.25)';
      g.lineWidth = 1;
      for (let y = HEADER * T; y < this.h; y += T * 0.18) {
        g.beginPath();
        g.moveTo(0, y);
        g.lineTo(hw, y);
        g.stroke();
      }
      g.fillStyle = '#8a5a35';
      g.fillRect(hw - T * 0.08, HEADER * T, T * 0.08, ROWS * T);
    }
    for (let r = 0; r < ROWS; r++) {
      const cy = this.Y(r);
      const dw = hw * 0.42;
      const dh = T * 0.6;
      const dx = hw * 0.3;
      g.fillStyle = mono ? '#fff' : '#7a4a2a';
      g.strokeStyle = mono ? '#000' : '#4a2a15';
      g.lineWidth = Math.max(1, T * 0.025);
      g.beginPath();
      g.moveTo(dx, cy + dh / 2);
      g.lineTo(dx, cy - dh / 2 + dw / 2);
      g.arc(dx + dw / 2, cy - dh / 2 + dw / 2, dw / 2, Math.PI, 0);
      g.lineTo(dx + dw, cy + dh / 2);
      g.closePath();
      g.fill();
      g.stroke();
      g.fillStyle = mono ? '#000' : '#f2c94c';
      g.beginPath();
      g.arc(dx + dw * 0.78, cy + dh * 0.05, Math.max(1.5, T * 0.025), 0, Math.PI * 2);
      g.fill();
      g.font = '700 ' + Math.round(T * 0.2) + 'px system-ui, sans-serif';
      g.fillStyle = mono ? '#000' : '#fff8e8';
      g.fillText(String(r + 1), dx + dw / 2, cy - dh * 0.02);
    }
    // the wild edge where invaders come from
    const ex = this.X(COLS);
    if (mono) {
      g.save();
      g.strokeStyle = '#000';
      g.setLineDash([4, 4]);
      g.beginPath();
      g.moveTo(ex + 0.5, HEADER * T);
      g.lineTo(ex + 0.5, this.h);
      g.stroke();
      g.restore();
    } else {
      const wild = g.createLinearGradient(ex, 0, this.w, 0);
      wild.addColorStop(0, '#6d9a4c');
      wild.addColorStop(1, '#4d7536');
      g.fillStyle = wild;
      g.fillRect(ex, HEADER * T, this.w - ex, ROWS * T);
      for (let i = 0; i < 26; i++) {
        const x = ex + ((i * 37) % 100) / 100 * (this.w - ex);
        const y = HEADER * T + ((i * 61) % 100) / 100 * ROWS * T;
        g.fillStyle = i % 3 ? 'rgba(40, 80, 30, 0.5)' : 'rgba(120, 90, 60, 0.45)';
        g.beginPath();
        g.ellipse(x, y, T * 0.09, T * 0.05, 0.3 * i, 0, Math.PI * 2);
        g.fill();
      }
    }
    this.bg = c;
    this.bgKey = key;
    return c;
  }

  // --- drawing a frame ---------------------------------------------------------------------------
  //
  // view = {
  //   level, mono, t (ms, for idle animation),
  //   ghosts: [{ plant, row, col, n, selected, faint, branch }],
  //   hover: { row, col, plant } or null,
  //   battle: { run, time } or null       time in ms
  //   inspect: { kind, id } or null
  // }
  draw(view) {
    const ctx = this.ctx;
    const T = this.T;
    const mono = !!view.mono;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.background(view.level, mono), 0, 0);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const anim = mono ? 0 : view.t || 0;
    const still = mono;

    const occupied = new Set();
    let frame = null;
    if (view.battle) frame = this.frame(view.battle.run, view.battle.time);
    if (frame) for (const p of frame.plants) occupied.add(p.row * 10 + p.col);

    // ghosts (planned, not yet planted)
    for (const gh of view.ghosts || []) {
      if (occupied.has(gh.row * 10 + gh.col)) continue;
      const x = this.X(gh.col + 0.5);
      const y = this.Y(gh.row);
      if (gh.selected) {
        ctx.fillStyle = mono ? '#000' : 'rgba(255, 255, 255, 0.55)';
        if (mono) {
          ctx.lineWidth = 3;
          ctx.strokeStyle = '#000';
          ctx.strokeRect(this.X(gh.col) + 2, y - T / 2 + 2, T - 4, T - 4);
        } else {
          ctx.fillRect(this.X(gh.col) + 2, y - T / 2 + 2, T - 4, T - 4);
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 3;
          ctx.strokeRect(this.X(gh.col) + 2, y - T / 2 + 2, T - 4, T - 4);
        }
      } else if (!mono) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
        ctx.fillRect(this.X(gh.col) + 3, y - T / 2 + 3, T - 6, T - 6);
      }
      drawPlant(ctx, gh.plant, x, y, T * 0.92, { t: 0, still: true, mono, alpha: gh.faint ? 0.3 : 0.55, ghost: true, state: gh.plant === 'puffball' ? 1 : 0 });
      this.badge(x - T * 0.36, y - T * 0.36, gh.n, mono, gh.branch, gh.selected);
    }

    if (view.hover && !frame) {
      const { row, col } = view.hover;
      ctx.lineWidth = Math.max(2, T * 0.04);
      ctx.strokeStyle = mono ? '#000' : view.hover.bad ? '#e2574c' : '#fff';
      ctx.setLineDash(mono ? [6, 4] : []);
      ctx.strokeRect(this.X(col) + 3, this.Y(row) - T / 2 + 3, T - 6, T - 6);
      ctx.setLineDash([]);
      if (view.hover.plant && !view.hover.bad)
        drawPlant(ctx, view.hover.plant, this.X(col + 0.5), this.Y(row), T * 0.92, { still: true, mono, alpha: 0.45, ghost: true });
    }

    if (frame) this.drawBattle(ctx, frame, view, anim, still, mono);
  }

  badge(x, y, n, mono, branch, selected) {
    const ctx = this.ctx;
    const r = this.T * 0.15;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = mono ? (selected ? '#000' : '#fff') : selected ? '#1f6f4a' : branch ? '#2f6f9f' : '#24452f';
    ctx.fill();
    ctx.lineWidth = mono ? 2 : 1.5;
    ctx.strokeStyle = mono ? '#000' : '#fff';
    ctx.stroke();
    ctx.font = '700 ' + Math.round(this.T * 0.17) + 'px system-ui, sans-serif';
    ctx.fillStyle = mono ? (selected ? '#fff' : '#000') : '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(n), x, y + 0.5);
  }

  // Everything on the lawn at `time`, with invaders and seeds slid between ticks.
  frame(run, time) {
    const snaps = run.snapshots;
    if (!snaps.length) return null;
    const exact = time / TICK_MS;
    const i = Math.max(0, Math.min(snaps.length - 1, Math.floor(exact)));
    const j = Math.min(snaps.length - 1, i + 1);
    const k = Math.max(0, Math.min(1, exact - i));
    const a = snaps[i];
    const b = snaps[j];
    const nextX = new Map();
    for (const v of b.I) nextX.set(v[0], v[3]);
    const nextS = new Map();
    for (const s of b.J) nextS.set(s[0], s[2]);
    const plants = a.P.map((p) => ({
      id: p[0],
      type: PLANT_ORDER[p[1]],
      row: p[2],
      col: p[3],
      hp: p[4],
      state: p[5],
      lastShot: p[6],
      planted: p[7],
    }));
    const invaders = a.I.map((v) => {
      const x2 = nextX.has(v[0]) ? nextX.get(v[0]) : v[3];
      return { id: v[0], type: INVADER_ORDER[v[1]], row: v[2], x: v[3] + (x2 - v[3]) * k, hp: v[4], slowed: !!v[5], biting: v[6], maxHp: v[7] };
    });
    const seeds = a.J.map((s) => ({ id: s[0], row: s[1], x: nextS.has(s[0]) ? s[2] + (nextS.get(s[0]) - s[2]) * k : s[2], frost: !!s[3] }));
    return { tick: i, snap: a, plants, invaders, seeds, time };
  }

  drawBattle(ctx, frame, view, anim, still, mono) {
    const T = this.T;
    const run = view.battle.run;
    const time = frame.time;
    const inspect = view.inspect;
    for (const p of frame.plants) {
      const def = PLANTS[p.type];
      const x = this.X(p.col + 0.5);
      const y = this.Y(p.row);
      const o = { t: anim, still, mono, hpFrac: p.hp / def.hp, state: p.state };
      if (def.ability.type === 'shooter' && p.lastShot >= 0) o.shotAge = time - p.lastShot * TICK_MS;
      if (def.ability.type === 'mine') o.armFrac = Math.min(1, (time - p.planted * TICK_MS) / def.ability.armMs);
      if (def.ability.type === 'bomb') o.fuseFrac = Math.min(1, (time - p.planted * TICK_MS) / def.ability.fuseMs);
      if (def.ability.type === 'producer') {
        const since = (time - p.planted * TICK_MS) % def.ability.intervalMs;
        const until = def.ability.intervalMs - since;
        o.glow = time - p.planted * TICK_MS >= def.ability.intervalMs - 1500 ? Math.max(0, 1 - Math.min(since, until) / 1500) : 0;
      }
      if (def.ability.type === 'blocker' || p.hp >= def.hp) o.hpFrac = p.hp / def.hp;
      drawPlant(ctx, p.type, x, y, T * 0.92, o);
      if (inspect && inspect.kind === 'plant' && inspect.id === p.id) this.ring(x, y, mono);
    }
    const sorted = frame.invaders.slice().sort((a, b) => a.row - b.row || b.x - a.x);
    for (const v of sorted) {
      const def = INVADERS[v.type];
      const x = this.X(v.x);
      const y = this.Y(v.row);
      const armourShare = def.armour / def.hp;
      const bodyHp = v.maxHp * (1 - armourShare);
      const o = {
        t: anim + v.id * 137,
        still,
        mono,
        slowed: v.slowed,
        biting: !!v.biting,
        hpFrac: v.hp / v.maxHp,
      };
      if (def.armour) {
        o.armourGone = v.hp <= bodyHp;
        o.armourFrac = Math.max(0, (v.hp - bodyHp) / (v.maxHp - bodyHp));
      }
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, this.w, this.h);
      ctx.clip();
      drawInvader(ctx, v.type, x, y, T * 0.95, o);
      ctx.restore();
      if (inspect && inspect.kind === 'invader' && inspect.id === v.id) this.ring(x, y, mono);
    }
    for (const s of frame.seeds) drawSeed(ctx, this.X(s.x), this.Y(s.row) - T * 0.1, T, s.frost, mono);
    this.drawEffects(ctx, run, time, mono);
  }

  ring(x, y, mono) {
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.ellipse(x, y + this.T * 0.05, this.T * 0.48, this.T * 0.46, 0, 0, Math.PI * 2);
    ctx.lineWidth = 3;
    ctx.strokeStyle = mono ? '#000' : '#fff';
    ctx.setLineDash([6, 5]);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  drawEffects(ctx, run, time, mono) {
    const T = this.T;
    const ev = run.events;
    const from = time - 1300;
    // events are in tick order: find the first one that can still be showing
    let lo = 0;
    let hi = ev.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (ev[mid].tick * TICK_MS < from) lo = mid + 1;
      else hi = mid;
    }
    for (let i = lo; i < ev.length; i++) {
      const e = ev[i];
      const at = e.tick * TICK_MS;
      if (at > time) break;
      const age = time - at;
      if (e.kind === 'hit' && age < 260) drawBurst(ctx, e.frost ? 'frosthit' : 'hit', this.X(e.x - 0.25), this.Y(e.row) - T * 0.1, T, age / 260, e.id + e.tick, mono);
      else if (e.kind === 'boom') {
        const life = e.plant === 'boomberry' ? 900 : 700;
        if (age < life) drawBurst(ctx, e.plant, this.X(e.col + 0.5), this.Y(e.row), T, age / life, e.id, mono);
      } else if (e.kind === 'defeat' && age < 650) drawBurst(ctx, 'poof', this.X(e.x), this.Y(e.row), T, age / 650, e.id, mono);
      else if (e.kind === 'lost' && age < 750) drawBurst(ctx, 'leaves', this.X(e.col + 0.5), this.Y(e.row), T, age / 750, e.id, mono);
      else if (e.kind === 'sun' && e.from && age < 1300) {
        const k = age / 1300;
        drawSunToken(ctx, this.X(e.col + 0.5) + k * T * 0.2, this.Y(e.row) - T * 0.25 - k * T * 0.55, T, Math.min(1, (1 - k) * 2), mono);
      } else if (e.kind === 'breach' && age < 1300) {
        ctx.fillStyle = mono ? 'rgba(0,0,0,0.25)' : 'rgba(235, 60, 50,' + 0.45 * (1 - age / 1300) + ')';
        ctx.fillRect(0, this.Y(e.row) - T / 2, HOUSE * T + T * 0.5, T);
      }
    }
  }

  // The plant or invader drawn under a point, for the inspector.
  thingAt(run, time, px, py) {
    const f = this.frame(run, time);
    if (!f) return null;
    const T = this.T;
    let best = null;
    let bestD = T * 0.55;
    for (const v of f.invaders) {
      const d = Math.hypot(px - this.X(v.x), py - this.Y(v.row));
      if (d < bestD) {
        best = { kind: 'invader', id: v.id };
        bestD = d;
      }
    }
    if (best) return best;
    const tile = this.tileAt(px, py);
    if (tile) for (const p of f.plants) if (p.row === tile.row && p.col === tile.col) return { kind: 'plant', id: p.id };
    return null;
  }
}

// A plant or invader drawn on its own small canvas (palette cards, lists, the inspector).
export function iconCanvas(kind, type, size, mono, opts = {}) {
  const c = document.createElement('canvas');
  const dpr = Math.min(2.5, window.devicePixelRatio || 1);
  c.width = Math.round(size * dpr);
  c.height = Math.round(size * dpr);
  c.style.width = size + 'px';
  c.style.height = size + 'px';
  c.className = 'icon-canvas';
  const g = c.getContext('2d');
  g.scale(dpr, dpr);
  const o = Object.assign({ still: true, mono, state: type === 'puffball' ? 1 : 0 }, opts);
  if (kind === 'plant') drawPlant(g, type, size / 2, size * 0.5, size * 0.95, o);
  else drawInvader(g, type, size * 0.55, size * 0.5, size * 0.95, o);
  return c;
}
