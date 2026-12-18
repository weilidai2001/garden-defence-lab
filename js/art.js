// Garden Defence Lab: the artwork. Every plant and invader is drawn with canvas paths, so it is
// sharp at any size and needs no image files. Each draw function takes the centre of a tile and
// the tile size `s`, and an options object:
//   t        animation clock in ms (0 for a still picture)
//   mono     draw for an e-ink screen: black lines on white, no gradients
//   alpha    0..1 (ghost plants in the plan are drawn faint)
// The characters are original designs: a poppy-pod Seed Spitter, a boxwood Hedge, a puffball
// mushroom trap, a blackberry bomb, and slugs, snails and beetles for the invaders.

const TAU = Math.PI * 2;
const INK = '#2b3a22';

function lerp(a, b, k) {
  return a + (b - a) * k;
}

function circle(ctx, x, y, r) {
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0.1, r), 0, TAU);
}

function ellipse(ctx, x, y, rx, ry, rot = 0) {
  ctx.beginPath();
  ctx.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), rot, 0, TAU);
}

function radial(ctx, x, y, r, inner, outer) {
  const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r * 1.05);
  g.addColorStop(0, inner);
  g.addColorStop(1, outer);
  return g;
}

function fillStroke(ctx, fill, s, mono, lw = 0.028) {
  ctx.fillStyle = mono ? (fill === 'black' ? '#000' : '#fff') : fill;
  ctx.fill();
  ctx.lineWidth = Math.max(1, s * lw);
  ctx.strokeStyle = mono ? '#000' : INK;
  ctx.stroke();
}

function shadow(ctx, x, y, s, w = 0.34, mono = false) {
  if (mono) return;
  ellipse(ctx, x, y, s * w, s * w * 0.28);
  ctx.fillStyle = 'rgba(30, 50, 20, 0.28)';
  ctx.fill();
}

function eyes(ctx, x, y, s, opts = {}) {
  const gap = (opts.gap || 0.11) * s;
  const r = (opts.r || 0.055) * s;
  const look = (opts.look || 0.3) * r;
  for (const dx of [-gap / 2, gap / 2]) {
    circle(ctx, x + dx, y, r);
    ctx.fillStyle = '#fff';
    ctx.fill();
    ctx.lineWidth = Math.max(1, s * 0.016);
    ctx.strokeStyle = opts.mono ? '#000' : INK;
    ctx.stroke();
    if (opts.closed) {
      ctx.beginPath();
      ctx.moveTo(x + dx - r * 0.8, y);
      ctx.lineTo(x + dx + r * 0.8, y);
      ctx.stroke();
      continue;
    }
    circle(ctx, x + dx + look, y + r * 0.1, r * 0.55);
    ctx.fillStyle = '#1b1b1b';
    ctx.fill();
    circle(ctx, x + dx + look - r * 0.2, y - r * 0.2, r * 0.18);
    ctx.fillStyle = '#fff';
    ctx.fill();
  }
}

function leaf(ctx, x, y, len, angle, s, fill, mono) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(len * 0.5, -len * 0.38, len, 0);
  ctx.quadraticCurveTo(len * 0.5, len * 0.38, 0, 0);
  ctx.closePath();
  fillStroke(ctx, fill, s, mono, 0.02);
  if (!mono) {
    ctx.beginPath();
    ctx.moveTo(len * 0.1, 0);
    ctx.lineTo(len * 0.8, 0);
    ctx.strokeStyle = 'rgba(30,60,20,0.35)';
    ctx.lineWidth = Math.max(1, s * 0.012);
    ctx.stroke();
  }
  ctx.restore();
}

function hpBar(ctx, x, y, s, frac, mono, color) {
  const w = s * 0.56;
  const h = Math.max(3, s * 0.065);
  ctx.fillStyle = mono ? '#fff' : 'rgba(20,30,15,0.55)';
  ctx.fillRect(x - w / 2 - 1, y - 1, w + 2, h + 2);
  if (mono) {
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 1;
    ctx.strokeRect(x - w / 2 - 0.5, y - 0.5, w + 1, h + 1);
  }
  ctx.fillStyle = mono ? '#000' : color || (frac > 0.5 ? '#7ad04f' : frac > 0.25 ? '#f2c94c' : '#eb5757');
  ctx.fillRect(x - w / 2, y, w * Math.max(0, Math.min(1, frac)), h);
}

// ---- plants ---------------------------------------------------------------------------------

