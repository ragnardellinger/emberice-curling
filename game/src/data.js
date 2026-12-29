// data.js — EMBERICE content tables: three rinks with genuinely different
// ice, a tournament ladder of named AI skips, shot-call vocabulary, and the
// two teams. Everything here is data the physics/art layers consume.
'use strict';

const EmberData = (() => {
  // Team EMBER (you, warm) vs team FROST (the rival, cold). The whole
  // frame is built on this warm/cold split: one glowing warm team in a
  // blue world.
  const TEAMS = {
    ember: {
      key: 'ember', name: 'EMBER', handle: [255, 122, 26],
      handleDark: [176, 62, 8], coat: [214, 84, 20], coatDark: [128, 42, 10],
      scarf: [255, 196, 64], skin: [232, 178, 138],
    },
    frost: {
      key: 'frost', name: 'FROST', handle: [64, 196, 255],
      handleDark: [16, 96, 160], coat: [38, 110, 168], coatDark: [18, 58, 96],
      scarf: [190, 235, 255], skin: [238, 196, 164],
    },
  };

  // Three rinks. Ice numbers feed CurlPhysics directly: Aurora Shelf is
  // fast, glassy and curls hard; Obsidian Deep is slow, rough and the
  // melt trail refreezes almost as fast as you lay it.
  const RINKS = [
    {
      key: 'ember-lake', name: 'EMBER LAKE', sub: 'the frozen lake over the magma heart',
      ice: { friction: 3.1, curl: 1.35, pebble: 0.05, meltLife: 2.6 },
      sky: [[5, 10, 34], [14, 30, 68], [38, 66, 112]],
      aurora: [64, 255, 178], aurora2: [120, 90, 255],
      mountainFar: [40, 64, 104], mountainNear: [17, 32, 60],
      iceLight: [150, 196, 232], iceMid: [92, 144, 196], iceDark: [44, 84, 138],
      lane: [136, 188, 230], ringA: [198, 52, 36], ringB: [240, 244, 248],
      ringC: [30, 96, 178], ember: [255, 122, 26], fog: [150, 190, 226],
      trees: [16, 52, 58],
    },
    {
      key: 'aurora-shelf', name: 'AURORA SHELF', sub: 'glassy shelf ice under a violent sky',
      ice: { friction: 2.55, curl: 1.9, pebble: 0.02, meltLife: 3.4 },
      sky: [[6, 10, 38], [16, 30, 76], [40, 110, 120]],
      aurora: [80, 255, 200], aurora2: [255, 90, 200],
      mountainFar: [44, 84, 110], mountainNear: [20, 52, 72],
      iceLight: [160, 226, 222], iceMid: [96, 176, 184], iceDark: [40, 104, 126],
      lane: [168, 224, 222], ringA: [220, 60, 90], ringB: [244, 250, 248],
      ringC: [24, 130, 140], ember: [255, 150, 40], fog: [160, 220, 216],
      trees: [12, 60, 62],
    },
    {
      key: 'obsidian-deep', name: 'OBSIDIAN DEEP', sub: 'black ice, slow and treacherous',
      ice: { friction: 3.7, curl: 0.95, pebble: 0.11, meltLife: 1.5 },
      sky: [[10, 8, 26], [30, 22, 54], [74, 52, 84]],
      aurora: [255, 140, 60], aurora2: [160, 60, 255],
      mountainFar: [58, 48, 84], mountainNear: [30, 24, 48],
      iceLight: [168, 182, 214], iceMid: [104, 118, 160], iceDark: [52, 60, 96],
      lane: [132, 146, 190], ringA: [210, 70, 30], ringB: [232, 234, 244],
      ringC: [70, 60, 150], ember: [255, 104, 20], fog: [130, 126, 168],
      trees: [20, 30, 44],
    },
  ];

  // Tournament ladder: five skips, rising skill = tighter aim error, better
  // shot selection, harder sweeping. Beat one to unlock the next rink leg.
  const SKIPS = [
    { name: 'PIPPA VALE', title: 'the friendly club skip', skill: 0.30, aggression: 0.25, rink: 0, line: 'Mind the pebble, love. It minds you back.' },
    { name: 'OLD MANOR', title: 'forty winters on this lake', skill: 0.45, aggression: 0.35, rink: 0, line: 'I was sweeping before your broom was a tree.' },
    { name: 'SABLE ORR', title: 'the Aurora Shelf assassin', skill: 0.62, aggression: 0.55, rink: 1, line: 'Glass ice. Glass nerves. Pick one.' },
    { name: 'CAPTAIN RIME', title: 'harbour-master of the Deep', skill: 0.78, aggression: 0.7, rink: 2, line: 'The black ice keeps what it catches.' },
    { name: 'THE EMBERKEEPER', title: 'keeper of the magma heart', skill: 0.93, aggression: 0.85, rink: 0, line: 'You sweep my fire. Let us see who it obeys.' },
  ];

  // The four calls. Each changes release speed (physics) and the tactical
  // hint the skip card shows; the AI picks among the same four.
  const SHOTS = {
    draw:    { key: 'draw',    name: 'DRAW',    hint: 'die on the button',        power: 0.52 },
    guard:   { key: 'guard',   name: 'GUARD',   hint: 'park in front, block the lane', power: 0.44 },
    takeout: { key: 'takeout', name: 'TAKEOUT', hint: 'blast their shot stone out', power: 0.72 },
    freeze:  { key: 'freeze',  name: 'FREEZE',  hint: 'kiss their stone, steal the point', power: 0.54 },
  };
  const SHOT_ORDER = ['draw', 'guard', 'takeout', 'freeze'];

  // Floating call-outs for big moments (drawn as juicy floating text).
  const CALLOUTS = {
    takeout: ['TAKEOUT!', 'BLASTED OUT!', 'HOUSE CLEANED!'],
    freeze: ['FROZEN!', 'KISSED IT!', 'STOLEN POINT!'],
    button: ['ON THE BUTTON!', 'PERFECT DRAW!', 'BURIED!'],
    guard: ['GUARD UP!', 'LANE BLOCKED!'],
    hogged: ['HOGGED!', 'TOO LIGHT…'],
    through: ['THROUGH THE HOUSE!', 'TOO HEAVY…'],
    hammer: ['HAMMER TIME', 'LAST STONE ADVANTAGE'],
    steal: ['STEAL!', 'POINTS WITHOUT HAMMER!'],
  };

  return { TEAMS, RINKS, SKIPS, SHOTS, SHOT_ORDER, CALLOUTS };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = EmberData;
