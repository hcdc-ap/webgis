// SPEC-018 mục 4.6: chuyển trang Data_2026 (Google giả, không gọi mạng).
const assert = require('assert'), fs = require('fs'), vm = require('vm');
const src = fs.readFileSync(__dirname + '/../tools/appscript_thuoc_tinh_2026.gs', 'utf8').replace("ID_TRANG_TINH = ''", "ID_TRANG_TINH = 'x'");
const g = { console: { log() {} }, module: { exports: {} } }; vm.createContext(g); vm.runInContext(src, g); const A = g.module.exports;
const js = (x) => JSON.parse(JSON.stringify(x)), H = ['Mã điểm', 'Phường/xã', 'Địa chỉ lấy mẫu', ...Object.values(A.TD), ...A.COT.map((c) => c[0])];
const dong = (ma, o = {}) => H.map((h) => h === 'Mã điểm' ? ma : h in o ? o[h] : ''), chuyen = (...r) => js(A.chuyenBang([H, ...r]));
const ten = (c) => A.COT.find((x) => x[1] === c)[0], XR05 = ten('diem_bat_loi'), CC = ten('can_cu_bat_loi'), TL = ten('ty_le_gieng'), CK = ten('nguon_gieng');
const X = { 'XR01. Điểm nằm ở đầu, giữa hay cuối mạng cấp nước?': 'cuối ', 'XR02. Áp lực nước tại điểm (mét cột nước)': '8,5', 'XR03. Thời gian nước lưu trong ống trước khi tới điểm (giờ)': 'Chưa có số liệu', 'XR04. Tuổi đoạn ống tại điểm (năm)': 0, 'XR04. Vật liệu đoạn ống tại điểm': 'HDPE', [XR05]: '0', 'XR06. Nước có qua bể chứa hoặc trạm tăng áp trước khi tới người dùng không?': 1, [CK]: 'Không áp dụng', [TL]: '0',
  'XR10. Số vụ phản ánh, khiếu nại về chất lượng nước trong phường/xã, năm 2026': 2, 'Số liệu lấy từ đâu?': 'Khảo sát', 'Ngày điền (ngày/tháng/năm)': '05/01/2027', 'Mục nào chỉ là ước lượng? (ghi mã, ví dụ: XR02, XR04)': 'xr02, XR04' };
