/* Scatter plot of the conflict records of Chapter 3 (window.CONFLICTS from data/explorer.js). */
(function () {
  'use strict';
  const D = window.CONFLICTS, root = document.getElementById('explorer'); if (!D || !root) return;
  const cv = root.querySelector('canvas'), tip = root.querySelector('.tip'), sel = root.querySelector('#approach'), mea = root.querySelector('#measure'), body = root.querySelector('tbody'), box = root.querySelector('.plot');
  const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), M = { l: 46, r: 14, t: 12, b: 42 };
  let W, H, pts = [], hover = -1;
  const time = () => mea.value === 'mttc' ? { v: D.mttc, u: D.u.mttc, max: 6, name: 'Modified time-to-collision (s)' } : { v: D.ttc, u: D.u.ttc, max: 4, name: 'Time-to-collision (s)' };
  const inTail = (i, t) => (t.v[i] !== null && t.v[i] <= t.u) || D.drac[i] >= D.u.drac;

  function draw() {
    const t = time(), a = sel.value === 'all' ? -1 : +sel.value, dpr = window.devicePixelRatio || 1; W = box.clientWidth; H = cv.clientHeight;
    cv.width = W * dpr; cv.height = H * dpr; const c = cv.getContext('2d'); c.scale(dpr, dpr); c.clearRect(0, 0, W, H);
    const x = v => M.l + (W - M.l - M.r) * v / t.max, y = v => H - M.b - (H - M.t - M.b) * v / 10;
    c.font = '13px ' + css('--sans'); c.lineWidth = 1; c.strokeStyle = css('--line'); c.fillStyle = css('--muted'); c.textAlign = 'right'; c.textBaseline = 'middle';
    for (let v = 0; v <= 10; v += 2) { c.beginPath(); c.moveTo(M.l, y(v) + .5); c.lineTo(W - M.r, y(v) + .5); c.stroke(); c.fillText(v, M.l - 8, y(v)); }
    c.textAlign = 'center'; c.textBaseline = 'top'; for (let v = 0; v <= t.max; v++) c.fillText(v, x(v), H - M.b + 7);
    c.fillText(t.name, M.l + (W - M.l - M.r) / 2, H - 17);
    pts = [];
    for (const tail of [false, true]) {
      c.fillStyle = css(tail ? '--tail' : '--dot'); c.globalAlpha = tail ? .8 : .4; const r = tail ? 2.2 : 1.6;
      for (let i = 0; i < D.ttc.length; i++) {
        if ((a >= 0 && D.approach[i] !== a) || t.v[i] === null || t.v[i] > t.max || inTail(i, t) !== tail) continue;
        const px = x(t.v[i]), py = y(D.drac[i]); pts.push([px, py, i]); c.beginPath(); c.arc(px, py, r, 0, 6.3); c.fill();
      }
    }
    c.globalAlpha = 1; c.strokeStyle = css('--ink'); c.setLineDash([6, 10]); c.beginPath(); c.moveTo(x(t.u), M.t); c.lineTo(x(t.u), H - M.b); c.moveTo(M.l, y(D.u.drac)); c.lineTo(W - M.r, y(D.u.drac)); c.stroke(); c.setLineDash([]);
    if (hover >= 0) { const p = pts.find(q => q[2] === hover); if (p) { c.strokeStyle = css('--ink'); c.lineWidth = 2; c.beginPath(); c.arc(p[0], p[1], 6, 0, 6.3); c.stroke(); } }
  }
  function table() {
    const t = time(); body.textContent = ''; const rows = D.names.map(() => [0, 0, 0, 0]), all = [0, 0, 0, 0];
    for (let i = 0; i < D.ttc.length; i++) { const a = t.v[i] !== null && t.v[i] <= t.u, b = D.drac[i] >= D.u.drac; [rows[D.approach[i]], all].forEach(r => { r[0]++; r[1] += a; r[2] += b; r[3] += a || b; }); }
    D.names.concat('All approaches').forEach((n, k) => { const tr = document.createElement('tr'); [n].concat((rows[k] || all).map(v => v.toLocaleString('en'))).forEach((v, j) => { const td = document.createElement('td'); td.textContent = v; if (j) td.className = 'num'; tr.append(td); }); body.append(tr); });
    root.querySelector('#th-time').textContent = mea.value.toUpperCase() + ' beyond threshold';
    root.querySelector('#th-text').textContent = 'The dashed lines mark the thresholds, ' + t.u.toFixed(2) + ' s for ' + mea.value.toUpperCase() + ' and ' + D.u.drac.toFixed(2) + ' m/s² for DRAC. The left edge is the collision boundary.';
  }
  function move(e) {
    const r = cv.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top; let best = 400, b = null;
    for (const p of pts) { const d = (p[0] - mx) ** 2 + (p[1] - my) ** 2; if (d < best) { best = d; b = p; } }
    const h = b ? b[2] : -1; if (h !== hover) { hover = h; draw(); }
    tip.hidden = !b; if (!b) return;
    const i = b[2]; tip.textContent = '';
    ['TTC ' + D.ttc[i].toFixed(2) + ' s, MTTC ' + (D.mttc[i] === null ? 'not finite' : D.mttc[i].toFixed(2) + ' s'), 'DRAC ' + D.drac[i].toFixed(2) + ' m/s²', 'Follower ' + D.speed[i] + ' m/s', D.names[D.approach[i]] + ', conflict ' + (i + 1)].forEach(s => { const d = document.createElement('div'); d.textContent = s; tip.append(d); });
    tip.style.left = Math.min(b[0] + 12, W - 190) + 'px'; tip.style.top = Math.max(b[1] - 90, 0) + 'px';
  }
  sel.onchange = () => { hover = -1; tip.hidden = true; draw(); }; mea.onchange = () => { hover = -1; tip.hidden = true; draw(); table(); };
  cv.addEventListener('pointermove', move); cv.addEventListener('pointerdown', move); cv.addEventListener('pointerleave', () => { tip.hidden = true; hover = -1; draw(); });
  new ResizeObserver(draw).observe(box); matchMedia('(prefers-color-scheme: dark)').addEventListener('change', draw); table();
})();
