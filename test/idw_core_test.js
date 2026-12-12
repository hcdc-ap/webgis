const assert = require('assert'); const I = require('../idw-core.js');
// khoảng cách
assert.ok(Math.abs(I.distM(10, 106, 11, 106) - 111195) < 200, '1° vĩ độ ≈ 111,2 km');
assert.ok(Math.abs(I.distM(10.8, 106, 10.8, 107) - 111195 * Math.cos(10.8 * Math.PI / 180)) < 300);
// IDW: trùng điểm -> đúng giá trị; giữa 2 điểm đối xứng -> trung bình; gần điểm nào nghiêng về điểm đó
const P = [{ lat: 10, lng: 106, v: 0 }, { lat: 10, lng: 106.02, v: 1 }];
const o = { power: 2, k: 12 };
assert.strictEqual(I.idwAt(P, 10, 106, o, -1).est, 0);
assert.ok(Math.abs(I.idwAt(P, 10, 106.01, o, -1).est - 0.5) < 1e-9);
assert.ok(I.idwAt(P, 10, 106.005, o, -1).est < 0.2 && I.idwAt(P, 10, 106.015, o, -1).est > 0.8);
assert.deepStrictEqual(I.idwAt([], 10, 106, o, -1), { est: null, d1: null });
// k nhỏ chỉ dùng k điểm gần nhất
const Q = [{ lat: 10, lng: 106, v: 10 }, { lat: 10, lng: 106.001, v: 20 }, { lat: 10, lng: 107, v: 1000 }];
assert.ok(I.idwAt(Q, 10, 106.0005, { power: 2, k: 2 }, -1).est < 21);
// leave-one-out: trường trơn tuyến tính => IDW tốt hơn dự đoán nền; nhiễu thuần => không tốt hơn nền
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const smooth = [], noise = [];
for (let i = 0; i < 300; i++) { const la = 10.6 + rnd() * 0.3, ln = 106.5 + rnd() * 0.3; smooth.push({ lat: la, lng: ln, v: (la - 10.6) / 0.3 }); noise.push({ lat: la, lng: ln, v: rnd() }); }
const cs = I.looCV(smooth, o), cn = I.looCV(noise, o);
assert.ok(cs.skillScore > 0.7, 'trường trơn: skill ' + cs.skillScore); assert.ok(cn.skillScore < 0.1, 'nhiễu: skill ' + cn.skillScore);
// lưới + phân tích vùng mù: điểm tập trung góc trái dưới, R cao ở phía trên-phải của cụm
const grid = I.makeGrid({ minLat: 10.6, maxLat: 10.9, minLng: 106.5, maxLng: 106.8 }, 1000);
assert.ok(grid.cells.length > 800 && grid.cells.length < 1200, 'số ô ~ 33km×33km/1km² = ' + grid.cells.length);
const pts = smooth.filter((p) => p.lat < 10.7 && p.lng < 106.6).map((p) => ({ ...p, v: p.lat > 10.65 ? 0.9 : 0.1 }));
const res = I.analyze(pts, grid.cells, { blindDistM: 2000 });
assert.strictEqual(res.nCells, grid.cells.length);
const near = res.cells.filter((c) => c.d1 <= 2000), far = res.cells.filter((c) => c.d1 > 2000);
assert.ok(near.every((c) => !c.blind) && far.every((c) => c.blind), 'mù ⇔ d1 > D');
assert.ok(res.nBlind > 0 && res.nPriority <= res.nBlind);
assert.ok(res.cells.filter((c) => c.priority).every((c) => c.est >= res.rThreshold));
// mặt nạ dân cư: ô thưa dân không bị coi là mù
const masked = I.analyze(pts, grid.cells.map((c) => ({ ...c, density: 10 })), { blindDistM: 2000, minDensity: 1000 });
assert.strictEqual(masked.nBlind, 0);
// bật mặt nạ mà ô thiếu mật độ -> không tính là mù (không để lọt)
assert.strictEqual(I.analyze(pts, grid.cells, { blindDistM: 2000, minDensity: 1000 }).nBlind, 0);
// RMSE nền = 0 -> skill null, không NaN
assert.strictEqual(I.looCV(Array.from({ length: 5 }, (_, i) => ({ lat: 10 + i * 0.01, lng: 106, v: 0 })), o).skillScore, null);
// ngưỡng D tăng -> số ô mù không tăng
assert.ok(I.analyze(pts, grid.cells, { blindDistM: 5000 }).nBlind <= res.nBlind);
const q = I.nnDistanceQuantiles(pts, [0.5, 0.9]); assert.ok(q[0] > 0 && q[1] >= q[0]);
console.log('idw_core_test OK: LOO skill trơn=' + cs.skillScore.toFixed(2) + ' nhiễu=' + cn.skillScore.toFixed(2) + ', ô=' + grid.cells.length + ', mù=' + res.nBlind + ', ưu tiên=' + res.nPriority);
