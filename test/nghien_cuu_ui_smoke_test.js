// SPEC-018 đợt 2: khối giao diện 2026 trong app.js (Supabase, Swal giả). Kiểm: không đọc kết cục, khóa đúng dữ liệu đã chấm.
const assert = require('assert'), fs = require('fs'), vm = require('vm'), path = require('path'), goc = path.join(__dirname, '..');
const src = fs.readFileSync(path.join(goc, 'app.js'), 'utf8').replace(/\r\n/g, '\n'), a = src.indexOf("const NC_BO = 'nk2026'"), b = src.indexOf('/**', src.indexOf('function ncKhoa()')), kt = src.indexOf('/**', src.indexOf('function ncXuatKiemChung()')), khoi = src.slice(a, b);
assert.ok(a > 0 && b > a); assert.ok(!/water_reports|hl_vs|khong_dat|monitoring_points|point_attributes/.test(khoi), 'khoi 2026 khong duoc doc ket cuc');
const css = fs.readFileSync(path.join(goc, 'style.css'), 'utf8'), lop = (r) => Number(r.exec(css)[1]);
assert.ok(lop(/\.swal2-container \{\s*z-index: (\d+)/) > lop(/z-index: (\d+) !important; \/\* Phải có !important để đè lớp bản đồ/), 'hop hoi phai nam tren cua so');
const el = {}, bao = [], rpc = [], dvi = [{ diem_id: 'NK26-0', dia_chi: '=1', lat: 10.7, lng: 106.7, muc: 2, can_cu: 'Đúng đường' }, { diem_id: 'NK26-1', dia_chi: null, lat: 10.7, lng: 106.7, muc: null, can_cu: null }]; let xuat = null, nap = []; let lopXr = [], moKq = null, chayTk = null, luu = [], chon = [], cho = [], khoa = null, swal = [], csv = '';
const diem = Array.from({ length: 10 }, (_, i) => ({ diem_id: 'NK26-' + i, vi_tri_mang: ['Đầu', 'Giữa', 'Cuối'][i % 3], mat_do_dan_cu: i * 100, vung_mu: false, ma_xa: 'X' + (i % 5), muc_dinh_vi: 1, giap_ranh: i === 0, lat: 10.7, lng: 106.7, uoc_luong: [], cap_nhat: '2027-01-0' + (1 + i % 3) }));
const bang = { criteria_weights: [['HQ01', 0.4], ['KN01', 0.6]].map(([ma_tieu_chi, w_toan_cuc]) => ({ ma_tieu_chi, w_toan_cuc })), delphi_criteria: [{ ma_tieu_chi: 'KN01', bat_buoc: true, trang_thai: 'giu_lai' }, { ma_tieu_chi: 'HQ01', bat_buoc: true, trang_thai: 'giu_lai' }, { ma_tieu_chi: 'KN02', bat_buoc: true, trang_thai: 'loai' }] };
const q = (d) => { const o = { select: () => o, eq: () => o, is: () => o, order: () => o, maybeSingle: async () => ({ data: d }), then: (r) => r({ data: d }) }; return o; };
const g = { console: { error() {} }, setTimeout, Date, Blob: class { constructor(x) { csv = x[0]; } }, URL: { createObjectURL: () => '' }, ScoringCore: require('../scoring-core.js'), AHPCore: require('../ahp-core.js'), PlannerCore: require('../planner-core.js'), escapeHtml: (x) => String(x).replace(/</g, '&lt;'), showToast: (t, m) => bao.push([t, m]),
  Swal: { fire: async (o) => { const v = swal.shift(); if (v === undefined) return { isConfirmed: false }; if (!o.input) return { isConfirmed: true }; const l = o.inputValidator(v); if (l) { bao.push(['chan', l]); return { isConfirmed: false }; } return { isConfirmed: true, value: v }; } },
  document: { getElementById: (i) => (el[i] = el[i] || {}), querySelectorAll: (s) => s === '.nc-td' || s === '.nc-lop' ? chon : [], createElement: () => ({ click() {} }) }, fetchAllRows: async () => diem, sha256Hex: async () => 'h', stableStringify: JSON.stringify, runStatsInBrowser: async (p) => { chayTk = p; return kqGia(p); },
  loadLib: async () => {}, XLSX: { utils: { json_to_sheet: (x) => { xuat = x; return {}; }, book_new: () => ({}), book_append_sheet() {}, sheet_to_json: () => nap }, writeFile() {}, read: () => ({ Sheets: { Muc_dinh_vi: {} } }) },
  L: { map: () => ({ setView() { return this; } }), tileLayer: () => ({ addTo() {} }), circleMarker: () => ({ bindPopup(x) { bao.push(['ghim', x]); return this; }, addTo() {} }) },
  supabaseClient: { auth: { getUser: async () => ({ data: { user: { email: 'a@b' } } }) }, from: (t) => t === 'analysis_runs' ? { insert: async (o) => { luu.push(o); return {}; } } : q(t === 'research_locks' ? khoa : t === 'research_datasets' ? { nguong_ap_luc_m: null, ban_kinh_o_nhiem_m: 500 } : bang[t]), rpc: async (h, p) => { if (h === 'research_toado_cho') return { data: cho }; if (h === 'research_dinh_vi_xem') return { data: dvi }; if (h === 'research_dinh_vi_nap') { rpc.push([h, p]); return { data: { doi: 1, con_trong: 1 } }; } if (h === 'research_lop_xem') return { data: lopXr }; if (h === 'research_open_outcome') { rpc.push([h, p]); return { data: moKq }; } rpc.push([h, p]); if (h === 'research_lock') khoa = { id: 'L', sha256: 'ab', nguoi_lap: '<b>x', nguoi_tham_du: 'Y', locked_at: '2027-01-01' }; if (h === 'research_unlock') khoa = null; return { data: { n: 10, BP01: 0 } }; } } };
const kqGia = (p) => JSON.parse(require('child_process').execFileSync('python', ['-X', 'utf8', '-c', 'import sys,json;sys.path.insert(0,".");from stats_core import run_research_validation as r;d=json.load(sys.stdin);print(json.dumps(r(d["points"],d["phuong_an"],bootstrap_n=100)))'], { cwd: goc, input: JSON.stringify(p), encoding: 'utf8' }));
vm.createContext(g); vm.runInContext(khoi + src.slice(b, kt), g);
const nghi = () => new Promise((r) => setTimeout(r, 5));
(async () => {
  await g.ncHienKhoa(); assert.match(el['nc-ket-qua'].innerHTML, /Chưa khóa/);
  await g.ncKhoa(); assert.match(bao.pop()[1], /chấm thử/); assert.strictEqual(rpc.length, 0);
  await g.ncChamThu(); assert.match(el['nc-ket-qua'].innerHTML, /<b>10\/10<\/b>/); assert.match(el['nc-ket-qua'].innerHTML, /XR01/); assert.ok(!/KN01|NaN|undefined/.test(el['nc-ket-qua'].innerHTML));
  await g.ncXuatCsv(); assert.strictEqual(csv.trim().split('\n').length, 15); assert.ok(!/NaN|undefined/.test(csv));
  diem[0].muc_dinh_vi = null; await g.ncKhoa(); assert.match(bao.pop()[1], /1 điểm chưa xếp mức/); diem[0].muc_dinh_vi = 1;
  swal = ['ab']; await g.ncKhoa(); assert.strictEqual(rpc.length, 0); bao.length = 0;
  swal = ['Nguoi A']; await g.ncKhoa(); await nghi(); assert.strictEqual(rpc[0][0], 'research_lock'); const p = rpc[0][1];
  assert.strictEqual(p.p_cap_nhat, '2027-01-03'); assert.strictEqual(p.p_diem.length, 10); assert.deepStrictEqual({ ...p.p_payload.trong_so }, { HQ01: 0.4, KN01: 0.6 }); assert.ok(!('diem' in p.p_payload) && p.p_payload.nguong_kamet.icvi === 0.78 && p.p_payload.jenks_r_nc.length === 2 && p.p_payload.chuan_hoa.HQ01.max === 900);
  assert.match(el['nc-ket-qua'].innerHTML, /Đang khóa[\s\S]*&lt;b>x/); assert.match(el['nc-khoa'].innerHTML, /Hủy khóa/);
  swal = ['ngan']; await g.ncKhoa(); assert.strictEqual(rpc.length, 1); swal = ['Sửa ngưỡng áp lực']; await g.ncKhoa(); assert.strictEqual(rpc[1][0], 'research_unlock');
  swal = ['8,5', '750']; await g.ncTinhTieuChi(); assert.strictEqual(rpc[2][1].p_nguong_ap_luc_m, 8.5); assert.strictEqual(rpc[2][1].p_ban_kinh_o_nhiem_m, 750); assert.match(el['nc-ket-qua'].innerHTML, /Chưa tính XR08/); swal = ['', '10']; await g.ncTinhTieuChi(); assert.strictEqual(rpc.length, 3, 'ban kinh vo ly'); swal = ['', '500']; await g.ncTinhTieuChi(); assert.strictEqual(rpc[3][1].p_nguong_ap_luc_m, null);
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
  // đợt 3: lớp ranh
  await g.ncLop(); assert.match(el['nc-ket-qua'].innerHTML, /Chưa nạp lớp/); lopXr = [{ id: 'way/1', loai: 'khu_cong_nghiep', ten: '<img>', trang_thai: 'cho_duyet', dien_tich_ha: 12.34, so_diem: 3 }];
  await g.ncLop(); assert.match(el['nc-ket-qua'].innerHTML, /<b>1<\/b> vùng chờ rà[\s\S]*&lt;img>/); chon = []; bao.length = 0; await g.ncDuyetLop('dung'); assert.match(bao.pop()[1], /chưa chọn/);
  chon = [{ checked: true, value: 'way/1' }]; await g.ncDuyetLop('dung'); assert.deepStrictEqual(JSON.parse(JSON.stringify(rpc.pop())), ['research_lop_duyet', { p_ids: ['way/1'], p_trang_thai: 'dung' }]);
  // mức định vị: xuất, nạp, tệp sai thì không ghi
  await g.ncDinhVi(); assert.match(el['nc-ket-qua'].innerHTML, /Mức 2 <b>1<\/b>[\s\S]*chưa xếp <b>1<\/b>[\s\S]*50,0%/); await g.ncTaiDinhVi(); assert.strictEqual(xuat.length, 2); assert.notStrictEqual(xuat[0]['Địa chỉ'][0], '=');
  rpc.length = 0; bao.length = 0; el['nc-dv-tep'] = { files: [] }; await g.ncNapDinhVi(); assert.match(bao.pop()[1], /chưa chọn tệp/); el['nc-dv-tep'] = { files: [{ arrayBuffer: async () => 0 }] };
  nap = xuat.map((x) => ({ ...x, 'Mức định vị': 5 })); await g.ncNapDinhVi(); assert.match(bao.pop()[1], /2 dòng sai/); nap = xuat; await g.ncNapDinhVi(); assert.strictEqual(rpc.length, 0, 'bam Huy thi khong ghi');
  swal = [1]; await g.ncNapDinhVi(); assert.deepStrictEqual(JSON.parse(JSON.stringify(rpc.pop())), ['research_dinh_vi_nap', { p_dataset: 'nk2026', p_dong: [{ diem_id: 'NK26-0', lat: 10.7, lng: 106.7, muc: 2, muc_cu: 2, can_cu: 'Đúng đường' }] }]);
  // đợt 3: mở kết cục và kiểm chứng (kết cục giả)
  delete diem[0].can_tinh_lai; khoa = null; rpc.length = 0; bao.length = 0; await g.ncKiemChung(); assert.match(bao.pop()[1], /phải khóa/); assert.strictEqual(rpc.length, 0, 'chua khoa thi khong goi mo ket cuc');
  const kq = g.ScoringCore.chamBoDuLieu(diem, bang.criteria_weights, ['KN01', 'HQ01']), { diem: dk, ...pl } = JSON.parse(JSON.stringify(kq));
  khoa = { id: 'L', outcome_opened_at: null, payload: { payload: pl, diem: dk } };
  moKq = { lock_id: 'L', sha256: 'ab', mo_luc: 'x', bo_sung: false, diem: diem.map((d, i) => ({ diem_id: d.diem_id, khong_dat: i === 9 ? null : Number(i === 8 || i === 2), khong_dat_gop_dot_xuat: Number(i > 7), khong_dat_mau_dau: Number(i === 8), khong_dat_nhom_a: null, n_mau: 1, du_nhom_a: null })) };
  await g.ncKiemChung(); swal = ['co']; await g.ncKiemChung(); assert.strictEqual(rpc.length, 0, 'khong xac nhan dung thi khong mo'); bao.length = 0;
  swal = ['mo ket qua']; await g.ncKiemChung(); assert.deepStrictEqual(bao.filter((x) => x[0] !== 'ghim'), []); assert.strictEqual(rpc[0][1].p_lock, 'L'); const h = el['nc-ket-qua'].innerHTML;
  assert.match(h, /<b>AUC 0,\d{3}<\/b>/); assert.match(h, /9 điểm, <b>2<\/b> điểm không đạt; 1 điểm không có kết cục/); assert.match(h, /không kết luận/); assert.match(h, /Fisher/); assert.match(h, /±20%/); assert.match(h, /Chưa chạy được: chưa có danh mục nhóm A/); assert.ok(!/undefined|NaN|null|KN0|bổ sung/.test(h), (/.{60}(undefined|NaN|null|KN0|bổ sung).{40}/.exec(h) || [])[0]);
  assert.strictEqual(bao.filter((x) => x[0] === 'ghim').length, 10); assert.ok(luu.length === 1 && luu[0].mo_ta.startsWith('Nghiên cứu 2026') && luu[0].ket_qua_kiem_dinh.khoa.id === 'L'); assert.ok(!/diem_id|"lat"/.test(JSON.stringify(chayTk.points)), 'khong gui ma diem, toa do vao bo tinh');
  g.ncXuatKiemChung(); const dg = csv.trim().split('\n'); assert.strictEqual(dg.filter((x) => /^"?NK26-/.test(x)).length, 10); assert.ok(dg.some((x) => /kq\.chinh\.auc,/.test(x)) && !/undefined|NaN|\[object/.test(csv) && dg.some((x) => /bien_XR01/.test(x)) && dg.some((x) => x.startsWith('# kq.seed,42')));
  moKq.bo_sung = true; khoa.outcome_opened_at = 'x'; await g.ncKiemChung(); assert.match(el['nc-ket-qua'].innerHTML, /Phân tích bổ sung/); assert.match(luu[1].mo_ta, /bổ sung/);
  khoa.payload.diem[3].r_nc += 0.01; bao.length = 0; await g.ncKiemChung(); assert.match(bao[0][1], /không trùng bản khóa \(1 điểm/); assert.strictEqual(luu.length, 2);
  console.log('✅ nghien_cuu_ui_smoke: tất cả đạt');
})().catch((e) => { console.error(e); process.exit(1); });
