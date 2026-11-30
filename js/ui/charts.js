/*
 * ui/charts.js  กราฟเส้นแบบขั้นบันได (step line) ด้วย SVG พร้อม hover tooltip
 * ------------------------------------------------------------
 * stepChart(el, {
 *   points: [{x, y}],            x = วินาทีของวัน, y = ค่า
 *   x0, x1, yMax,                ช่วงแกน
 *   yFmt: fn, xFmt: fn, tipFmt: fn(point),
 *   color: 'var(--s1)', area: bool,
 *   ref: { y, label }            เส้นอ้างอิงแนวนอน (เช่น FLEET) ; ไม่ใช่แกนที่สอง
 *   label: 'คำอธิบายสำหรับ screen reader'
 * })
 * ตามแนวทาง dataviz: เส้น 2px, กริดจาง, 1 กราฟ = 1 แกน, มี tooltip เสมอ
 */
FALKO.ui.charts = (function () {
  var NS = 'http://www.w3.org/2000/svg';
  function s(tag, a, p, txt) { var e = document.createElementNS(NS, tag); Object.keys(a).forEach(function (k) { if (a[k] != null) e.setAttribute(k, a[k]); }); if (txt != null) e.textContent = txt; if (p) p.appendChild(e); return e; }

  function stepChart(el, o) {
    el.innerHTML = '';
    el.style.position = 'relative';
    var W = 640, H = o.height || 200, M = { l: 40, r: 12, t: 12, b: 24 };
    var pw = W - M.l - M.r, ph = H - M.t - M.b;
    var yMax = o.yMax || Math.max(1, Math.max.apply(null, o.points.map(function (p) { return p.y; })));
    function X(x) { return M.l + (x - o.x0) / (o.x1 - o.x0) * pw; }
    function Y(y) { return M.t + ph - Math.min(y, yMax) / yMax * ph; }
    var svg = s('svg', { viewBox: '0 0 ' + W + ' ' + H, width: '100%', role: 'img', 'aria-label': o.label || '' }, el);
    // grid
    var yStep = o.yStep || Math.max(1, Math.ceil(yMax / 4));
    for (var y = 0; y <= yMax + 0.001; y += yStep) {
      s('line', { x1: M.l, x2: W - M.r, y1: Y(y), y2: Y(y), stroke: 'var(--c-grid)', 'stroke-width': 1 }, svg);
      s('text', { x: M.l - 6, y: Y(y) + 4, 'text-anchor': 'end', 'font-size': 11, fill: 'var(--c-text-muted)' }, svg, o.yFmt ? o.yFmt(y) : String(y));
    }
    for (var h = Math.ceil(o.x0 / 7200) * 7200; h <= o.x1; h += 7200) {
      s('text', { x: X(h), y: H - 6, 'text-anchor': 'middle', 'font-size': 11, fill: 'var(--c-text-muted)' }, svg, o.xFmt ? o.xFmt(h) : String(h));
    }
    s('line', { x1: M.l, x2: W - M.r, y1: Y(0), y2: Y(0), stroke: 'var(--c-axis)', 'stroke-width': 1 }, svg);
    // step path
    var pts = o.points.filter(function (p) { return p.x >= o.x0 && p.x <= o.x1; });
    if (pts.length) {
      var d = 'M' + X(pts[0].x) + ' ' + Y(pts[0].y);
      for (var i = 1; i < pts.length; i++) d += 'H' + X(pts[i].x) + 'V' + Y(pts[i].y);
      d += 'H' + X(o.x1);
      if (o.area) s('path', { d: d + 'V' + Y(0) + 'H' + X(pts[0].x) + 'Z', fill: o.color, opacity: .14 }, svg);
      s('path', { d: d, fill: 'none', stroke: o.color, 'stroke-width': 2, 'stroke-linejoin': 'round' }, svg);
    }
    if (o.ref) {
      s('line', { x1: M.l, x2: W - M.r, y1: Y(o.ref.y), y2: Y(o.ref.y), stroke: 'var(--c-text-2)', 'stroke-width': 1.2, 'stroke-dasharray': '5 4' }, svg);
      s('text', { x: W - M.r, y: Y(o.ref.y) - 5, 'text-anchor': 'end', 'font-size': 11, fill: 'var(--c-text-2)' }, svg, o.ref.label);
    }
    // hover: crosshair + tooltip
    var cross = s('line', { y1: M.t, y2: M.t + ph, stroke: 'var(--c-text-2)', 'stroke-width': 1, visibility: 'hidden' }, svg);
    var dot = s('circle', { r: 4.5, fill: o.color, stroke: 'var(--c-surface)', 'stroke-width': 2, visibility: 'hidden' }, svg);
    var tip = document.createElement('div'); tip.className = 'fq-tip'; tip.hidden = true; el.appendChild(tip);
    var hit = s('rect', { x: M.l, y: M.t, width: pw, height: ph, fill: 'transparent' }, svg);
    hit.addEventListener('mousemove', function (ev) {
      var r = svg.getBoundingClientRect(), sx = (ev.clientX - r.left) / r.width * W;
      var t = o.x0 + (sx - M.l) / pw * (o.x1 - o.x0), cur = null;
      pts.forEach(function (p) { if (p.x <= t) cur = p; });
      if (!cur) { tip.hidden = true; return; }
      cross.setAttribute('x1', sx); cross.setAttribute('x2', sx); cross.setAttribute('visibility', 'visible');
      dot.setAttribute('cx', sx); dot.setAttribute('cy', Y(cur.y)); dot.setAttribute('visibility', 'visible');
      tip.innerHTML = o.tipFmt(cur, t); tip.hidden = false;
      var left = (ev.clientX - r.left) + 12; if (left + 180 > r.width) left -= 196;
      tip.style.left = left + 'px'; tip.style.top = (Y(cur.y) / H * r.height - 10) + 'px';
    });
    hit.addEventListener('mouseleave', function () { tip.hidden = true; cross.setAttribute('visibility', 'hidden'); dot.setAttribute('visibility', 'hidden'); });
  }

  return { stepChart: stepChart };
})();