function sunbloom(ctx, x, y, s, o) {
  const t = o.t || 0;
  const sway = o.still ? 0 : Math.sin(t / 700) * 0.04;
  const ground = y + s * 0.32;
  shadow(ctx, x, ground, s, 0.3, o.mono);
  // stem and leaves
  ctx.beginPath();
  ctx.moveTo(x, ground);
  ctx.quadraticCurveTo(x - s * 0.04, y + s * 0.1, x + sway * s, y - s * 0.05);
  ctx.lineWidth = s * 0.06;
  ctx.strokeStyle = o.mono ? '#000' : '#3f8a30';
  ctx.stroke();
  leaf(ctx, x, ground - s * 0.06, s * 0.26, -2.6, s, '#58a845', o.mono);
  leaf(ctx, x, ground - s * 0.1, s * 0.24, -0.5, s, '#4c9a3a', o.mono);
  const hx = x + sway * s;
  const hy = y - s * 0.1;
  const glow = o.glow || 0;
  if (glow > 0 && !o.mono) {
    circle(ctx, hx, hy, s * (0.38 + glow * 0.08));
    ctx.fillStyle = 'rgba(255, 224, 102,' + 0.45 * glow + ')';
    ctx.fill();
  }
  // petals
  const spin = o.still ? 0 : t / 4000;
  for (let i = 0; i < 12; i++) {
    const a = spin + (i / 12) * TAU;
    ctx.save();
    ctx.translate(hx + Math.cos(a) * s * 0.17, hy + Math.sin(a) * s * 0.17);
    ctx.rotate(a);
    ellipse(ctx, 0, 0, s * 0.1, s * 0.055);
    fillStroke(ctx, i % 2 ? '#ffc83a' : '#ffd95a', s, o.mono, 0.016);
    ctx.restore();
  }
  circle(ctx, hx, hy, s * 0.15);
  fillStroke(ctx, o.mono ? 'white' : radial(ctx, hx, hy, s * 0.15, '#9a6331', '#6b3f19'), s, o.mono, 0.02);
  if (!o.mono)
    for (let i = 0; i < 7; i++) {
      const a = i * 2.4;
      circle(ctx, hx + Math.cos(a) * s * 0.07, hy + Math.sin(a) * s * 0.07 + s * 0.03, s * 0.012);
      ctx.fillStyle = '#4a2a10';
      ctx.fill();
    }
  eyes(ctx, hx, hy - s * 0.02, s, { gap: 0.11, r: 0.04, mono: o.mono, look: 0 });
  ctx.beginPath();
  ctx.arc(hx, hy + s * 0.035, s * 0.04, 0.2, Math.PI - 0.2);
  ctx.lineWidth = Math.max(1, s * 0.016);
  ctx.strokeStyle = o.mono ? '#000' : '#2a1606';
  ctx.stroke();
}

function spitter(ctx, x, y, s, o, frost) {
  const t = o.t || 0;
  const shot = o.shotAge !== undefined && o.shotAge < 250 ? 1 - o.shotAge / 250 : 0;
  const bob = o.still ? 0 : Math.sin(t / 520 + x) * s * 0.012;
  const ground = y + s * 0.32;
  shadow(ctx, x, ground, s, 0.3, o.mono);
  ctx.beginPath();
  ctx.moveTo(x - s * 0.02, ground);
  ctx.quadraticCurveTo(x - s * 0.06, y + s * 0.12, x - s * 0.03, y);
  ctx.lineWidth = s * 0.06;
  ctx.strokeStyle = o.mono ? '#000' : frost ? '#4f9fb8' : '#3f8a30';
  ctx.stroke();
  leaf(ctx, x - s * 0.03, ground - s * 0.03, s * 0.27, -2.75, s, frost ? '#8fd3e8' : '#58a845', o.mono);
  leaf(ctx, x - s * 0.03, ground - s * 0.05, s * 0.25, -0.35, s, frost ? '#7cc5de' : '#4c9a3a', o.mono);
  const hx = x - s * 0.03 - shot * s * 0.04;
  const hy = y - s * 0.1 + bob;
  // the pod
  const body = o.mono ? 'white' : frost ? radial(ctx, hx, hy, s * 0.22, '#e3f7ff', '#5fb3da') : radial(ctx, hx, hy, s * 0.22, '#a8dd7a', '#4c973a');
  ellipse(ctx, hx, hy, s * 0.2 * (1 + shot * 0.06), s * 0.19 * (1 - shot * 0.05));
  fillStroke(ctx, body, s, o.mono);
  // ribs
  ctx.lineWidth = Math.max(1, s * 0.012);
  ctx.strokeStyle = o.mono ? '#000' : frost ? 'rgba(40,110,150,0.45)' : 'rgba(30,80,20,0.4)';
  for (const k of [-0.5, 0, 0.5]) {
    ctx.beginPath();
    ctx.ellipse(hx, hy, s * 0.2 * Math.abs(k || 0.02), s * 0.19, 0, -Math.PI / 2, Math.PI / 2, k < 0);
    ctx.stroke();
  }
  // crown on top (like a poppy pod)
  ctx.beginPath();
  for (let i = 0; i <= 6; i++) {
    const px = hx - s * 0.13 + (i / 6) * s * 0.26;
    const py = hy - s * 0.18 - (i % 2 ? s * 0.07 : 0);
    if (i === 0) ctx.moveTo(px, py + s * 0.03);
    else ctx.lineTo(px, py);
  }
  ctx.lineTo(hx + s * 0.13, hy - s * 0.15);
  ctx.closePath();
  fillStroke(ctx, frost ? '#f4fdff' : '#3f7f2d', s, o.mono, 0.018);
  // the spout
  const mx = hx + s * 0.19;
  ellipse(ctx, mx + s * 0.05, hy + s * 0.02, s * (0.07 + shot * 0.02), s * (0.075 + shot * 0.015));
  fillStroke(ctx, frost ? '#bfeaf8' : '#79bd55', s, o.mono, 0.02);
  ellipse(ctx, mx + s * 0.08, hy + s * 0.02, s * 0.035, s * 0.045);
  ctx.fillStyle = o.mono ? '#000' : frost ? '#21607a' : '#23461a';
  ctx.fill();
  eyes(ctx, hx + s * 0.02, hy - s * 0.04, s, { gap: 0.12, r: 0.045, mono: o.mono, look: 0.5 });
  if (frost && !o.mono) {
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = Math.max(1, s * 0.012);
    const fx = hx - s * 0.08;
    const fy = hy + s * 0.07;
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI;
      ctx.beginPath();
      ctx.moveTo(fx - Math.cos(a) * s * 0.04, fy - Math.sin(a) * s * 0.04);
      ctx.lineTo(fx + Math.cos(a) * s * 0.04, fy + Math.sin(a) * s * 0.04);
      ctx.stroke();
    }
  }
  if (frost && o.mono) {
    ctx.strokeStyle = '#000';
    ctx.lineWidth = Math.max(1, s * 0.014);
    const fx = hx - s * 0.08;
    const fy = hy + s * 0.07;
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI;
      ctx.beginPath();
      ctx.moveTo(fx - Math.cos(a) * s * 0.045, fy - Math.sin(a) * s * 0.045);
      ctx.lineTo(fx + Math.cos(a) * s * 0.045, fy + Math.sin(a) * s * 0.045);
      ctx.stroke();
    }
  }
}

