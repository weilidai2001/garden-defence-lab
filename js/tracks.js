// The music, written out like sheet music and played by js/sound.js. It is all original,
// composed for this game, so there is nothing to license or credit.
//
// One string per bar. A token is NOTE:LENGTH in steps (a step is an eighth note unless a track
// says otherwise), so D5:2 is a quarter note; a chord joins notes with + (G3+B3+D4:8); - is a
// rest; in drum parts x is a hit and o a soft one. A token without :LENGTH lasts one step.
// Every part of a track has the same length, and every note is in the track's key:
// tests/sound.test.mjs checks both.

const LETTER = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

export function midi(name) {
  const m = /^([A-G])(#|b)?(\d)$/.exec(name);
  if (!m) throw new Error('Not a note: ' + name);
  return 12 * (+m[3] + 1) + LETTER[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
}

export function freq(name) {
  return 440 * Math.pow(2, (midi(name) - 69) / 12);
}

export function parsePart(bars) {
  const events = [];
  const barLengths = [];
  let at = 0;
  for (const bar of bars) {
    let len = 0;
    for (const token of bar.trim().split(/\s+/)) {
      const parts = token.split(':');
      const what = parts[0];
      const n = parts.length > 1 ? +parts[1] : 1;
      if (!(n > 0) || Math.floor(n) !== n) throw new Error('Bad length in ' + token);
      if (what === 'x' || what === 'o') events.push({ at, len: n, vel: what === 'x' ? 1 : 0.55, notes: [] });
      else if (what !== '-') events.push({ at, len: n, vel: 1, notes: what.split('+') });
      at += n;
      len += n;
    }
    barLengths.push(len);
  }
  return { events, length: at, barLengths };
}

// Parts are named after their instrument; a trailing digit allows two parts on one instrument.
export function instrumentOf(partName) {
  return partName.replace(/\d+$/, '');
}

export function compileTrack(track) {
  const stepDur = 60 / track.bpm / (track.perBeat || 2);
  const byStep = [];
  let length = null;
  for (const name of Object.keys(track.parts)) {
    const p = parsePart(track.parts[name]);
    if (length === null) length = p.length;
    else if (p.length !== length) throw new Error(track.title + ': part ' + name + ' is ' + p.length + ' steps, not ' + length);
    for (const e of p.events) {
      if (!byStep[e.at]) byStep[e.at] = [];
      byStep[e.at].push({ inst: instrumentOf(name), len: e.len, vel: e.vel, freqs: e.notes.map(freq) });
    }
  }
  return { title: track.title, stepDur, length, byStep, duration: length * stepDur };
}

const each = (chords, table) => chords.map((c) => table[c]);
const times = (n, bars) => {
  let out = [];
  for (let i = 0; i < n; i++) out = out.concat(bars);
  return out;
};

// ---- Morning in the garden: the list of experiments. D major, bright, a marimba busy underneath. --

const GARDEN_CHORDS = ['D', 'Bm', 'G', 'A', 'D', 'Bm', 'Em', 'A', 'G', 'A', 'F#m', 'Bm', 'G', 'A', 'D', 'D'];

const garden = {
  title: 'Morning in the garden',
  bpm: 96,
  key: 'D E F# G A B C#',
  parts: {
    flute: [
      'F#5:2 A5:2 F#5 E5 D5:2',
      'B4:2 D5:2 F#5:4',
      'G5:2 F#5 E5 D5:2 B4:2',
      'A4:2 C#5:2 E5:4',
      'F#5:2 A5:2 B5 A5 F#5:2',
      'D5:2 F#5 E5 D5:2 B4:2',
      'E5:2 G5:2 B5:2 G5:2',
      'A5:3 G5 F#5:2 E5:2',
      'D5 E5 G5:2 B5:2 A5 G5',
      'C#5 E5 A5:2 C#6:2 B5 A5',
      'F#5:2 C#5:2 A4:2 C#5:2',
      'D5:2 F#5:2 B5:4',
      'B5:2 A5 G5 D5:2 G5:2',
      'A5:2 G5 F#5 E5:2 C#5:2',
      'D5:2 F#5:2 A5:2 F#5:2',
      'D5:6 -:2',
    ],
    marimba: each(GARDEN_CHORDS, {
      D: 'D4 A4 F#4 A4 D4 A4 F#4 A4',
      Bm: 'D4 B4 F#4 B4 D4 B4 F#4 B4',
      G: 'D4 B4 G4 B4 D4 B4 G4 B4',
      A: 'C#4 A4 E4 A4 C#4 A4 E4 A4',
      Em: 'E4 B4 G4 B4 E4 B4 G4 B4',
      'F#m': 'C#4 A4 F#4 A4 C#4 A4 F#4 A4',
    }),
    bass: each(GARDEN_CHORDS, {
      D: 'D3:3 D3 A2:2 D3:2',
      Bm: 'B2:3 B2 F#3:2 B2:2',
      G: 'G2:3 G2 D3:2 G2:2',
      A: 'A2:3 A2 E3:2 A2:2',
      Em: 'E2:3 E2 B2:2 E2:2',
      'F#m': 'F#2:3 F#2 C#3:2 F#2:2',
    }),
    kick: times(16, ['x:4 o:4']),
    hat: times(16, ['- o - o - o - o']),
  },
};

// ---- Thinking it over: planning, and comparing two plans. C major, slow, no drums. ----------------

const PLAN_CHORDS = ['C', 'Em', 'Am', 'F', 'C', 'G', 'F', 'G'];

const planning = {
  title: 'Thinking it over',
  bpm: 70,
  key: 'C D E F G A B',
  parts: {
    bell: times(2, each(PLAN_CHORDS, {
      C: 'C4 G4 E5 G4 C5 G4 E5 G4',
      Em: 'B3 G4 E5 G4 B4 G4 E5 G4',
      Am: 'A3 E4 C5 E4 A4 E4 C5 E4',
      F: 'A3 F4 C5 F4 A4 F4 C5 F4',
      G: 'B3 G4 D5 G4 B4 G4 D5 G4',
    })),
    flute: times(8, ['-:8']).concat([
      'E5:4 G5:4',
      'B4:6 G4:2',
      'C5:4 E5:2 A5:2',
      'A5:6 G5 F5',
      'E5:4 C5:2 E5:2',
      'D5:6 -:2',
      'F5:2 E5:2 D5:2 C5:2',
      'D5:4 B4:4',
    ]),
    bass: times(2, each(PLAN_CHORDS, { C: 'C3:8', Em: 'E3:8', Am: 'A2:8', F: 'F2:8', G: 'G2:8' })),
    pad: times(2, each(PLAN_CHORDS, {
      C: 'E3+G3+C4:8',
      Em: 'E3+G3+B3:8',
      Am: 'E3+A3+C4:8',
      F: 'F3+A3+C4:8',
      G: 'D3+G3+B3:8',
    })),
  },
};

// ---- Snail parade: watching the battle. E minor, a cheerful march, never scary. -------------------

const BATTLE_CHORDS = ['Em', 'C', 'D', 'B', 'Em', 'C', 'Am', 'B', 'C', 'D', 'G', 'Em', 'Am', 'D', 'B', 'B'];

const battle = {
  title: 'Snail parade',
  bpm: 112,
  key: 'E F# G A B C D D#',
  parts: {
    lead: [
      'E5 - B4 E5 G5:2 F#5 E5',
      'E5:2 C5 E5 G5:2 E5:2',
      'F#5 - D5 F#5 A5:2 G5 F#5',
      'D#5:2 F#5:2 B4:4',
      'E5 - B4 E5 G5:2 B5:2',
      'C6:2 B5 A5 G5:2 E5:2',
      'A5 G5 E5 C5 A4:2 C5:2',
      'B4:2 D#5:2 F#5:3 -',
      'G5:2 E5 G5 C6:2 G5:2',
      'F#5:2 D5 F#5 A5:2 F#5:2',
      'G5 A5 B5 G5 D5:2 B4:2',
      'E5:3 G5 B5:2 E5:2',
      'C5:2 E5 A5 C6:2 A5:2',
      'A5 G5 F#5 E5 D5:2 F#5:2',
      'F#5:2 D#5:2 B4:2 D#5:2',
      'F#5:3 E5 D#5:2 B4:2',
    ],
    // Off-beat chords, the "pah" of an oom-pah band.
    marimba: each(BATTLE_CHORDS, {
      Em: '- G4+B4 - G4+B4 - G4+B4 - G4+B4',
      C: '- G4+C5 - G4+C5 - G4+C5 - G4+C5',
      D: '- F#4+A4 - F#4+A4 - F#4+A4 - F#4+A4',
      B: '- D#4+F#4 - D#4+F#4 - D#4+F#4 - D#4+F#4',
      Am: '- A4+C5 - A4+C5 - A4+C5 - A4+C5',
      G: '- G4+B4 - G4+B4 - G4+B4 - G4+B4',
    }),
    bass: each(BATTLE_CHORDS, {
      Em: 'E2:2 B2:2 E3:2 B2:2',
      C: 'C3:2 G2:2 C3:2 G2:2',
      D: 'D3:2 A2:2 D3:2 A2:2',
      B: 'B2:2 F#2:2 B2:2 F#2:2',
      Am: 'A2:2 E2:2 A2:2 E2:2',
      G: 'G2:2 D3:2 G2:2 D3:2',
    }),
    kick: times(16, ['x:4 o:4']),
    snare: times(4, times(3, ['-:2 x:2 -:2 x:2']).concat(['-:2 x:2 - o x x'])),
    hat: times(16, ['- o - o - o - o']),
  },
};

export const TRACKS = { garden, planning, battle };

// ---- Short jingles when a battle ends. They play once, over the music. ----------------------------

export const STINGERS = {
  win: {
    title: 'The garden is safe',
    bpm: 140,
    perBeat: 4,
    key: 'C D E F G A B',
    parts: {
      lead: ['G4 C5 E5 G5:3 E5 G5:6'],
      bell: ['-:7 C6:6'],
      bass: ['C3:4 G2:3 C3:6'],
    },
  },
  solved: {
    title: 'Solved!',
    bpm: 150,
    perBeat: 4,
    key: 'C D E F G A B',
    parts: {
      lead: ['C5 E5 G5:2 E5 G5 C6:3 B5 C6 D6 E6:6'],
      bell: ['-:8 E6:4 C6:6'],
      bass: ['C3:4 G2:4 C3:4 G2:2 C3:4'],
      kick: ['x:4 x:4 x:4 x:2 x:4'],
    },
  },
  lose: {
    title: 'Try again',
    bpm: 110,
    key: 'C D E F G A B',
    parts: {
      flute: ['G5:2 E5:2 C5:2 D5:4'],
      bass: ['C3:4 G2:6'],
    },
  },
};
