/* rfcalc.js -- 與 Python 版 rfcalc 對應的公式（純 JS，無相依套件）。
 * 單位一律 SI：長度 m、頻率 Hz、電導率 S/m（和 rfcalc/siw.py 相同）。
 * 對應來源：
 *   rfcalc/filter_prototype.py  butterworth_g / chebyshev_g
 *   rfcalc/qfactor.py           external_q_from_g / loaded_q / insertion_loss_from_qu
 *   rfcalc/coupling.py          n_matrix_from_g / coupling_coefficient
 *   rfcalc/siw.py               w_eff / w_from_weff / f_te_m0n / fc_te10 / check_vias ...
 *   rfcalc/siw_loss.py          qc_te10l / cavity_q / siw_cavity_q
 * 瀏覽器：window.RFCALC；Node：module.exports。
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.RFCALC = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var C0 = 299792458.0;                 // 真空光速 [m/s]
  var MU0 = 4.0e-7 * Math.PI;           // 真空磁導率 [H/m]
  var ETA0 = 376.730313668;             // 真空本質阻抗 [ohm]
  var SIGMA_COPPER = 5.8e7;             // 銅電導率 [S/m]

  function fail(msg) { throw new Error(msg); }
  function pos(name, v) {
    if (!(v > 0)) fail(name + " 必須 > 0，目前是 " + v);
  }
  function checkEr(er) {
    if (!(er >= 1.0)) fail("εr 必須 ≥ 1，目前是 " + er);
  }
  function method(m) {
    var k = String(m).trim().toLowerCase();
    if (k !== "cassivi" && k !== "yan") fail("method 只能是 cassivi 或 yan，目前是 " + m);
    return k;
  }

  // ---------- 低通原型 g 值（filter_prototype.py） ----------
  // 回傳 [g0, g1, ..., gN, g_{N+1}]
  function butterworthG(n) {
    if (!(n >= 1)) fail("階數 N 必須 ≥ 1");
    var g = [1.0];
    for (var k = 1; k <= n; k++) g.push(2 * Math.sin((2 * k - 1) * Math.PI / (2 * n)));
    g.push(1.0);
    return g;
  }

  // β = ln coth(LAr·ln10/40) = 2 asinh(1/ε)；40/ln10 ≈ 17.372
  function chebyshevBeta(rippleDb) {
    var eps = Math.sqrt(Math.pow(10, rippleDb / 10) - 1);
    return 2 * Math.asinh(1 / eps);
  }

  function chebyshevG(n, rippleDb) {
    if (!(n >= 1)) fail("階數 N 必須 ≥ 1");
    if (!(rippleDb > 0)) fail("通帶波紋必須 > 0 dB");
    var beta = chebyshevBeta(rippleDb);
    var gamma = Math.sinh(beta / (2 * n));
    var a = [], b = [], g = [1.0], k;
    for (k = 0; k <= n; k++) { a.push(0); b.push(0); }
    for (k = 1; k <= n; k++) {
      a[k] = Math.sin((2 * k - 1) * Math.PI / (2 * n));
      b[k] = gamma * gamma + Math.pow(Math.sin(k * Math.PI / n), 2);
    }
    g.push(2 * a[1] / gamma);
    for (k = 2; k <= n; k++) g.push(4 * a[k - 1] * a[k] / (b[k - 1] * g[k - 1]));
    if (n % 2 === 1) g.push(1.0);
    else g.push(1 / Math.pow(Math.tanh(beta / 4), 2));
    return g;
  }

  function listG(n, response, rippleDb) {
    var r = String(response).toLowerCase();
    if (r === "butterworth") return butterworthG(n);
    if (r === "chebyshev") {
      if (rippleDb === null || rippleDb === undefined) fail("Chebyshev 需要給通帶波紋");
      return chebyshevG(n, rippleDb);
    }
    return fail("尚不支援的響應: " + response);
  }

  // ---------- 耦合（qfactor.py、coupling.py） ----------
  // Qe_S = g0 g1 / FBW，Qe_L = gN g_{N+1} / FBW
  function externalQ(g, fbw) {
    if (!(fbw > 0)) fail("FBW 必須 > 0");
    if (g.length < 3) fail("g 長度不夠");
    var n = g.length - 2;
    return { qeS: g[0] * g[1] / fbw, qeL: g[n] * g[n + 1] / fbw };
  }

  // 正規化 M_{k,k+1} = 1/√(g_k g_{k+1})，實際 k = M·FBW
  function couplingList(g, fbw) {
    if (!(fbw > 0)) fail("FBW 必須 > 0");
    var n = g.length - 2;
    if (n < 1) fail("g 長度不夠");
    var out = [];
    for (var i = 0; i < n - 1; i++) {
      var m = 1 / Math.sqrt(g[i + 1] * g[i + 2]);
      out.push({ i: i + 1, M: m, k: m * fbw });
    }
    return out;
  }

  // ---------- SIW 尺寸（siw.py） ----------
  function dielectricWavelength(f, er) {
    pos("f", f); checkEr(er);
    return C0 / (f * Math.sqrt(er));
  }

  function wEff(W, d, p, meth) {
    pos("W", W); pos("d", d); pos("p", p);
    var m = method(meth || "cassivi"), we;
    if (m === "cassivi") we = W - (d * d) / (0.95 * p);
    else we = W - 1.08 * (d * d) / p + 0.1 * (d * d) / W;
    if (!(we > 0)) fail("算出的 W_eff = " + we + " ≤ 0，請檢查 W、d、p 是否合理（W 太窄或孔太大）");
    return we;
  }

  function wFromWeff(we, d, p, meth) {
    pos("W_eff", we); pos("d", d); pos("p", p);
    var m = method(meth || "cassivi");
    if (m === "cassivi") return we + (d * d) / (0.95 * p);
    var a = 1.08 * (d * d) / p, b = 0.1 * (d * d), s = we + a, disc = s * s - 4.0 * b;
    if (disc < 0) fail("Yan 公式反解的判別式為負，W_eff、d、p 可能不合理");
    var W = 0.5 * (s + Math.sqrt(disc));
    if (!(W > 0)) fail("Yan 反解得到 W = " + W + " ≤ 0");
    return W;
  }

  function fTeM0n(Weff, Leff, er, m, n) {
    pos("W_eff", Weff); pos("L_eff", Leff); checkEr(er);
    m = (m === undefined) ? 1 : m; n = (n === undefined) ? 1 : n;
    if (!(m >= 1) || !(n >= 1)) fail("模態指數 m、n 必須是 ≥ 1 的整數，目前是 m=" + m + ", n=" + n);
    var k = Math.sqrt(Math.pow(m / Weff, 2) + Math.pow(n / Leff, 2));
    return C0 / (2.0 * Math.sqrt(er)) * k;
  }

  function fcTe10(Weff, er) {
    pos("W_eff", Weff); checkEr(er);
    return C0 / (2.0 * Weff * Math.sqrt(er));
  }

  function wEffFromFc(fc, er) {
    pos("fc", fc); checkEr(er);
    return C0 / (2.0 * fc * Math.sqrt(er));
  }

  function guideWidth(fc, er, d, p, meth) {
    var we = wEffFromFc(fc, er);
    return { W_eff: we, W: wFromWeff(we, d, p, meth), fc: fc };
  }

  // 通孔規則：d < λg/5、p ≤ 2d、（可選）p/λc < 0.25；λg 取介質波長
  function checkVias(d, p, f, er, Weff) {
    pos("d", d); pos("p", p); pos("f", f); checkEr(er);
    var lg = dielectricWavelength(f, er);
    var dOk = d < (lg / 5.0), pOk = p <= (2.0 * d);
    var res = {
      lambda_g: lg, d_over_lambda_g: d / lg, d_lt_lambda_g_over_5: dOk,
      p_over_d: p / d, p_le_2d: pOk,
      lambda_c: null, p_over_lambda_c: null, p_lt_025_lambda_c: null
    };
    var extraOk = true;
    if (Weff !== null && Weff !== undefined) {
      pos("W_eff", Weff);
      var lc = 2.0 * Weff, ratio = p / lc, bg = ratio < 0.25;
      res.lambda_c = lc; res.p_over_lambda_c = ratio; res.p_lt_025_lambda_c = bg;
      extraOk = bg;
    }
    res.ok = !!(dOk && pOk && extraOk);
    return res;
  }

  // ---------- 損耗與 Q（siw_loss.py） ----------
  function skinDepth(f, sigma) {
    sigma = (sigma === undefined) ? SIGMA_COPPER : sigma;
    pos("f", f); pos("sigma", sigma);
    return 1.0 / Math.sqrt(Math.PI * f * MU0 * sigma);
  }
  function surfaceResistance(f, sigma) {
    sigma = (sigma === undefined) ? SIGMA_COPPER : sigma;
    pos("f", f); pos("sigma", sigma);
    return Math.sqrt(Math.PI * f * MU0 / sigma);
  }
  function hammerstad(rms, delta) {
    if (rms < 0) fail("RMS 粗糙度不能為負，目前是 " + rms);
    pos("delta", delta);
    var x = rms / delta;
    return 1.0 + (2.0 / Math.PI) * Math.atan(1.4 * x * x);
  }

  // Pozar 式 (6.46)：矩形腔 TE10l 導體損耗 Qc；a=W_eff、b=h、d=L_eff
  function qcTe10l(a, b, d, er, l, sigma, rough, f, mur) {
    er = (er === undefined) ? 1.0 : er; l = (l === undefined) ? 1 : l;
    sigma = (sigma === undefined) ? SIGMA_COPPER : sigma;
    rough = rough || 0.0; mur = (mur === undefined) ? 1.0 : mur;
    pos("a", a); pos("b", b); pos("d", d); pos("sigma", sigma); pos("mur", mur); checkEr(er);
    if (rough < 0) fail("RMS 粗糙度不能為負，目前是 " + rough);
    if (!(l >= 1) || Math.floor(l) !== l) fail("模態指數 l 必須是 ≥ 1 的整數，目前是 " + l);
    if (f === null || f === undefined) f = fTeM0n(a, d, er, 1, l);
    pos("f", f);
    var k = 2.0 * Math.PI * f * Math.sqrt(mur * er) / C0;
    var eta = ETA0 * Math.sqrt(mur / er);
    var rs = surfaceResistance(f, sigma);
    if (rough > 0) rs *= hammerstad(rough, skinDepth(f, sigma));
    var num = Math.pow(k * a * d, 3) * b * eta;
    var den = 2.0 * Math.PI * Math.PI * rs * (
      2.0 * l * l * Math.pow(a, 3) * b + 2.0 * b * Math.pow(d, 3) +
      l * l * Math.pow(a, 3) * d + a * Math.pow(d, 3));
    return num / den;
  }

  function qdDielectric(tanDelta) {
    pos("tan_delta", tanDelta);
    return 1.0 / tanDelta;
  }

  // 1/Qu = 1/Qc (+1/Qd) (+1/Qr)
  function combineQ(qc, qd, qr) {
    pos("Q", qc);
    var inv = 1 / qc;
    [qd, qr].forEach(function (q) {
      if (q !== null && q !== undefined) { pos("Q", q); inv += 1 / q; }
    });
    return 1 / inv;
  }

  function cavityQ(a, b, d, er, tanDelta, l, sigma, rough, qr) {
    l = (l === undefined) ? 1 : l;
    sigma = (sigma === undefined) ? SIGMA_COPPER : sigma;
    rough = rough || 0.0;
    var f0 = fTeM0n(a, d, er, 1, l);
    var qc = qcTe10l(a, b, d, er, l, sigma, rough, f0, 1.0);
    var qd = (!(tanDelta > 0)) ? null : qdDielectric(tanDelta);
    var qu = combineQ(qc, qd, (qr === undefined ? null : qr));
    return {
      f0: f0, Rs: surfaceResistance(f0, sigma),
      K_sr: hammerstad(rough, skinDepth(f0, sigma)),
      Qc: qc, Qd: qd, Qr: (qr === undefined ? null : qr), Qu: qu
    };
  }

  // 由通孔中心距 W、L 與 d、p 換算 W_eff、L_eff，再算 Qu
  function siwCavityQ(h, er, tanDelta, W, L, d, p, meth, l, sigma, rough, qr) {
    pos("h", h);
    var we = wEff(W, d, p, meth), le = wEff(L, d, p, meth);
    var r = cavityQ(we, h, le, er, tanDelta, l, sigma, rough, qr);
    r.W_eff = we; r.L_eff = le;
    return r;
  }

  // Cohn：IL ≈ 4.343 Σg_i / (Qu FBW) [dB]
  function insertionLoss(qu, fbw, g) {
    if (!(qu > 0) || !(fbw > 0)) fail("Q_u 與 FBW 必須 > 0");
    if (g.length < 3) fail("g 長度不夠");
    var s = 0;
    for (var i = 1; i < g.length - 1; i++) s += g[i];
    return 4.343 * s / (qu * fbw);
  }

  return {
    C0: C0, SIGMA_COPPER: SIGMA_COPPER,
    butterworthG: butterworthG, chebyshevG: chebyshevG, listG: listG,
    externalQ: externalQ, couplingList: couplingList,
    dielectricWavelength: dielectricWavelength, wEff: wEff, wFromWeff: wFromWeff,
    fTeM0n: fTeM0n, fcTe10: fcTe10, wEffFromFc: wEffFromFc, guideWidth: guideWidth,
    checkVias: checkVias,
    skinDepth: skinDepth, surfaceResistance: surfaceResistance, hammerstad: hammerstad,
    qcTe10l: qcTe10l, qdDielectric: qdDielectric, combineQ: combineQ,
    cavityQ: cavityQ, siwCavityQ: siwCavityQ, insertionLoss: insertionLoss
  };
});
