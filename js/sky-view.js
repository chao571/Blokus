/* v9 空岛的画布图层。坐标和拾取均使用 BoardView 的布局。 */
window.SkyView = (function () {
  'use strict';

  function point(L, i) {
    return [L.box[i * 4] + L.k / 2, L.box[i * 4 + 1] + L.k / 2];
  }
  function polygon(g, color, pts) {
    g.fillStyle = color;
    g.beginPath();
    pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y));
    g.closePath();
    g.fill();
  }

  function ground(view, L, s, dark, colorOf) {
    const g = view.ctx, w = L.k, land = s.sky.land;
    g.save();
    const sky = g.createLinearGradient(0, 0, L.css * 0.4, L.css);
    sky.addColorStop(0, dark ? '#142440' : '#84bfdf');
    sky.addColorStop(1, dark ? '#264e65' : '#d8ecf1');
    g.fillStyle = sky;
    g.fillRect(0, 0, L.css, L.css);
    // 云由地图种子确定，跟随棋盘坐标。
    for (let j = 0; j < 22; j++) {
      const i = (j * 197 + (s.seed || 1)) % land.length;
      const [x, y] = point(L, i);
      g.fillStyle = dark ? '#bfeaff12' : '#ffffff52';
      g.beginPath();
      for (const [a, b, r] of [[-1, 0, 0.65], [0, -0.24, 1], [1, 0, 0.7]]) {
        g.moveTo(x + (a + r) * w, y + b * w);
        g.ellipse(x + a * w, y + b * w, w * r * 1.4, w * r * 0.66, 0, 0, Math.PI * 2);
      }
      g.fill();
    }
    const islands = [];
    g.beginPath();
    for (const i of L.topo.cells) {
      if (!L.vis[i]) continue;
      if (land[i]) islands.push(i);
      const [x, y] = point(L, i);
      g.rect(x - w / 2, y - w / 2, w, w);
    }
    g.strokeStyle = dark ? '#9bd7ef38' : '#357e9c42';
    g.lineWidth = Math.max(0.65, w * 0.032);
    g.stroke();
    for (const i of islands) {
      const x = L.box[i * 4], y = L.box[i * 4 + 1];
      const grain = Math.imul(i + (s.seed || 1), 2654435761) >>> 0;
      if (!land[i + s.size]) {
        g.fillStyle = '#37566d44';
        g.fillRect(x, y + w, w, w * 0.36);
        g.fillStyle = i % 2 ? '#966847' : '#af8055';
        g.fillRect(x, y + w, w, w * 0.22);
        g.fillStyle = '#5b403475';
        g.fillRect(x + w * 0.58, y + w * 1.08, w * 0.42, w * 0.14);
        g.fillStyle = '#568850';
        g.fillRect(x, y + w, w, w * 0.09);
        g.fillRect(x + w * 0.18, y + w * 1.06, w * 0.16, w * 0.09);
        if (grain % 4 === 1) {
          g.fillStyle = '#5d9956';
          g.fillRect(x + w * 0.8, y + w, w * 0.07, w * 0.35);
          g.fillRect(x + w * 0.7, y + w * 1.25, w * 0.12, w * 0.09);
        }
      }
      g.fillStyle = dark ? '#4f886d' : '#addb82';
      g.fillRect(x, y, w, w);
      g.fillStyle = dark ? (grain % 3 ? '#629c76' : '#689f79') : (grain % 3 ? '#c5e898' : '#cdeea0');
      g.fillRect(x + 0.04 * w, y + 0.04 * w, w * 0.92, w * 0.9);
      if (!land[i - s.size]) {
        g.fillStyle = '#ffffdf80';
        g.fillRect(x + w * 0.03, y + w * 0.03, w * 0.94, w * 0.07);
      }
      if (grain % 3 && s.board[i] < 0 && s.sky.home[i] < 0) {
        const a = x + (grain % 5 === 0 ? 0.62 : 0.14) * w;
        g.fillStyle = '#34784748';
        g.fillRect(a, y + w * 0.68, w * 0.08, w * 0.1);
        g.fillRect(a + w * 0.13, y + w * 0.62, w * 0.06, w * 0.16);
        g.fillStyle = '#ffffbdaa';
        g.fillRect(a + w * 0.1, y + w * 0.82, w * 0.18, w * 0.06);
      }
    }
    view.outlineA(L, islands, dark ? '#a5d691' : '#64974a', Math.max(1, w * 0.055), null, 0.88);
    s.players.forEach((pl, p) => {
      view.tint(L, pl.homeCells, colorOf(p), pl.bed ? 0.24 : 0.07);
      view.outlineA(L, pl.homeCells, colorOf(p), Math.max(1.5, w * 0.11), pl.bed ? null : [w * 0.2, w * 0.16], 1);
    });
    g.restore();
  }

  // 床头有枕头，心形嵌在床面，不盖到相邻的空格或护墙。
  function bed(view, L, pl, color) {
    const g = view.ctx, w = L.k;
    const [x, y] = point(L, pl.bedCells[0]), [a, b] = point(L, pl.bedCells[1]);
    g.save();
    g.translate((x + a) / 2, (y + b) / 2);
    if (x === a) g.rotate(Math.PI / 2);
    g.scale(w, w);
    g.fillStyle = '#243654';
    g.fillRect(-0.98, -0.46, 1.96, 0.96);
    g.fillStyle = color;
    g.fillRect(-0.92, -0.42, 1.84, 0.8);
    g.fillStyle = '#fff9e3';
    g.fillRect(-0.85, -0.29, 0.39, 0.57);
    g.fillRect(-0.37, -0.34, 1.22, 0.68);
    for (let j = 0; j < 2; j++) {
      g.save();
      g.translate(-0.04 + j * 0.56, 0);
      if (x === a) g.rotate(-Math.PI / 2);
      g.scale(0.057, 0.057);
      polygon(g, j < pl.bedHp ? '#e2294f' : '#b7acaa',
        [[-4,-2],[-2,-4],[0,-2],[2,-4],[4,-2],[4,0],[0,4],[-4,0]]);
      g.restore();
    }
    g.restore();
  }

  // 仅在分析视图显示同色支撑网络。跨角的连线和岛上格子的白点能解释断桥数字。
  function network(view, L, s) {
    const g = view.ctx;
    g.save();
    g.lineWidth = Math.max(1, L.k * 0.08);
    g.strokeStyle = '#fff9';
    g.fillStyle = '#fff';
    for (const i of L.topo.cells) {
      if (s.board[i] < 0 || !L.vis[i]) continue;
      const [x, y] = point(L, i);
      if (s.sky.land[i]) {
        g.beginPath();
        g.arc(x, y, L.k * 0.12, 0, Math.PI * 2);
        g.fill();
      }
      for (const a of L.topo.corners[i]) {
        if (a < i || s.board[a] !== s.board[i]) continue;
        const side = s.size * Math.sign(a - i);
        if (s.board[i + side] === s.board[i] || s.board[a - side] === s.board[i]) continue;
        const [u, v] = point(L, a);
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(u, v);
        g.stroke();
      }
    }
    g.restore();
  }

  function pennant(g, L, i) {
    const [x, y] = point(L, i);
    g.save();
    g.translate(x, y);
    g.scale(L.k, L.k);
    g.fillStyle = '#164865';
    g.fillRect(-0.23, -0.39, 0.105, 0.77);
    polygon(g, '#184968', [[-0.18, -0.39], [0.43, -0.19], [-0.18, 0.06]]);
    polygon(g, '#ffef83', [[-0.18, -0.32], [0.24, -0.18], [-0.18, -0.02]]);
    g.restore();
  }

  function marks(view, L, s) {
    const g = view.ctx, w = L.k;
    for (const i of s.sky.crystals) {
      if (!L.vis[i]) continue;
      const [x, y] = point(L, i);
      const r = w * (s.board[i] < 0 ? 0.43 : 0.3);
      g.save();
      g.translate(x, y);
      g.scale(r, r);
      polygon(g, '#164962', [[-1, -0.24], [-0.55, -0.86], [0.55, -0.86], [1, -0.24], [0, 1]]);
      polygon(g, '#61e5ff', [[-0.8, -0.23], [-0.48, -0.7], [0.48, -0.7], [0.8, -0.23], [0, 0.75]]);
      polygon(g, '#0088cd', [[0.8, -0.23], [0, 0.75], [-0.1, -0.23]]);
      polygon(g, '#e2ffff', [[-0.8, -0.23], [-0.48, -0.7], [0.28, -0.7], [-0.12, -0.23]]);
      g.restore();
    }
    for (const i of L.topo.cells) {
      if (!L.vis[i]) continue;
      if (s.sky.flags[i]) pennant(g, L, i);
      if (!s.sky.shield[i]) continue;
      const [x, y] = point(L, i);
      g.save();
      g.translate(x + w * 0.22, y - w * 0.18);
      g.scale(w * 0.24, w * 0.24);
      polygon(g, '#fff', [[0, -1], [0.92, -0.66], [0.74, 0.36], [0, 1], [-0.74, 0.36], [-0.92, -0.66]]);
      polygon(g, '#244066', [[0, -0.71], [0.62, -0.45], [0.5, 0.23], [0, 0.7], [-0.5, 0.23], [-0.62, -0.45]]);
      g.restore();
    }
  }

  function pulse(view, L, s, pv, t, preview) {
    const g = view.ctx, w = L.k;
    if (preview) {
      for (const i of pv.links) view.outlineA(L, [i], pv.guard ? '#ffdc6c' : '#fff', w * 0.11, null, 1);
      const drops = pv.drops.map(d => d.cell);
      view.tint(L, drops, '#581538', 0.6);
      view.outlineA(L, drops, '#ffdfc9', 2, [w * 0.13, w * 0.1], 1);
      for (const q of pv.beds) view.outlineA(L, s.players[q].bedCells, '#fa274e', w * 0.16, null, 1);
    }
    for (const ray of pv.rays) {
      const [x, y] = point(L, ray.from), [a, b] = point(L, ray.to);
      const len = Math.hypot(a - x, b - y) * Math.min(1, t * 1.7);
      const hit = pv.hits.some(h => h.cell === ray.to) || pv.beds.includes(s.sky.beds[ray.to]);
      g.save();
      g.translate(x, y);
      g.rotate(Math.atan2(b - y, a - x));
      g.globalAlpha = preview ? 1 : Math.min(1, (1 - t) * 3);
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(len, 0);
      g.lineWidth = Math.max(3, w * 0.19);
      g.strokeStyle = '#ffffffec';
      g.stroke();
      g.strokeStyle = hit ? '#e51947' : ray.flag ? '#007a5a' : '#164977';
      g.lineWidth = Math.max(1.5, w * 0.1);
      if (preview && !hit) g.setLineDash([w * 0.18, w * 0.15]);
      g.stroke();
      g.setLineDash([]);
      if (len > 0) polygon(g, g.strokeStyle, [[len + w * 0.16, 0], [len - w * 0.19, -w * 0.2], [len - w * 0.19, w * 0.2]]);
      g.restore();
    }
    if (preview) for (const i of pv.flags) {
      view.outlineA(L, [i], '#047556', Math.max(2, w * 0.11), null, 1);
      pennant(g, L, i);
    }
    if (preview) for (const h of pv.hits) {
      view.outlineA(L, [h.cell], h.shield ? '#ffc644' : '#ed1746', Math.max(2, w * 0.12), null, 1);
    }
  }

  // 视野外的床在对应方位标明阵营和剩余耐久。
  function compass(view, L, s, colorOf) {
    const g = view.ctx, mid = L.css / 2, r = Math.min(13, L.k * 0.43);
    for (const pl of s.players) {
      if (!pl.bed || pl.bedCells.some(i => L.vis[i])) continue;
      const [x, y] = point(L, pl.bedCells[0]);
      const u = x - mid, v = y - mid;
      const scale = (mid - r * 1.6) / Math.max(Math.abs(u), Math.abs(v));
      const angle = Math.atan2(v, u);
      g.save();
      g.translate(mid + u * scale, mid + v * scale);
      g.rotate(angle);
      g.beginPath();
      g.arc(0, 0, r, 0, 2 * Math.PI);
      g.fillStyle = '#142742';
      g.fill();
      g.strokeStyle = colorOf(pl.index);
      g.lineWidth = 2.5;
      g.stroke();
      polygon(g, colorOf(pl.index), [[r * 0.84, -r * 0.51], [r * 1.57, 0], [r * 0.84, r * 0.51]]);
      g.rotate(-angle);
      g.fillStyle = pl.bedHp === 1 ? '#ff8090' : '#fff';
      g.font = 'bold ' + r + 'px sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('♥' + pl.bedHp, 0, 1);
      g.restore();
    }
  }

  return { ground, marks, pulse, network, bed, compass };
})();
