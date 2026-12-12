// Đối chiếu AHPCore.kametDecision với từng dòng Bảng 1.3 của đề cương.
const { kametDecision: d } = require('../ahp-core.js');
const cases = [
  // [mqi, qqi, vqi, kỳ vọng, mô tả]
  [4.2, 0.5, 14.9, 'giu_lai', 'dòng 1: chấp nhận'],
  [4.2, 0.5, 15, 'vong_sau', 'dòng 2: Vqi>=15 -> vòng sau'],
  [4.2, 0.8, 5, 'vong_sau', 'dòng 3: Qqi>0,5 -> vòng sau'],
  [3.2, 0.5, 15, 'loai', 'dòng 4: loại (Vqi<=15)'],
  [3.2, 0.8, 5, 'vong_sau', 'Mqi<3,5 nhưng chuyên gia chia rẽ -> không loại ngay'],
  [3.2, 0.5, 40, 'vong_sau', 'Mqi<3,5, Vqi>15 -> vòng sau'],
  [4.2, 0.5, null, 'giu_lai', 'vòng 1 (chưa có Vqi): chấp nhận ngay'],
  [3.2, 0.5, null, 'loai', 'vòng 1: loại ngay'],
  [4.2, 1.0, null, 'vong_sau', 'vòng 1 chưa đồng thuận'],
  [null, null, null, 'vong_sau', 'không có dữ liệu'],
];
let bad = 0;
cases.forEach(([m, q, v, exp, t]) => { const g = d(m, q, v); if (g !== exp) { bad++; console.log('❌', t, g, '!=', exp); } });
if (bad) process.exit(1); console.log('✅ kamet_rules_test: khớp Bảng 1.3');