let k = chuyen(dong('NK26-001', X), dong('NK26-002'), H.map(() => ''));
assert.deepStrictEqual(k.loi, []); assert.deepStrictEqual(k.dong[0], { diem_id: 'NK26-001', vi_tri_mang: 'Cuối', ap_luc_m: 8.5, water_age_gio: null, tuoi_ong_nam: 0, vat_lieu_ong: 'HDPE', diem_bat_loi: false, can_cu_bat_loi: null, qua_be_chua: true, ty_le_gieng: 0, nguon_gieng: null, so_khieu_nai: 2, moi_dau_noi: null, nguon_du_lieu: 'Khảo sát', ngay_thu_thap: '2027-01-05', uoc_luong: ['KN02', 'KN04'] });
assert.ok(Object.entries(k.dong[1]).every(([c, v]) => c === 'diem_id' || v === null || (c === 'uoc_luong' && !v.length)), 'o trong phai la null'); assert.strictEqual(k.dong.length, 2);
// ô sai: chỉ bỏ ô đó, có báo lỗi
const sai = { 'XR01. Điểm nằm ở đầu, giữa hay cuối mạng cấp nước?': 'Nguồn/trạm', 'XR02. Áp lực nước tại điểm (mét cột nước)': 'khoảng 10', 'XR04. Tuổi đoạn ống tại điểm (năm)': '15 năm', [XR05]: 2, 'XR10. Số vụ phản ánh, khiếu nại về chất lượng nước trong phường/xã, năm 2026': 1.5, 'Ngày điền (ngày/tháng/năm)': '31/02/2027', 'XR06. Nước có qua bể chứa hoặc trạm tăng áp trước khi tới người dùng không?': 'Có' };
k = chuyen(dong('NK26-001', sai)); assert.strictEqual(k.loi.length, 6); assert.deepStrictEqual(k.loi[0].slice(0, 4), [2, 'NK26-001', 'XR01. Điểm nằm ở đầu, giữa hay cuối mạng cấp nước?', 'Nguồn/trạm']); assert.strictEqual(k.dong[0].qua_be_chua, true); assert.strictEqual(k.dong[0].tuoi_ong_nam, null);
k = chuyen(dong('NK26-001', { 'Mục nào chỉ là ước lượng? (ghi mã, ví dụ: XR02, XR04)': 'tuổi ống' })); assert.strictEqual(k.dong[0].uoc_luong.length, 9, 'go sai uoc luong thi coi ca dong la uoc luong'); assert.strictEqual(k.loi.length, 1);
assert.throws(() => chuyen(dong('A'), dong('A')), /trùng/); assert.throws(() => chuyen(dong('', X)), /mất mã/); assert.throws(() => A.chuyenBang([H.slice(0, 5), []]), /thiếu hoặc trùng cột/);
// SPEC-020: tiêu đề cũ bị từ chối; XR10 phải giống nhau trong cùng phường/xã
const XR10 = A.COT.find((c) => c[1] === 'so_khieu_nai')[0], xa = (ma, x, v) => dong(ma, { 'Phường/xã': x, [XR10]: v });
['XR05. Điểm có bất lợi về thủy lực không?', 'XR05. Điểm có bất lợi về thủy lực theo ngưỡng hướng dẫn không?', 'XR07. Nước tại chính điểm này có lấy từ giếng khoan hoặc nguồn tự khai thác không?', 'XR07. Khu dân cư tại đây có dùng giếng khoan hoặc nguồn tự khai thác không?', 'XR10. Số vụ phản ánh, khiếu nại về chất lượng nước trong năm 2026'].forEach((cu) =>
  assert.throws(() => A.chuyenBang([H.map((h) => h.slice(0, 5) === cu.slice(0, 5) ? cu : h), []]), /thiếu hoặc trùng cột/));
