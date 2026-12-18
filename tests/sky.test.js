'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../js/engine');
const S = E.Sky;
const AI = require('../js/ai');
const R = require('../js/record');
const Online = require('../js/online');

function config(n = 2, seed = 12345, skyVersion = 9) {
  return E.buildConfig('siege', Array.from({ length: n }, (_, seat) => ({ seat })), { seed, skyVersion });
}
function game(n, seed) { return E.createGame(config(n, seed)); }
function cells(s, m) { return E.placementIndices(s, m.piece, m.orient, m.x, m.y); }
function play(s, m) { assert.equal(E.applyAction(s, { type: 'place', ...m }), null); }
function first(s, piece) { return E.legalMoves(s, s.current).find(m => m.piece === piece); }
function mono(x, y, k) { return { type: 'place', piece: 0, orient: 0, x, y, item: k ? { k } : undefined }; }
function sandbox() {
  const s = game();
  s.board.fill(E.EMPTY);
  s.sky.land.fill(0);
  s.sky.home.fill(-1);
  s.sky.beds.fill(-1);
  s.sky.crystals = [];
  s.players.forEach((pl, p) => {
    pl.homeCells = [p ? 400 : 410];
    s.sky.land[pl.homeCells[0]] = E.LAND.LAND;
    s.sky.home[pl.homeCells[0]] = p;
    pl.bedCells = p ? [418, 419] : [65, 64];
    pl.bedCells.forEach(i => { s.board[i] = E.BLOCKED; s.sky.beds[i] = p; });
  });
  return s;
}

test('空岛 v9 · 两人旋转 180°，四人旋转 90°，床、护墙、晶矿和陆地都等价', () => {
  for (const n of [2, 4]) {
    const maps = new Set();
    for (let seed = 1; seed <= 128; seed++) {
      const s = game(n, seed), w = s.size;
      const rotate = i => n === 2 ? w*w-1-i : i%w*w + w-1-Math.floor(i/w);
      assert.equal(s.sky.version, 9);
      assert.equal(w, n === 2 ? 40 : 48);
      assert.equal(new Set(s.sky.crystals).size, n*6);
      for (const i of s.sky.crystals) {
        assert.equal(s.sky.home[i], -1);
        assert.equal(s.sky.land[i], E.LAND.DIA);
      }
      s.board.forEach((v, i) => {
        const j = rotate(i);
        assert.equal(s.sky.land[i], s.sky.land[j]);
        assert.equal(s.board[j], v < 0 ? v : (v+1)%n);
        for (const arr of [s.sky.beds, s.sky.home]) assert.equal(arr[j], arr[i] < 0 ? -1 : (arr[i]+1)%n);
      });
      maps.add(s.sky.land.join(''));
    }
    assert.ok(maps.size > 20);
  }
});

test('空岛 v9 · 每种旋转和镜像的末端都沿唯一邻边反向，射线绝不绕行到下一行', () => {
  for (const piece of E.PIECES) for (const o of piece.orients) {
    const ends = S.tips(o, 22);
    if (piece.id === 'O4') assert.equal(ends.length, 0);
    if (piece.id === 'I1' || piece.id === 'X5') assert.equal(ends.length, 4);
    for (const [x, y] of o.cells) {
      const at = x + y * 22;
      const near = o.cells.filter(([a,b]) => Math.abs(x-a)+Math.abs(y-b) === 1);
      const dirs = ends.filter(([i]) => i === at).map(([, d]) => d);
      if (near.length === 1) assert.deepEqual(dirs, [at - (near[0][0] + near[0][1] * 22)]);
      if (near.length > 1) assert.equal(dirs.length, 0);
    }
  }
  assert.equal(S.step(21, 1, 22), -1);
  assert.equal(S.step(22, -1, 22), -1);
  assert.equal(S.step(3, -22, 22), -1);
  assert.equal(S.step(483, 22, 22), -1);
});

