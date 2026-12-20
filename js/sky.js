/* 空岛床战 v9。棋子形状同时决定桥、射线和补给。浏览器、服务器和自对弈共用。 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SkyBeds = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const SURGE = 6, GUARD = 7, COST = 2, CAP = 4, RANGE = 8, EXTRA = 4;
  const EMPTY = -1, BED = -2;

  // 每个扇区只抽一次坐标，再整体旋转。双人横跨内海，四人可沿两条海岸或斜入中路。
  function setup(s, landTypes, random) {
    const n = s.players.length, w = s.size, N = w * w, mid = w / 2;
    const sky = s.sky = {
      version: 9, round: 1, rounds: n === 2 ? 30 : 28,
      land: new Uint8Array(N), home: new Int8Array(N).fill(-1),
      beds: new Int8Array(N).fill(-1), crystals: [], shield: new Uint8Array(N), flags: new Uint8Array(N)
    };
    const roll = k => Math.floor(random() * k);
    const vary = x => x + roll(3) - 1;
    const mirror = n === 4 && roll(2), vertical = roll(2);
    const baseY = n === 2 ? mid - 1 - roll(5) : 4;
    // x, y, radius, crystal. 先铺陆地再标晶矿，防止重叠小岛覆盖资源或基地。
    const sites = n === 2 ? [
      [vary(10), baseY - 4, 1, true], [vary(10), baseY + 5, 1, true],
      [vary(15), vary(18), 2], [vary(14), vary(9), 2, true],
      [vary(5), vary(6), 2], [vary(5), vary(28), 2, true],
      [vary(12), vary(30), 1], [vary(17), vary(34), 2, true],
      [vary(16), vary(25), 1], [vary(18), vary(13), 1],
      [vary(8), vary(35), 1], [18, 20, 2, true]
    ] : [
      [vary(11), vary(4), 1], [vary(4), vary(12), 1, true],
      [vary(11), vary(11), 2, true], [vary(17), vary(5), 2],
      [vary(6), vary(18), 1], [vary(21), vary(10), 2, true],
      [vary(11), vary(19), 2, true], [vary(17), vary(16), 2],
      [vary(16), vary(22), 1], [22, 22, 2, true], [23, vary(4), 2, true]
    ];
    s.players.forEach((pl, p) => {
      function at(x, y) {
        if (mirror) [x, y] = [y, x];
        for (let k = 0; k < p * 4 / n; k++) [x, y] = [w - 1 - y, x];
        return y * w + x;
      }
      pl.homeCells = [];
      for (let dx = -3; dx <= 3; dx++) for (let dy = -3; dy <= 3; dy++) {
        if (Math.abs(dx) + Math.abs(dy) > 4) continue;
        const i = at(4 + dx, baseY + dy);
        pl.homeCells.push(i);
        sky.home[i] = p;
        sky.land[i] = landTypes.LAND;
      }
      pl.bedCells = [at(4, baseY), vertical ? at(4, baseY - 1) : at(3, baseY)];
      pl.bedCells.forEach(i => { sky.beds[i] = p; s.board[i] = BED; });
      for (const a of pl.bedCells) for (const i of s.topo.edges[a]) {
        if (s.board[i] === EMPTY) s.board[i] = p;
      }
      for (const [x, y, r, gem] of sites) {
        if (gem) sky.crystals.push(at(x, y));
        for (let u = -r; u <= r; u++) for (let v = -r; v <= r; v++) {
          if (Math.abs(u) + Math.abs(v) <= r) sky.land[at(x + u, y + v)] = landTypes.LAND;
        }
      }
      Object.assign(pl, { bed: true, bedHp: 2, energy: 1, kills: 0, hits: 0, out: 0 });
    });
    for (const i of sky.crystals) sky.land[i] = landTypes.DIA;
  }

  function mines(s, p) {
    let count = 0;
    for (const i of s.sky.crystals) if (s.board[i] === p) count++;
    return count;
  }

  function income(s, p) { return mines(s, p) ? 1 : 0; }

  function turn(s, p) {
    const pl = s.players[p];
    pl.energy = Math.min(CAP, pl.energy + income(s, p));
    if (pl.bed && s.sky.round === s.sky.rounds / 2 + 1) {
      pl.remaining.fill(true);
      pl.remainingSquares = s.set.total;
      return [{ type: 'supply', player: p }];
    }
    return [];
  }

  // 末梢只由棋子本身决定。单格向四面，方形没有末梢。
  const shapes = new WeakMap();
  function tips(o, w) {
    let cache = shapes.get(o);
    if (!cache) shapes.set(o, cache = new Map());
    if (cache.has(w)) return cache.get(w);
    const offsets = [], out = [];
    for (let j = 0; j < o.flat.length; j += 2) offsets.push(o.flat[j] + w * o.flat[j + 1]);
    for (const a of offsets) {
      const adj = [1, -1, w, -w].filter(d => offsets.includes(a + d));
      if (adj.length === 1) out.push([a, -adj[0]]);
      if (adj.length === 0) for (const d of [1, -1, w, -w]) out.push([a, d]);
    }
    cache.set(w, out);
    return out;
  }

  function step(i, d, w) {
    if ((d === 1 && i % w === w - 1) || (d === -1 && i % w === 0)) return -1;
    const j = i + d;
    return j < 0 || j >= w * w ? -1 : j;
  }

  // 每条末梢射线只结算第一个目标。横跨至少一格虚空后，首次抵达空的
  // 中立岛岸就登陆。同色边贴不合法的岸格不能插旗。全局不读取落子顺序。
  function trace(s, p, from, d, range) {
    let to = from;
    for (let r = 1; r <= range; r++) {
      const i = step(to, d, s.size);
      if (i < 0) break;
      const shore = r > 1 && !s.sky.land[to] && s.sky.land[i] && s.sky.home[i] < 0;
      to = i;
      const v = s.board[i];
      if (v === BED) return { from, to, r, bed: s.sky.beds[i] };
      if (v >= 0) return { from, to, r, owner: v };
      if (shore && !s.topo.edges[i].some(a => s.board[a] === p)) return { from, to, r, flag: true };
    }
    return { from, to, r: range };
  }

  // 只找没有同色八连通路径通往岛屿的格子。命中按同一快照结算。
  function unsupported(s, removed) {
    if (!removed.length) return [];
    const b = s.board, sky = s.sky, seen = new Uint8Array(b.length), drops = [];
    for (const i of removed) seen[i] = 1;
    // 合法局面中只有被击格旁边的同色分量可能脱落，避免每次候选落子都遍历整图。
    const topo = s.topo;
    for (const cut of removed) for (const side of [topo.edges[cut], topo.corners[cut]]) {
      for (const start of side) {
        if (seen[start] || b[start] !== b[cut] || b[start] < 0) continue;
        const queue = [start];
        seen[start] = 1;
        let anchored = false;
        for (let h = 0; h < queue.length; h++) {
          const i = queue[h];
          if (sky.land[i]) anchored = true;
          for (const nb of [topo.edges[i], topo.corners[i]]) for (const a of nb) {
            if (!seen[a] && b[a] === b[i]) { seen[a] = 1; queue.push(a); }
          }
        }
        if (!anchored) for (const cell of queue) drops.push({ cell, owner: b[cell] });
      }
    }
    return drops.sort((a, b) => a.cell - b.cell);
  }

  // 预览、实落共用。cells 可已经写入 board，也可尚未写入。
  function preview(s, p, m, cells) {
    const w = s.size, kind = m.item && m.item.k, origin = m.x + m.y * w;
    const flags = [], rays = [], hits = [], beds = [], links = [], removed = [];
    for (const i of cells) for (const a of s.topo.corners[i]) {
      if (s.board[a] === p && !cells.includes(a) && !links.includes(a)) links.push(a);
    }
    const guard = kind === GUARD || s.set.pieces[m.piece].id === 'O4';
    const range = RANGE - cells.length + (kind === SURGE ? EXTRA : 0);
    if (!guard) for (const [offset, d] of tips(s.set.pieces[m.piece].orients[m.orient], w)) {
      const ray = trace(s, p, origin + offset, d, range);
      const i = ray.to;
      if (i !== ray.from) rays.push(ray);
      if (ray.flag) {
        if (!cells.some(a => s.topo.edges[i].includes(a)) && !flags.includes(i)) flags.push(i);
      } else if (ray.bed != null) {
        if (ray.bed !== p && !beds.includes(ray.bed)) beds.push(ray.bed);
      } else if (ray.owner != null && ray.owner !== p && !hits.some(h => h.cell === i)) {
        const shield = !!s.sky.shield[i];
        hits.push({ cell: i, owner: ray.owner, shield });
        if (!shield) removed.push(i);
      }
    }
    const bonus = s.players.length === 2 && p === 1 && s.sky.round === 1 ? 1 : 0;
    const energy = Math.min(CAP, s.players[p].energy - (kind ? COST : 0) + (links.length >= 2 ? 1 : 0) + bonus);
    return { type: 'pulse', player: p, guard, range, rays, flags, hits, beds, links, energy, drops: unsupported(s, removed) };
  }

  function resolve(s, p, m, cells, ev, breakBed) {
    const pv = preview(s, p, m, cells), pl = s.players[p];
    pl.energy = pv.energy;

    if (pv.guard) {
      for (const i of cells) s.sky.shield[i] = 1;
      for (const i of pv.links) s.sky.shield[i] = 1;
    }
    ev.push(pv);
    for (const i of pv.flags) { s.board[i] = p; s.sky.flags[i] = 1; }
    for (const h of pv.hits) {
      if (h.shield) s.sky.shield[h.cell] = 0;
      else { s.board[h.cell] = EMPTY; s.sky.flags[h.cell] = 0; }
    }
    for (const q of pv.beds) {
      pl.hits++;
      if (--s.players[q].bedHp > 0) ev.push({ type: 'bedhit', player: p, victim: q, hp: s.players[q].bedHp });
      else breakBed(s, q, p, 'pulse', ev);
    }
    for (const h of pv.drops) {
      s.board[h.cell] = EMPTY;
      s.sky.shield[h.cell] = 0;
    }
    if (pv.drops.length) ev.push({ type: 'fall', drops: pv.drops });
  }

  function score(s, p, blocks) {
    return blocks + 5 * mines(s, p) + 10 * s.players[p].hits;
  }

  return { SURGE, GUARD, COST, CAP, RANGE, EXTRA, setup, turn, mines, income, tips, step, trace, unsupported, preview, resolve, score };
});