function hedge(ctx, x, y, s, o) {
  const frac = o.hpFrac === undefined ? 1 : o.hpFrac;
  const ground = y + s * 0.34;
  shadow(ctx, x, ground, s, 0.4, o.mono);
  const top = y - s * 0.3;
  const blobs = [
    [-0.24, 0.18, 0.17],
    [0.24, 0.18, 0.17],
    [0, 0.2, 0.2],
    [-0.2, -0.04, 0.17],
    [0.2, -0.04, 0.17],
    [0, -0.08, 0.2],
    [-0.1, -0.24, 0.13],
    [0.12, -0.25, 0.13],
  ];
  const lost = frac > 0.66 ? 0 : frac > 0.33 ? 2 : 4;
  // trunk peeking out
  ctx.fillStyle = o.mono ? '#000' : '#7a5230';
  ctx.fillRect(x - s * 0.04, ground - s * 0.08, s * 0.08, s * 0.08);
  blobs.forEach((b, i) => {
    if (i >= blobs.length - lost) return;
    circle(ctx, x + b[0] * s, y + b[1] * s, b[2] * s);
    const shade = ['#4f9d40', '#3f8c35', '#5aa84a'][i % 3];
    fillStroke(ctx, o.mono ? 'white' : radial(ctx, x + b[0] * s, y + b[1] * s, b[2] * s, '#79c160', shade), s, o.mono, 0.02);
  });
  if (!o.mono)
    for (let i = 0; i < 14; i++) {
      const a = i * 2.2;
      const r = s * (0.08 + (i % 4) * 0.05);
      const lx = x + Math.cos(a) * r;
      const ly = y + Math.sin(a) * r * 0.9;
      if (ly < top + s * 0.1 && lost >= 2) continue;
      ellipse(ctx, lx, ly, s * 0.028, s * 0.016, a);
      ctx.fillStyle = 'rgba(200, 240, 160, 0.5)';
      ctx.fill();
    }
  if (o.mono) {
    // hatching so the hedge reads as solid on e-ink
    ctx.save();
    ctx.beginPath();
    blobs.forEach((b, i) => {
      if (i >= blobs.length - lost) return;
      ctx.moveTo(x + b[0] * s + b[2] * s, y + b[1] * s);
      ctx.arc(x + b[0] * s, y + b[1] * s, b[2] * s, 0, TAU);
    });
    ctx.clip();
    ctx.strokeStyle = '#000';
    ctx.lineWidth = Math.max(1, s * 0.012);
    for (let k = -s; k < s; k += s * 0.08) {
      ctx.beginPath();
      ctx.moveTo(x + k, y - s * 0.5);
      ctx.lineTo(x + k + s * 0.5, y + s * 0.5);
      ctx.stroke();
    }
    ctx.restore();
  }
  eyes(ctx, x, y + s * 0.02, s, { gap: 0.16, r: 0.05, mono: o.mono, look: 0.4, closed: frac < 0.33 });
  if (frac < 0.66) {
    ctx.beginPath();
    ctx.moveTo(x - s * 0.05, y + s * 0.13);
    ctx.quadraticCurveTo(x, y + s * 0.09, x + s * 0.05, y + s * 0.13);
    ctx.lineWidth = Math.max(1, s * 0.016);
    ctx.strokeStyle = o.mono ? '#000' : INK;
    ctx.stroke();
  }
}

