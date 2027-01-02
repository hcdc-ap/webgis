// SPEC-019: pipeline.js thật với DOM/Supabase giả. Mở bảng: tự chấm điểm + kiểm chứng, nhưng không tự chốt KAMET/trọng số.
const fs = require('fs'), vm = require('vm'), assert = require('assert');
const CG = ['CG01', 'CG02', 'CG03', 'CG04', 'CG05', 'CG06', 'CG07', 'CG08'], items = ['KN01', 'KN02'].map((m) => ({ ma_tieu_chi: m }));
async function mo({ tt, w, chot = true }) {
  const goi = [], runs = [], el = {}, t = (n) => new Date(Date.UTC(2027, 0, n)).toISOString(); let r = 0;
  const bang = { delphi_experts: CG.map((m) => ({ ma_chuyen_gia: m, active: true })), delphi_criteria: items.map((i) => ({ ma_tieu_chi: i.ma_tieu_chi, nhom: 'KN', trang_thai: tt })),
    ahp_submissions: tt === 'giu_lai' ? CG.map((m) => ({ ma_chuyen_gia: m, ma_tran_key: 'KN', items, cr: 0.05, lan_nop: 1, thoi_gian: t(1) })) : [], criteria_weights: w ? [{ updated_at: t(2) }] : [], analysis_runs: runs, research_datasets: [{ chot_ahp_luc: chot ? t(0) : null, danh_sach_ahp: { tieu_chi: items.map((i) => ({ ma: i.ma_tieu_chi, giu: true })) } }] };
  const q = (n) => { const p = { data: bang[n], error: null, count: r }; const o = { then: (f, g) => Promise.resolve(p).then(f, g) }; ['select', 'order', 'limit', 'not', 'eq'].forEach((k) => { o[k] = () => o; }); return o; };
  const ham = (n, f) => async () => { goi.push(n); if (f) f(); return true; };
  const c = { console, Date, Promise, Set, Object, String, setTimeout, PipelineCore: require('../pipeline-core.js'), document: { getElementById: (i) => (el[i] = el[i] || { style: {}, innerHTML: '' }) }, supabaseClient: { from: q },
    fetchAllRows: async () => [1, 2].flatMap((v) => CG.flatMap((m) => items.map((i) => ({ ma_chuyen_gia: m, vong: v, ma_tieu_chi: i.ma_tieu_chi })))), showToast() {},
    loadKametAnalysis: ham('kamet'), commitKametResults: ham('CHOT'), loadAhpAggregate: ham('ahp'), saveCriteriaWeights: ham('LUU'), runAggregateSamplesToPoints: ham('gop'),
    runRiskScoring: ham('cham', () => { r = 5; runs.push({ run_time: t(3), mo_ta: 'Module 3' }); }), runStatisticalValidation: ham('kiemchung', () => runs.push({ run_time: t(4), mo_ta: 'Module 4' })) };
  c.window = c; vm.runInNewContext(fs.readFileSync(__dirname + '/../pipeline.js', 'utf8'), c); await c.openPipelineModal(); return { goi, buoc: el['pl-next'].innerHTML, nut: el['pl-run'].disabled };
}
(async () => {
  let k = await mo({ tt: 'ung_vien' }); assert.deepStrictEqual(k.goi, []); assert.ok(/8\/8 phiếu/.test(k.buoc)); assert.strictEqual(k.nut, false);
  k = await mo({ tt: 'giu_lai' }); assert.deepStrictEqual(k.goi, [], 'chờ lưu trọng số thì dừng');
  k = await mo({ tt: 'giu_lai', w: true }); assert.deepStrictEqual(k.goi, ['gop', 'cham', 'kiemchung']); assert.ok(/Xuất kết quả/.test(k.buoc));
  k = await mo({ tt: 'giu_lai', w: true, chot: false }); assert.deepStrictEqual(k.goi, [], 'chưa chốt danh sách AHP thì không chạy tiếp'); assert.ok(/chốt danh sách/.test(k.buoc));
  console.log('✅ pipeline_ui_smoke: tất cả đạt');
})().catch((e) => { console.error(e); process.exit(1); });
