/*
 * ui/views/speedDist.js  Window > Speed Distance Diagram (ภาพ fahrschau.gif ในคู่มือ FALKO)
 * ------------------------------------------------------------
 * เส้นเขียว  = Speed Profile (VG จาก "Speed Profile.pdf" + siding + TSR) ตามทิศ
 * เส้นดำ    = ความเร็วรถที่คำนวณ (เร่งตามกราฟ, เบรก 0.7 m/s², คิดความยาวขบวน 204 m)
 * เส้นแดงประ = ช่วง TSR
 * ด้านบน = สถานี (chainage), ด้านล่าง = ระยะทาง km ; แสดงเวลาวิ่งแต่ละช่วงเทียบ FALKO (vicos500_stt)
 * เลือก Line / ทิศ / ชนิดรถ ได้จากแถบด้านบน
 */
FALKO.ui.views = FALKO.ui.views || {};
FALKO.ui.views.speedDist = (function () {
  var D = FALKO.ui.dom, h = D.h, T = FALKO.core.time;
  var bar, wrap, canvas, tip, table, app, R = null, st = null;
  var sel = { line: null, dir: 'EB' }, last = null;
  var M = { l: 52, r: 18, t: 34, b: 30 }, HEIGHT = 360;

  function mount(el, appApi) {
    app = appApi;
    bar = h('div', { class: 'axis-bar' });
    canvas = h('canvas', { role: 'img', 'aria-label': 'กราฟความเร็วกับระยะทาง ตัวเลขดูในตารางด้านล่าง' });
    tip = h('div', { class: 'fk-tip', hidden: true });
    wrap = h('div', { style: 'position:relative' }, [canvas, tip]);
    table = h('div', { style: 'padding:8px 16px 16px' });
    el.appendChild(bar); el.appendChild(wrap); el.appendChild(table);
    canvas.addEventListener('mousemove', hover);
    canvas.addEventListener('mouseleave', function () { tip.hidden = true; });
    window.addEventListener('resize', function () { if (!D.$('view-sdd').hidden) draw(); });
  }

  function render(result, state) { R = result; st = state; if (!D.$('view-sdd').hidden) draw(); }

  /* จำลองทั้งเส้นของ Line ตามจุดจอด */
  function compute() {
    var m = R.model, SP = FALKO.core.speedProfile, chs = FALKO.data.speedProfile.stations;
    var lines = FALKO.core.expand.allLines(m);
    if (!sel.line || !lines[sel.line]) sel.line = (m.trips[0] && m.trips[0].line) || 'CITY';
    var Ld = FALKO.core.expand.lineDef(sel.line, m), tt = FALKO.core.expand.trainType(m);
    var path = FALKO.core.expand.path(sel.line, sel.dir, m).filter(function (p) { return !p.pass; });
    var legs = [], all = [], tOff = 0;
    for (var i = 1; i < path.length; i++) {
      var a = path[i - 1].st, b = path[i].st;
      var r = SP.run(chs[a], chs[b], sel.dir, { tt: tt, stopFrom: a, stopTo: b, nodeType: Ld.nodeType, tsrs: m.tsrs, withPts: true, dx: 2 });
      var base = SP.run(chs[a], chs[b], sel.dir, { stopFrom: a, stopTo: b, nodeType: Ld.nodeType, dx: 2 }).time;
      var stt = 0, ns = FALKO.core.expand.path(sel.line, sel.dir, m), ia = ns.findIndex(function (x) { return x.st === a; }), ib = ns.findIndex(function (x) { return x.st === b; });
      for (var k = ia + 1; k <= ib; k++) stt += FALKO.data.runTimes[1][FALKO.data.stationByCode(ns[k - 1].st).nodes[Ld.nodeType] + '-' + FALKO.data.stationByCode(ns[k].st).nodes[Ld.nodeType]] || 0;
      legs.push({ a: a, b: b, time: r.time, base: base, stt: stt, model: stt * r.time / base, len: r.length, vmax: Math.max.apply(null, r.pts.map(function (p) { return p.v; })) });
      r.pts.forEach(function (p) { all.push({ ch: p.ch, v: p.v, lim: p.lim, t: tOff + p.t }); });
      tOff += r.time;
    }
    return { legs: legs, pts: all, tt: tt, Ld: Ld };
  }

  function renderBar() {
    var m = R.model, lines = FALKO.core.expand.allLines(m);
    var used = {}; m.trips.forEach(function (t) { used[t.line] = 1; });
    bar.innerHTML = '';
    bar.appendChild(h('span', { text: 'Line:' }));
    bar.appendChild(D.segmented(Object.keys(lines).filter(function (k) { return used[k] || !lines[k].custom; }).map(function (k) { return { value: k, label: k }; }), sel.line, function (v) { sel.line = v; draw(); }, 'Line'));
    bar.appendChild(D.segmented([{ value: 'EB', label: 'EB (PTH → SVB)' }, { value: 'WB', label: 'WB (SVB → PTH)' }], sel.dir, function (v) { sel.dir = v; draw(); }, 'ทิศ'));
    bar.appendChild(h('span', { text: 'ชนิดรถ ' + m.trainType + (m.tsrs.length ? ' | TSR ' + m.tsrs.length + ' จุด' : '') }));
    bar.appendChild(h('button', { class: 'btn btn-sm', type: 'button', onclick: function () { app.action('tsr'); } }, ['TSR...']));
  }

  function draw() {
    if (!wrap || !wrap.clientWidth || !R || !R.model) return;
    renderBar();
    last = compute();
    var Wd = wrap.clientWidth, H = HEIGHT, dpr = window.devicePixelRatio || 1;
    canvas.width = Wd * dpr; canvas.height = H * dpr; canvas.style.height = H + 'px';
    var g = canvas.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, Wd, H);
    var sp = FALKO.data.speedProfile, pts = last.pts;
    var c0 = Math.min.apply(null, pts.map(function (p) { return p.ch; })), c1 = Math.max.apply(null, pts.map(function (p) { return p.ch; }));
    var pw = Wd - M.l - M.r, ph = H - M.t - M.b, vTop = 180;
    function X(ch) { return M.l + (ch - c0) / Math.max(1, c1 - c0) * pw; }
    function Y(v) { return M.t + ph - v / vTop * ph; }
    var font = D.cssVar('--font-ui'), cGrid = D.cssVar('--c-axis'), cTx = D.cssVar('--c-text-2'), cMu = D.cssVar('--c-text-muted');
    g.font = '11px ' + font; g.strokeStyle = cGrid; g.setLineDash([3, 3]); g.fillStyle = cTx;
    for (var v = 0; v <= vTop; v += 20) { var y = Y(v); g.beginPath(); g.moveTo(M.l, y); g.lineTo(M.l + pw, y); g.stroke(); g.textAlign = 'right'; g.textBaseline = 'middle'; g.fillText(v, M.l - 6, y); }
    Object.keys(sp.stations).forEach(function (code) {
      var ch = sp.stations[code]; if (ch < c0 - 1 || ch > c1 + 1) return;
      var x = X(ch); g.beginPath(); g.moveTo(x, M.t); g.lineTo(x, M.t + ph); g.stroke();
      g.textAlign = 'center'; g.textBaseline = 'bottom'; g.fillStyle = cTx; g.fillText(code, x, M.t - 6);
    });
    g.fillStyle = cMu; g.textBaseline = 'top';
    for (var km = Math.ceil(c0 / 1000); km * 1000 <= c1; km += (c1 - c0) > 12000 ? 2 : 1) { g.textAlign = 'center'; g.fillText(km + ' km', X(km * 1000), M.t + ph + 6); }
    g.setLineDash([]);
    // TSR
    (R.model.tsrs || []).forEach(function (t) {
      if (t.dir !== 'BOTH' && t.dir !== sel.dir) return;
      var x0 = X(Math.max(c0, t.from)), x1 = X(Math.min(c1, t.to)); if (x1 <= x0) return;
      g.fillStyle = D.cssVar('--c-crit'); g.globalAlpha = .1; g.fillRect(x0, M.t, x1 - x0, ph); g.globalAlpha = 1;
      g.strokeStyle = D.cssVar('--c-crit'); g.setLineDash([5, 3]); g.lineWidth = 1.5; g.beginPath(); g.moveTo(x0, Y(t.speed)); g.lineTo(x1, Y(t.speed)); g.stroke(); g.setLineDash([]);
      g.fillStyle = D.cssVar('--c-crit'); g.textAlign = 'center'; g.textBaseline = 'bottom'; g.fillText('TSR ' + t.speed, (x0 + x1) / 2, Y(t.speed) - 3);
    });
    // Speed profile (เขียว) + ความเร็วรถ (ดำ) แบบ FALKO
    function line(key, color, width) {
      g.strokeStyle = color; g.lineWidth = width; g.beginPath();
      pts.forEach(function (p, i) { var x = X(p.ch), y = Y(Math.min(vTop, p[key])); if (i === 0) g.moveTo(x, y); else g.lineTo(x, y); });
      g.stroke();
    }
    line('lim', D.cssVar('--c-good'), 1.8);
    line('v', D.cssVar('--c-text'), 2);
    g.fillStyle = cTx; g.textAlign = 'left'; g.textBaseline = 'top';
    g.fillText('km/h', 6, M.t - 18);
    renderTable();
  }

  function renderTable() {
    var totalM = 0, totalS = 0, totalF = 0;
    var rows = last.legs.map(function (l) {
      totalM += l.model; totalS += l.time; totalF += l.stt;
      return h('tr', {}, [h('td', { class: 'left', text: l.a + ' → ' + l.b }), h('td', { text: Math.round(l.len) }), h('td', { text: Math.round(l.vmax) }),
        h('td', { class: 'mono', text: T.fmtDur(l.time) }), h('td', { class: 'mono', text: T.fmtDur(l.stt) }), h('td', { class: 'mono', text: T.fmtDur(l.model) })]);
    });
    rows.push(h('tr', {}, [h('td', { class: 'left', text: 'รวม (ไม่รวมเวลาจอด)' }), h('td', { text: '' }), h('td', { text: '' }), h('td', { class: 'mono', text: T.fmtDur(totalS) }), h('td', { class: 'mono', text: T.fmtDur(totalF) }), h('td', { class: 'mono', text: T.fmtDur(totalM) })]));
    table.innerHTML = '';
    table.appendChild(h('div', { class: 'fk-legend', style: 'border:0;padding:0 0 6px' }, [
      h('span', {}, [h('i', { style: 'border-color:' + D.cssVar('--c-good') }), 'Speed Profile (VG)']),
      h('span', {}, [h('i', { style: 'border-color:' + D.cssVar('--c-text') }), 'Train Speed Curve']),
      h('span', {}, [h('i', { class: 'dash', style: 'border-color:' + D.cssVar('--c-crit') }), 'TSR'])]));
    table.appendChild(h('div', { class: 'table-wrap' }, [h('table', { class: 'data' }, [
      h('thead', {}, [h('tr', {}, ['ช่วง', 'ระยะ m', 'ความเร็วสูงสุด km/h', 'เวลาวิ่ง (Speed Profile)', 'FALKO vicos500_stt', 'ใช้ในตาราง'].map(function (x, i) { return h('th', { class: i ? '' : 'left', text: x }); }))]),
      h('tbody', {}, rows)])]));
    table.appendChild(h('p', { class: 'muted', style: 'font-size:12px;margin:6px 0 0', text: 'เวลาในตาราง = เวลา FALKO × (เวลาตาม Speed Profile ของรถ/TSR ปัจจุบัน ÷ เวลาตาม Speed Profile ของ city_line_130 ไม่มี TSR) จึงตรงกับแผนจริงเมื่อไม่เปลี่ยนอะไร และเปลี่ยนตามฟิสิกส์เมื่อเปลี่ยนชนิดรถหรือใส่ TSR' }));
  }

  function hover(ev) {
    if (!last) return;
    var Wd = wrap.clientWidth, pw = Wd - M.l - M.r, pts = last.pts;
    var c0 = Math.min.apply(null, pts.map(function (p) { return p.ch; })), c1 = Math.max.apply(null, pts.map(function (p) { return p.ch; }));
    var ch = c0 + (ev.offsetX - M.l) / pw * (c1 - c0), best = null, bd = Infinity;
    pts.forEach(function (p) { var d = Math.abs(p.ch - ch); if (d < bd) { bd = d; best = p; } });
    if (!best || ev.offsetX < M.l || ev.offsetX > M.l + pw) { tip.hidden = true; return; }
    tip.innerHTML = '<b>CH ' + FALKO.core.speedProfile.fmtCh(best.ch) + '</b><br>ความเร็วรถ ' + best.v.toFixed(1) + ' km/h<br>ความเร็วจำกัด ' + best.lim + ' km/h<br>เวลาจากต้นทาง ' + T.fmtDur(best.t);
    tip.hidden = false; tip.style.left = Math.min(ev.offsetX + 14, Wd - 200) + 'px'; tip.style.top = (ev.offsetY + 10) + 'px';
  }

  function head(R, state) {
    return '<b>View:</b> Speed Distance Diagrams &nbsp; <b>Paths:</b> ' + D.esc(sel.line || '') + ' ' + sel.dir + ' &nbsp; <b>Trains:</b> ' + D.esc(R && R.model ? R.model.trainType : '') +
      ' &nbsp; <b>Project:</b> SARL &nbsp; <b>Scenario:</b> ' + D.esc(R && R.model ? R.model.plan : '') +
      '<br><b>Curves:</b> — Train Speed Curve &nbsp; — Speed Profile (Speed Profile.pdf) &nbsp; <b>Units:</b> left [km/h] top [Station] bottom [Distances]';
  }

  return { ids: ['sdd'], mount: mount, render: render, show: draw, head: head };
})();
