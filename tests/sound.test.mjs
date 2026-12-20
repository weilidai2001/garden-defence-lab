import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TRACKS, STINGERS, compileTrack, parsePart, midi, freq, instrumentOf } from '../js/tracks.js';
import { SFX, INSTRUMENTS } from '../js/sound.js';
import { BattleSounds, EVENT_SOUND, FAST, MAX_AT_ONCE, firstAfter, sfxFor } from '../js/cues.js';
import { LEVELS } from '../js/levels.js';
import { simulate } from '../js/engine.js';
import { compile } from '../tools/lab.mjs';

const app = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const solutions = JSON.parse(readFileSync(new URL('../tools/solutions.json', import.meta.url), 'utf8'));
const PITCH = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };
const all = Object.assign({}, TRACKS, STINGERS);

// ---- the music ---------------------------------------------------------------------------------

test('notes: A4 is 440 Hz and the names count semitones', () => {
  assert.equal(freq('A4'), 440);
  assert.equal(midi('C4'), 60);
  assert.equal(midi('Bb3'), midi('A#3'));
  assert.equal(midi('F#4') - midi('F4'), 1);
  assert.throws(() => midi('H2'));
});

test('parts: lengths add up, rests and drums parse', () => {
  const p = parsePart(['C4:2 - E4+G4:5', 'x o:3 -:4']);
  assert.deepEqual(p.barLengths, [8, 8]);
  assert.equal(p.events.length, 4);
  assert.deepEqual(p.events[1].notes, ['E4', 'G4']);
  assert.equal(p.events[3].vel, 0.55);
  assert.throws(() => parsePart(['C4:0']));
});

test('every track: all parts the same length, every bar a full 4/4 bar', () => {
  for (const id of Object.keys(TRACKS)) {
    const t = TRACKS[id];
    const c = compileTrack(t);
    assert.ok(c.duration > 30, id + ' should loop no sooner than every 30 s');
    for (const name of Object.keys(t.parts)) {
      parsePart(t.parts[name]).barLengths.forEach((len, bar) => assert.equal(len, 8, id + ' ' + name + ' bar ' + (bar + 1)));
    }
  }
  for (const id of Object.keys(STINGERS)) assert.ok(compileTrack(STINGERS[id]).duration <= 3, id + ' is short');
});

test('every note is in its track’s key, and in a range its instrument can play', () => {
  const range = { lead: ['F#4', 'E6'], flute: ['G4', 'D6'], bell: ['A3', 'G6'], marimba: ['C4', 'C6'], bass: ['E2', 'D4'], pad: ['D3', 'G4'] };
  for (const id of Object.keys(all)) {
    const t = all[id];
    const key = t.key.split(' ').map((n) => PITCH[n]);
    for (const name of Object.keys(t.parts)) {
      const inst = instrumentOf(name);
      for (const e of parsePart(t.parts[name]).events) {
        for (const n of e.notes) {
          assert.ok(key.indexOf(midi(n) % 12) !== -1, id + ' ' + name + ': ' + n + ' is not in ' + t.key);
          const r = range[inst];
          if (r) assert.ok(midi(n) >= midi(r[0]) && midi(n) <= midi(r[1]), id + ' ' + name + ': ' + n + ' is out of range');
        }
      }
    }
  }
});

test('every part has an instrument', () => {
  for (const id of Object.keys(all)) for (const name of Object.keys(all[id].parts)) assert.ok(INSTRUMENTS[instrumentOf(name)], id + ': no instrument ' + name);
});

// ---- the game asks only for sounds that exist ---------------------------------------------------------

test('every sound the game asks for exists', () => {
  const asked = new Set();
  for (const m of app.matchAll(/sound\.sfx\('([A-Za-z]+)'/g)) asked.add(m[1]);
  for (const table of ['CLICK_SFX = \\[([\\s\\S]*?)\\n\\];', 'BLOCK_SFX = \\{([^}]*)\\}']) {
    const body = new RegExp(table).exec(app)[1];
    for (const m of body.matchAll(/,\s*'([A-Za-z]+)'\s*\]|:\s*'([A-Za-z]+)'/g)) asked.add(m[1] || m[2]);
  }
  assert.ok(asked.size >= 12, 'found ' + asked.size);
  for (const name of asked) assert.ok(SFX[name], 'no sound effect called ' + name);
  for (const m of app.matchAll(/'(win|solved|lose)'/g)) assert.ok(STINGERS[m[1]], 'no jingle ' + m[1]);
  // the tracks screenMusic() returns: a quoted name after return, ? or :
  const body = /function screenMusic\(\) \{([\s\S]*?)\n\}/.exec(app)[1];
  const tracks = Array.from(body.matchAll(/(?:return|\?|:)\s*'([a-z]+)'/g), (m) => m[1]);
  assert.deepEqual(Array.from(new Set(tracks)).sort(), Object.keys(TRACKS).sort(), 'every track is played somewhere, and only those');
});