function puffball(ctx, x, y, s, o) {
  const t = o.t || 0;
  const armed = o.state === 1;
  const ground = y + s * 0.32;
  const grow = armed ? 1 : 0.6 + 0.4 * (o.armFrac || 0);
  shadow(ctx, x, ground, s, 0.28 * grow, o.mono);
  const r = s * 0.2 * grow;
  const cy = ground - r * 0.85;
  if (armed && !o.mono) {
    const pulse = 0.5 + 0.5 * Math.sin(t / 250);
    circle(ctx, x, cy, r * (1.35 + pulse * 0.15));
    ctx.fillStyle = 'rgba(255, 200, 80,' + (0.18 + pulse * 0.2) + ')';
    ctx.fill();
  }
  // a mound of soil it pushes up through
  ellipse(ctx, x, ground - s * 0.02, s * 0.22, s * 0.07);
  fillStroke(ctx, '#8a6542', s, o.mono, 0.02);
  ctx.beginPath();
  ctx.moveTo(x - r, cy + r * 0.3);
  ctx.bezierCurveTo(x - r * 1.15, cy - r * 1.1, x + r * 1.15, cy - r * 1.1, x + r, cy + r * 0.3);
  ctx.quadraticCurveTo(x, cy + r * 0.75, x - r, cy + r * 0.3);
  ctx.closePath();
  fillStroke(ctx, o.mono ? 'white' : radial(ctx, x, cy, r, '#fffaf0', '#d9c6a0'), s, o.mono, 0.022);
  if (!o.mono || armed) {
    for (const [dx, dy, rr] of [
      [-0.4, -0.3, 0.12],
      [0.3, -0.45, 0.1],
      [0.1, 0.05, 0.13],
      [-0.1, -0.6, 0.08],
    ]) {
      circle(ctx, x + dx * r, cy + dy * r, rr * r);
      ctx.fillStyle = o.mono ? '#000' : '#c7b18a';
      ctx.fill();
    }
  }
  eyes(ctx, x, cy - r * 0.05, s, { gap: 0.1 * grow, r: 0.035 * grow + 0.01, mono: o.mono, closed: !armed, look: 0 });
  if (!armed && o.armFrac !== undefined) {
    // a ring that fills up while it gets ready
    ctx.beginPath();
    ctx.arc(x, cy - r * 0.1, r * 1.45, -Math.PI / 2, -Math.PI / 2 + TAU * o.armFrac);
    ctx.lineWidth = Math.max(2, s * 0.035);
    ctx.strokeStyle = o.mono ? '#000' : 'rgba(255, 190, 60, 0.95)';
    ctx.stroke();
  }
  if (armed && o.mono) {
    ctx.font = 'bold ' + Math.round(s * 0.16) + 'px sans-serif';
    ctx.fillStyle = '#000';
    ctx.textAlign = 'center';
    ctx.fillText('!', x, cy - r * 1.25);
  }
}

function boomberry(ctx, x, y, s, o) {
  const t = o.t || 0;
  const fuse = o.fuseFrac || 0;
  const shake = o.state === 2 && !o.still ? Math.sin(t / 30) * s * 0.012 * (0.5 + fuse) : 0;
  const ground = y + s * 0.32;
  shadow(ctx, x, ground, s, 0.32, o.mono);
  const cx = x + shake;
  const cy = y + s * 0.04;
  const r = s * (0.22 + fuse * 0.04);
  if (fuse > 0 && !o.mono) {
    circle(ctx, cx, cy, r * 1.4);
    ctx.fillStyle = 'rgba(255, 80, 60,' + 0.35 * fuse + ')';
    ctx.fill();
  }
  // drupelets
  const pts = [];
  for (let ring = 0; ring < 3; ring++) {
    const n = [1, 6, 10][ring];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + ring * 0.3;
      pts.push([cx + Math.cos(a) * r * ring * 0.36, cy + Math.sin(a) * r * ring * 0.36]);
    }
  }
  pts.sort((a, b) => a[1] - b[1]);
  for (const [px, py] of pts) {
    circle(ctx, px, py, r * 0.3);
    fillStroke(ctx, o.mono ? 'white' : radial(ctx, px, py, r * 0.3, '#c86bc4', '#5a1d5f'), s, o.mono, 0.014);
    if (!o.mono) {
      circle(ctx, px - r * 0.09, py - r * 0.1, r * 0.07);
      ctx.fillStyle = 'rgba(255,220,255,0.7)';
      ctx.fill();
    }
  }
  // leafy cap and fuse stalk
  leaf(ctx, cx, cy - r * 0.9, s * 0.16, -2.5, s, '#58a845', o.mono);
  leaf(ctx, cx, cy - r * 0.9, s * 0.16, -0.6, s, '#4c9a3a', o.mono);
  ctx.beginPath();
  ctx.moveTo(cx, cy - r * 0.9);
  ctx.quadraticCurveTo(cx + s * 0.06, cy - r * 1.3, cx + s * 0.1, cy - r * 1.5);
  ctx.lineWidth = Math.max(1, s * 0.025);
  ctx.strokeStyle = o.mono ? '#000' : '#5b3a1e';
  ctx.stroke();
  if (o.state === 2) {
    const sx = cx + s * 0.1;
    const sy = cy - r * 1.5;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + t / 80;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + Math.cos(a) * s * 0.06, sy + Math.sin(a) * s * 0.06);
      ctx.lineWidth = Math.max(1, s * 0.015);
      ctx.strokeStyle = o.mono ? '#000' : '#ffd23f';
      ctx.stroke();
    }
  }
  // angry brows
  eyes(ctx, cx, cy - s * 0.02, s, { gap: 0.13, r: 0.045, mono: o.mono, look: 0.2 });
  ctx.lineWidth = Math.max(1, s * 0.02);
  ctx.strokeStyle = o.mono ? '#000' : '#2a0b2c';
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.11, cy - s * 0.1);
  ctx.lineTo(cx - s * 0.03, cy - s * 0.07);
  ctx.moveTo(cx + s * 0.11, cy - s * 0.1);
  ctx.lineTo(cx + s * 0.03, cy - s * 0.07);
  ctx.stroke();
}

