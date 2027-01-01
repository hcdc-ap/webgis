/* report-core.js — lõi thuần (SPEC-022): thẻ dữ liệu cho báo cáo Mẫu số 03 (TT 67/2026/TT-BYT, VBHN 31).
 * Không dùng document/window/supabaseClient/fetch: chạy được bằng Node (test/report_core_test.js). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./csccn-core.js'), require('./water-value-core.js'));
  else root.ReportCore = factory(root.CsccnCore, root.WaterValueCore);
})(typeof self !== 'undefined' ? self : this, function (CsccnCore, WaterValueCore) {
  'use strict';

  const DON_VI_BAO_CAO = 'SỞ Y TẾ TP. HỒ CHÍ MINH – TRUNG TÂM KIỂM SOÁT BỆNH TẬT';
  const BAC = [0, 1000, 15000, 30000]; // cận dưới 4 bậc công suất thiết kế của Mẫu 03 (m³/ngày đêm)
  const BAC_TEN = ['< 1.000', '1.000 - <15.000', '15.000 - <30.000', '≥ 30.000'];
  // 10 thông số nhóm A của QCVN 01-1:2024/BYT, theo thứ tự trong mẫu
  const NHOM_A = [
    ['COLI', 'coli_tong', 'Coliform tổng số'], ['ECOLI', 'ecoli', 'E.coli'], ['MAU_SAC', 'mau', 'Màu sắc'], ['MUI', 'muivi', 'Mùi'], ['PH', 'ph', 'pH'],
    ['DO_DUC', 'do_duc', 'Độ đục'], ['ASEN', 'asen', 'Asen'], ['CLO', 'clo_du', 'Clo dư tự do'], ['PEC', 'pec', 'Permanganat'], ['AMONI', 'amoni', 'Amoni'],
  ];
  const TRONG = '………';
  // SPEC-023, mục Đ: tháng của kỳ có số đơn vị nộp dưới tỷ lệ này so với tháng nhiều nhất thì coi là chưa đủ số liệu
  const TY_LE_THANG_THIEU = 0.5;
  const HUONG_XU_LY = [
    [['coli_tong', 'ecoli', 'ps_aeruginosa', 'staphylococcus_aureus', 'clo_du'], 'kiểm soát khử trùng, giữ clo dư trong giới hạn cho phép'],
    [['do_duc', 'mau', 'fe', 'mangan'], 'kiểm tra công đoạn lọc, súc xả đường ống và bể chứa'],
    [['ph'], 'kiểm soát hóa chất điều chỉnh pH'],
  ];
  const XU_LY_KHAC = 'rà soát nguồn nước và công nghệ xử lý';

  const norm = (s) => (s === null || s === undefined ? '' : String(s).trim().toLowerCase());
  const so = (n) => n.toLocaleString('vi-VN', { maximumFractionDigits: 2 });
  const soTyLe = (n, tong) => (n > 0 && tong > 0 ? so(n) + ' (' + so((n / tong) * 100) + '%)' : so(n));
  const capacity = (u) => { const c = Number(u && u.capacity); return c > 0 ? c : null; };
  const soHo = (u) => { const h = Number(u && u.total_households); return h > 0 ? h : null; };
  const congHo = (us) => { const c = us.map(soHo).filter((h) => h !== null); return c.length ? so(c.reduce((a, b) => a + b, 0)) : ''; };

  /** Bậc 1..4 theo công suất; 0 nếu thiếu công suất. */
  function bacCongSuat(u) {
    const c = capacity(u);
    return c === null ? 0 : BAC.filter((x) => c >= x).length;
  }
  /** Số mẫu nội kiểm tối thiểu mỗi lần (điểm c khoản 1 Điều 4), theo công suất thiết kế. */
  function soMauToiThieu(cap) {
    if (cap < 1000) return 2;
    if (cap < 15000) return 3;
    return cap < 30000 ? 4 : 4 + Math.floor((cap - 30000) / 15000);
  }
  /** Kỳ báo cáo năm: 15/12 năm trước đến hết 14/12 (Điều 6). */
  function reportPeriod(nam) { return { tu: (nam - 1) + '-12-15', den: nam + '-12-14' }; }
  /** Năm của kỳ đã kết thúc gần nhất. */
  function defaultYear(homNay) {
    const y = homNay.getFullYear();
    return homNay.getMonth() === 11 && homNay.getDate() >= 15 ? y : y - 1;
  }
  // sampling_date là kiểu date: chuỗi 'YYYY-MM-DD' hoặc Date 00:00 UTC
  const ngayKey = (d) => (d instanceof Date ? d.toISOString() : String(d || '')).slice(0, 10);
  const ngayVN = (k) => k.split('-').reverse().join('/');
  /** Tháng thứ 0..11 của kỳ, mỗi tháng từ ngày 15 đến ngày 14. */
  function thangTrongKy(key) {
    const m = Number(key.slice(5, 7)), d = Number(key.slice(8, 10));
    return (m + (d >= 15 ? 0 : 11)) % 12;
  }

  /** Hướng xử lý theo nhóm của các thông số vượt ngưỡng [[key, số mẫu], ...]; không khẳng định nguyên nhân. */
  function kienNghiKhacPhuc(vuot) {
    const nhom = (k) => (HUONG_XU_LY.find((x) => x[0].includes(k)) || [null, XU_LY_KHAC])[1];
    const viec = [...new Set(vuot.map((x) => nhom(x[0])))];
    return 'Các đơn vị cấp nước có mẫu không đạt rà soát nguyên nhân, khắc phục và xét nghiệm lại' + (viec.length ? '; ' + viec.join('; ') : '') + '.';
  }

  function buildMau03(o) {
    const units = o.units || [], thr = o.thresholds || new Map(), params = o.params || [];
    const ky = reportPeriod(o.nam), tags = {}, now = o.homNay;
    const byCode = new Map(units.map((u) => [norm(u.maphuong), u]));
    const nhaMay = new Map(CsccnCore.checkedPool(units).map((u) => [norm(u.maphuong), u]));
    const danhMuc = CsccnCore.catalogUnits(units);

    const nok = [], ngk = [];
    let tong = 0, chuaPhanLoai = 0;
    (o.reports || []).forEach((r) => {
      const key = ngayKey(r.sampling_date);
      if (!key || key < ky.tu || key > ky.den) return;
      tong++;
      const u = byCode.get(norm(r.maphuong_temp)), mode = norm(u ? u.mode : r._mode);
      const dg = norm(r.danh_gia_tu_dong);
      const m = { r, key, kq: {}, dat: dg === 'đạt', khongDat: dg === 'không đạt' };
      params.forEach((p) => {
        const e = WaterValueCore.evaluateValue(r[p.key], thr.get(p.key), p.key);
        if (e.status !== 'missing') m.kq[p.key] = e.ok;
      });
      if (mode === 'noikiem') { m.coSo = u; nok.push(m); }
      else if (mode === 'ngoaikiem') { m.coSo = nhaMay.get(norm(r.maquan)) || null; ngk.push(m); }
      else chuaPhanLoai++;
      m.bac = bacCongSuat(m.coSo);
    });

    const khongDatTheo = (ds, k) => ds.filter((m) => m.khongDat && m.kq[k] === false).length;
    const coXetNghiem = (ds, k) => ds.filter((m) => k in m.kq).length;
    const NHOM_A_KEYS = NHOM_A.map((a) => a[1]);
    const khongRoThongSo = (ds) => ds.filter((m) => m.khongDat && !Object.values(m.kq).includes(false)).length;
    /** Thông số không đạt ngoài nhóm A; mẫu không đạt mà không thông số nào vượt ngưỡng thì nêu theo nhóm bị đánh dấu K. */
    function thongSoKhac(ds) {
      const out = params.filter((p) => !NHOM_A_KEYS.includes(p.key)).map((p) => [p.name, khongDatTheo(ds, p.key), coXetNghiem(ds, p.key)]).filter((x) => x[1] > 0);
      const mo = khongRoThongSo(ds);
      if (mo) out.push(['Không rõ thông số', mo, ds.length]);
      return out.map((x) => x[0] + ': ' + soTyLe(x[1], x[2])).join('; ');
    }
    function lietKe(ds) {
      const a = NHOM_A.map((x) => [x[2], khongDatTheo(ds, x[1]), coXetNghiem(ds, x[1])]).filter((x) => x[1] > 0).map((x) => x[0] + ': ' + soTyLe(x[1], x[2]));
      return a.concat(thongSoKhac(ds) || []).join('; ') || 'Không có';
    }
    const coSoCua = (ds) => [...new Set(ds.map((m) => m.coSo).filter(Boolean))];

    /** Bảng kết quả theo 4 bậc. Bậc trống mà còn mẫu chưa xếp bậc thì để trống, không ghi 0 (INV-07). */
    function bangTheoBac(pre, ds) {
      const chuaXep = ds.filter((m) => !m.bac);
      for (let b = 1; b <= 4; b++) {
        const d = ds.filter((m) => m.bac === b), n = d.length, trong = !n && chuaXep.length > 0;
        const dat = (k, v) => { tags[pre + '_' + k + '_' + b] = trong ? '' : v; };
        dat('DV', so(coSoCua(d).length)); dat('MAU', so(n));
        dat('DAT', soTyLe(d.filter((m) => m.dat).length, n)); dat('KDAT', soTyLe(d.filter((m) => m.khongDat).length, n));
        NHOM_A.forEach((a) => dat(a[0], soTyLe(khongDatTheo(d, a[1]), coXetNghiem(d, a[1]))));
        dat('KHAC', thongSoKhac(d));
      }
      tags[pre + '_MAU'] = so(ds.length);
      tags[pre + '_DAT'] = soTyLe(ds.filter((m) => m.dat).length, ds.length);
      tags[pre + '_KDAT'] = soTyLe(ds.filter((m) => m.khongDat).length, ds.length);
      tags[pre + '_THONGSO'] = lietKe(ds);
      return chuaXep;
    }
    const tomTat = (ds) => so(ds.length) + ' mẫu (đạt ' + so(ds.filter((m) => m.dat).length) + ', không đạt ' + so(ds.filter((m) => m.khongDat).length) + ')';
    function luuYMau(ds) {
      const cho = ds.filter((m) => norm(m.r.status) !== 'approved').length, chua = ds.filter((m) => !m.dat && !m.khongDat).length;
      return (cho ? ' ' + so(cho) + ' mẫu đang chờ duyệt trên hệ thống vẫn được tính; cần duyệt trước khi chốt số.' : '') +
        (chua ? ' ' + so(chua) + ' mẫu chưa đánh giá, không tính vào đạt hay không đạt.' : '');
    }

    // --- Phần đầu
    Object.assign(tags, { DON_VI_BAO_CAO, NAM_BC: String(o.nam), NGAY: String(now.getDate()).padStart(2, '0'), THANG: String(now.getMonth() + 1).padStart(2, '0'),
      NAM_HT: String(now.getFullYear()), KY_TU: ngayVN(ky.tu), KY_DEN: ngayVN(ky.den) });

    // --- A.1, A.2, C.1.1 (1, 2)
    const thieuCS = danhMuc.filter((u) => capacity(u) === null), thieuHo = danhMuc.filter((u) => soHo(u) === null);
    tags.PT_DV = so(danhMuc.length);
    tags.PT_HO = congHo(danhMuc) || TRONG;
    for (let b = 1; b <= 4; b++) {
      const d = danhMuc.filter((u) => bacCongSuat(u) === b);
      tags['PT_DV_' + b] = so(d.length);
      tags['PT_HO_' + b] = congHo(d);
    }
    tags.PT_DV_GHICHU = thieuCS.length ? so(thieuCS.length) + ' đơn vị thiếu công suất' : '';
    tags.PT_HO_GHICHU = 'Số hộ' + (thieuHo.length ? '; thiếu ở ' + so(thieuHo.length) + '/' + so(danhMuc.length) + ' đơn vị' : '');
    tags.CONG_SUAT_TK = thieuCS.length === danhMuc.length ? TRONG : so(danhMuc.reduce((a, u) => a + (capacity(u) || 0), 0));
    tags.LUU_Y_DANH_MUC = 'Nguồn: danh mục đơn vị cấp nước đang hoạt động.' +
      (thieuCS.length ? ' Thiếu công suất, chưa xếp bậc: ' + thieuCS.map((u) => u.csccn_name).join(', ') + '.' : ' Đủ công suất.') +
      (thieuHo.length ? ' Thiếu số hộ ở ' + so(thieuHo.length) + '/' + so(danhMuc.length) + ' đơn vị nên tổng số hộ thấp hơn thực tế; cần thu thập và cập nhật.' : ' Đủ số hộ.');
    tags.LUU_Y_CONG_SUAT = 'Hệ thống chỉ có công suất thiết kế; điền thêm công suất thực tế.' + (thieuCS.length ? ' Tổng chưa gồm ' + so(thieuCS.length) + ' đơn vị thiếu công suất.' : '');

    // --- A.3
    const tongHo = danhMuc.reduce((a, u) => a + (soHo(u) || 0), 0), heSo = Number(o.nguoiMoiHo) > 0 ? Number(o.nguoiMoiHo) : null, danSo = Number(o.danSoTinh) > 0 ? Number(o.danSoTinh) : null;
    const canhBaoHo = thieuHo.length ? ' Số hộ còn thiếu ở ' + so(thieuHo.length) + '/' + so(danhMuc.length) + ' đơn vị, nên số này thấp hơn thực tế.' : '';
    if (heSo && tongHo) {
      const dan = Math.round(tongHo * heSo);
      tags.SO_DAN = so(dan); tags.TYLE_DAN = danSo ? so((dan / danSo) * 100) : TRONG;
      tags.LUU_Y_DAN = 'Ước tính: ' + so(tongHo) + ' hộ × ' + so(heSo) + ' người/hộ' + (danSo ? ', chia tổng dân số ' + so(danSo) + ' người' : '; chưa đọc được dân số toàn thành phố') + '. Thay bằng số chính thức nếu có.' + canhBaoHo;
    } else {
      tags.SO_DAN = tongHo ? so(tongHo) + ' hộ' : TRONG; tags.TYLE_DAN = TRONG;
      tags.LUU_Y_DAN = 'Hệ thống chỉ có số hộ, chưa có số dân. Điền số dân và tỷ lệ' + (danSo ? ' (tổng dân số các phường, xã trên hệ thống: ' + so(danSo) + ' người)' : '') + '.' + canhBaoHo;
    }

    // --- B.2, A.4
    const ngkChuaXep = bangTheoBac('NGK', ngk), coSoGS = coSoCua(ngk), chuaRo = !coSoGS.length && ngk.length > 0;
    tags.GS_DV = chuaRo ? TRONG : so(coSoGS.length);
    for (let b = 1; b <= 4; b++) tags['GS_DV_' + b] = chuaRo ? TRONG : so(coSoGS.filter((u) => bacCongSuat(u) === b).length);
    tags.GS_HO = congHo(coSoGS) || TRONG;
    tags.NGK_GHICHU = ngkChuaXep.length ? tomTat(ngkChuaXep) + ' chưa xác định đơn vị cấp nước hoặc công suất' : '';
    tags.LUU_Y_NGOAI_KIEM = 'Tổng ' + tomTat(ngk) + '.' +
      (ngkChuaXep.length ? ' ' + tomTat(ngkChuaXep) + ' chưa ghi đơn vị cấp nước (hoặc đơn vị thiếu công suất) nên chưa xếp được vào cột công suất; thông số không đạt của các mẫu này: ' + lietKe(ngkChuaXep) + '. Cần phân bổ vào 4 cột và điền mục A.4.' : '') + luuYMau(ngk);
    tags.SD_GHICHU = 'Chưa giám sát định kỳ; bổ sung các đợt đột xuất';

    // --- C.1.2
    const nokChuaXep = bangTheoBac('NOK', nok);
    tags.LUU_Y_NOI_KIEM = 'Tổng ' + tomTat(nok) + ', do đơn vị cấp nước nộp lên hệ thống.' +
      (nokChuaXep.length ? ' ' + tomTat(nokChuaXep) + ' của đơn vị thiếu công suất, chưa xếp vào cột nào.' : '') + luuYMau(nok) +
      (chuaPhanLoai ? ' ' + so(chuaPhanLoai) + ' mẫu trong kỳ có đơn vị lấy mẫu không thuộc danh mục, chưa tính vào nội kiểm hay ngoại kiểm.' : '');

    // --- C.1.1 (4): tần suất nhóm A
    const du = (m) => NHOM_A_KEYS.every((k) => k in m.kq);
    const dem = new Map(); // cơ sở -> số mẫu đủ thông số theo 12 tháng
    nok.forEach((m) => {
      if (!dem.has(m.coSo)) dem.set(m.coSo, Array(12).fill(0));
      if (du(m)) dem.get(m.coSo)[thangTrongKy(m.key)]++;
    });
    const dungQD = (m) => du(m) && dem.get(m.coSo)[thangTrongKy(m.key)] >= soMauToiThieu(capacity(m.coSo));
    for (let b = 1; b <= 4; b++) {
      const d = nok.filter((m) => m.bac === b), dung = d.filter(dungQD).length;
      tags['TSA_DV_' + b] = so([...dem].filter(([u, t]) => bacCongSuat(u) === b && t.every((n) => n > 0)).length);
      tags['TSA_DUNG_' + b] = soTyLe(dung, d.length);
      tags['TSA_KDUNG_' + b] = soTyLe(d.length - dung, d.length);
    }
    const thieu = NHOM_A.map((a) => [a[2], nok.length - coXetNghiem(nok, a[1])]).filter((x) => x[1] > 0).sort((x, y) => y[1] - x[1]);
    tags.LUU_Y_TAN_SUAT = 'Tự tính từ mẫu đã nộp: đơn vị đạt tần suất khi cả 12 tháng của kỳ đều có mẫu đủ 10 thông số nhóm A; mẫu đúng quy định khi đủ thông số và tháng đó đủ số mẫu tối thiểu theo Điều 4. Đơn vị chưa nộp đủ kết quả bị tính là chưa đạt, cần đối chiếu hồ sơ.' +
      (thieu.length ? ' ' + so(nok.filter((m) => !du(m)).length) + ' mẫu thiếu thông số nhóm A (' + thieu.slice(0, 3).map((x) => x[0] + ': ' + so(x[1])).join(', ') + ').' : '');

    // --- Đ (SPEC-023): bản nháp nhận xét, kiến nghị; câu nào không đủ căn cứ thì bỏ (INV-07)
    const tenTS = new Map(params.map((p) => [p.key, p.name]).concat(NHOM_A.map((a) => [a[1], a[2]])));
    const thongSoVuot = (ds) => [...tenTS.keys()].map((k) => [k, khongDatTheo(ds, k)]).filter((x) => x[1] > 0).sort((a, b) => b[1] - a[1]);
    const lietKeVuot = (ds) => thongSoVuot(ds).map(([k, n]) => [tenTS.get(k), n]).concat([['không rõ thông số', khongRoThongSo(ds)]]).filter((x) => x[1] > 0).map(([ten, n]) => ten + ' ' + so(n) + ' mẫu').join(', ');
    const datKhongDat = (ds) => {
      const dat = ds.filter((m) => m.dat).length, kdat = ds.filter((m) => m.khongDat).length, chua = ds.length - dat - kdat;
      return so(ds.length) + ' mẫu nước: ' + [dat + kdat ? 'đạt quy chuẩn ' + soTyLe(dat, ds.length) + ', không đạt ' + soTyLe(kdat, ds.length) : '', chua ? 'chưa đánh giá ' + so(chua) : ''].filter(Boolean).join(', ');
    };
    const nhanXet = [], kienNghi = [], xau = ngk.filter((m) => m.khongDat), xauNok = nok.filter((m) => m.khongDat);
    // SPEC-024: chỉ xét các tháng của kỳ đã kết thúc trước ngày lập báo cáo
    const hai = (n) => String(n).padStart(2, '0'), homNayKey = now.getFullYear() + '-' + hai(now.getMonth() + 1) + '-' + hai(now.getDate());
    const soThangXong = Array.from({ length: 12 }, (_, i) => o.nam + '-' + hai(i + 1) + '-14').filter((k) => k < homNayKey).length;
    if (tong && homNayKey <= ky.den) nhanXet.push('Kỳ báo cáo chưa kết thúc, số liệu tính đến ngày ' + ngayVN(homNayKey) + '.');
    if (ngk.length) nhanXet.push('Trong kỳ báo cáo đã giám sát, ngoại kiểm ' + (coSoGS.length ? so(coSoGS.length) + (coSoGS.every((u) => danhMuc.includes(u)) ? '/' + so(danhMuc.length) : '') + ' đơn vị cấp nước với ' : '') + datKhongDat(ngk) + '.');
    if (xau.length) {
      const theoDV = new Map();
      xau.forEach((m) => theoDV.set(m.coSo, (theoDV.get(m.coSo) || 0) + 1));
      const ts = lietKeVuot(xau);
      nhanXet.push((ts ? 'Thông số không đạt trong ngoại kiểm: ' + ts + '. ' : '') + 'Đơn vị cấp nước có mẫu không đạt: ' + [...theoDV].sort((a, b) => b[1] - a[1]).map(([u, n]) => (u ? u.csccn_name : 'chưa xác định đơn vị') + ' (' + so(n) + ' mẫu)').join(', ') + '.');
    }
    if (tong) {
      const daNop = new Set(coSoCua(nok)), chuaNop = soThangXong ? danhMuc.filter((u) => !daNop.has(u)).length : 0;
      const ngoaiDM = [...daNop].filter((u) => !danhMuc.includes(u)).length;
      const dvThang = Array.from({ length: 12 }, () => new Set());
      nok.forEach((m) => dvThang[thangTrongKy(m.key)].add(m.coSo));
      const thangXong = dvThang.slice(0, soThangXong), nopThieu = danhMuc.filter((u) => daNop.has(u) && thangXong.some((s) => !s.has(u))).length;
      const nguong = Math.max(...thangXong.map((s) => s.size)) * TY_LE_THANG_THIEU, khoang = [];
      thangXong.forEach((s, i) => { if (s.size < nguong) { const c = khoang[khoang.length - 1]; if (c && c[1] === i - 1) c[1] = i; else khoang.push([i, i]); } });
      const nam0 = Number(ky.tu.slice(0, 4)), moc = (i, ngay) => String(ngay).padStart(2, '0') + '/' + String(((i + 11) % 12) + 1).padStart(2, '0') + '/' + (i ? nam0 + 1 : nam0);
      const thangThieu = khoang.map(([a, b]) => moc(a, 15) + ' đến ' + moc(b + 1, 14)).join('; ');
      const ts = lietKeVuot(xauNok);
      if (nok.length) nhanXet.push((daNop.size ? 'Có ' + so(daNop.size) + (ngoaiDM ? '' : '/' + so(danhMuc.length)) + ' đơn vị cấp nước' + (ngoaiDM ? ', trong đó ' + so(ngoaiDM) + ' đơn vị không còn trong danh mục hoạt động,' : '') + ' có kết quả' : 'Kết quả') + ' nội kiểm trên hệ thống với ' + datKhongDat(nok) + (ts ? '. Thông số không đạt: ' + ts : '') + '.');
      if (chuaNop || nopThieu || thangThieu) {
        nhanXet.push([chuaNop ? so(chuaNop) + ' đơn vị chưa có kết quả nội kiểm trên hệ thống' : '', nopThieu ? so(nopThieu) + ' đơn vị đã nộp nhưng thiếu kết quả ít nhất một tháng' : '', thangThieu ? 'số liệu nội kiểm từ ' + thangThieu + ' chưa đầy đủ' : ''].filter(Boolean).join('; ').replace(/^s/, 'S') + '; chưa đủ cơ sở đánh giá tần suất nội kiểm cả năm.');
      }
      if (thieu.length) nhanXet.push(so(nok.filter((m) => !du(m)).length) + ' mẫu nội kiểm chưa đủ thông số nhóm A, thiếu nhiều nhất là ' + thieu[0][0] + ' (' + so(thieu[0][1]) + ' mẫu).');
      if (xau.length || xauNok.length) kienNghi.push(kienNghiKhacPhuc(thongSoVuot(xau.concat(xauNok))));
      if (chuaNop || nopThieu || thangThieu) kienNghi.push('Các đơn vị cấp nước chưa nộp hoặc nộp chưa đủ bổ sung kết quả nội kiểm của kỳ báo cáo.');
      if (thieu.length) kienNghi.push('Các đơn vị cấp nước xét nghiệm đủ thông số nhóm A, chú ý ' + thieu[0][0] + '.');
      if (thieuHo.length) kienNghi.push('Các đơn vị cấp nước cung cấp số hộ, số dân được cấp nước; hiện ' + so(thieuHo.length) + '/' + so(danhMuc.length) + ' đơn vị chưa có số hộ trên hệ thống.');
    }
    const gach = (ds) => ds.map((x) => '- ' + x).join('\n');
    tags.NHAN_XET = gach(nhanXet); tags.KIEN_NGHI = gach(kienNghi);

    const luuY = [['A.1, C.1.1', tags.LUU_Y_DANH_MUC], ['A.2', tags.LUU_Y_CONG_SUAT], ['A.3', tags.LUU_Y_DAN], ['A.4, B.2.1', tags.LUU_Y_NGOAI_KIEM],
      ['C.1.1 (4)', tags.LUU_Y_TAN_SUAT], ['C.1.2', tags.LUU_Y_NOI_KIEM],
      ['Điền tay', 'A.5, B.1, B.2.2 (dòng 1, 4, 5), B.3, C.1.1 (dòng 3, 5, 6, 7), C.2, D: hệ thống không có dữ liệu.'],
      ['Đ', 'Bản nháp sinh từ số liệu của kỳ; đọc và sửa trước khi trình ký. Sửa tay số ở các bảng thì sửa cả câu tương ứng.']];
    return { tags, luuY, tongMau: tong };
  }

  return { buildMau03, reportPeriod, defaultYear, bacCongSuat, soMauToiThieu, thangTrongKy, NHOM_A, BAC_TEN };
});