test('空岛 v9 · 短块射程、增幅、床伤害、友军遮挡与最后一床胜利', () => {
  const s = sandbox(), plain = mono(10,10), boost = mono(10,10,S.SURGE);
  assert.equal(S.preview(s, 0, plain, [410]).range, 7);
  assert.deepEqual(S.preview(s, 0, plain, [410]).beds, []);
  assert.equal(E.applyAction(s, boost), 'itemPoor');
  assert.equal(s.actions.length, 0);
  s.players[0].energy = 2;
  s.board[415] = 0;
  assert.deepEqual(S.preview(s, 0, boost, [410]).beds, []);
  s.board[415] = E.EMPTY;
  const clone = E.cloneState(s);
  play(s, boost);
  assert.equal(s.players[1].bedHp, 1);
  assert.equal(s.players[0].energy, 0);
  assert.equal(s.players[0].hits, 1);
  assert.equal(E.skyScore(s, 0), 11);
  assert.equal(s.over, false);
  clone.players[1].bedHp = 1;
  play(clone, boost);
  assert.equal(clone.over, true);
  assert.equal(clone.players[0].kills, 1);
  assert.equal(E.standings(clone)[0].index, 0);
  assert.equal(clone.board[418], E.EMPTY);
  assert.equal(s.board[418], E.BLOCKED);
});

test('空岛 v9 · 同色斜桥、冗余支撑、异色不承重、断桥无视护盾、预览与结算一致', () => {
  const s = sandbox();
  // 374 ↙ 413 ↘ 454 ↘ 495，496 是邻接的异色陆地。
  s.sky.land[374] = s.sky.land[496] = 1;
  s.board[374] = s.board[413] = s.board[454] = s.board[495] = 1;
  s.board[496] = 0;
  s.sky.shield[495] = 1;
  s.sky.land[495] = 1;
  assert.deepEqual(S.unsupported(s, [413]), []);
  s.sky.land[495] = 0;
  const m = mono(10,10);
  const pv = S.preview(s, 0, m, [410]);
  assert.deepEqual(pv.drops.map(h => h.cell), [454,495]);
  assert.equal(s.board[495], 1);
  play(s, m);
  assert.deepEqual(s.lastMove.sky[0], { ...pv, at: 1, phase: 'place' });
  for (const i of [413,454,495]) {
    assert.equal(s.board[i], E.EMPTY);
    assert.equal(s.sky.shield[i], 0);
  }
  assert.equal(s.board[374], 1);
  assert.equal(s.board[496], 0);
});

test('空岛 v9 · 防守代替射线，护盾耗一层，方块免付费，不得重复消费或跨版选道具', () => {
  const s = sandbox();
  s.players[0].energy = 2;
  s.board[413] = 1;
  s.sky.land[413] = 1;
  const clone = E.cloneState(s);
  clone.sky.shield[413] = 1;
  play(clone, mono(10,10));
  assert.equal(clone.board[413], 1);
  assert.equal(clone.sky.shield[413], 0);
  play(s, mono(10,10,S.GUARD));
  assert.equal(s.lastMove.sky[0].rays.length, 0);
  assert.equal(s.sky.shield[410], 1);
  assert.equal(s.players[0].energy, 0);
  const normal = game(), square = first(normal, 8);
  normal.players[0].energy = 4;
  for (const item of [{ k: S.GUARD }, { k: S.SURGE }, { k: E.ITEM.TNT, at: 0, dir: 0 }]) {
    assert.equal(E.applyAction(normal, { ...square, type: 'place', item }), 'item');
  }
  play(normal, square);
  assert.equal(normal.players[0].energy, 4);
  for (const i of cells(normal, square)) assert.equal(normal.sky.shield[i], 1);
  const old = E.createGame(config(2, 1, 8));
  assert.equal(E.applyAction(old, { type: 'place', ...first(old, 0), item: { k: S.GUARD } }), 'item');
});

test('空岛 v9 · 双角按不同旧格计，先付后收，矿收入不叠加且有上限', () => {
  const s = sandbox();
  for (const i of [369,371,449]) { s.board[i] = 0; s.sky.land[i] = 1; }
  s.players[0].energy = 1;
  assert.equal(E.applyAction(s, mono(10,10,S.GUARD)), 'itemPoor');
  s.sky.crystals = [401,402];
  s.board[401] = s.board[402] = 1;
  s.sky.land[401] = s.sky.land[402] = E.LAND.DIA;
  s.players[1].energy = 0;
  play(s, mono(10,10));
  assert.equal(s.players[0].energy, 2);
  assert.equal(s.players[1].energy, 1);
  assert.equal(E.skyScore(s, 1), 12);
  s.players[1].energy = S.CAP;
  S.turn(s, 1);
  assert.equal(s.players[1].energy, S.CAP);
});