assert.throws(() => A.chuyenBang([H.filter((h) => h !== 'Phường/xã'), []]), /Phường\/xã/);
k = chuyen(xa('A', 'Xã X', 2), xa('B', ' xã  x', 0), xa('C', 'Xã X', ''), xa('D', 'Xã Y', 1), xa('E', 'Xã Y', '1'), xa('F', '', 5), xa('G', '', 6));
assert.deepStrictEqual(k.dong.map((d) => d.so_khieu_nai), [null, null, null, 1, 1, 5, 6]);
assert.deepStrictEqual(k.loi.map((x) => x.slice(0, 4)), [[2, 'A', XR10, '2'], [3, 'B', XR10, '0']]);
// SPEC-021: XR05 Có phải kèm căn cứ; XR07 đo theo phường/xã, hai cột không được mâu thuẫn, 0 khác trống
k = chuyen(dong('A', { [XR05]: 'Có' }), dong('B', { [XR05]: 'Có', [CC]: 'Cốt nền cao; hồ sơ thiết kế' }), dong('C', { [XR05]: 'Không' })); assert.deepStrictEqual(k.dong.map((d) => d.diem_bat_loi), [null, true, false]); assert.deepStrictEqual(k.loi.map((x) => x.slice(0, 3)), [[2, 'A', CC]]);
const g7 = (ma, x, tl, ck) => dong(ma, { 'Phường/xã': x, [TL]: tl, [CK]: ck });
k = chuyen(g7('A', 'X', '12,5', 'Có'), g7('B', 'X', '', ''), g7('C', 'Y', 0, 'Không'), g7('D', 'Z', 5, ''), g7('E', 'Z', '', 'Không'), g7('F', 'T', 5, 'Có'), g7('G', 'T', 6, 'Có'), g7('H', '', 3, 'Không'), g7('I', '', 101, ''), g7('K', '', '12%', 'Có'));
assert.deepStrictEqual(k.dong.map((d) => [d.ty_le_gieng, d.nguon_gieng]), [[12.5, true], [null, null], [0, false], [null, null], [null, null], [null, true], [null, true], [null, null], [null, null], [null, true]]); assert.strictEqual(k.loi.length, 8);
k = chuyen(g7('A', 'X', 0, 'Có'), g7('B', 'X', 20, 'Có')); assert.deepStrictEqual(k.dong.map((d) => [d.ty_le_gieng, d.nguon_gieng]), [[null, null], [null, null]], 'mau thuan xet tren so lieu goc');
// SPEC-021: đổi câu hỏi trên trang, chạy lại không sao, cột XR07 cũ có dữ liệu thì giữ
{
  const tao = (cu7) => { const o = { v: [['Mã điểm', 'XR05. Điểm cũ?', 'XR06. Bể?', 'XR07. Giếng cũ?', 'XR10. Vụ?'], ['P1', 'Có', 'Không', cu7, 2]], sao: 0, kieu: {} };
    const tr = (v, kieu) => ({ getMaxRows: () => v.length, getLastColumn: () => v[0].length, getDataRange: () => ({ getValues: () => v.map((r) => r.slice()) }), copyTo: () => { o.sao++; return { setName() { return this; }, hideSheet() {} }; },
      insertColumnAfter: (c) => v.forEach((r) => r.splice(c, 0, '')), insertRowAfter: (i) => v.splice(i, 0, ['', '', '']),
      getRange: (d, c, n = 1, m = 1) => { const x = { getValues: () => v.slice(d - 1, d - 1 + n).map((r) => r.slice(c - 1, c - 1 + m)), setValue(y) { v[d - 1][c - 1] = y; return x; }, setValues(y) { y.forEach((r, i) => r.forEach((z, j) => { v[d - 1 + i][c - 1 + j] = z; })); return x; }, setNote: () => x, setNumberFormat: () => x, getDataValidation: () => 'CK', setDataValidation(k) { kieu[v[0][c - 1]] = k; return x; } }; return x; } });
    o.hd = [['XR05. Điểm cũ?', 'a', 'b'], ['XR06. Bể?', 'a', 'b'], ['XR07. Giếng cũ?', 'a', 'b']]; const S = tr(o.v, o.kieu), Hd = tr(o.hd, {}); g.SpreadsheetApp = { openById: () => ({ getSheetByName: (n) => n === 'Data_2026' ? S : Hd }) }; return o; };
  let o = tao(''); A.doiCauHoi(); assert.deepStrictEqual(o.v, [['Mã điểm', XR05, CC, 'XR06. Bể?', TL, CK, 'XR10. Vụ?'], ['P1', 'Có', '', 'Không', '', '', 2]]); assert.deepStrictEqual({ ...o.kieu }, { [XR05]: 'CK', [CC]: null, [TL]: null, [CK]: 'CK' });
  assert.deepStrictEqual(o.hd.map((r) => r[0]), [XR05, CC, 'XR06. Bể?', TL, CK]); assert.strictEqual(A.doiCauHoi(), 0); assert.strictEqual(o.sao, 1);
  o = tao('Có'); A.doiCauHoi(); assert.deepStrictEqual(o.v, [['Mã điểm', XR05, CC, 'XR06. Bể?', 'KHÔNG DÙNG. Câu XR07 cũ', TL, CK, 'XR10. Vụ?'], ['P1', 'Có', '', 'Không', 'Có', '', '', 2]]);
}
// tọa độ: hai cột "đúng" thắng, thiếu một cột là lỗi, dấu phẩy thập phân, không đoán
const T = A.TD, td = (o) => js(A.chuyenToaDo([H, dong('P', o)]));
assert.deepStrictEqual(td({ [T.lat]: 10.5, [T.lng]: 106.5 }), { dong: [{ diem_id: 'P', xac_nhan: null, lat: 10.5, lng: 106.5 }], loi: [] });
assert.deepStrictEqual(td({ [T.lat]: 10.5, [T.lng]: 106.5, [T.latDung]: '10,7', [T.lngDung]: '106.7', [T.xacNhan]: 'Sai' }).dong, [{ diem_id: 'P', xac_nhan: 'Sai', lat: 10.7, lng: 106.7 }]);
k = td({ [T.lat]: 10.5, [T.lng]: 106.5, [T.latDung]: 10.7 }); assert.strictEqual(k.dong.length, 0, 'thieu mot cot thi khong lay toa do cu thay'); assert.deepStrictEqual(k.loi.map((x) => x[2]), [T.lngDung]);
k = td({ [T.lat]: 106.5, [T.lng]: 10.5 }); assert.strictEqual(k.loi.length, 2, 'dao vi do, kinh do'); assert.strictEqual(td({}).loi.length, 2);
assert.throws(() => A.chuyenToaDo([H.filter((x) => x !== T.lat), []]), /thiếu hoặc trùng cột/);
// đường gọi: khóa, dữ liệu, thư báo lỗi, không gửi địa chỉ
let goi = [], thu = [], ghi = [], ma = 200, props = {}, trig = [];
const o = { getSheetByName: (t) => t === 'Data_2026' ? { getDataRange: () => ({ getValues: () => [H, dong('NK26-001', { ...X, 'Địa chỉ lấy mẫu': 'so 1 duong bi mat', [T.lat]: 10.123456, [T.lng]: 106.7 }), dong('NK26-002', sai)] }) } : null, getSheets: () => [1], insertSheet: () => ({ clearContents() {}, getRange: () => ({ setNumberFormat() { return this; }, setValues: (v) => ghi.push(v) }) }) };
Object.assign(g, { SpreadsheetApp: { openById: () => o }, PropertiesService: { getScriptProperties: () => ({ setProperty: (a, b) => { props[a] = b; }, getProperty: (a) => props[a] }) }, Session: { getEffectiveUser: () => ({ getEmail: () => 'chu@x.vn' }) }, MailApp: { sendEmail: (...a) => thu.push(a) },
  UrlFetchApp: { fetch: (u, p) => { goi.push([u, JSON.parse(p.payload)]); return { getResponseCode: () => ma, getContentText: () => ma === 200 ? u.includes('toado') ? '{"moi":1,"cho_duyet":1,"ngoai_ranh_gioi":[]}' : '{"n":2,"co_du_lieu":{}}' : '{"message":"Bộ dữ liệu đang khóa"}' }; } },
  Utilities: { getUuid: () => '12345678-1234-1234-1234-123456789012', computeDigest: () => [1, -1], DigestAlgorithm: {}, Charset: {} }, ScriptApp: { getProjectTriggers: () => [], newTrigger: (h) => ({ timeBased() { return this; }, everyDays() { return this; }, atHour() { return this; }, create: () => trig.push(h) }) } });