export function drawPlant(ctx, type, x, y, s, o = {}) {
  ctx.save();
  if (o.alpha !== undefined) ctx.globalAlpha = o.alpha;
  if (o.ghost && o.mono) ctx.setLineDash([Math.max(2, s * 0.04), Math.max(2, s * 0.04)]);
  switch (type) {
    case 'sunbloom':
      sunbloom(ctx, x, y, s, o);
      break;
    case 'spitter':
      spitter(ctx, x, y, s, o, false);
      break;
    case 'frost':
      spitter(ctx, x, y, s, o, true);
      break;
    case 'hedge':
      hedge(ctx, x, y, s, o);
      break;
    case 'puffball':
      puffball(ctx, x, y, s, o);
      break;
    case 'boomberry':
      boomberry(ctx, x, y, s, o);
      break;
  }
  ctx.restore();
  if (o.hpFrac !== undefined && o.hpFrac < 0.999 && !o.ghost) hpBar(ctx, x, y - s * 0.47, s, o.hpFrac, o.mono);
}

// ---- invaders ----------------------------------------------------------------------------------

function slugBody(ctx, x, y, s, o, palette) {
  const t = o.t || 0;
  const crawl = o.still ? 0 : Math.sin(t / (o.slowed ? 360 : 180));
  const stretch = 1 + crawl * 0.06;
  const bite = o.biting && !o.still ? Math.max(0, Math.sin(t / (o.slowed ? 220 : 110))) : 0;
  const ground = y + s * 0.3;
  shadow(ctx, x, ground + s * 0.02, s, 0.36, o.mono);
  // slime trail
  if (!o.mono) {
    ctx.beginPath();
    ctx.moveTo(x + s * 0.2, ground + s * 0.01);
    ctx.lineTo(x + s * 0.55, ground + s * 0.01);
    ctx.lineWidth = s * 0.05;
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(230, 240, 255, 0.35)';
    ctx.stroke();
    ctx.lineCap = 'butt';
  }
  const len = s * 0.36 * stretch;
  const hx = x - len * 0.55 - bite * s * 0.05;
  const hy = ground - s * 0.15;
  // body: a long rounded blob, head on the left
  ctx.beginPath();
  ctx.moveTo(hx - s * 0.12, ground - s * 0.03);
  ctx.quadraticCurveTo(hx - s * 0.16, hy - s * 0.12, hx, hy - s * 0.13);
  ctx.quadraticCurveTo(x + len * 0.2, hy - s * 0.15, x + len * 0.55, ground - s * 0.06);
  ctx.quadraticCurveTo(x + len * 0.75, ground, x + len * 0.5, ground);
  ctx.lineTo(hx - s * 0.08, ground);
  ctx.closePath();
  const fill = o.mono ? 'white' : o.slowed ? '#a9d4ef' : palette.body;
  fillStroke(ctx, o.mono ? fill : (() => {
    const g = ctx.createLinearGradient(0, hy - s * 0.15, 0, ground);
    g.addColorStop(0, o.slowed ? '#d6efff' : palette.light);
    g.addColorStop(1, fill);
    return g;
  })(), s, o.mono);
  if (!o.mono) {
    // belly fringe and spots
    ctx.beginPath();
    ctx.moveTo(hx - s * 0.06, ground - s * 0.015);
    ctx.lineTo(x + len * 0.45, ground - s * 0.015);
    ctx.lineWidth = s * 0.03;
    ctx.strokeStyle = palette.belly;
    ctx.stroke();
    for (let i = 0; i < 4; i++) {
      circle(ctx, x - len * 0.1 + i * len * 0.17, hy - s * 0.02 + (i % 2) * s * 0.03, s * 0.018);
      ctx.fillStyle = palette.spot;
      ctx.fill();
    }
  }
  // eye stalks
  const wob = o.still ? 0 : Math.sin(t / 300) * s * 0.015;
  for (const [dx, h] of [
    [-0.02, 0.2],
    [0.05, 0.17],
  ]) {
    const ex = hx + dx * s + wob;
    const ey = hy - h * s;
    ctx.beginPath();
    ctx.moveTo(hx + dx * s * 0.5, hy - s * 0.1);
    ctx.lineTo(ex, ey);
    ctx.lineWidth = Math.max(1, s * 0.025);
    ctx.strokeStyle = o.mono ? '#000' : palette.stalk;
    ctx.stroke();
    circle(ctx, ex, ey, s * 0.042);
    ctx.fillStyle = '#fff';
    ctx.fill();
    ctx.lineWidth = Math.max(1, s * 0.014);
    ctx.strokeStyle = o.mono ? '#000' : INK;
    ctx.stroke();
    circle(ctx, ex - s * 0.012, ey + s * 0.005, s * 0.02);
    ctx.fillStyle = '#111';
    ctx.fill();
  }
  // mouth
  ctx.beginPath();
  if (bite > 0.3) ellipse(ctx, hx - s * 0.1, hy + s * 0.02, s * 0.03, s * 0.03 * bite);
  else ctx.arc(hx - s * 0.08, hy + s * 0.0, s * 0.03, 0.3, Math.PI - 0.3);
  ctx.lineWidth = Math.max(1, s * 0.015);
  ctx.strokeStyle = o.mono ? '#000' : '#3a2a10';
  ctx.stroke();
  return { hx, hy, ground, len };
}

