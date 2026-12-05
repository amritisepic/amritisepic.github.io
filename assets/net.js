// Background network. Nodes are scattered across the whole page in loose layers, each wired with straight lines
// to its nearest nodes in the next layer. The network scrolls with the page. Moving the pointer drags nearby nodes
// along with it (capped at a short distance), and they ease straight back to rest with no overshoot. Scrolling
// counts as pointer motion too: the page slides under a still cursor, so nodes drag against the scroll.
// The loop sleeps when nothing is moving. Each time the pointer reaches a new node, a pulse travels backward
// through the layers, like a gradient in backprop. Behind text the network draws at reduced strength, with a
// soft edge, so the text stays readable.
// Touch screens and reduced-motion settings get a still network. A switch in the page footer turns the
// animation off (remembered in this browser), and it turns itself off on devices that can't hold a smooth frame rate.
(function () {
  var canvas = document.getElementById("net");
  if (!canvas || !canvas.getContext) return;
  var ctx = canvas.getContext("2d");
  var css = getComputedStyle(document.documentElement);
  function rgb(name, fb) {
    var m = (css.getPropertyValue(name).trim() || fb).match(/^#([0-9a-f]{6})$/i);
    var n = parseInt(m ? m[1] : fb.slice(1), 16);
    return (n >> 16 & 255) + "," + (n >> 8 & 255) + "," + (n & 255);
  }
  var ACC = rgb("--accent", "#5CC08E"), INK = rgb("--ink", "#E8ECE9");
  var capable = matchMedia("(pointer: fine)").matches && !matchMedia("(prefers-reduced-motion: reduce)").matches;
  var pref = null;
  try { pref = localStorage.getItem("net-anim"); } catch (err) {}
  var lowEnd = (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 2) ||
    (navigator.deviceMemory && navigator.deviceMemory <= 2) || (navigator.connection && navigator.connection.saveData);
  var motion = capable && pref !== "off" && !(lowEnd && pref !== "on");
  var samples = [], slowWindows = 0, toggle = null;

  var GAP_X = 22, SPACING_Y = 15, BIN = 120, R = 120, MAXOFF = 14, RELAX_MS = 190, GAIN = 0.6;
  var w = 0, h = 0, docH = 0, dpr = 1, N = 0, E = 0;
  var rx, ry, x, y, ox, oy, act, ea, eb, heat, incoming, nodeBins, edgeBins;
  var pulses = [], shields = [];
  var pcx = -1e5, pcy = -1e5, accX = 0, accY = 0, near = -1, last = 0, frame = 0, lastSY = scrollY;
  // Behind text: strength of plain lines/dots and of lit lines/pulses/nodes, and the width of the soft edge.
  var SHIELD_DIM = 0.45, SHIELD_HOT = 0.35, FEATHER = 24, LEVELS = 4;

  function rnd(a, b) { return a + Math.random() * (b - a); }

  function build() {
    var margin = -3 * GAP_X, L = Math.max(10, Math.floor((w - 2 * margin) / GAP_X) + 1);
    var layers = [], all = [];
    for (var l = 0; l < L; l++) {
      var lx = margin + l * (w - 2 * margin) / (L - 1);
      var span = docH + 120, count = Math.round(span / SPACING_Y * rnd(0.92, 1.08)), step = span / count;
      var col = [];
      for (var j = 0; j < count; j++) col.push([lx + rnd(-0.15, 0.15) * GAP_X, (j + 0.5 + rnd(-0.22, 0.22)) * step - 60]);
      col.sort(function (a, b) { return a[1] - b[1]; });
      var ids = [];
      col.forEach(function (p) { ids.push(all.length); all.push(p); });
      layers.push(ids);
    }
    N = all.length;
    rx = new Float32Array(N); ry = new Float32Array(N); x = new Float32Array(N); y = new Float32Array(N);
    ox = new Float32Array(N); oy = new Float32Array(N); act = new Float32Array(N);
    for (var i = 0; i < N; i++) { rx[i] = x[i] = all[i][0]; ry[i] = y[i] = all[i][1]; }
    var A = [], B = [];
    incoming = new Array(N); for (i = 0; i < N; i++) incoming[i] = [];
    for (l = 0; l < L - 1; l++) {
      var next = layers[l + 1];
      layers[l].forEach(function (a) {
        // binary search the next layer by y, then take the 2 or 3 nearest within a small window
        var lo = 0, hi = next.length;
        while (lo < hi) { var mid = (lo + hi) >> 1; if (ry[next[mid]] < ry[a]) lo = mid + 1; else hi = mid; }
        var cand = [];
        for (var c = Math.max(0, lo - 6); c < Math.min(next.length, lo + 6); c++) {
          var b = next[c], dx = rx[b] - rx[a], dy = ry[b] - ry[a];
          cand.push([dx * dx + dy * dy, b]);
        }
        cand.sort(function (p, q) { return p[0] - q[0]; });
        var k = Math.random() < 0.55 ? 2 : 3;
        for (var t = 0; t < k && t < cand.length; t++) { incoming[cand[t][1]].push(A.length); A.push(a); B.push(cand[t][1]); }
      });
    }
    E = A.length; ea = Int32Array.from(A); eb = Int32Array.from(B); heat = new Float32Array(E);
    var nb = Math.ceil(docH / BIN) + 1;
    nodeBins = []; edgeBins = [];
    for (i = 0; i < nb; i++) { nodeBins.push([]); edgeBins.push([]); }
    for (i = 0; i < N; i++) nodeBins[Math.max(0, Math.min(nb - 1, Math.floor(ry[i] / BIN)))].push(i);
    for (i = 0; i < E; i++) edgeBins[Math.max(0, Math.min(nb - 1, Math.floor(Math.min(ry[ea[i]], ry[eb[i]]) / BIN)))].push(i);
    pulses = [];
  }

  function measure() {
    shields = [];
    var sy = scrollY;
    document.querySelectorAll("[data-shield]").forEach(function (el) {
      var r = el.getBoundingClientRect();
      shields.push([r.left - 6, r.top + sy - 4, r.right + 6, r.bottom + sy + 4]);
    });
  }
  // 1 inside a text box, falling to 0 over FEATHER px outside it.
  function cover(qx, qy) {
    var best = 0;
    for (var i = 0; i < shields.length; i++) {
      var s = shields[i];
      var dx = Math.max(s[0] - qx, 0, qx - s[2]), dy = Math.max(s[1] - qy, 0, qy - s[3]);
      if (dx >= FEATHER || dy >= FEATHER) continue;
      var f = 1 - Math.sqrt(dx * dx + dy * dy) / FEATHER;
      if (f > best) { best = f; if (f === 1) break; }
    }
    return best;
  }
  function level(f) { return Math.round(f * (LEVELS - 1)); }
  function scale(f, k) { return 1 - (1 - k) * f; }

  function resize() {
    var nw = innerWidth, nh = innerHeight, nd = Math.max(document.documentElement.scrollHeight, nh);
    dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = nw * dpr; canvas.height = nh * dpr;
    if (nw !== w || Math.abs(nd - docH) > 40) { w = nw; docH = nd; build(); }
    h = nh; measure(); request();
  }

  function emit(from, s) {
    if (s < 0.1 || pulses.length > 900) return;
    var inc = incoming[from];
    for (var i = 0; i < inc.length; i++) pulses.push({ e: inc[i], t: 0, s: s });
  }

  function physics(now, dt, b0, b1) {
    var relax = Math.exp(-dt / RELAX_MS), decay = Math.pow(0.5, dt / 300);
    var px = pcx, py = pcy + scrollY, mdx = accX, mdy = accY;
    accX = accY = 0;
    var moved = mdx !== 0 || mdy !== 0, best = -1, bestD = R * 0.5, busy = moved;
    for (var b = b0; b <= b1; b++) {
      var bin = nodeBins[b];
      for (var j = 0; j < bin.length; j++) {
        var i = bin[j];
        var ax = ox[i] * relax, ay = oy[i] * relax, a = act[i] * decay;
        var dx = rx[i] - px, dy = ry[i] - py, d2 = dx * dx + dy * dy;
        if (moved && d2 < R * R) {
          var d = Math.sqrt(d2), fall = 1 - d / R;
          fall *= fall;
          ax += mdx * fall * GAIN; ay += mdy * fall * GAIN;
          var m = Math.sqrt(ax * ax + ay * ay);
          if (m > MAXOFF) { ax *= MAXOFF / m; ay *= MAXOFF / m; }
          if (fall > a) a = fall;
          if (d < bestD) { bestD = d; best = i; }
        }
        if (a > 0.01 || ax * ax + ay * ay > 0.01) busy = true; else { ax = ay = 0; if (a < 0.01) a = 0; }
        ox[i] = ax; oy[i] = ay; act[i] = a;
        x[i] = rx[i] + ax; y[i] = ry[i] + ay;
      }
    }
    if (best >= 0 && best !== near) emit(best, 1);
    near = best;
    var hd = Math.pow(0.5, dt / 450);
    for (var e = 0; e < E; e++) if (heat[e] > 0.01) heat[e] *= hd; else heat[e] = 0;
    for (var p = pulses.length - 1; p >= 0; p--) {
      var pu = pulses[p];
      pu.t += dt / 200;
      if (pu.t >= 1) {
        var src = ea[pu.e];
        if (pu.s * 0.85 > act[src]) act[src] = pu.s * 0.85;
        if (pu.s > heat[pu.e]) heat[pu.e] = pu.s;
        emit(src, pu.s * 0.8);
        pulses.splice(p, 1);
      }
    }
    var warm = false;
    for (e = 0; e < E && !warm; e++) if (heat[e] > 0) warm = true;
    return busy || pulses.length > 0 || warm;
  }

  function draw(now) {
    frame = 0;
    var raw = last ? now - last : 16.7, dt = Math.min(40, raw), fresh = !last; last = now;
    if (motion && !fresh) monitor(raw);
    var b0 = Math.max(0, Math.floor((scrollY - 40) / BIN) - 1);
    var b1 = Math.min(nodeBins.length - 1, Math.floor((scrollY + h + 40) / BIN) + 1);
    var busy = motion ? physics(now, dt, b0, b1) : false;
    ctx.setTransform(dpr, 0, 0, dpr, 0, -scrollY * dpr);
    ctx.clearRect(0, scrollY, w, h);
    var lines = [], hot = [], L;
    for (L = 0; L < LEVELS; L++) lines.push(new Path2D());
    for (var b = Math.max(0, b0 - 1); b <= b1; b++) {
      var bin = edgeBins[b];
      for (var j = 0; j < bin.length; j++) {
        var e = bin[j], a = ea[e], c = eb[e];
        var v = Math.max(heat[e], (act[a] + act[c]) * 0.5);
        if (v > 0.03) { hot.push(e, v); continue; }
        var p = lines[level(cover((x[a] + x[c]) * 0.5, (y[a] + y[c]) * 0.5))];
        p.moveTo(x[a], y[a]); p.lineTo(x[c], y[c]);
      }
    }
    ctx.lineWidth = 0.4;
    for (L = 0; L < LEVELS; L++) {
      ctx.strokeStyle = "rgba(" + INK + "," + (0.105 * scale(L / (LEVELS - 1), SHIELD_DIM)).toFixed(4) + ")";
      ctx.stroke(lines[L]);
    }
    for (var q = 0; q < hot.length; q += 2) {
      var he = hot[q], hv = hot[q + 1], ha = ea[he], hc = eb[he];
      var al = (0.08 + 0.62 * hv) * scale(cover((x[ha] + x[hc]) * 0.5, (y[ha] + y[hc]) * 0.5), SHIELD_HOT);
      ctx.strokeStyle = "rgba(" + ACC + "," + al.toFixed(3) + ")";
      ctx.lineWidth = 0.4 + 0.7 * hv;
      ctx.beginPath(); ctx.moveTo(x[ha], y[ha]); ctx.lineTo(x[hc], y[hc]); ctx.stroke();
    }
    ctx.fillStyle = "rgba(" + ACC + ",0.9)";
    for (var k = 0; k < pulses.length; k++) {
      var pu = pulses[k], s = eb[pu.e], t = ea[pu.e];
      var qx = x[s] + (x[t] - x[s]) * pu.t, qy = y[s] + (y[t] - y[s]) * pu.t;
      if (qy < scrollY - 20 || qy > scrollY + h + 20) continue;
      ctx.globalAlpha = Math.min(1, pu.s) * scale(cover(qx, qy), SHIELD_HOT);
      ctx.beginPath(); ctx.arc(qx, qy, 0.7 + 1.1 * pu.s, 0, 6.283); ctx.fill();
    }
    ctx.globalAlpha = 1;
    var dots = [];
    for (L = 0; L < LEVELS; L++) dots.push(new Path2D());
    for (b = b0; b <= b1; b++) {
      var nbin = nodeBins[b];
      for (j = 0; j < nbin.length; j++) {
        var i = nbin[j];
        var cv = cover(x[i], y[i]);
        if (act[i] > 0.03) {
          ctx.fillStyle = "rgba(" + ACC + "," + ((0.35 + 0.6 * act[i]) * scale(cv, SHIELD_HOT)).toFixed(3) + ")";
          ctx.beginPath(); ctx.arc(x[i], y[i], 0.8 + 1.3 * act[i], 0, 6.283); ctx.fill();
        } else dots[level(cv)].rect(x[i] - 0.5, y[i] - 0.5, 1, 1);
      }
    }
    for (L = 0; L < LEVELS; L++) {
      ctx.fillStyle = "rgba(" + INK + "," + (0.28 * scale(L / (LEVELS - 1), SHIELD_DIM)).toFixed(4) + ")";
      ctx.fill(dots[L]);
    }
    if (motion && busy && !document.hidden) request(); else last = 0;
  }

  // Rolling frame-time check over 1.5 s windows: two windows in a row with a median frame over 34 ms
  // (under about 30 fps) turn the animation off.
  function monitor(ms) {
    samples.push(ms);
    var total = 0;
    for (var i = 0; i < samples.length; i++) total += samples[i];
    if (total < 1500 || samples.length < 8) return;
    var sorted = samples.slice().sort(function (p, q) { return p - q; }), med = sorted[sorted.length >> 1];
    samples = [];
    slowWindows = med > 34 ? slowWindows + 1 : 0;
    if (slowWindows >= 2) setMotion(false, "auto");
  }

  function setMotion(on, why) {
    motion = on; samples = []; slowWindows = 0; last = 0;
    if (!on) {
      for (var i = 0; i < N; i++) { x[i] = rx[i]; y[i] = ry[i]; ox[i] = oy[i] = 0; act[i] = 0; }
      if (heat) heat.fill(0);
      pulses = [];
    }
    if (why === "user") { try { localStorage.setItem("net-anim", on ? "on" : "off"); } catch (err) {} }
    if (toggle) {
      toggle.setAttribute("aria-checked", on ? "true" : "false");
      toggle.querySelector(".anim-label").textContent = on ? "Animation on" : (why === "auto" ? "Animation off (slow device)" : "Animation off");
    }
    request();
  }

  function addToggle() {
    toggle = document.createElement("button");
    toggle.type = "button"; toggle.className = "anim-toggle";
    toggle.setAttribute("role", "switch");
    toggle.setAttribute("aria-label", "Background animation");
    toggle.innerHTML = '<span class="anim-label"></span><span class="anim-track" aria-hidden="true"><span class="anim-knob"></span></span>';
    toggle.addEventListener("click", function () { setMotion(!motion, "user"); });
    var foot = document.querySelector(".foot");
    (foot || document.body).appendChild(toggle);
    setMotion(motion, lowEnd && motion === false && pref !== "off" ? "auto" : "init");
  }

  function request() { if (!frame) frame = requestAnimationFrame(draw); }

  addEventListener("resize", resize);
  addEventListener("load", resize);
  if (window.ResizeObserver) new ResizeObserver(function () { resize(); }).observe(document.body);
  // The page moving under a still cursor is cursor motion relative to the network.
  addEventListener("scroll", function () {
    var d = scrollY - lastSY; lastSY = scrollY;
    if (capable && motion && pcx > -1e4) accY += Math.max(-R, Math.min(R, d));
    request();
  }, { passive: true });
  if (capable) {
    addEventListener("pointermove", function (ev) {
      if (pcx > -1e4) { accX += ev.clientX - pcx; accY += ev.clientY - pcy; }
      pcx = ev.clientX; pcy = ev.clientY;
      if (motion) request();
    }, { passive: true });
    document.addEventListener("pointerleave", function () { pcx = pcy = -1e5; accX = accY = 0; });
    document.addEventListener("visibilitychange", function () { if (!document.hidden) { last = 0; samples = []; request(); } });
  }
  resize();
  if (capable) addToggle();
})();