test('空岛 v9 · 四人停手移除床，跳过无棋者，守住最后一床直接结束', () => {
  const s = game(4);
  s.players[1].remaining.fill(false);
  for (const p of [0,2,3]) {
    assert.equal(s.current, p);
    assert.equal(E.applyAction(s, { type: 'resign' }), null);
    assert.ok(!s.players[p].bed && s.players[p].out);
  }
  assert.ok(s.over);
  assert.equal(E.standings(s)[0].index, 1);
  assert.ok(s.events.some(e => e.type === 'pass' && e.player === 1));
});

test('空岛 v9 · 各档 AI、棋谱和导出重放，落子前后预览无分歧', () => {
  for (const n of [2,4]) {
    const cfg = config(n), s = E.createGame(cfg);
    let used = s.players.map(() => new Set());
    while (!s.over) {
      const p = s.current, pl = s.players[p], level = ['normal','hard','expert','easy'][s.actions.length % 4];
      const before = s.board.slice(), energy = pl.energy;
      const m = AI.chooseMove(s, level, { rng: () => 0.37 });
      assert.deepEqual(s.board, before);
      assert.equal(pl.energy, energy);
      const pv = S.preview(s, p, m, cells(s,m));
      assert.equal(used[p].has(m.piece), false);
      used[p].add(m.piece);
      play(s,m);
      assert.deepEqual(s.lastMove.sky[0], { ...pv, at: s.actions.length, phase: 'place' });
      for (const e of s.lastMove.sky) if (e.type === 'supply') used[e.player].clear();
      assert.ok(s.actions.length <= n * s.sky.rounds);
      assert.ok(s.players.every(q => q.energy >= 0 && q.energy <= S.CAP));
      s.sky.shield.forEach((v,i) => { if (v) assert.ok(s.board[i] >= 0); });
    }
    const file = JSON.parse(R.stringify(R.fromGame(cfg, s.actions)));
    assert.equal(file.seed, cfg.seed);
    assert.equal(file.skyVersion, 9);
    assert.ok(file.moves[0].pulse);
    assert.equal(file.result[0].score, E.standings(s)[0].score);
    const r = R.stateAt(R.parse(file));
    assert.deepEqual(r.board, s.board);
    assert.deepEqual(r.sky, s.sky);
    assert.deepEqual(r.events, s.events);
    assert.equal(R.parse({ ...file, skyVersion: 10 }), null);
  }
});

test('空岛 v8 · 未标版本的旧棋谱仍在原地图回放', () => {
  const cfg = config(2, 7, 8), s = E.createGame(cfg);
  play(s, first(s, 1));
  const rec = R.fromGame(cfg, s.actions);
  delete rec.skyVersion;
  delete rec.seed;
  const legacy = R.stateAt(R.parse(rec));
  assert.equal(legacy.size, 40);
  assert.deepEqual(legacy.board, s.board);
});

test('空岛 v9 · 双人联机校验费用，序列化后保留种子、护盾和版本', () => {
  const host = 'player-aaaaaaaa', guest = 'player-bbbbbbbb';
  let room = Online.createRoom({ code: 'ABCDE', host, name: 'A', mode: 'siege' });
  function op(a, actor = host) {
    const result = Online.applyOp(room, a, actor);
    assert.ok(result.room, result.error);
    room = Online.normalizeRoom(JSON.parse(JSON.stringify(result.room)));
  }
  op({ type: 'claim', name: 'B', seat: 1 }, guest);
  for (const seat of [2,3]) op({ type: 'seat', seat, kind: 'off' });
  op({ type: 'start' });
  const initial = Online.gameState(room);
  assert.equal(initial.sky.version, 9);
  const action = { type: 'place', ...first(initial, 0) };
  const item = { k: S.GUARD };
  assert.equal(Online.applyOp(room, { type: 'act', at: 0, action: { ...action, item } }, host).code, 'illegal');
  op({ type: 'act', at: 0, action });
  op({ type: 'act', at: 1, action: { type: 'place', ...first(Online.gameState(room), 8) } }, guest);
  const s = Online.gameState(room);
  assert.equal(s.seed, initial.seed);
  assert.deepEqual(s.sky.land, initial.sky.land);
  assert.equal(s.sky.shield.reduce((x,y) => x+y), 4 + s.lastMove.sky[0].links.length);
  assert.equal(s.actions.length, 2);
});

