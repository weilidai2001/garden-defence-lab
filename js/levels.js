// The built-in experiments. Every wave here is original. Rows are 0-based (row 0 is the top row
// on screen, shown as row 1). A spawn's row may be { pick: [rows], group } for a mystery row that
// changes from trial to trial; such levels run every trial and only count as solved when every
// trial is won.
//
// Each level was tuned with tools/balance.mjs so that the strongest plan the search could find
// would still win against invaders about 25% tougher than these: a plan 80% as good as the best
// still wins, and a careless one usually does not. See README.md for the measured numbers.

const slugs = (row, start, count, gap, type = 'slug') => {
  const out = [];
  for (let i = 0; i < count; i++) out.push({ offsetMs: start + i * gap, row, type });
  return out;
};

export const CHAPTERS = [
  { num: 1, title: 'Where to stand', mode: 'formation', blurb: 'Everything is planted at the start. Only the places matter.' },
  { num: 2, title: 'Sun and order', mode: 'queue', blurb: 'Plants are bought one by one, in your order, as soon as there is enough sun.' },
  { num: 3, title: 'Waiting and choosing', mode: 'program', blurb: 'WAIT, WAIT UNTIL and IF decide when and where to plant.' },
];

export const LEVELS = [
  {
    id: 'first-sprout',
    num: 1,
    chapter: 1,
    title: 'First Sprout',
    mode: 'formation',
    question: 'Where should a Seed Spitter stand to hit the most slugs?',
    intro:
      'Slugs crawl in from the right along one row. Plant Seed Spitters and Hedges anywhere in that row: everything is planted at the very start.',
    tips: [
      'A Seed Spitter shoots to the right. How long does a slug take to reach it?',
      'Try the same plan with the Spitter in column 1, then in column 9. Which one shoots more?',
    ],
    rows: [2],
    initialSun: 225,
    passiveSun: null,
    plants: ['spitter', 'hedge'],
    maxMs: 150000,
    seed: 11,
    waves: [{ startMs: 1000, label: 'Slugs', spawns: slugs(2, 0, 6, 4000) }],
    starter: [{ type: 'plant', plant: 'spitter', row: 2, col: 8 }],
  },
  {
    id: 'three-lanes',
    num: 2,
    chapter: 1,
    title: 'Three Lanes',
    mode: 'formation',
    question: 'Which row needs the most help?',
    intro: 'Now slugs come along three rows, but not the same number in each. Look at the wave plan before you plant.',
    tips: [
      'Count the slugs in each row on the wave plan.',
      'A Seed Spitter only shoots along its own row.',
    ],
    rows: [1, 2, 3],
    initialSun: 500,
    passiveSun: null,
    plants: ['spitter', 'hedge'],
    maxMs: 150000,
    seed: 12,
    waves: [
      {
        startMs: 1000,
        label: 'Slugs',
        spawns: [...slugs(1, 0, 2, 9000), ...slugs(2, 2000, 6, 3500), ...slugs(3, 6000, 3, 8000)],
      },
    ],
  },
  {
    id: 'shell-shock',
    num: 3,
    chapter: 1,
    title: 'Shell Shock',
    mode: 'formation',
    question: 'Where should a Puffball go so it is ready in time?',
    intro:
      'Snails have a hard shell and lots of health. A Puffball trap bursts with 1800 damage, but only after 15 seconds of getting ready.',
    tips: [
      'A snail crawls one tile every 4 seconds. Where will it be after 15 seconds?',
      'A Puffball that is not ready yet just gets eaten.',
      'A Puffball bursts only once. What will stop the slugs that come later?',
    ],
    rows: [1, 2, 3],
    initialSun: 450,
    passiveSun: null,
    plants: ['spitter', 'hedge', 'puffball'],
    limits: { puffball: 3 },
    maxMs: 150000,
    seed: 13,
    waves: [
      {
        startMs: 1000,
        label: 'Snails',
        spawns: [
          { offsetMs: 0, row: 2, type: 'snail' },
          { offsetMs: 4000, row: 1, type: 'snail' },
          { offsetMs: 9000, row: 3, type: 'snail' },
          ...slugs(2, 6000, 3, 5000),
          ...slugs(1, 14000, 2, 6000),
          ...slugs(3, 18000, 2, 5000),
        ],
      },
      {
        startMs: 50000,
        label: 'Stragglers',
        spawns: [...slugs(1, 0, 2, 5000), ...slugs(2, 2000, 2, 5000), ...slugs(3, 4000, 2, 5000)],
      },
    ],
  },
  {
    id: 'sunrise',
    num: 4,
    chapter: 2,
    title: 'Sunrise',
    mode: 'queue',
    question: 'Should you buy Sunblooms first, or Seed Spitters first?',
    intro:
      'Now plants cost sun as you go. You get 25 sun every 10 seconds, and each Sunbloom makes 25 more every 24 seconds. Your list is bought from the top, one at a time, as soon as there is enough sun.',
    tips: [
      'A Sunbloom pays for itself after 48 seconds. When do the slugs arrive?',
      'Swap two lines in your list and run it again. What changed?',
    ],
    rows: [1, 2, 3],
    initialSun: 150,
    passiveSun: { amount: 25, intervalMs: 10000 },
    plants: ['sunbloom', 'spitter', 'hedge'],
    maxMs: 220000,
    seed: 14,
    waves: [
      { startMs: 30000, label: 'Scouts', spawns: [{ offsetMs: 0, row: 2, type: 'slug' }, { offsetMs: 18000, row: 2, type: 'slug' }] },
      { startMs: 80000, label: 'Wave 2', spawns: [...slugs(1, 0, 2, 14000), ...slugs(3, 4000, 2, 14000), ...slugs(2, 8000, 1, 0)] },
      {
        startMs: 135000,
        label: 'Big wave',
        spawns: [...slugs(1, 0, 3, 4000), ...slugs(2, 1500, 3, 4000), ...slugs(3, 2500, 3, 4000), { offsetMs: 12000, row: 2, type: 'snail' }, { offsetMs: 10000, row: 1, type: 'snail' }],
      },
    ],
    starter: [
      { type: 'plant', plant: 'spitter', row: 2, col: 0 },
      { type: 'plant', plant: 'spitter', row: 1, col: 0 },
      { type: 'plant', plant: 'spitter', row: 3, col: 0 },
    ],
  },
  {
    id: 'rush-hour',
    num: 5,
    chapter: 2,
    title: 'Rush Hour',
    mode: 'queue',
    question: 'A slug is coming early. What should you buy first?',
    intro: 'All five rows are open. One early slug, then a long build-up. Your Sunblooms need protecting too.',
    tips: [
      'Watch the replay: when does the first slug reach your plants?',
      'The cheapest plant is not always the best first buy.',
    ],
    rows: [0, 1, 2, 3, 4],
    initialSun: 225,
    passiveSun: { amount: 25, intervalMs: 10000 },
    plants: ['sunbloom', 'spitter', 'hedge', 'puffball'],
    maxMs: 230000,
    seed: 15,
    waves: [
      { startMs: 4000, label: 'Early slug', spawns: [{ offsetMs: 0, row: 2, type: 'slug' }, { offsetMs: 12000, row: 2, type: 'slug' }] },
      {
        startMs: 75000,
        label: 'Wave 2',
        spawns: [...slugs(0, 0, 1, 0), ...slugs(4, 4000, 1, 0), { offsetMs: 8000, row: 2, type: 'snail' }, ...slugs(1, 16000, 1, 0), ...slugs(3, 20000, 1, 0)],
      },
      {
        startMs: 135000,
        label: 'Big wave',
        spawns: [
          ...slugs(1, 0, 2, 6000),
          ...slugs(3, 3000, 2, 6000),
          ...slugs(0, 5000, 1, 0),
          ...slugs(4, 7000, 1, 0),
          ...slugs(2, 10000, 2, 4000),
          { offsetMs: 12000, row: 0, type: 'snail' },
          { offsetMs: 14000, row: 4, type: 'snail' },
        ],
      },
    ],
  },
  {
    id: 'frozen-lane',
    num: 6,
    chapter: 2,
    title: 'The Frozen Lane',
    mode: 'queue',
    question: 'Is one Frost Spitter better than two Seed Spitters?',
    intro:
      'A Frost Spitter does the same damage as a Seed Spitter, but every hit makes the invader walk and bite at half speed for 10 seconds. It costs 175 sun.',
    tips: [
      'Slower invaders spend longer in front of your shooters.',
      'Try one Frost Spitter in the middle row, then two Seed Spitters instead. Compare plan A and plan B.',
    ],
    rows: [1, 2, 3],
    initialSun: 200,
    passiveSun: { amount: 25, intervalMs: 10000 },
    plants: ['sunbloom', 'spitter', 'hedge', 'frost'],
    maxMs: 250000,
    seed: 16,
    waves: [
      { startMs: 35000, label: 'Snail scout', spawns: [{ offsetMs: 0, row: 2, type: 'snail' }] },
      { startMs: 85000, label: 'Snail train', spawns: [...slugs(2, 0, 2, 8000, 'snail'), ...slugs(1, 6000, 1, 0), ...slugs(3, 10000, 1, 0)] },
      {
        startMs: 140000,
        label: 'Big wave',
        spawns: [...slugs(2, 0, 2, 6000, 'snail'), ...slugs(1, 4000, 1, 0, 'snail'), ...slugs(3, 8000, 1, 0, 'snail'), ...slugs(2, 10000, 1, 0), ...slugs(1, 12000, 1, 0), ...slugs(3, 14000, 1, 0)],
      },
    ],
  },
  {
    id: 'beetle-boss',
    num: 7,
    chapter: 2,
    title: 'Beetle Boss',
    mode: 'queue',
    question: 'How do you stop a Beetle?',
    intro:
      'Beetles have 1300 health: a Seed Spitter needs 65 hits. Boom Berries burst one second after planting and hit the 3 x 3 square around them. Puffballs are cheap, but slow to get ready.',
    tips: [
      'A Boom Berry bursts straight away, so the invaders must already be there.',
      'In a planting queue, a plant is bought as soon as you can afford it. What comes before it in your list decides when.',
    ],
    rows: [0, 1, 2, 3, 4],
    initialSun: 225,
    passiveSun: { amount: 25, intervalMs: 10000 },
    plants: ['sunbloom', 'spitter', 'hedge', 'puffball', 'boomberry', 'frost'],
    maxMs: 250000,
    seed: 17,
    waves: [
      { startMs: 30000, label: 'Scouts', spawns: [...slugs(2, 0, 1, 0), ...slugs(1, 10000, 1, 0), ...slugs(3, 16000, 1, 0)] },
      { startMs: 80000, label: 'Beetle', spawns: [{ offsetMs: 0, row: 2, type: 'beetle' }, ...slugs(0, 6000, 1, 0), ...slugs(4, 10000, 1, 0)] },
      {
        startMs: 145000,
        label: 'Beetle pack',
        spawns: [
          { offsetMs: 0, row: 1, type: 'beetle' },
          { offsetMs: 2000, row: 3, type: 'beetle' },
          { offsetMs: 4000, row: 2, type: 'snail' },
          ...slugs(0, 6000, 1, 0),
          ...slugs(4, 8000, 1, 0),
        ],
      },
    ],
  },
  {
    id: 'wait-for-it',
    num: 8,
    chapter: 3,
    title: 'Wait For It',
    mode: 'program',
    question: 'When is the best moment for a Boom Berry?',
    intro:
      'New blocks! WAIT pauses your program for some seconds. WAIT UNTIL pauses it until something is true, like "invaders in row 3 at least 4". The battle carries on while your program waits.',
    tips: [
      'Bunched-up invaders are the best Boom Berry target.',
      'Use WAIT UNTIL so the Boom Berry is bought at the right moment, not as soon as you can afford it.',
    ],
    rows: [1, 2, 3],
    initialSun: 150,
    passiveSun: { amount: 25, intervalMs: 10000 },
    plants: ['sunbloom', 'spitter', 'hedge', 'boomberry'],
    maxMs: 220000,
    seed: 18,
    waves: [
      { startMs: 30000, label: 'Scouts', spawns: [...slugs(2, 0, 2, 10000)] },
      {
        startMs: 85000,
        label: 'The swarm',
        spawns: [...slugs(1, 0, 3, 1500), ...slugs(2, 500, 4, 1500), ...slugs(3, 1000, 3, 1500), { offsetMs: 3000, row: 2, type: 'snail' }],
      },
      {
        startMs: 145000,
        label: 'Second swarm',
        spawns: [...slugs(1, 0, 2, 1500, 'snail'), ...slugs(2, 500, 4, 1500), ...slugs(3, 1000, 2, 1500, 'snail')],
      },
    ],
  },
  {
    id: 'mystery-lane',
    num: 9,
    chapter: 3,
    title: 'Mystery Lane',
    mode: 'program',
    question: 'How can one plan work when you do not know where the Beetle will come?',
    intro:
      'A Beetle comes along row 1 or row 5, and it changes from run to run. Your plan is tested twice, once each way, and must win both. IF looks once and picks a branch.',
    tips: [
      'WAIT UNTIL "Beetles in row 1 at least 1" OR "Beetles in row 5 at least 1", then IF... THEN... ELSE...',
      'Where must the Beetle be stopped so a trap has time to get ready?',
    ],
    rows: [0, 1, 2, 3, 4],
    initialSun: 150,
    passiveSun: { amount: 25, intervalMs: 10000 },
    plants: ['sunbloom', 'spitter', 'hedge', 'puffball', 'boomberry'],
    maxMs: 230000,
    seed: 19,
    trials: 2,
    waves: [
      { startMs: 30000, label: 'Scouts', spawns: [...slugs(2, 0, 2, 10000), ...slugs(1, 14000, 1, 0), ...slugs(3, 18000, 1, 0)] },
      {
        startMs: 85000,
        label: 'Mystery Beetle',
        spawns: [{ offsetMs: 0, row: { pick: [0, 4], group: 'a' }, type: 'beetle' }, ...slugs(2, 4000, 1, 0), ...slugs(1, 8000, 1, 0), ...slugs(3, 10000, 1, 0)],
      },
      {
        startMs: 145000,
        label: 'Big wave',
        spawns: [{ offsetMs: 0, row: { pick: [0, 4], group: 'a' }, type: 'beetle' }, ...slugs(2, 3000, 1, 0, 'snail'), ...slugs(1, 6000, 1, 0), ...slugs(3, 8000, 1, 0), { offsetMs: 10000, row: { pick: [0, 4], group: 'a' }, type: 'slug' }],
      },
    ],
  },
  {
    id: 'double-trouble',
    num: 10,
    chapter: 3,
    title: 'Double Trouble',
    mode: 'program',
    question: 'Can your program handle two surprises?',
    intro: 
      'Two mystery Beetles this time: one comes along row 1 or row 2, the other along row 4 or row 5. That makes four different battles, and your plan must win all four.',
    tips: [
      'Write one WAIT UNTIL and IF for each surprise.',
      'Something that is true in every battle can go before the surprises.',
    ],
    rows: [0, 1, 2, 3, 4],
    initialSun: 300,
    passiveSun: { amount: 25, intervalMs: 10000 },
    plants: ['sunbloom', 'spitter', 'hedge', 'puffball', 'boomberry', 'frost'],
    maxMs: 260000,
    seed: 20,
    trials: 4,
    waves: [
      { startMs: 30000, label: 'Scouts', spawns: [...slugs(2, 0, 2, 10000), ...slugs(0, 12000, 1, 0), ...slugs(4, 16000, 1, 0)] },
      {
        startMs: 80000,
        label: 'Surprise 1',
        spawns: [{ offsetMs: 0, row: { pick: [0, 1], group: 'top' }, type: 'beetle' }, ...slugs(2, 6000, 1, 0), ...slugs(3, 10000, 1, 0)],
      },
      {
        startMs: 135000,
        label: 'Surprise 2',
        spawns: [{ offsetMs: 0, row: { pick: [3, 4], group: 'bottom' }, type: 'beetle' }, ...slugs(1, 4000, 1, 0), ...slugs(2, 8000, 1, 0, 'snail')],
      },
      {
        startMs: 185000,
        label: 'Big wave',
        spawns: [...slugs(2, 0, 2, 5000), ...slugs(0, 3000, 1, 0), ...slugs(4, 5000, 1, 0), ...slugs(1, 8000, 1, 0, 'snail'), ...slugs(3, 10000, 1, 0, 'snail')],
      },
    ],
  },
  {
    id: 'the-general',
    num: 11,
    chapter: 3,
    title: 'The General',
    mode: 'program',
    question: 'Can you write one plan that wins every battle?',
    intro: 
      'Everything you have learned, in one experiment: two surprises, every invader and every plant. Your program is tested in all four battles.',
    tips: ['Start with what every battle has in common.', 'Look at the first battle your plan loses, and rewind to the first plant you lost.'],
    rows: [0, 1, 2, 3, 4],
    initialSun: 400,
    passiveSun: { amount: 25, intervalMs: 10000 },
    plants: ['sunbloom', 'spitter', 'hedge', 'puffball', 'boomberry', 'frost'],
    maxMs: 270000,
    seed: 21,
    trials: 4,
    waves: [
      { startMs: 25000, label: 'Scouts', spawns: [...slugs(2, 0, 2, 10000), ...slugs(1, 12000, 1, 0), ...slugs(3, 16000, 1, 0)] },
      {
        startMs: 75000,
        label: 'Surprise 1',
        spawns: [{ offsetMs: 0, row: { pick: [0, 4], group: 'a' }, type: 'beetle' }, ...slugs(2, 4000, 1, 0, 'snail'), ...slugs(1, 10000, 1, 0)],
      },
      {
        startMs: 130000,
        label: 'Surprise 2',
        spawns: [
          ...[0, 2000, 4000].map((o) => ({ offsetMs: o, row: { pick: [1, 3], group: 'b' }, type: 'slug' })),
          { offsetMs: 8000, row: { pick: [1, 3], group: 'b' }, type: 'snail' },
          ...slugs(0, 6000, 1, 0),
          ...slugs(4, 9000, 1, 0),
        ],
      },
      {
        startMs: 190000,
        label: 'Final wave',
        spawns: [
          { offsetMs: 0, row: 2, type: 'beetle' },
          ...slugs(1, 4000, 1, 0, 'snail'),
          ...slugs(3, 8000, 1, 0, 'snail'),
          ...slugs(2, 12000, 1, 0),
          ...slugs(0, 14000, 1, 0),
          ...slugs(4, 16000, 1, 0),
        ],
      },
    ],
  },
];

export function levelById(id) {
  return LEVELS.find((l) => l.id === id) || null;
}