test('every button the sound table names is on the page', () => {
  const body = /CLICK_SFX = \[([\s\S]*?)\n\];/.exec(app)[1];
  for (const m of body.matchAll(/#([a-z][\w-]*)/g)) assert.ok(html.indexOf('id="' + m[1] + '"') !== -1, '#' + m[1] + ' is not in index.html');
});

test('every battle event with a sound has one that exists, for every kind of plant and invader', () => {
  const kinds = new Set();
  for (const level of LEVELS) {
    const run = simulate(level, compile(solutions[level.id].genome), { record: false });
    for (const e of run.events) {
      kinds.add(e.kind);
      const name = sfxFor(e);
      if (name) assert.ok(SFX[name], e.kind + ' plays ' + name + ', which does not exist');
    }
  }
  for (const k of ['plant', 'sun', 'hit', 'defeat', 'wave', 'boom', 'armed']) assert.ok(kinds.has(k), 'the best plans should produce ' + k + ' events');
  for (const k of Object.keys(EVENT_SOUND)) assert.ok(['breach', 'boom', 'lost', 'defeat', 'wave', 'armed', 'plant', 'slow', 'until', 'if', 'skip', 'sun', 'hit'].indexOf(k) !== -1, k);
});

// ---- which battle events are heard ---------------------------------------------------------------

const ev = (tick, kind, more) => Object.assign({ tick, kind }, more);

test('firstAfter finds the first event after a tick', () => {
  const events = [ev(0, 'plant'), ev(5, 'hit'), ev(5, 'hit'), ev(9, 'sun')];
  assert.equal(firstAfter(events, -1), 0);
  assert.equal(firstAfter(events, 0), 1);
  assert.equal(firstAfter(events, 5), 3);
  assert.equal(firstAfter(events, 9), 4);
});

test('a frame of playback plays the events it covered, spread out as they happened', () => {
  const events = [ev(10, 'plant', { row: 1 }), ev(20, 'sun'), ev(40, 'defeat', { inv: 'snail', row: 2 })];
  const out = new BattleSounds().between(events, 500, 2000, 1, 0);
  assert.deepEqual(out.map((c) => c.name), ['sun', 'defeat']);
  assert.equal(out[0].delay, 0.5); // tick 20 is 1000 ms; 500 ms after the frame's start
  assert.equal(out[1].opts.inv, 'snail');
  // the start of a frame is exclusive, its end inclusive: nothing plays twice
  assert.deepEqual(new BattleSounds().between(events, 0, 500, 1, 0).map((c) => c.name), ['sprout']);
  assert.deepEqual(new BattleSounds().between(events, 500, 999, 1, 0), []);
});

test('backwards, standing still and empty runs make no sound', () => {
  const events = [ev(10, 'plant')];
  const s = new BattleSounds();
  assert.deepEqual(s.between(events, 1000, 0, 1, 0), []);
  assert.deepEqual(s.between(events, 500, 500, 1, 0), []);
  assert.deepEqual(s.between([], 0, 1000, 1, 0), []);
  assert.deepEqual(s.between(null, 0, 1000, 1, 0), []);
});

test('a flurry of seed hits is thinned out, and the big moments win a crowded frame', () => {
  const s = new BattleSounds();
  const hits = [];
  for (let t = 1; t <= 20; t++) hits.push(ev(t, 'hit', { row: t % 5 }));
  // 20 hits in one second of battle, at 1x: at most one per 90 ms
  const out = s.between(hits, 0, 1000, 1, 0);
  assert.ok(out.length <= MAX_AT_ONCE);
  for (let i = 1; i < out.length; i++) assert.ok((out[i].delay - out[i - 1].delay) * 1000 >= 89, 'hits ' + i + ' too close');
  const crowd = [ev(1, 'hit'), ev(1, 'sun'), ev(1, 'if', { branch: 'else' }), ev(1, 'until'), ev(1, 'skip'), ev(1, 'boom', { plant: 'boomberry' }), ev(1, 'lost'), ev(1, 'breach')];
  const names = new BattleSounds().between(crowd, 0, 50, 1, 0).map((c) => c.name);
  assert.equal(names.length, MAX_AT_ONCE);
  for (const big of ['breach', 'boom', 'eaten']) assert.ok(names.indexOf(big) !== -1, big);
  assert.equal(names.indexOf('hit'), -1);
});

test('the same sound waits for its gap across frames', () => {
  const s = new BattleSounds();
  assert.equal(s.between([ev(1, 'hit')], 0, 50, 1, 1000).length, 1);
  assert.equal(s.between([ev(2, 'hit')], 50, 100, 1, 1050).length, 0); // 50 ms later
  assert.equal(s.between([ev(3, 'hit')], 100, 150, 1, 1100).length, 1); // 100 ms later
});

test('at 10x only the big moments sound', () => {
  const events = [ev(1, 'hit'), ev(2, 'sun'), ev(3, 'slow'), ev(4, 'defeat', { inv: 'slug' }), ev(5, 'boom', { plant: 'puffball' })];
  const names = new BattleSounds().between(events, 0, 300, 10, 0).map((c) => c.name);
  assert.ok(10 > FAST);
  assert.deepEqual(names.sort(), ['defeat', 'puff']);
});

test('Boom Berry and Puffball bursts, and frost hits, have their own sounds', () => {
  assert.equal(sfxFor(ev(1, 'boom', { plant: 'boomberry' })), 'boom');
  assert.equal(sfxFor(ev(1, 'boom', { plant: 'puffball' })), 'puff');
  assert.equal(sfxFor(ev(1, 'hit', { frost: true })), 'frostHit');
  assert.equal(sfxFor(ev(1, 'hit', { frost: false })), 'hit');
  assert.equal(sfxFor(ev(1, 'win')), null);
});
