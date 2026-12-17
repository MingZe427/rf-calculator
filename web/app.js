/* app.js -- 介面：讀輸入、呼叫 rfcalc.js、顯示結果。公式都在 rfcalc.js。 */
(function () {
  "use strict";
  var R = window.RFCALC;
  function $(id) { return document.getElementById(id); }

  // ---------- 小工具 ----------
  function num(id, label) {
    var raw = $(id).value.trim().replace(/,/g, ".");
    var v = Number(raw);
    if (raw === "" || !isFinite(v)) throw new Error("請輸入「" + label + "」的數字");
    return v;
  }
  function numOpt(id) {
    var raw = $(id).value.trim().replace(/,/g, ".");
    if (raw === "") return null;
    var v = Number(raw);
    if (!isFinite(v)) throw new Error("數字格式不對：" + raw);
    return v;
  }
  function int(id, label) {
    var v = num(id, label);
    if (Math.floor(v) !== v || v < 1) throw new Error("「" + label + "」要是 ≥ 1 的整數");
    return v;
  }
  function fmt(x, sig) {
    if (x === null || x === undefined) return "—";
    if (x === 0) return "0";
    var a = Math.abs(x);
    if (a >= 1e6 || a < 1e-3) return x.toExponential((sig || 6) - 1);
    return String(Number(x.toPrecision(sig || 6)));
  }
  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }
  function pf(ok) { return ok ? '<span class="pass">通過</span>' : '<span class="fail">未通過</span>'; }
  function kv(rows) {
    return '<div class="kv">' + rows.map(function (r) {
      return "<span>" + r[0] + "</span><span>" + r[1] + "</span>";
    }).join("") + "</div>";
  }
  function run(outId, fn) {
    var box = $(outId);
    try { box.innerHTML = fn(); }
    catch (e) { box.innerHTML = '<p class="err"></p>'; box.firstChild.textContent = "⚠ " + e.message; }
  }
  function gHtml(g) {
    var n = g.length - 2, rows = "";
    for (var i = 0; i < g.length; i++) {
      var sub = (i === 0) ? "0" : (i === g.length - 1 ? (n + 1) : i);
      rows += "<tr><td>g<sub>" + sub + "</sub></td><td>" + fmt(g[i], 6) + "</td></tr>";
    }
    return "<table><tr><th>項</th><th>值</th></tr>" + rows + "</table>";
  }
  function showRipple(respId, wrapId) {
    $(wrapId).style.display = $(respId).value === "chebyshev" ? "" : "none";
  }
  function getG(respId, nId, ripId) {
    var resp = $(respId).value, n = int(nId, "階數 N");
    if (resp === "chebyshev") return R.listG(n, resp, num(ripId, "通帶波紋"));
    return R.listG(n, resp, null);
  }

  // ---------- 1. g 值 ----------
  function calcG() {
    showRipple("g-resp", "g-rip-wrap");
    run("g-out", function () {
      var g = getG("g-resp", "g-n", "g-rip"), s = 0;
      for (var i = 1; i < g.length - 1; i++) s += g[i];
      return gHtml(g) + kv([["Σ g<sub>1..N</sub>", fmt(s, 6)]]);
    });
  }

  // ---------- 2. 耦合 ----------
  function calcK() {
    showRipple("k-resp", "k-rip-wrap");
    run("k-out", function () {
      var fbw = num("k-fbw", "FBW") / 100, g, custom = $("k-custom").value.trim();
      if (custom) {
        g = custom.split(/[\s,;，、]+/).filter(Boolean).map(Number);
        if (g.some(function (v) { return !isFinite(v) || v <= 0; })) throw new Error("自訂 g 值要全部是正數");
        if (g.length < 3) throw new Error("g 值至少要 3 個（g0, g1, g2）");
      } else {
        g = getG("k-resp", "k-n", "k-rip");
      }
      var q = R.externalQ(g, fbw), n = g.length - 2;
      var html = gHtml(g) +
        kv([["FBW", fmt(fbw * 100, 6) + " %"],
            ["Qe<sub>S</sub> = g<sub>0</sub>g<sub>1</sub>/FBW", fmt(q.qeS, 6)],
            ["Qe<sub>L</sub> = g<sub>" + n + "</sub>g<sub>" + (n + 1) + "</sub>/FBW", fmt(q.qeL, 6)]]);
      var list = R.couplingList(g, fbw);
      if (list.length) {
        html += "<table><tr><th>耦合</th><th>M</th><th>k = FBW·M</th></tr>" +
          list.map(function (c) {
            return "<tr><td>k<sub>" + c.i + "," + (c.i + 1) + "</sub></td><td>" + fmt(c.M, 6) +
              "</td><td>" + fmt(c.k, 6) + "</td></tr>";
          }).join("") + "</table>";
      }
      return html;
    });
  }

  // ---------- 3. SIW 尺寸 ----------
  var lastSiw = null;
  function calcSiw() {
    var mode = $("s-mode").value;
    $("s-fc-wrap").style.display = mode === "fc" ? "" : "none";
    $("s-w-wrap").style.display = mode === "w" ? "" : "none";
    run("s-out", function () {
      var f = num("s-f", "工作頻率") * 1e9, er = num("s-er", "εr"), h = num("s-h", "h") * 1e-3;
      var d = num("s-d", "d") * 1e-3, p = num("s-p", "p") * 1e-3, sel = $("s-method").value;
      var methods = ["cassivi", "yan"], rows = {}, we, W, fc;
      if (mode === "fc") {
        fc = num("s-fc", "fc") * 1e9;
        we = R.wEffFromFc(fc, er);
        methods.forEach(function (m) { rows[m] = { we: we, W: R.wFromWeff(we, d, p, m), fc: fc }; });
      } else {
        W = num("s-w", "W") * 1e-3;
        methods.forEach(function (m) {
          var e = R.wEff(W, d, p, m);
          rows[m] = { we: e, W: W, fc: R.fcTe10(e, er) };
        });
      }
      var cur = rows[sel], lc = R.checkVias(d, p, f, er, cur.we);
      lastSiw = { W: cur.W, d: d, p: p, h: h, er: er, method: sel };
      var head = "<tr><th></th><th>Cassivi</th><th>Yan</th></tr>";
      function row(label, key, scale, dig) {
        return "<tr><td>" + label + "</td><td>" + fmt(rows.cassivi[key] * scale, dig || 5) +
          "</td><td>" + fmt(rows.yan[key] * scale, dig || 5) + "</td></tr>";
      }
      var html = "<table>" + head + row("W（mm，通孔中心距）", "W", 1e3) +
        row("W<sub>eff</sub>（mm）", "we", 1e3) + row("fc（GHz）", "fc", 1e-9) + "</table>";
      html += kv([
        ["λg = c/(f√εr)（介質波長）", fmt(lc.lambda_g * 1e3, 5) + " mm"],
        ["f / fc（" + (sel === "yan" ? "Yan" : "Cassivi") + "）", fmt(f / cur.fc, 4)],
        ["h / d / p", fmt(h * 1e3, 4) + " / " + fmt(d * 1e3, 4) + " / " + fmt(p * 1e3, 4) + " mm"],
        ["d/W（僅參考）", fmt(d / cur.W, 4)]
      ]);
      html += "<h3>通孔規則（用 " + (sel === "yan" ? "Yan" : "Cassivi") + " 的 W<sub>eff</sub>）</h3>" + kv([
        ["d/λg = " + fmt(lc.d_over_lambda_g, 4) + "，d &lt; λg/5", pf(lc.d_lt_lambda_g_over_5)],
        ["p/d = " + fmt(lc.p_over_d, 4) + "，p ≤ 2d", pf(lc.p_le_2d)],
        ["p/λc = " + fmt(lc.p_over_lambda_c, 4) + "（λc = 2W<sub>eff</sub> = " + fmt(lc.lambda_c * 1e3, 5) + " mm），p/λc &lt; 0.25",
          pf(lc.p_lt_025_lambda_c)]
      ]);
      html += '<p><span class="badge ' + (lc.ok ? "pass" : "fail") + '">總評：' + (lc.ok ? "通過" : "未通過") + "</span></p>";
      if (f <= cur.fc) html += '<p class="err">工作頻率 f 低於截止頻率 fc，波導不會傳波。</p>';
      return html;
    });
  }

  // ---------- 4. TE101 / Qu ----------
  function calcQ() {
    showRipple("q-resp", "q-rip-wrap");
    run("q-out", function () {
      var W = num("q-w", "W") * 1e-3, L = num("q-l", "L") * 1e-3, d = num("q-d", "d") * 1e-3;
      var p = num("q-p", "p") * 1e-3, h = num("q-h", "h") * 1e-3, er = num("q-er", "εr");
      var tand = num("q-tand", "tanδ"), sigma = num("q-sigma", "σ"), rough = num("q-rough", "粗糙度") * 1e-6;
      var l = int("q-mode", "模態指數 l"), qr = numOpt("q-qr"), m = $("q-method").value;
      var r = R.siwCavityQ(h, er, tand, W, L, d, p, m, l, sigma, rough, qr === null ? undefined : qr);
      var html = kv([
        ["W<sub>eff</sub>", fmt(r.W_eff * 1e3, 5) + " mm"],
        ["L<sub>eff</sub>", fmt(r.L_eff * 1e3, 5) + " mm"],
        ["f<sub>10" + l + "</sub>（TE10" + l + " 共振）", fmt(r.f0 / 1e9, 6) + " GHz"],
        ["Rs（光滑）", fmt(r.Rs, 5) + " Ω/□"],
        ["粗糙度係數 K<sub>sr</sub>", fmt(r.K_sr, 5)],
        ["Qc（導體）", fmt(r.Qc, 5)],
        ["Qd（介質）", r.Qd === null ? "— （無損）" : fmt(r.Qd, 5)],
        ["Qr（漏波）", r.Qr === null ? "— （未計入）" : fmt(r.Qr, 5)],
        ["<b>Qu（卸載 Q）</b>", "<b>" + fmt(r.Qu, 5) + "</b>"]
      ]);
      var fbwPct = numOpt("q-fbw");
      if (fbwPct !== null) {
        var g = getG("q-resp", "q-n", "q-rip"), il = R.insertionLoss(r.Qu, fbwPct / 100, g);
        html += "<h3>濾波器中頻插入損耗</h3>" + kv([
          ["Σ g<sub>1..N</sub>", fmt(g.slice(1, -1).reduce(function (a, b) { return a + b; }, 0), 6)],
          ["IL ≈ 4.343·Σg/(Qu·FBW)", "<b>" + fmt(il, 4) + " dB</b>"]
        ]);
      }
      return html;
    });
  }

  // ---------- 接線 ----------
  var calcs = { g: calcG, k: calcK, siw: calcSiw, q: calcQ };
  function selectTab(name) {
    if (!calcs[name]) name = "g";
    Array.prototype.forEach.call(document.querySelectorAll(".tabs button"), function (b) {
      b.classList.toggle("active", b.getAttribute("data-tab") === name);
      b.setAttribute("aria-selected", b.getAttribute("data-tab") === name ? "true" : "false");
    });
    Array.prototype.forEach.call(document.querySelectorAll(".panel"), function (s) {
      s.classList.toggle("active", s.id === "tab-" + name);
    });
    try { history.replaceState(null, "", "#" + name); } catch (e) { /* file:// 等環境略過 */ }
  }
  Array.prototype.forEach.call(document.querySelectorAll(".tabs button"), function (b) {
    b.addEventListener("click", function () { selectTab(b.getAttribute("data-tab")); });
  });
  Object.keys(calcs).forEach(function (k) {
    var sec = $("tab-" + k);
    sec.addEventListener("input", calcs[k]);
    sec.addEventListener("change", calcs[k]);
  });
  $("s-to-q").addEventListener("click", function () {
    calcSiw();
    if (!lastSiw) return;
    var s = lastSiw;
    $("q-w").value = fmt(s.W * 1e3, 6); $("q-l").value = fmt(s.W * 1e3, 6);
    $("q-d").value = fmt(s.d * 1e3, 6); $("q-p").value = fmt(s.p * 1e3, 6);
    $("q-h").value = fmt(s.h * 1e3, 6); $("q-er").value = fmt(s.er, 6);
    $("q-method").value = s.method;
    calcQ();
    selectTab("q");
  });

  calcG(); calcK(); calcSiw(); calcQ();
  selectTab((location.hash || "#g").slice(1));
})();