const SLUG = { body: '#b8a540', light: '#e6d77a', belly: '#efe3a8', spot: 'rgba(110, 90, 20, 0.45)', stalk: '#8f7f2c' };
const SNAIL = { body: '#9fae6a', light: '#d6e0a8', belly: '#e8eccd', spot: 'rgba(70, 90, 30, 0.35)', stalk: '#7d8c4a' };

function slug(ctx, x, y, s, o) {
  slugBody(ctx, x, y, s, o, SLUG);
}

function snail(ctx, x, y, s, o) {
  const b = slugBody(ctx, x, y, s, o, SNAIL);
  if (o.armourGone) return;
  const cx = x + s * 0.06;
  const cy = b.ground - s * 0.22;
  const r = s * 0.19;
  const cracked = o.armourFrac !== undefined && o.armourFrac < 0.4;
  circle(ctx, cx, cy, r);
  fillStroke(ctx, o.mono ? 'white' : o.slowed ? radial(ctx, cx, cy, r, '#e8f6ff', '#79a9c9') : radial(ctx, cx, cy, r, '#f2a66b', '#a4532a'), s, o.mono, 0.026);
  ctx.beginPath();
  for (let i = 0; i < 40; i++) {
    const a = i * 0.32;
    const rr = r * (0.85 - i * 0.019);
    const px = cx + Math.cos(a) * rr * 0.95;
    const py = cy + Math.sin(a) * rr * 0.95;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.lineWidth = Math.max(1, s * 0.02);
  ctx.strokeStyle = o.mono ? '#000' : '#6e3317';
  ctx.stroke();
  if (cracked) {
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.2, cy - r);
    ctx.lineTo(cx, cy - r * 0.4);
    ctx.lineTo(cx - r * 0.25, cy - r * 0.1);
    ctx.lineTo(cx + r * 0.1, cy + r * 0.3);
    ctx.lineWidth = Math.max(1, s * 0.022);
    ctx.strokeStyle = o.mono ? '#000' : '#2b1208';
    ctx.stroke();
  }
}

function beetle(ctx, x, y, s, o) {
  const t = o.t || 0;
  const step = o.still ? 0 : Math.sin(t / (o.slowed ? 200 : 100));
  const bite = o.biting && !o.still ? Math.max(0, Math.sin(t / (o.slowed ? 220 : 110))) : 0;
  const ground = y + s * 0.3;
  shadow(ctx, x, ground + s * 0.02, s, 0.4, o.mono);
  const cy = ground - s * 0.2;
  // legs
  ctx.lineWidth = Math.max(1, s * 0.025);
  ctx.strokeStyle = o.mono ? '#000' : '#141833';
  for (let i = 0; i < 3; i++) {
    const lx = x - s * 0.15 + i * s * 0.15;
    const k = (i % 2 ? 1 : -1) * step * s * 0.03;
    ctx.beginPath();
    ctx.moveTo(lx, cy + s * 0.08);
    ctx.lineTo(lx - s * 0.04 + k, ground - s * 0.02);
    ctx.lineTo(lx - s * 0.08 + k, ground);
    ctx.stroke();
  }
  // head with horn and jaws
  const hx = x - s * 0.27 - bite * s * 0.04;
  const hy = cy + s * 0.04;
  circle(ctx, hx, hy, s * 0.1);
  fillStroke(ctx, o.mono ? 'black' : '#262c5a', s, o.mono);
  ctx.beginPath();
  ctx.moveTo(hx - s * 0.05, hy - s * 0.07);
  ctx.quadraticCurveTo(hx - s * 0.16, hy - s * 0.12, hx - s * 0.17, hy - s * 0.24);
  ctx.quadraticCurveTo(hx - s * 0.08, hy - s * 0.15, hx + s * 0.02, hy - s * 0.09);
  ctx.closePath();
  fillStroke(ctx, o.mono ? 'black' : '#1d2247', s, o.mono, 0.016);
  ctx.beginPath();
  const jaw = 0.25 + bite * 0.35;
  ctx.moveTo(hx - s * 0.08, hy + s * 0.02);
  ctx.lineTo(hx - s * 0.17, hy - s * 0.02 + jaw * s * 0.04);
  ctx.moveTo(hx - s * 0.08, hy + s * 0.05);
  ctx.lineTo(hx - s * 0.17, hy + s * 0.08 - jaw * s * 0.04);
  ctx.lineWidth = Math.max(1, s * 0.022);
  ctx.strokeStyle = o.mono ? '#000' : '#d4a64a';
  ctx.stroke();
  eyes(ctx, hx - s * 0.01, hy - s * 0.02, s, { gap: 0.08, r: 0.032, mono: o.mono, look: -0.5 });
  // the shell
  const armour = o.armourGone ? 0 : 1;
  ellipse(ctx, x + s * 0.02, cy, s * 0.27, s * 0.2);
  const shell = o.mono
    ? armour
      ? 'black'
      : 'white'
    : o.slowed
      ? radial(ctx, x, cy, s * 0.27, '#d8ecff', '#5d86b5')
      : armour
        ? radial(ctx, x, cy, s * 0.27, '#7d8fe8', '#1d2456')
        : radial(ctx, x, cy, s * 0.27, '#a0a6c9', '#4b5072');
  fillStroke(ctx, shell, s, o.mono);
  ctx.beginPath();
  ctx.moveTo(x + s * 0.02, cy - s * 0.2);
  ctx.lineTo(x + s * 0.02, cy + s * 0.2);
  ctx.lineWidth = Math.max(1, s * 0.018);
  ctx.strokeStyle = o.mono ? (armour ? '#fff' : '#000') : 'rgba(10, 12, 30, 0.6)';
  ctx.stroke();
  if (!o.mono && armour) {
    ellipse(ctx, x - s * 0.06, cy - s * 0.09, s * 0.08, s * 0.035, -0.4);
    ctx.fillStyle = 'rgba(230, 235, 255, 0.55)';
    ctx.fill();
  }
  if (o.armourFrac !== undefined && o.armourFrac < 0.5 && armour) {
    ctx.beginPath();
    ctx.moveTo(x - s * 0.15, cy - s * 0.12);
    ctx.lineTo(x - s * 0.06, cy - s * 0.02);
    ctx.lineTo(x - s * 0.12, cy + s * 0.06);
    ctx.moveTo(x + s * 0.12, cy - s * 0.15);
    ctx.lineTo(x + s * 0.08, cy - s * 0.03);
    ctx.lineTo(x + s * 0.17, cy + s * 0.05);
    ctx.lineWidth = Math.max(1, s * 0.02);
    ctx.strokeStyle = o.mono ? '#fff' : '#c8d2ff';
    ctx.stroke();
  }
}

