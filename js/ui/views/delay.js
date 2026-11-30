/*
 * ui/views/delay.js  Window > Delay Curve
 * ------------------------------------------------------------
 * หลัง Simulation > Start: แสดงความล่าช้า (นาที) ของแต่ละขบวนที่ได้รับผลกระทบ
 * ตลอดเส้นทาง แกน X = สถานี/ระยะทาง, แกน Y = ความล่าช้า (นาที)
 * ใช้ดูว่าเหตุขัดข้อง (Initial Delay) ลามไปขบวนไหนและฟื้นตัวที่สถานีใด
 */
FALKO.ui.views = FALKO.ui.views || {};
FALKO.ui.views.delay = (function () {
  var D = FALKO.ui.dom, T = FALKO.core.time;
  var wrap, canvas, legend, body, app, R = null, st = null;
  var M = { l: 54, r: 24, t: 30, b: 34 }, HEIGHT = 380;

  function mount(el, appApi) {
    app = appApi;
    body = D.h('div');
    canvas = D.h('canvas', { role: 'img', 'aria-label': 'กราฟความล่าช้าของขบวนที่ได้รับผลกระทบ ตัวเลขดูได้ที่ List > Simulation Results' });
    wrap = D.h('div', {}, [canvas]);
    legend = D.h('div', { class: 'fk-legend' });
    el.appendChild(body); el.appendChild(wrap); el.appendChild(legend);
    window.addEventListener('resize', function () { if (!D.$('view-delay').hidden) draw(); });
  }

  function render(result, state) { R = result; st = state; if (!D.$('view-delay').hidden) draw(); }

  function affected() {
    if (!R || !R.sim || !st.simulated) return [];
    return R.sched.allRuns.filter(function (r) {
      var a = R.sim.actual[r.trainId];
      if (r.type !== 'SERVICE' || !a) return false;
      return a.stops.some(function (s, i) { var p = r.stops[i]; return (p.arr != null && s.arr - p.arr > 1) || (p.dep != null && s.dep - p.dep > 1); });
    });
  }

  function draw() {
    if (!wrap || !wrap.clientWidth) return;
    body.innerHTML = ''; legend.innerHTML = '';
    var list = affected();
    if (!list.length) {
      canvas.style.display = 'none';
      body.appendChild(D.h('div', { class: 'empty' }, [
        st && st.simulated ? 'การจำลองนี้ไม่มีขบวนล่าช้า (ยังไม่ได้ใส่ Initial Delay)' : 'ยังไม่ได้จำลอง',
        D.h('br'), D.h('br'),
        D.h('button', { class: 'btn', type: 'button', onclick: function () { app.action('insertDelay'); } }, ['Simulation > Insert Initial Delay']), ' ',
        D.h('button', { class: 'btn btn-primary', type: 'button', onclick: function () { app.action('simulate'); } }, [D.icon('sim'), 'Simulation > Start (F6)'])
      ]));
      return;
    }
    canvas.style.display = '';
    var W = wrap.clientWidth, dpr = window.devicePixelRatio || 1;
    canvas.width = W * dpr; canvas.height = HEIGHT * dpr; canvas.style.height = HEIGHT + 'px';
    var g = canvas.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, HEIGHT);
    var maxKm = FALKO.data.stations[FALKO.data.stations.length - 1].km;
    var pw = W - M.l - M.r, ph = HEIGHT - M.t - M.b;
    var series = list.map(function (r) {
      var a = R.sim.actual[r.trainId];
      return { run: r, pts: r.stops.map(function (s, i) {
        // ใช้เวลาออก (ถ้ามี) เพื่อให้เห็นความล่าช้าที่สถานีที่เกิดเหตุทันที
        var p = s.dep != null ? s.dep : s.arr, q = a.stops[i].dep != null ? a.stops[i].dep : a.stops[i].arr;
        var stn = FALKO.data.stationByCode(s.st);
        return stn ? [stn.km, Math.max(0, (q - p) / 60)] : null;
      }).filter(Boolean) };
    });
    var maxD = Math.max(1, Math.ceil(Math.max.apply(null, series.map(function (s) { return Math.max.apply(null, s.pts.map(function (p) { return p[1]; })); }))));
    function X(km) { return M.l + km / maxKm * pw; }
    function Y(d) { return M.t + ph - d / maxD * ph; }
    var font = D.cssVar('--font-ui');
    g.font = '12px ' + font; g.strokeStyle = D.cssVar('--c-axis'); g.setLineDash([3, 3]); g.fillStyle = D.cssVar('--c-text-2');
    FALKO.data.stations.forEach(function (s) { var x = X(s.km); g.beginPath(); g.moveTo(x, M.t); g.lineTo(x, M.t + ph); g.stroke(); g.textAlign = 'center'; g.fillText(s.code, x, M.t - 10); });
    var stepD = maxD <= 5 ? 1 : maxD <= 15 ? 2 : 5;
    for (var d = 0; d <= maxD; d += stepD) { var y = Y(d); g.beginPath(); g.moveTo(M.l, y); g.lineTo(M.l + pw, y); g.stroke(); g.textAlign = 'right'; g.fillText(d + ' นาที', M.l - 6, y + 4); }
    g.setLineDash([]);
    series.slice(0, 12).forEach(function (s) {
      var c = D.vehicleStyle(s.run.vehicle).color;
      g.strokeStyle = c; g.lineWidth = 2; g.beginPath();
      s.pts.forEach(function (p, i) { if (i === 0) g.moveTo(X(p[0]), Y(p[1])); else g.lineTo(X(p[0]), Y(p[1])); }); g.stroke();
      s.pts.forEach(function (p) { g.fillStyle = c; g.beginPath(); g.arc(X(p[0]), Y(p[1]), 4, 0, 7); g.fill(); });
      legend.appendChild(D.h('span', {}, [D.h('i', { style: 'border-color:' + c }), s.run.trainId + ' (Train ' + (10 + s.run.vehicle) + ') ปลายทาง +' + T.fmtDur(R.sim.actual[s.run.trainId].delayEnd)]));
    });
    if (series.length > 12) legend.appendChild(D.h('span', { text: 'และอีก ' + (series.length - 12) + ' ขบวน (ดู List > Simulation Results)' }));
  }

  function head(R, state) {
    var s = R && R.sim ? R.sim.summary : null;
    return '<b>View:</b> Delay Curve &nbsp; <b>Type of Timetable:</b> ' + (state.simulated ? 'Simulated' : 'Operative') + ' &nbsp; <b>Scenario:</b> ' + D.esc(R && R.model ? R.model.plan : '<undefined>') +
      (state.simulated && s ? '<br><b>Delayed trips:</b> ' + s.delayedRuns + ' &nbsp; <b>Max delay:</b> ' + T.fmtDur(s.maxDelay) + ' &nbsp; <b>Punctuality (&le;3 min):</b> ' + Math.round(s.punctuality * 1000) / 10 + '%' : '') +
      '<br><b>Units:</b> left [min delay] &nbsp; top [Station]';
  }

  return { ids: ['delay'], mount: mount, render: render, show: draw, head: head };
})();
