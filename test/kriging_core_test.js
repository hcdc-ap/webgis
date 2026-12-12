const assert = require('assert'); const K = require('../kriging-core.js'); const I = require('../idw-core.js');
let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
// --- mô hình variogram
const M = { type: 'spherical', nugget: 0.2, psill: 0.8, range: 1000 };
assert.strictEqual(K.gammaModel(M, 0), 0); assert.ok(Math.abs(K.gammaModel(M, 1000) - 1.0) < 1e-12 && Math.abs(K.gammaModel(M, 5000) - 1.0) < 1e-12, 'đạt sill tại range');
assert.ok(K.gammaModel(M, 1e-3) > 0.19, 'nugget có hiệu lực khi h>0'); assert.ok(K.gammaModel(M, 300) < K.gammaModel(M, 600));
const E = { type: 'exponential', nugget: 0, psill: 1, range: 1000 }; assert.ok(Math.abs(K.gammaModel(E, 1000) - (1 - Math.exp(-3))) < 1e-12);
// --- giải hệ
assert.deepStrictEqual(K.solve([[2, 0], [0, 4]], [2, 8]).map((x) => +x.toFixed(9)), [1, 2]); assert.strictEqual(K.solve([[1, 1], [2, 2]], [1, 2]), null);
// --- dữ liệu: trường trơn + nhiễu, có điểm trùng vị trí
const pts = []; for (let i = 0; i < 500; i++) { const la = 10.6 + rnd() * 0.25, ln = 106.5 + rnd() * 0.25; pts.push({ lat: la, lng: ln, v: Math.sin((la - 10.6) * 25) * 0.5 + (ln - 106.5) * 2 + (rnd() - 0.5) * 0.15 }); }
for (let i = 0; i < 40; i++) pts.push({ ...pts[i], v: pts[i].v + 0.01 }); // trùng vị trí (như điểm tọa độ tâm phường)
const prep = K.prepare(pts); assert.strictEqual(prep.pts.length, 500, 'gộp điểm trùng vị trí'); assert.ok(prep.pts.slice(0, 40).every((p) => p.n === 2));
const ev = K.empiricalVariogram(prep.pts); assert.ok(ev.bins.length >= 6); assert.ok(ev.bins[0].gamma < ev.bins[ev.bins.length - 1].gamma, 'γ tăng theo khoảng cách');
const model = K.fitModel(ev.bins); assert.ok(model && model.psill > 0 && model.nugget >= 0 && model.range > 0, JSON.stringify(model));
assert.ok(model.nugget < model.psill, 'nhiễu nhỏ hơn cấu trúc không gian: ' + JSON.stringify(model));
// --- tính chất kriging: nội suy đúng tại điểm dữ liệu, trường hằng -> hằng, phương sai tăng khi xa dữ liệu
const corner0 = pts.filter((p) => p.lat < 10.7 && p.lng < 106.6);
const q = prep.pts[5]; const atData = K.krigeAt(prep.pts, model, { x: q.x, y: q.y }, 16, -1); assert.ok(Math.abs(atData.est - q.v) < 1e-6 && atData.variance < 1e-6, 'kriging là nội suy đúng (σ²=0 tại điểm dữ liệu)');
const cst = prep.pts.map((p) => ({ ...p, v: 3.5 })); const rc = K.krigeAt(cst, model, { x: q.x + 500, y: q.y + 300 }, 16, -1); assert.ok(Math.abs(rc.est - 3.5) < 1e-9, 'tổng trọng số = 1 (không chệch)');
const far1 = K.krigeAt(prep.pts, model, { x: q.x + 800, y: q.y }, 16, -1).variance, far2 = K.krigeAt(prep.pts, model, { x: q.x + 80000, y: q.y }, 16, -1).variance;
assert.ok(far2 > far1, 'xa dữ liệu -> sai số lớn hơn');
// chỉ số 'chưa giải thích' ở ô xa dữ liệu phải = 1, sát điểm dữ liệu phải ≈ 0
const rr = K.analyze(corner0, [{ lat: 10.9, lng: 106.9 }, { lat: corner0[3].lat, lng: corner0[3].lng }], { relVarThreshold: 0.5 }); assert.ok(rr.cells[0].relVar > 0.95 && rr.cells[1].relVar < 0.05, JSON.stringify(rr.cells.map((c) => c.relVar))); assert.ok(far2 <= model.nugget + model.psill + 1e-6 + 1.0 * (model.nugget + model.psill), 'sai số xa dữ liệu ~ sill');
// --- leave-one-out: kriging tốt hơn nền và (với nhiễu) không kém IDW; z chuẩn hóa hợp lý
const cv = K.looCV(prep.pts, model, 16); assert.ok(cv.skillScore > 0.7, 'skill ' + cv.skillScore); assert.ok(Math.abs(cv.zMean) < 0.2 && cv.zVar > 0.3 && cv.zVar < 3, 'z: ' + cv.zMean + ' / ' + cv.zVar);
const cvIdw = I.looCV(pts, { power: 2, k: 12 }); assert.ok(cv.rmse <= cvIdw.rmse * 1.05, 'kriging ' + cv.rmse.toFixed(4) + ' vs IDW ' + cvIdw.rmse.toFixed(4));
// --- k-fold có khớp lại variogram: vẫn tốt hơn nền, không khác quá xa LOO; mọi fold khớp được
const cv5 = K.cvRefit(prep.pts, 16, 5); assert.strictEqual(cv5.nFoldsFailed, 0); assert.strictEqual(cv5.n, prep.pts.length); assert.ok(cv5.skillScore > 0.6 && cv5.skillScore < 1, 'skill 5-fold ' + cv5.skillScore);
assert.deepStrictEqual(K.cvRefit(prep.pts, 16, 5).rmse, cv5.rmse, 'xác định (seed cố định)');
// --- phân tích vùng mù: dữ liệu chỉ ở góc -> ô xa là mù; mặt nạ dân cư loại ô thưa; thiếu mật độ khi bật mặt nạ -> không mù
const corner = pts.filter((p) => p.lat < 10.7 && p.lng < 106.6); const gr = I.makeGrid({ minLat: 10.6, maxLat: 10.9, minLng: 106.5, maxLng: 106.8 }, 1500);
const res = K.analyze(corner, gr.cells, { relVarThreshold: 0.5 }); assert.ok(!res.error, res.error);
assert.ok(res.nBlind > 0 && res.nBlind < res.nCells && res.nPriority <= res.nBlind); const byD = res.cells.filter((c) => c.blind).map((c) => c.d1), byN = res.cells.filter((c) => !c.blind).map((c) => c.d1);
assert.ok(byD.reduce((a, b) => a + b, 0) / byD.length > byN.reduce((a, b) => a + b, 0) / byN.length, 'ô mù xa điểm dữ liệu hơn ô không mù');
assert.strictEqual(K.analyze(corner, gr.cells.map((c) => ({ ...c, density: 10 })), { minDensity: 1000 }).nBlind, 0);
assert.strictEqual(K.analyze(corner, gr.cells, { minDensity: 1000 }).nBlind, 0);
assert.ok(K.analyze(corner, gr.cells, { relVarThreshold: 0.9 }).nBlind <= res.nBlind, 'ngưỡng cao hơn -> ít ô mù hơn');
assert.ok(K.analyze(pts.slice(0, 5), gr.cells, {}).error, 'quá ít điểm -> báo lỗi, không đoán');
console.log('kriging_core_test OK: model', JSON.stringify({ t: model.type, c0: +model.nugget.toFixed(4), c: +model.psill.toFixed(4), a: Math.round(model.range) }), 'skill', cv.skillScore.toFixed(2), 'rmse K/IDW', cv.rmse.toFixed(3) + '/' + cvIdw.rmse.toFixed(3), 'mù', res.nBlind + '/' + res.nCells);