export function drawInvader(ctx, type, x, y, s, o = {}) {
  ctx.save();
  if (o.alpha !== undefined) ctx.globalAlpha = o.alpha;
  if (type === 'slug') slug(ctx, x, y, s, o);
  else if (type === 'snail') snail(ctx, x, y, s, o);
  else beetle(ctx, x, y, s, o);
  if (o.slowed && !o.mono) {
    for (let i = 0; i < 3; i++) {
      const fx = x - s * 0.2 + i * s * 0.18;
      const fy = y - s * 0.05 - (i % 2) * s * 0.1;
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = Math.max(1, s * 0.012);
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * Math.PI;
        ctx.beginPath();
        ctx.moveTo(fx - Math.cos(a) * s * 0.025, fy - Math.sin(a) * s * 0.025);
        ctx.lineTo(fx + Math.cos(a) * s * 0.025, fy + Math.sin(a) * s * 0.025);
        ctx.stroke();
      }
    }
  }
  if (o.slowed && o.mono) {
    ctx.font = 'bold ' + Math.round(s * 0.18) + 'px sans-serif';
    ctx.fillStyle = '#000';
    ctx.textAlign = 'center';
    ctx.fillText('*', x + s * 0.25, y - s * 0.25);
  }
  ctx.restore();
  if (o.hpFrac !== undefined && o.hpFrac < 0.999) hpBar(ctx, x, y - s * 0.42, s, o.hpFrac, o.mono, o.slowed ? '#6ec6ff' : undefined);
}

// ---- seeds and effects -----------------------------------------------------------------------

export function drawSeed(ctx, x, y, s, frost, mono) {
  if (!mono) {
    ctx.beginPath();
    ctx.moveTo(x - s * 0.22, y);
    ctx.lineTo(x - s * 0.04, y);
    ctx.lineWidth = s * 0.05;
    ctx.lineCap = 'round';
    ctx.strokeStyle = frost ? 'rgba(200,240,255,0.5)' : 'rgba(255,245,200,0.45)';
    ctx.stroke();
    ctx.lineCap = 'butt';
  }
  ellipse(ctx, x, y, s * 0.07, s * 0.055);
  fillStroke(ctx, mono ? (frost ? 'white' : 'black') : frost ? radial(ctx, x, y, s * 0.07, '#ffffff', '#6cc6ec') : radial(ctx, x, y, s * 0.07, '#f0d49a', '#9b6a2f'), s, mono, 0.016);
}

