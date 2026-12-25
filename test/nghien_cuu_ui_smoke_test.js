// SPEC-018 đợt 2: khối giao diện 2026 trong app.js (Supabase, Swal giả). Kiểm: không đọc kết cục, khóa đúng dữ liệu đã chấm.
const assert = require('assert'), fs = require('fs'), vm = require('vm'), path = require('path'), goc = path.join(__dirname, '..');
const src = fs.readFileSync(path.join(goc, 'app.js'), 'utf8').replace(/\r\n/g, '\n'), a = src.indexOf("const NC_BO = 'nk2026'"), b = src.indexOf('/**', src.indexOf('function ncKhoa()')), khoi = src.slice(a, b);
assert.ok(a > 0 && b > a); assert.ok(!/water_reports|hl_vs|khong_dat|monitoring_points|point_attributes/.test(khoi), 'khoi 2026 khong duoc doc ket cuc');
const css = fs.readFileSync(path.join(goc, 'style.css'), 'utf8'), lop = (r) => Number(r.exec(css)[1]);
assert.ok(lop(/\.swal2-container \{\s*z-index: (\d+)/) > lop(/z-index: (\d+) !important; \/\* Phải có !important để đè lớp bản đồ/), 'hop hoi phai nam tren cua so');
const el = {}, bao = [], rpc = []; let chon = [], cho = [], khoa = null, swal = [], csv = '';
const diem = Array.from({ length: 10 }, (_, i) => ({ diem_id: 'NK26-' + i, vi_tri_mang: ['Đầu', 'Giữa', 'Cuối'][i % 3], mat_do_dan_cu: i * 100, vung_mu: false, uoc_luong: [], cap_nhat: '2027-01-0' + (1 + i % 3) }));
const bang = { criteria_weights: [['HQ01', 0.4], ['KN01', 0.6]].map(([ma_tieu_chi, w_toan_cuc]) => ({ ma_tieu_chi, w_toan_cuc })), delphi_criteria: [{ ma_tieu_chi: 'KN01', bat_buoc: true, trang_thai: 'giu_lai' }, { ma_tieu_chi: 'HQ01', bat_buoc: true, trang_thai: 'giu_lai' }, { ma_tieu_chi: 'KN02', bat_buoc: true, trang_thai: 'loai' }] };
const q = (d) => { const o = { select: () => o, eq: () => o, is: () => o, order: () => o, maybeSingle: async () => ({ data: d }), then: (r) => r({ data: d }) }; return o; };
const g = { console: { error() {} }, setTimeout, Date, Blob: class { constructor(x) { csv = x[0]; } }, URL: { createObjectURL: () => '' }, ScoringCore: require('../scoring-core.js'), AHPCore: require('../ahp-core.js'), PlannerCore: require('../planner-core.js'), escapeHtml: (x) => String(x).replace(/</g, '&lt;'), showToast: (t, m) => bao.push([t, m]),
  Swal: { fire: async (o) => { const v = swal.shift(); if (v === undefined) return { isConfirmed: false }; if (!o.input) return { isConfirmed: true }; const l = o.inputValidator(v); if (l) { bao.push(['chan', l]); return { isConfirmed: false }; } return { isConfirmed: true, value: v }; } },
  document: { getElementById: (i) => (el[i] = el[i] || {}), querySelectorAll: (s) => s === '.nc-td' ? chon : [], createElement: () => ({ click() {} }) }, fetchAllRows: async () => diem,
  supabaseClient: { from: (t) => q(t === 'research_locks' ? khoa : t === 'research_datasets' ? { nguong_ap_luc_m: null } : bang[t]), rpc: async (h, p) => { if (h === 'research_toado_cho') return { data: cho }; rpc.push([h, p]); if (h === 'research_lock') khoa = { id: 'L', sha256: 'ab', nguoi_lap: '<b>x', nguoi_tham_du: 'Y', locked_at: '2027-01-01' }; if (h === 'research_unlock') khoa = null; return { data: { n: 10, BP01: 0 } }; } } };
vm.createContext(g); vm.runInContext(khoi, g);
const nghi = () => new Promise((r) => setTimeout(r, 5));
(async () => {
  await g.ncHienKhoa(); assert.match(el['nc-ket-qua'].innerHTML, /Chưa khóa/);
  await g.ncKhoa(); assert.match(bao.pop()[1], /chấm thử/); assert.strictEqual(rpc.length, 0);
  await g.ncChamThu(); assert.match(el['nc-ket-qua'].innerHTML, /<b>10\/10<\/b>/); assert.match(el['nc-ket-qua'].innerHTML, /XR01/); assert.ok(!/KN01|NaN|undefined/.test(el['nc-ket-qua'].innerHTML));
  await g.ncXuatCsv(); assert.strictEqual(csv.trim().split('\n').length, 14); assert.ok(!/NaN|undefined/.test(csv));
  swal = ['ab']; await g.ncKhoa(); assert.strictEqual(rpc.length, 0); bao.length = 0;
  swal = ['Nguoi A']; await g.ncKhoa(); await nghi(); assert.strictEqual(rpc[0][0], 'research_lock'); const p = rpc[0][1];
  assert.strictEqual(p.p_cap_nhat, '2027-01-03'); assert.strictEqual(p.p_diem.length, 10); assert.deepStrictEqual({ ...p.p_payload.trong_so }, { HQ01: 0.4, KN01: 0.6 }); assert.ok(!('diem' in p.p_payload) && p.p_payload.nguong_kamet.icvi === 0.78 && p.p_payload.jenks_r_nc.length === 2 && p.p_payload.chuan_hoa.HQ01.max === 900);
  assert.match(el['nc-ket-qua'].innerHTML, /Đang khóa[\s\S]*&lt;b>x/); assert.match(el['nc-khoa'].innerHTML, /Hủy khóa/);
  swal = ['ngan']; await g.ncKhoa(); assert.strictEqual(rpc.length, 1); swal = ['Sửa ngưỡng áp lực']; await g.ncKhoa(); assert.strictEqual(rpc[1][0], 'research_unlock');
  swal = ['8,5']; await g.ncTinhTieuChi(); assert.strictEqual(rpc[2][1].p_nguong_ap_luc_m, 8.5); swal = ['']; await g.ncTinhTieuChi(); assert.strictEqual(rpc[3][1].p_nguong_ap_luc_m, null);
  bang.delphi_criteria[2].trang_thai = 'giu_lai'; bao.length = 0; await g.ncChamThu(); assert.match(bao[0][1], /chưa khớp/);
  // duyệt tọa độ: địa chỉ thoát HTML, bắt buộc căn cứ/lý do, chỉ gửi điểm đã chọn
  cho = [{ id: 7, diem_id: 'NK26-001', dia_chi: '<img>', xa_cu: 'Phường A', xa_moi: 'Phường B', lech_m: 1500.4, lat: 10.7, lng: 106.7, xac_nhan: 'Đúng – đã đo GPS tại vòi lấy mẫu' }, { id: 8, diem_id: 'NK26-002', dia_chi: null, xa_cu: null, xa_moi: 'Phường B', lech_m: 20, lat: 10.7, lng: 106.7, xac_nhan: null }];
  await g.ncToaDo(); const bangTd = el['nc-ket-qua'].innerHTML; assert.match(bangTd, /<b>2<\/b> đề xuất/); assert.match(bangTd, /&lt;img>/); assert.match(bangTd, /1500 \(trên 1 km\)/); assert.match(bangTd, /<td>Mức 1<\/td>/); assert.match(bangTd, /chưa đủ căn cứ/); assert.ok(!/undefined|NaN|<td>null/.test(bangTd));
  el['nc-td-muc'] = { value: '' }; el['nc-td-ghi-chu'] = { value: '' }; const truoc = rpc.length; bao.length = 0;
  await g.ncXuLyToaDo(true); assert.match(bao.pop()[1], /chưa chọn/); chon = [{ checked: true, value: '7' }, { checked: false, value: '8' }];
  await g.ncXuLyToaDo(false); assert.match(bao.pop()[1], /lý do/); el['nc-td-muc'].value = '1'; await g.ncXuLyToaDo(true); assert.match(bao.pop()[1], /căn cứ/);
  el['nc-td-ghi-chu'].value = 'GPS'; await g.ncXuLyToaDo(true); assert.strictEqual(rpc.length, truoc, 'bam Huy thi khong ghi');
  swal = [1]; await g.ncXuLyToaDo(true); assert.deepStrictEqual(JSON.parse(JSON.stringify(rpc.pop())), ['research_toado_duyet', { p_dataset: 'nk2026', p_ids: [7], p_duyet: true, p_ghi_chu: 'GPS', p_muc: 1 }]);
  cho = []; await g.ncToaDo(); assert.match(el['nc-ket-qua'].innerHTML, /Không có đề xuất/);
  diem[0].can_tinh_lai = true; bao.length = 0; await g.ncChamThu(); assert.match(bao[0][1], /Tính tiêu chí từ bản đồ/);
  console.log('✅ nghien_cuu_ui_smoke: tất cả đạt');
})().catch((e) => { console.error(e); process.exit(1); });
