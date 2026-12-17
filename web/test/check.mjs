// 用同一份 cases.json 在 Node 算出 rfcalc.js 的結果，和 expected.json 裡的固定參考值比對
// （相對容差 1e-6）。另外先檢查幾個已知的參考值（Chebyshev 0.1 dB 的 g 值）。
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const R = require(join(here, "..", "rfcalc.js"));
const cases = JSON.parse(readFileSync(join(here, "cases.json"), "utf8"));
const expected = JSON.parse(readFileSync(join(here, "expected.json"), "utf8"));
const tol = 1e-6;

// 攤平成 {名稱: 數字}；布林轉 0/1；null 略過
function put(out, key, v) {
  if (v === null || v === undefined) return;
  out[key] = typeof v === "boolean" ? (v ? 1 : 0) : v;
}
function putG(out, g) { g.forEach((v, i) => put(out, "g" + i, v)); }
function putObj(out, o) { for (const k of Object.keys(o)) put(out, k, o[k]); }

const fns = {
  butterworth_g: (a) => { const o = {}; putG(o, R.butterworthG(a.n)); return o; },
  chebyshev_g: (a) => { const o = {}; putG(o, R.chebyshevG(a.n, a.ripple_db)); return o; },
  coupling: (a) => {
    const g = R.listG(a.n, a.response, a.ripple_db), o = {};
    putG(o, g);
    const q = R.externalQ(g, a.fbw);
    put(o, "qeS", q.qeS); put(o, "qeL", q.qeL);
    R.couplingList(g, a.fbw).forEach((c) => { put(o, "M" + c.i, c.M); put(o, "k" + c.i, c.k); });
    return o;
  },
  w_eff: (a) => ({ w_eff: R.wEff(a.W, a.d, a.p, a.method) }),
  w_from_weff: (a) => ({ W: R.wFromWeff(a.we, a.d, a.p, a.method) }),
  guide_width: (a) => { const o = {}; putObj(o, R.guideWidth(a.fc, a.er, a.d, a.p, a.method)); return o; },
  f_te_m0n: (a) => ({ f: R.fTeM0n(a.W_eff, a.L_eff, a.er, a.m, a.n) }),
  fc_te10: (a) => ({ fc: R.fcTe10(a.W_eff, a.er) }),
  w_eff_from_fc: (a) => ({ W_eff: R.wEffFromFc(a.fc, a.er) }),
  check_vias: (a) => { const o = {}; putObj(o, R.checkVias(a.d, a.p, a.f, a.er, a.W_eff)); return o; },
  siw_cavity_q: (a) => {
    const o = {};
    putObj(o, R.siwCavityQ(a.h, a.er, a.tan_delta, a.W, a.L, a.d, a.p, a.method,
                           a.l, a.sigma, a.roughness_rms, a.qr));
    return o;
  },
  filter_il: (a) => {
    const g = R.listG(a.n, a.response, a.ripple_db);
    return { il: R.insertionLoss(a.qu, a.fbw, g) };
  },
};

// 已知參考值（4 位小數）
let bad = 0;
function near(x, y, t, label) {
  if (!(Math.abs(x - y) <= t)) { console.error("參考值不符 " + label + ": " + x + " vs " + y); bad++; }
}
const g5 = R.chebyshevG(5, 0.1), g3 = R.chebyshevG(3, 0.1);
near(g5[1], 1.1468, 5e-5, "N=5 g1");
near(g3[1], 1.0316, 5e-5, "N=3 g1");
near(g3[2], 1.1474, 5e-5, "N=3 g2");
near(g3[3], 1.0316, 5e-5, "N=3 g3");
const b3 = R.butterworthG(3);
near(b3[1], 1, 1e-12, "BW N=3 g1"); near(b3[2], 2, 1e-12, "BW N=3 g2");

const results = {};
for (const c of cases) {
  if (!fns[c.fn]) { console.error("未知的 fn: " + c.fn); process.exit(1); }
  results[c.id] = fns[c.fn](c.args);
}

let count = 0, worst = 0;
const ids = new Set([...Object.keys(results), ...Object.keys(expected)]);
for (const cid of ids) {
  if (!(cid in results) || !(cid in expected)) { console.error("案例 id 不一致: " + cid); bad++; continue; }
  const a = results[cid], b = expected[cid];
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) {
    if (!(k in a) || !(k in b)) { console.error(cid + " 欄位不一致: " + k); bad++; continue; }
    const x = a[k], y = b[k];
    count++;
    const rel = x === y ? 0 : Math.abs(x - y) / Math.max(Math.abs(x), Math.abs(y));
    worst = Math.max(worst, rel);
    if (!(rel <= tol)) { console.error(`${cid}.${k}: JS=${x} 參考=${y} 相對誤差=${rel.toExponential(3)}`); bad++; }
  }
}
console.log(`比對 ${cases.length} 組、${count} 個數值，最大相對誤差 ${worst.toExponential(3)}，容差 ${tol}，失敗 ${bad}`);
process.exit(bad ? 1 : 0);