test('空岛 v9 · 后手补偿按行棋顺序，无种子的配置仍可确定性重放', () => {
  for (const n of [2,4]) {
    const cfg = E.buildConfig('siege', Array.from({ length: n }, (_, seat) => ({ seat })));
    const s = E.createGame(cfg);
    assert.deepEqual(s.players.map(pl => pl.energy), Array(n).fill(1));
    assert.deepEqual(s.sky.land, game(n,1).sky.land);
    assert.deepEqual(E.skyIncome(s,0), { energy: 0 });
  }
});

test('空岛 v9 · 大师在可直接拆床时选择胜着，增幅走法与普通落子使用同一合法性检查', () => {
  const s = sandbox();
  s.players[0].energy = 2;
  s.players[0].remaining.fill(false);
  s.players[0].remaining[0] = true;
  s.players[1].bedHp = 1;
  const m = new AI.ExpertSearch(s, { rng: () => 0.1 }).run()[0].move;
  assert.deepEqual(m.item, { k: S.SURGE });
  play(s,m);
  assert.ok(s.over);
  assert.equal(E.standings(s)[0].index, 0);
});

test('空岛 v9 · 跨海插旗，友方挡路、贴边和基地不能插旗，旗可当角点也可被夺走', () => {
  const s = sandbox();
  const m = mono(10,10);
  s.sky.land[411] = s.sky.land[414] = s.sky.land[416] = s.sky.land[530] = 1;
  s.sky.home[530] = 1;
  const pv = S.preview(s, 0, m, [410]);
  assert.deepEqual(pv.flags, [414]);
  const clone = E.cloneState(s);
  clone.board[412] = 0;
  assert.deepEqual(S.preview(clone, 0, m, [410]).flags, []);
  clone.board[412] = E.EMPTY;
  clone.board[454] = 0;
  assert.deepEqual(S.preview(clone, 0, m, [410]).flags, [416]);
  play(s, m);
  assert.equal(s.board[414], 0);
  assert.equal(s.sky.flags[414], 1);
  assert.equal(clone.sky.flags[414], 0);
  assert.equal(E.checkPlacement(s,0,1,0,455%40,Math.floor(455/40)), null);
  s.sky.home[416] = 1;
  play(s, mono(16,10));
  assert.equal(s.board[414], E.EMPTY);
  assert.equal(s.sky.flags[414], 0);
});

test('空岛 v9 · 固守给角接的旧格补盾，但同一格不叠盾', () => {
  const s = sandbox();
  for (const i of [369,371]) { s.board[i] = 0; s.sky.land[i] = 1; }
  s.sky.shield[369] = 1;
  s.players[0].energy = 2;
  play(s,mono(10,10,S.GUARD));
  assert.equal(s.players[0].energy, 1);
  assert.equal(s.sky.shield[369],1);
  assert.equal(s.sky.shield[371],1);
  assert.equal(s.sky.shield[410],1);
});

test('空岛 v9 · 仅在后半第一手有床才补齐，未用棋子不叠加', () => {
  for (const n of [2,4]) {
    const s = game(n), p = s.players[0];
    p.remaining[0] = false;
    p.remainingSquares--;
    s.sky.round = n === 2 ? 15 : 14;
    assert.deepEqual(S.turn(s,0), []);
    assert.equal(p.remaining[0], false);
    s.sky.round++;
    const no = E.cloneState(s);
    no.players[0].bed = false;
    assert.deepEqual(S.turn(no,0), []);
    assert.equal(no.players[0].remaining[0], false);
    assert.deepEqual(S.turn(s,0), [{ type: 'supply', player: 0 }]);
    assert.equal(p.remainingSquares,s.set.total);
    assert.ok(p.remaining.every(Boolean));
    assert.equal(p.remaining.length,21);
  }
});

test('空岛 v9 · 同时切掉两条支撑才坠落，结果与命中顺序无关', () => {
  const s = sandbox();
  for (const i of [612,614,653,693,733]) s.board[i] = 1;
  s.sky.land[612] = s.sky.land[614] = 1;
  assert.deepEqual(S.unsupported(s, [612]), []);
  assert.deepEqual(S.unsupported(s, [614]), []);
  for (const targets of [[612,614],[614,612]]) {
    assert.deepEqual(S.unsupported(s, targets).map(q => q.cell), [653,693,733]);
  }
});

