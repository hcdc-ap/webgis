/* mota-core.js — lõi thuần (SPEC-027): mô tả thực trạng bộ nghiên cứu 2026 (đề cương mục 2.6.1, Bảng 3.1–3.5, Sơ đồ 3.1).
 * Không dùng document/window/supabaseClient/fetch: chạy được bằng Node (test/mota_core_test.js). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./water-value-core.js'));
  else root.MoTaCore = factory(root.WaterValueCore);
})(typeof self !== 'undefined' ? self : this, function (WaterValueCore) {
  'use strict';

  // Địa giới trước 01/7/2025: mẫu theo nhóm đi lấy mẫu (donvilaymau), có thể khác khu vực của cơ sở cấp nước, phường/xã theo 3 số đầu của mã
  const KHU_VUC = [
    { ma: 'KHUVUC1', tien_to: '701', ten: 'Thành phố Hồ Chí Minh (cũ)' },
    { ma: 'KHUVUC2', tien_to: '711', ten: 'Bình Dương (cũ)' },
    { ma: 'KHUVUC3', tien_to: '717', ten: 'Bà Rịa – Vũng Tàu (cũ)' },
  ];
  // Chủ đề tài phân nhóm ngày 30/12/2026. NTM thuộc cả "mạng" và "cuối mạng": tách theo vị trí mạng do đơn vị cấp nước điền
  const LOAI_MAU = [
    { ten: 'Sau xử lý', ma: ['NMN', 'TCN < 1000 m3', 'TCN > 1000 m3'] },
    { ten: 'Mạng', ma: ['NTM', 'NNON', 'NMQKC', 'NMQB-VT'] },
    { ten: 'Cuối mạng', ma: [] },
    { ten: 'Bể chứa', ma: ['NCC', 'NCC, HD', 'NCC, ON', 'NTH'] },
    { ten: 'Giếng khoan', ma: ['NGHD'] },
  ];
  const VUNG_CAP_NUOC = [['sawaco', 'Vùng SAWACO'], ['biwase', 'Vùng BIWASE'], ['bwaco', 'Vùng BWACO']];
  const SO_DE_CUONG = { tong: 462, dinh_ky: 449, dot_xuat: 13, KHUVUC1: 247, KHUVUC2: 137, KHUVUC3: 78 };
  const CHUA = 'Chưa xác định';
  const MA_LOAI = LOAI_MAU.flatMap((l) => l.ma);

  /** KTC 95% Wilson của một tỷ lệ. */
  function wilson(k, n, z = 1.96) {
    if (!n) return [null, null];
    const p = k / n, d = 1 + (z * z) / n, giua = p + (z * z) / (2 * n), le = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
    return [(giua - le) / d, (giua + le) / d];
  }

  function nhomLoaiMau(m) {
    const ma = WaterValueCore.normalizeLoaiMau(m.loai_mau, MA_LOAI).code;
    if (ma === 'NTM' && m.vi_tri_mang === 'Cuối') return 'Cuối mạng';
    const l = LOAI_MAU.find((x) => x.ma.includes(ma));
    return l ? l.ten : CHUA;
  }
  const tenKhuVuc = (m) => (KHU_VUC.find((k) => k.ma === m.khu_vuc) || { ten: CHUA }).ten;
  const tenVung = (m) => (VUNG_CAP_NUOC.find((v) => v[0] === m.vung_cap_nuoc) || [null, CHUA])[1];
  const soDiem = (ds) => new Set(ds.map((m) => m.diem_id)).size;
  const loc = { tong: () => true, dinh_ky: (m) => m.loai_hinh === 'dinh_ky', dot_xuat: (m) => m.loai_hinh === 'dot_xuat' };
  const theoLoaiHinh = (ds, f) => Object.fromEntries(Object.keys(loc).map((k) => [k, f(ds.filter(loc[k]))]));
  /** Các nhóm theo thứ tự đề cương; dòng "Chưa xác định" chỉ có khi thật sự có mẫu. */
  const nhom = (ds, ten, ham) => ten.concat(ds.some((m) => ham(m) === CHUA) ? [CHUA] : []).map((t) => ({ ten: t, ds: ds.filter((m) => ham(m) === t) }));
  const TEN_KV = KHU_VUC.map((k) => k.ten), TEN_LOAI = LOAI_MAU.map((l) => l.ten);

  /** Mẫu đưa vào phân tích: bỏ định vị Mức 3. */
  const hopLe = (mau) => mau.filter((m) => m.muc !== 3);

  /** Phần A: không cần và không nhận kết quả xét nghiệm. xa: [{ma, ten}] toàn bộ phường/xã. */
  function moTaA(mau, xa) {
    const ds = hopLe(mau), canhBao = [], dem = (f) => mau.filter(f).length;
    const thuc = { tong: mau.length, dinh_ky: dem(loc.dinh_ky), dot_xuat: dem(loc.dot_xuat), ...Object.fromEntries(KHU_VUC.map((k) => [k.ma, dem((m) => m.khu_vuc === k.ma)])) };
    const nhan = { tong: 'tổng số mẫu', dinh_ky: 'mẫu định kỳ', dot_xuat: 'mẫu đột xuất', ...Object.fromEntries(KHU_VUC.map((k) => [k.ma, 'mẫu ' + k.ten])) };
    Object.keys(SO_DE_CUONG).forEach((k) => { if (thuc[k] !== SO_DE_CUONG[k]) canhBao.push(`Số ${nhan[k]} là ${thuc[k]}, đề cương ghi ${SO_DE_CUONG[k]}.`); });
    const chuaXep = soDiem(mau.filter((m) => m.muc === null || m.muc === undefined));
    if (chuaXep) canhBao.push(`Số tạm: còn ${chuaXep} điểm chưa xếp mức định vị nên chưa biết mẫu ở đó có bị loại (Mức 3) hay không.`);
    const ntm = ds.filter((m) => nhomLoaiMau(m) === 'Mạng' && WaterValueCore.normalizeLoaiMau(m.loai_mau, MA_LOAI).code === 'NTM' && !m.vi_tri_mang).length;
    if (ntm) canhBao.push(`${ntm} mẫu NTM chưa có vị trí mạng, tạm xếp vào "Mạng"; có số liệu thì phần ở cuối tuyến chuyển sang "Cuối mạng".`);

    const b31 = [['Loại mẫu', TEN_LOAI, nhomLoaiMau], ['Khu vực', TEN_KV, tenKhuVuc], ['Đơn vị cấp nước (theo cơ sở phụ trách cấp nước)', VUNG_CAP_NUOC.map((v) => v[1]), tenVung]]
      .map(([ten, ds2, ham]) => ({ ten, dong: nhom(ds, ds2, ham).map((g) => ({ ten: g.ten, ...theoLoaiHinh(g.ds, soDiem) })) }));
    const dongKv = (ten, x) => ({ ten, so_mau: x.length, so_diem: soDiem(x), dinh_ky: x.filter(loc.dinh_ky).length, dot_xuat: x.filter(loc.dot_xuat).length, loai: nhom(ds, TEN_LOAI, nhomLoaiMau).map((g) => ({ ten: g.ten, n: g.ds.filter((m) => x.includes(m)).length })) });
    const b33 = nhom(ds, TEN_KV, tenKhuVuc).map((g) => dongKv(g.ten, g.ds)).concat(dongKv('Toàn thành phố', ds));
    const lan = (x) => { const c = {}; x.forEach((m) => { c[m.diem_id] = (c[m.diem_id] || 0) + 1; }); const v = Object.values(c); return [v.filter((n) => n === 1).length, v.filter((n) => n === 2).length, v.filter((n) => n >= 3).length]; };
    const l = theoLoaiHinh(ds, lan), b34 = ['1 lần', '2 lần', '≥ 3 lần'].map((ten, i) => ({ ten, tong: l.tong[i], dinh_ky: l.dinh_ky[i], dot_xuat: l.dot_xuat[i] }));
    const phu = (ten, x, dsXa) => { const co = new Set(x.map((m) => m.ma_xa)); return { ten, so_xa: dsXa.length, co_diem: dsXa.filter((h) => co.has(h.ma)).length }; };
    const b35 = [
      { ten: 'Khu vực', dong: KHU_VUC.map((k) => phu(k.ten, ds, xa.filter((h) => h.ma.startsWith(k.tien_to)))).concat(phu('Toàn thành phố', ds, xa)) },
      { ten: 'Loại hình giám sát', dong: [phu('Định kỳ', ds.filter(loc.dinh_ky), xa), phu('Đột xuất', ds.filter(loc.dot_xuat), xa)] },
      { ten: 'Loại mẫu', dong: nhom(ds, TEN_LOAI, nhomLoaiMau).map((g) => phu(g.ten, g.ds, xa)) },
    ];
    return { so_do: { tong: mau.length, loai_muc3: mau.length - ds.length, chua_xep: chuaXep, hop_le: ds.length, diem: soDiem(ds) }, so_diem: theoLoaiHinh(ds, soDiem), canh_bao: canhBao, b31, b33, b34, b35, theo_xa: demXa(ds) };
  }
  function demXa(ds) { const o = {}; ds.forEach((m) => { (o[m.ma_xa] = o[m.ma_xa] || new Set()).add(m.diem_id); }); return Object.fromEntries(Object.keys(o).map((k) => [k, o[k].size])); }

  // K = không đạt (1), Đ = đạt (0), còn lại chưa xác định: không vào mẫu số
  const ketLuan = (v) => ({ K: 1, 'Đ': 0 })[String(v === null || v === undefined ? '' : v).trim().toUpperCase().normalize('NFC')] ?? null;
  const gop = (ds) => (ds.includes(1) ? 1 : ds.includes(0) ? 0 : null);
  function tyLe(v) { const co = v.filter((x) => x !== null), k = co.filter((x) => x === 1).length; return { n: co.length, k, chua: v.length - co.length, ty_le: co.length ? k / co.length : null, ci: wilson(k, co.length) }; }

  /** Phần B: kq [{stt, diem_id, hl, vs, xn, mt, gt: {mã thông số: giá trị}}], nguong [{param_code, limit_min, limit_max}]. */
  function moTaB(mau, kq, nguong, nhomA) {
    const theo = new Map(kq.map((k) => [k.stt, k])), ds = hopLe(mau);
    if (!nhomA || !nhomA.length) throw new Error('Bộ dữ liệu chưa có danh mục thông số nhóm A');
    // hai phần tải riêng: bộ dữ liệu đổi giữa chừng thì báo lỗi, không ghép nhầm kết quả sang điểm khác
    if (kq.length !== mau.length || mau.some((m) => (theo.get(m.stt) || {}).diem_id !== m.diem_id)) throw new Error('Danh sách mẫu vừa thay đổi: tải lại rồi thử lại');
    let kKhongRo = 0, dVuot = 0, khongDoc = 0;
    const kl = new Map(ds.map((m) => {
      const k = theo.get(m.stt);
      const xet = (ma) => { // 1 = có thông số ngoài ngưỡng; 0 = có đo và đều đạt; null = không đo hoặc có giá trị không đọc được
        const r = nguong.filter((c) => ma(c.param_code)).map((c) => WaterValueCore.evaluateValue((k.gt || {})[c.param_code], c, c.param_code)).filter((x) => x.status !== 'missing');
        const hong = r.filter((x) => x.status !== 'value').length;
        khongDoc += hong;
        return r.some((x) => x.status === 'value' && x.ok === false) ? 1 : r.length && !hong ? 0 : null;
      };
      const a = xet((c) => nhomA.includes(c)), b = xet((c) => !nhomA.includes(c)), hl = ketLuan(k.hl);
      if (hl === 1 && a !== 1 && b !== 1) kKhongRo++;
      if (hl === 0 && (a === 1 || b === 1)) dVuot++;
      return [m, { hl, a, b, vs: ketLuan(k.vs), hoa: gop([ketLuan(k.xn), ketLuan(k.mt)]) }];
    }));
    const dong = (ten, x, cot = 'hl') => ({ ten, ...theoLoaiHinh(x, (y) => tyLe(y.map((m) => kl.get(m)[cot]))) });
    const b32 = [
      { ten: 'Chung', dong: [dong('Tất cả mẫu', ds)] },
      { ten: 'Nhóm thông số', dong: [dong('Nhóm A', ds, 'a'), dong('Nhóm B', ds, 'b'), dong('Vi sinh', ds, 'vs'), dong('Hóa lý', ds, 'hoa')] },
      { ten: 'Khu vực', dong: nhom(ds, TEN_KV, tenKhuVuc).map((g) => dong(g.ten, g.ds)) },
      { ten: 'Loại mẫu', dong: nhom(ds, TEN_LOAI, nhomLoaiMau).map((g) => dong(g.ten, g.ds)) },
    ];
    const diem = theoLoaiHinh(ds, (x) => { const o = {}; x.forEach((m) => { (o[m.diem_id] = o[m.diem_id] || []).push(kl.get(m).hl); }); return tyLe(Object.values(o).map((v) => (v.includes(1) ? 1 : v.includes(null) ? null : 0))); });
    const canhBao = [];
    if (kKhongRo) canhBao.push(`${kKhongRo} mẫu kết luận không đạt nhưng không có thông số nào ngoài ngưỡng.`);
    if (dVuot) canhBao.push(`${dVuot} mẫu kết luận đạt nhưng có thông số ngoài ngưỡng.`);
    if (khongDoc) canhBao.push(`${khongDoc} giá trị xét nghiệm không đọc được; mẫu đó không vào mẫu số của nhóm A hoặc B, trừ khi có thông số khác ngoài ngưỡng.`);
    const khongDatXa = {}; ds.forEach((m) => { if (kl.get(m).hl === 1) khongDatXa[m.ma_xa] = (khongDatXa[m.ma_xa] || 0) + 1; });
    return { b32, diem, canh_bao: canhBao, khong_dat_theo_xa: khongDatXa };
  }

  /**
   * SPEC-036 (5.3): mẫu có kết luận ghi trong dữ liệu (K/Đ) lệch với kết quả từng thông số theo bảng ngưỡng. Chỉ liệt kê, không tự sửa.
   * kq, nguong: như moTaB; hl_goc là kết luận gốc, da_ra = đã có kết luận cuối theo phiếu gốc.
   */
  function doiChieuKetLuan(kq, nguong) {
    return kq.map((k) => {
      const r = nguong.map((c) => ({ ma: c.param_code, gia_tri: (k.gt || {})[c.param_code], ...WaterValueCore.evaluateValue((k.gt || {})[c.param_code], c, c.param_code) })).filter((x) => x.status !== 'missing');
      const ngoai = r.filter((x) => x.status === 'value' && x.ok === false).map((x) => ({ ma: x.ma, gia_tri: x.gia_tri }));
      return { stt: k.stt, diem_id: k.diem_id, goc: k.hl_goc, theo_thong_so: ngoai.length ? 'K' : 'Đ', ngoai, khong_doc: r.filter((x) => x.status !== 'value').length, da_ra: !!k.da_ra, cuoi: k.hl };
    }).filter((x) => (ketLuan(x.goc) === 1 ? !x.ngoai.length : x.ngoai.length > 0));
  }

  return { doiChieuKetLuan, moTaA, moTaB, wilson, nhomLoaiMau, KHU_VUC, LOAI_MAU, SO_DE_CUONG };
});