assert.throws(() => A.dongBo(), /caiDat/); assert.strictEqual(thu.length, 1); A.caiDat(); assert.deepStrictEqual(trig, ['dongBo']);
A.chayThu(); assert.strictEqual(goi[0][1].p_thu, true); assert.strictEqual(goi[1][1].p_thu, true); assert.strictEqual(thu.length, 1, 'chay thu khong gui thu'); A.dongBo(); assert.strictEqual(goi[2][1].p_thu, false); assert.strictEqual(goi[2][1].p_dataset, 'nk2026'); assert.ok(goi[2][1].p_khoa.length >= 32);
assert.match(goi[3][0], /research_toado_nhan$/); assert.deepStrictEqual(goi[3][1].p_rows, [{ diem_id: 'NK26-001', xac_nhan: null, lat: 10.123456, lng: 106.7 }]); assert.strictEqual(goi[3][1].p_thu, false); assert.match(thu[1][1], /1 đề xuất/); thu.pop();
assert.ok(!JSON.stringify(goi).includes('bi mat')); assert.strictEqual(ghi[0].length, 9);
ma = 400; assert.throws(() => A.dongBo(), /đang khóa/); assert.strictEqual(thu.length, 2);
console.log('✅ appscript_thuoc_tinh: tất cả đạt');