test('空岛 v9 · 仅双人后手的首手有额外能量，不能提前消费', () => {
  for (const n of [2,4]) {
    const s = game(n);
    play(s,first(s,0));
    const m = first(s,0);
    assert.equal(E.applyAction(s,{type:'place',...m,item:{k:S.SURGE}}),'itemPoor');
    const pv = S.preview(s,1,m,cells(s,m));
    play(s,m);
    assert.equal(s.players[1].energy, 1 + (n === 2 ? 1 : 0) + Number(pv.links.length >= 2));
    assert.equal(s.players[1].energy,pv.energy);
  }
});

test('空岛 v9 · 双人两床各剩一点，后手能在同轮反击，双床都碎按分数结算', () => {
  const s = sandbox();
  s.players[0].energy = 2;
  s.players[0].bedHp = s.players[1].bedHp = 1;
  // 反击的落点 69 和旧格 110 角接，对准 65。
  s.board[110] = 1;
  s.sky.land[110] = 1;
  play(s,mono(10,10,S.SURGE));
  assert.equal(s.current,1);
  assert.equal(s.players[1].bed,false);
  assert.equal(s.over,false);
  const missed = E.cloneState(s);
  play(missed,mono(29,3));
  assert.equal(missed.over,true);
  assert.equal(E.standings(missed)[0].index,0);
  play(s,mono(29,1));
  assert.equal(s.over,true);
  assert.equal(s.sky.round,1);
  assert.equal(s.players[0].bed,false);
  assert.equal(E.standings(s)[0].index,1);
});

// 与引擎从切口出发的局部搜索相互校验，独立从所有陆地格向外泛洪。
test('空岛 v9 · 每手后全图支撑连通，岛旗不贴己边，预览等于实落', () => {
  let a = 918215;
  const rng = () => (a = (Math.imul(1664525,a) + 1013904223) >>> 0) / 4294967296;
  for (const n of [2,4]) for (let seed = 1; seed <= 8; seed++) {
    const s = game(n,seed);
    while (!s.over) {
      const m = AI.chooseMove(s,'normal',{ rng });
      const pv = S.preview(s,s.current,m,cells(s,m));
      play(s,m);
      assert.deepEqual(s.lastMove.sky[0], { ...pv, phase: 'place', at: s.actions.length });
      const seen = new Set();
      s.board.forEach((v,i) => { if (v >= 0 && s.sky.land[i]) seen.add(i); });
      for (const i of seen) {
        for (const j of [...s.topo.edges[i], ...s.topo.corners[i]]) {
          if (s.board[j] === s.board[i]) seen.add(j);
        }
      }
      s.board.forEach((v,i) => {
        if (v >= 0) assert.ok(seen.has(i));
        if (s.sky.flags[i]) {
          assert.ok(v >= 0 && s.sky.land[i]);
          assert.ok(!s.topo.edges[i].some(j => s.board[j] === v));
        }
      });
    }
  }
});

test('空岛双入口 · v8 和 v9 独立开局、联机和棋谱往返', () => {
  for (const mode of ['siege8','siege']) {
    const host = 'player-aaaaaaaa';
    const lobby = Online.createRoom({ code: 'ABCDE', host, name: 'A', mode });
    const guest = 'player-bbbbbbbb';
    const joined = Online.applyOp(lobby, { type: 'claim', seat: 1, name: 'B' }, guest);
    assert.ok(joined.room, joined.error);
    const started = Online.applyOp(joined.room, { type: 'start' }, host);
    assert.ok(started.room, started.error);
    const { room } = started;
    const state = Online.gameState(Online.normalizeRoom(JSON.parse(JSON.stringify(room))));
    const version = mode === 'siege8' ? 8 : 9;
    assert.equal(state.mode,mode);
    assert.equal(room.game.config.skyVersion,version);
    play(state,first(state,0));
    const rec = R.parse(JSON.parse(R.stringify(R.fromGame(room.game.config,state.actions))));
    assert.equal(rec.skyVersion,version);
    assert.deepEqual(R.stateAt(rec).sky,state.sky);
    assert.equal(!!state.sky.fuse,version === 8);
  }
});
