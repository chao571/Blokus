'use strict';
const E = require('../js/engine');
const AI = require('../js/ai');
const [n = 2, games = 32, start = 1, first = 'normal', other = first] = process.argv.slice(2).map((v, i) => i < 3 ? Number(v) : v);
// 每个地图种子打 n 局，挑战者轮坐所有座位。AI 的随机流与地图独立。
if (![2,4].includes(n) || !Number.isInteger(games) || games < 1 || !Number.isInteger(start) || start < 1 ||
    ![first,other].every(level => Object.hasOwn(AI.LEVELS, level))) {
  throw Error('node scripts/sky-arena.js <2|4> <games> <start seed> [first level] [other level]');
}
const wins = Array(n).fill(0), pieces = {}, totals = {}, rounds = [], openings = {};
let challenge = 0;
function add(k, v = 1) { totals[k] = (totals[k] || 0) + v; }
for (let i = 0; i < games; i++) {
  const seed = start + Math.floor(i / n);
  const cfg = E.buildConfig('siege', Array.from({ length: n }, (_, seat) => ({ seat })), { seed });
  const s = E.createGame(cfg);
  let a = (i + start * 997) >>> 0, firstBed = 0, hit = 0;
  const rng = () => (a = (Math.imul(1664525, a) + 1013904223) >>> 0) / 4294967296;
  while (!s.over) {
    const p = s.current, pl = s.players[p], level = p === i % n ? first : other;
    if (n === 2 && !pl.bed) add('replies');
    const m = AI.chooseMove(s, level, { rng });
    const round = s.sky.round;
    if (!m || E.applyAction(s, { type: 'place', ...m })) throw Error(JSON.stringify({ seed, m }));
    const id = s.set.pieces[m.piece].id;
    pieces[id] = (pieces[id] || 0) + 1;
    if (pl.placed === 1) openings[id] = (openings[id] || 0) + 1;
    add('moves');
    if (E.Sky.mines(s,p)) add('mining');
    if (E.Sky.mines(s,p) >= 2) add('multiMine');
    if (s.lastMove.sky.some(e => e.type === 'supply')) add('supply');
    if (m.item) add(m.item.k === E.Sky.GUARD ? 'guard' : 'surge');
    const pv = s.lastMove.sky[0];
    if (pv.links.length >= 2) add('links');
    add('flags', pv.flags.length);
    add('strikes', pv.hits.length);
    add('falls', pv.drops.length);
    if (pv.beds.length) { add('hits', pv.beds.length); hit++; }
    if (!firstBed && s.lastMove.sky.some(e => e.type === 'bed')) firstBed = round;
  }
  if (s.sky.round <= s.sky.rounds / 2) add('early');
  if (s.sky.round === s.sky.rounds) add('atLimit');
  if (!s.players.some(pl => pl.bed)) add('bothLost');
  if (firstBed) { add('broken'); rounds.push(firstBed); }
  if (!hit) add('peace');
  if (s.players.filter(pl => pl.bed).length === 1) add('lastBed');
  add('rounds', s.sky.round);
  const top = E.standings(s).filter(r => r.rank === 1);
  if (top.length > 1) add('tie');
  for (const r of top) {
    wins[r.index] += 1 / top.length;
    if (r.index === i % n) challenge += 1 / top.length;
  }
}
console.log(JSON.stringify({ n, games, start, first, other, wins, challenge, totals, pieces, openings, median: rounds.sort((a,b) => a-b)[rounds.length >> 1] }));