export function drawSunToken(ctx, x, y, s, alpha, mono) {
  ctx.save();
  ctx.globalAlpha = alpha;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * s * 0.11, y + Math.sin(a) * s * 0.11);
    ctx.lineTo(x + Math.cos(a) * s * 0.17, y + Math.sin(a) * s * 0.17);
    ctx.lineWidth = Math.max(1, s * 0.03);
    ctx.strokeStyle = mono ? '#000' : '#ffb703';
    ctx.stroke();
  }
  circle(ctx, x, y, s * 0.1);
  fillStroke(ctx, mono ? 'white' : radial(ctx, x, y, s * 0.1, '#fff7b0', '#ffc300'), s, mono, 0.02);
  ctx.font = 'bold ' + Math.round(s * 0.09) + 'px sans-serif';
  ctx.fillStyle = mono ? '#000' : '#8a5a00';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('25', x, y + s * 0.005);
  ctx.restore();
}

// A burst: k runs 0..1 over the effect's life. `kind` is 'puffball', 'boomberry', 'hit',
// 'frosthit', 'poof' or 'leaves'. `seed` makes the particles differ but stay the same on replay.
export function drawBurst(ctx, kind, x, y, s, k, seed, mono) {
  const rnd = (i) => {
    const v = Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453;
    return v - Math.floor(v);
  };
  ctx.save();
  if (mono) {
    if (k > 0.6) {
      ctx.restore();
      return;
    }
    ctx.strokeStyle = '#000';
    ctx.lineWidth = Math.max(2, s * 0.04);
    const r = kind === 'boomberry' ? s * 1.4 : kind === 'puffball' ? s * 0.6 : s * 0.2;
    if (kind === 'boomberry' || kind === 'puffball') {
      ctx.setLineDash([s * 0.08, s * 0.06]);
      ctx.strokeRect(x - r, y - r * (kind === 'boomberry' ? 1 : 0.6), r * 2, r * 2 * (kind === 'boomberry' ? 1 : 0.6));
    } else if (kind === 'poof' || kind === 'leaves') {
      circle(ctx, x, y, s * 0.25);
      ctx.setLineDash([s * 0.05, s * 0.05]);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }
  const fade = 1 - k;
  if (kind === 'boomberry') {
    const r = s * (0.4 + k * 1.3);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(255, 250, 220,' + fade + ')');
    g.addColorStop(0.4, 'rgba(255, 140, 200,' + 0.8 * fade + ')');
    g.addColorStop(1, 'rgba(140, 40, 150, 0)');
    circle(ctx, x, y, r);
    ctx.fillStyle = g;
    ctx.fill();
    for (let i = 0; i < 18; i++) {
      const a = rnd(i) * TAU;
      const d = s * (0.3 + k * (0.8 + rnd(i + 50) * 1.0));
      circle(ctx, x + Math.cos(a) * d, y + Math.sin(a) * d * 0.8, s * 0.06 * fade + 0.5);
      ctx.fillStyle = i % 3 ? 'rgba(120, 30, 130,' + fade + ')' : 'rgba(255, 210, 80,' + fade + ')';
      ctx.fill();
    }
  } else if (kind === 'puffball') {
    for (let i = 0; i < 14; i++) {
      const a = rnd(i) * TAU;
      const d = s * (0.1 + k * (0.4 + rnd(i + 9) * 0.5));
      circle(ctx, x + Math.cos(a) * d, y + Math.sin(a) * d * 0.6 - k * s * 0.2, s * (0.1 + rnd(i + 3) * 0.12) * (0.6 + k));
      ctx.fillStyle = 'rgba(230, 220, 150,' + 0.75 * fade + ')';
      ctx.fill();
    }
    circle(ctx, x, y, s * (0.2 + k * 0.6));
    ctx.fillStyle = 'rgba(255, 240, 180,' + 0.6 * fade + ')';
    ctx.fill();
  } else if (kind === 'hit' || kind === 'frosthit') {
    for (let i = 0; i < 5; i++) {
      const a = Math.PI * 0.5 + (rnd(i) - 0.5) * Math.PI * 1.4;
      const d = s * k * 0.18;
      circle(ctx, x + Math.cos(a) * d - s * 0.02, y + Math.sin(a) * d, s * 0.03 * fade + 0.5);
      ctx.fillStyle = kind === 'frosthit' ? 'rgba(220, 245, 255,' + fade + ')' : 'rgba(200, 160, 80,' + fade + ')';
      ctx.fill();
    }
  } else if (kind === 'poof') {
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * TAU + rnd(i);
      const d = s * (0.08 + k * 0.3);
      circle(ctx, x + Math.cos(a) * d, y + Math.sin(a) * d * 0.6 - k * s * 0.15, s * 0.09 * (1 + k));
      ctx.fillStyle = 'rgba(240, 240, 230,' + 0.8 * fade + ')';
      ctx.fill();
    }
  } else if (kind === 'leaves') {
    for (let i = 0; i < 8; i++) {
      const a = -Math.PI / 2 + (rnd(i) - 0.5) * 2.4;
      const d = s * k * (0.3 + rnd(i + 5) * 0.3);
      ctx.save();
      ctx.translate(x + Math.cos(a) * d, y + Math.sin(a) * d + k * k * s * 0.4);
      ctx.rotate(rnd(i) * 6 + k * 5);
      ellipse(ctx, 0, 0, s * 0.05, s * 0.025);
      ctx.fillStyle = 'rgba(90, 160, 60,' + fade + ')';
      ctx.fill();
      ctx.restore();
    }
  }
  ctx.restore();
}

export { lerp };
