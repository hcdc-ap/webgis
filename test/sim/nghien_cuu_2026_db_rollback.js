// BỘ NGHIÊN CỨU 2026 trên lược đồ, RLS và RPC THẬT của Supabase, trong giao dịch rồi ROLLBACK (không để lại gì).
// 462 điểm GIẢ (bộ `gia2026`, không đụng bộ nk2026 và không mở kết cục thật): đồng bộ thuộc tính (anon + khóa kênh) -> duyệt lớp ranh -> tính tiêu chí từ bản đồ
// -> xếp mức định vị -> chấm R, R_NC -> khóa -> mở kết cục -> kiểm chứng. Kết quả được tính lại độc lập bằng doc_lap_2026.py (lệch tối đa 0,001).
// Chạy: node test/sim/nghien_cuu_2026_db_rollback.js [thư mục ghi dữ liệu giả và kết quả]
const fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process'), assert = require('assert');
const SC = require('../../scoring-core.js'), ROOT = path.join(__dirname, '../..');
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? '  ✅' : '  ❌', m); };
function sql(text) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'nc-')), f = path.join(d, 'q.sql'); fs.writeFileSync(f, text);
  try {
    const o = cp.execSync(`supabase db query --linked --output-format json -f "${f}"`, { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe'] });
    const j = JSON.parse(o.slice(o.search(/[[{]/), Math.max(o.lastIndexOf('}'), o.lastIndexOf(']')) + 1)); return (j.rows || j)[0].x;
  } catch (e) { throw new Error(String(e.stderr || e.message).slice(-1500)); }
  finally { fs.rmSync(d, { recursive: true }); }
}
const J = (v) => '$dl$' + JSON.stringify(v) + '$dl$::jsonb';
const BANG = ['research_datasets', 'research_points', 'research_dataset_samples', 'research_locks', 'research_lop_nguon', 'research_kenh_khoa', 'research_toado_de_xuat', 'research_doi_chieu_ban_do', 'water_reports', 'delphi_criteria', 'delphi_responses', 'ahp_submissions', 'criteria_weights', 'monitoring_points', 'analysis_runs'];

let a = 20261230; const rnd = () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; };
const co = (p) => rnd() < p, thieu = (p, v) => (co(p) ? null : v), tr = (x, n = 1) => Number(x.toFixed(n));
const W = { KN01: 0.13, KN02: 0.12, KN03: 0.08, KN04: 0.07, KN05: 0.05, KN06: 0.11, KN07: 0.08, KN08: 0.07, KN10: 0.04, KN11: 0.04, HQ01: 0.08, HQ02: 0.05, DBP01: 0.04, DBP02: 0.04 };

(async () => {
  const nen = sql(`select json_build_object('bang', (select json_agg(tablename) from pg_tables where schemaname = 'public' and tablename in (${BANG.map((b) => `'${b}'`)})),
    'xa', (select json_agg(json_build_array(round(ST_Y(geom)::numeric, 5), round(ST_X(geom)::numeric, 5)) order by "maXa") from hcm_ward_stats)) as x;`);
  const DAU_VET = `select json_build_object(${nen.bang.sort().map((b) => `'${b}', (select count(*) || ':' || coalesce(md5(string_agg(md5(t::text), '' order by md5(t::text))), '') from public.${b} t)`).join(',')}) as x;`;
  const truoc = sql(DAU_VET);

  const diem = Array.from({ length: 462 }, (_, i) => { const x = nen.xa[i % nen.xa.length]; return { diem_id: 'GIA-' + String(i + 1).padStart(3, '0'), lat: tr(x[0] + (rnd() - 0.5) * 0.01, 5), lng: tr(x[1] + (rnd() - 0.5) * 0.01, 5), loai_mau: i % 50 === 7 ? 'NGHD' : 'HGD' }; });
  const thuocTinh = diem.map((p) => { const bl = thieu(0.2, co(0.2));
    return { diem_id: p.diem_id, vi_tri_mang: thieu(0.05, ['Đầu', 'Giữa', 'Cuối'][Math.floor(rnd() * 3)]), ap_luc_m: thieu(0.08, tr(4 + rnd() * 26)), water_age_gio: thieu(0.5, tr(2 + rnd() * 90)), tuoi_ong_nam: thieu(0.15, tr(1 + rnd() * 45)),
      diem_bat_loi: bl, can_cu_bat_loi: bl ? 'Giả lập' : null, qua_be_chua: thieu(0.03, co(0.35)), ty_le_gieng: thieu(0.1, tr(rnd() * 40)), nguon_gieng: null, so_khieu_nai: thieu(0.1, co(0.25) ? 1 + Math.floor(rnd() * 3) : 0),
      moi_dau_noi: thieu(0.1, co(0.15)), uoc_luong: co(0.08) ? ['KN04'] : [], nguon_du_lieu: 'Giả lập', ngay_thu_thap: '2027-01-15' }; });
  const muc = diem.map((p) => { const r = rnd(); return Object.assign({ muc: r < 0.75 ? 1 : r < 0.96 ? 2 : 3, muc_cu: null, can_cu: 'Dữ liệu giả lập' }, p); });
  const admin = `reset role; select set_config('request.jwt.claims', json_build_object('sub', ad, 'role', 'authenticated', 'email', 'gia@test')::text, true) from _id; set local role authenticated;`;
  const mig = ['de_cuong_b_20270102', 'de_cuong_c_20270102', 'boc_ham_definer_20261231'].map((f) => fs.readFileSync(path.join(__dirname, '../../sql', f + '.sql'), 'utf8').replace(/^\s*(begin|commit);\s*$/gm, '')).join('\n'); // SPEC-036 B, C
  const dung = `begin; set local lock_timeout = '5s'; set local statement_timeout = '100s';
${mig}
create temp table _id as select (select id from public.profiles where role::text = 'admin' limit 1) as ad; grant select on _id to authenticated;
create function pg_temp.loi(q text, can text) returns boolean language plpgsql as $f$ begin begin execute q; exception when others then return position(can in sqlerrm) > 0; end; return false; end $f$;
delete from ahp_submissions; delete from criteria_weights;
update delphi_criteria set trang_thai = case when ma_tieu_chi = any (array(select jsonb_object_keys(${J(W)}))) then 'giu_lai' else 'loai' end;
insert into criteria_weights (ma_tieu_chi, nhom, w_nhom, w_cuc_bo, w_toan_cuc) select c.ma_tieu_chi, c.nhom, 1, (e.value #>> '{}')::numeric, (e.value #>> '{}')::numeric from jsonb_each(${J(W)}) e join delphi_criteria c on c.ma_tieu_chi = e.key;
insert into research_datasets (id, ten, loai, ky_xet_tu, ky_xet_den, nguong_ap_luc_m, thong_so_nhom_a) values ('gia2026', 'Bộ giả lập', 'chinh', '2026-01-01', '2026-12-31', 10, '{coli_tong,ecoli,mau,muivi,ph,do_duc,asen,clo_du,pec,amoni}');
insert into research_points (dataset_id, diem_id, lat, lng, loai_mau) select 'gia2026', diem_id, lat, lng, loai_mau from jsonb_to_recordset(${J(diem)}) x(diem_id text, lat numeric, lng numeric, loai_mau text);
insert into research_kenh_khoa (id, khoa_bam) values (1, encode(sha256(repeat('g', 40)::bytea), 'hex')) on conflict (id) do update set khoa_bam = excluded.khoa_bam;
set local role anon; select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$ begin assert (research_points_sync(repeat('g', 40), 'gia2026', ${J(thuocTinh)})->>'n')::int = 462, 'dong bo thuoc tinh'; end $$;
${admin}
do $$ declare ds text[]; begin select array_agg(id::text) into ds from research_lop_nguon where trang_thai = 'cho_duyet'; if ds is not null then perform research_lop_duyet(ds, 'dung'); end if;
  perform research_tinh_tieu_chi('gia2026', 10, 500);
  assert (research_dinh_vi_nap('gia2026', ${J(muc)})->>'con_trong')::int = 0, 'muc dinh vi'; end $$;`;

  console.log('\n[1] Nạp 462 điểm giả, đồng bộ thuộc tính, duyệt lớp ranh, tính tiêu chí từ bản đồ');
  const g = sql(`${dung}
create temp table _kq as select json_build_object('p', (select json_agg(to_jsonb(r) - 'cap_nhat' order by diem_id) from research_points r where dataset_id = 'gia2026'), 'bb', (select json_agg(ma_tieu_chi) from delphi_criteria where bat_buoc and trang_thai = 'giu_lai')) x;
reset role; select x from _kq; rollback;`);
  ok(g.p.length === 462 && g.p.every((p) => p.muc_dinh_vi) && g.p.some((p) => p.gan_o_nhiem) && g.p.some((p) => p.gan_o_nhiem === false), `462 điểm; XR08 tính được cho ${g.p.filter((p) => p.gan_o_nhiem !== null).length} điểm, BP02 cho ${g.p.filter((p) => p.khoang_cach_diem !== null).length} điểm`);

  console.log('\n[2] Chấm R, R_NC và sinh kết cục giả có quan hệ biết trước với R_NC');
  const wr = Object.keys(W).sort().map((c) => ({ ma_tieu_chi: c, w_toan_cuc: W[c] })), kq = SC.chamBoDuLieu(g.p, wr, g.bb); Object.assign(kq, { nguong: { XR02: 10, XR08: 500, HQ02: 300 }, trong_so_bo_cap_nuoc: Object.fromEntries(Object.keys(W).map((c, i, a) => [c, W[c] + (i % 2 ? -1 : 1) * 0.01])), ly_do_bo_cap_nuoc: null });
  ok(kq.n_r > 300 && !kq.chong_lan.length && kq.jenks_r_nc, `${kq.n_r}/462 điểm có R, ${kq.n_r_nc} có R_NC, ngưỡng Jenks ${kq.jenks_r_nc.map((x) => x.toFixed(4)).join(' và ')}`);
  ok(kq.bo_muc3 > 0 && kq.bo_gieng > 0 && kq.n + kq.bo_muc3 + kq.bo_gieng === 462 && kq.diem.every((d) => !d.ngoai_pham_vi || (d.r === null && d.r_nc === null)), `${kq.bo_muc3} điểm Mức 3 và ${kq.bo_gieng} điểm giếng khoan không được chấm; ${kq.n} điểm trong phạm vi`);
  const nc = kq.diem.map((d) => d.r_nc).filter((x) => x !== null), tb = nc.reduce((s, x) => s + x, 0) / nc.length;
  const mau = diem.map((p, i) => { const r = kq.diem[i].r_nc === null ? tb : kq.diem[i].r_nc, u = rnd();
    return { ma: 'MAU-' + p.diem_id, diem_id: p.diem_id, lat: p.lat, lng: p.lng, loai: i < 449 ? 'dinh_ky' : 'dot_xuat', ngay: `2026-${String(1 + (i % 12)).padStart(2, '0')}-15`, hl: co(0.02) ? null : u < 1 / (1 + Math.exp(2.6 - 11 * (r - tb))) ? 'K' : 'Đ', a: !co(0.1) }; });
  const { diem: dc, ...goi } = kq;

  console.log('\n[3] Khóa, mở kết cục (giao dịch thứ hai, dựng lại y hệt rồi ROLLBACK)');
  const mo = `research_open_outcome('gia2026', (select id from research_locks where dataset_id = 'gia2026' and huy_luc is null))`;
  const x = sql(`${dung} reset role;
insert into water_reports (sample_code, sampling_date, hl_vs, status, lat, lng, coli_tong, ecoli, mau, muivi, ph, do_duc, asen, clo_du, pec, amoni)
  select ma, ngay, hl, 'approved', lat, lng, 0, 0, 1, 'Không', 7, 0.5, 0, case when a then 0.5 end, 1, 0 from jsonb_to_recordset(${J(mau)}) x(ma text, ngay date, hl text, lat numeric, lng numeric, a boolean);
insert into research_dataset_samples (dataset_id, sample_code, diem_id, loai_hinh_gs) select 'gia2026', ma, diem_id, loai from jsonb_to_recordset(${J(mau)}) x(ma text, diem_id text, loai text);
create temp table _mo (x jsonb); grant all on _mo to authenticated; ${admin}
do $$ declare k jsonb; t timestamptz; begin
  select max(cap_nhat) into t from research_points where dataset_id = 'gia2026';
  assert pg_temp.loi($q$select ${mo}$q$, 'Chưa khóa'), 'mo ket cuc khi chua khoa';
  assert pg_temp.loi(format($q$select research_lock('gia2026', %L, %L, 'Người thử', %L)$q$, ${J(goi)}, jsonb_set(${J(dc)}, '{0,r}', '0.999999'), t), 'nhất quán'), 'khoa diem bi sua';
  k := research_lock('gia2026', ${J(goi)}, ${J(dc)}, 'Người thử', t); assert (k->>'n')::int = 462, 'khoa';
  assert pg_temp.loi($q$update criteria_weights set w_toan_cuc = 0.5$q$, 'đang khóa'), 'sua trong so khi khoa';
  assert pg_temp.loi($q$select research_tinh_tieu_chi('gia2026', 20)$q$, 'đang khóa'), 'doi nguong khi khoa';
  reset role; insert into research_dataset_samples select dataset_id, 'THEM', diem_id, 'dinh_ky' from research_points where dataset_id = 'gia2026' limit 1; set local role authenticated;
  assert pg_temp.loi($q$select ${mo}$q$, 'Danh sách mẫu đã khác'), 'mo khi danh sach mau khac luc khoa';
  reset role; delete from research_dataset_samples where sample_code = 'THEM' and dataset_id = 'gia2026'; set local role authenticated;
  insert into _mo select ${mo};
end $$;
create temp table _kq as select json_build_object('mo', (select x from _mo), 'khoa', (select payload from research_locks where dataset_id = 'gia2026'), 'p', (select json_agg(r order by diem_id) from research_points r where dataset_id = 'gia2026')) x;
reset role; select x from _kq; rollback;`);
  ok(x.mo.diem.length === 462 && x.mo.mo_luc && !x.mo.bo_sung, 'từ chối mở khi chưa khóa, từ chối điểm bị sửa tay, khóa được, chặn sửa trọng số và ngưỡng khi khóa, mở được kết cục');
  const theo = Object.fromEntries(x.mo.diem.map((d) => [d.diem_id, d]));
  ok(mau.every((m) => { const v = m.hl === null ? null : m.hl === 'K' ? 1 : 0, d = theo[m.diem_id]; return m.loai === 'dinh_ky' ? d.khong_dat === v : d.khong_dat === null && d.khong_dat_gop_dot_xuat === v; }), 'kết cục mở ra khớp từng mẫu giả; mẫu đột xuất không lọt vào phân tích chính; mẫu chưa kết luận để trống');

  console.log('\n[4] Kiểm chứng bằng stats_core.py trên dữ liệu ĐỌC NGƯỢC từ DB, rồi tính lại độc lập');
  const khoa = x.khoa.payload, dn = SC.phuongAnDoNhay(x.p, khoa), cb = SC.chuanBiDiem(x.p, false, khoa.xr07_cach_do || undefined), codes = Object.keys(khoa.trong_so).filter((c) => /^(KN|HQ)/.test(c)).sort();
  ok(dn.goc.diem.every((d, i) => d.r_nc === null ? x.khoa.diem[i].r_nc === null : Math.abs(d.r_nc - x.khoa.diem[i].r_nc) < 1e-9 && d.nhom_nc === x.khoa.diem[i].nhom_nc), 'chấm lại từ DB trùng bản khóa');
  const vao = x.p.map((p, i) => { const k = theo[p.diem_id], bien = {}; codes.forEach((c) => { const v = SC.getFeatureValue(cb[i], SC.CRITERIA_MAP[c]); bien[SC.maHienThi(c)] = v === null ? null : Number(v); });
    return { cum: p.ma_xa, nhom: dn.goc.diem[i].nhom_nc, r_nc: dn.goc.diem[i].r_nc, khong_dat: k.khong_dat, khong_dat_gop: k.khong_dat_gop_dot_xuat, khong_dat_mau_dau: k.khong_dat_mau_dau, n_mau: k.n_mau, du_nhom_a: k.du_nhom_a, khong_dat_nhom_a: k.khong_dat_nhom_a, muc_dinh_vi: p.muc_dinh_vi, giap_ranh: p.giap_ranh, bien }; });
  const py = (args, input) => { const o = cp.spawnSync('python', ['-X', 'utf8', ...args], { cwd: ROOT, input: JSON.stringify(input), encoding: 'utf8', timeout: 100000, maxBuffer: 1 << 28 }); if (o.status) throw new Error(o.stderr.slice(-1500)); return JSON.parse(o.stdout); };
  const stats = (points, n) => py(['-c', `import sys, json; from stats_core import run_research_validation as f; d = json.load(sys.stdin); print(json.dumps(f(d["points"], d["phuong_an"], bootstrap_n=${n})))`], { points, phuong_an: dn.phuong_an });
  const doc = (v, k) => py([path.join(__dirname, 'doc_lap_2026.py')], { points: x.p, w: W, bb: g.bb, jenks: khoa.jenks_r_nc, diem: x.khoa.diem, vao: v, kq: k });
  const s = stats(vao, 2000), dl = doc(vao, s);
  dl.forEach(([ten, w, d, dat]) => ok(dat, `${ten}: web ${Number(w).toPrecision(6)} | độc lập ${Number(d).toPrecision(6)}`));
  ok(s.chinh.auc > 0.6 && s.chinh.ci95[0] > 0.5, `tìm lại được quan hệ cài sẵn: AUC ${s.chinh.auc.toFixed(3)}, KTC 95% ${s.chinh.ci95.map((v) => v.toFixed(3)).join(' đến ')}, ${s.chinh.n_khong_dat} điểm không đạt, kết luận "${s.chinh.ket_luan}"`);
  // biến cố hiếm: 12, 5, 3 điểm không đạt -> p chính xác, quy tắc dưới 10 và dưới 5
  const luat = (c) => c.n_khong_dat < 10 ? 'khong_ket_luan' : Math.min(c.ci95[0], c.ci95_hm[0]) > 0.5 ? 'co_tin_hieu' : Math.max(c.ci95[1], c.ci95_hm[1]) < 0.5 ? 'nguoc_chieu' : 'chua_xac_dinh';
  ok(s.chinh.ket_luan === luat(s.chinh), `kết luận theo hai khoảng tin cậy: ${s.chinh.ket_luan}`);
  const dungDuoc = (v) => v.r_nc !== null && v.muc_dinh_vi === 1 && v.khong_dat === 1;
  [12, 5, 3].forEach((n) => {
    let con = n; const hiem = vao.map((v) => { const o = Object.assign({}, v); if (v.khong_dat === 1 && !(dungDuoc(v) && con-- > 0)) ['khong_dat', 'khong_dat_gop', 'khong_dat_mau_dau', 'khong_dat_nhom_a'].forEach((c) => { if (o[c] === 1) o[c] = 0; }); return o; });
    const h = stats(hiem, 200), d = doc(hiem, h), xau = d.filter((r) => !r[3]);
    ok(h.chinh.n_khong_dat === n && h.phu.so_sanh_nhom.phep === 'Fisher–Freeman–Halton' && h.chinh.ket_luan === luat(h.chinh) && !!h.chinh.ci95 === n >= 5 && !!h.chinh.vi_tri === n < 5 && h.phu.mann_whitney.p_chinh_xac !== null && !xau.length, `biến cố hiếm, ${n} điểm không đạt: ${h.phu.so_sanh_nhom.phep}, p ${h.phu.so_sanh_nhom.p.toFixed(4)}, ${d.length - xau.length}/${d.length} chỉ số khớp tính độc lập, kết luận "${h.chinh.ket_luan}" ${JSON.stringify(xau)}`);
  });
  if (process.argv[2]) fs.writeFileSync(path.join(process.argv[2], 'ket_qua_gia_2026.json'), JSON.stringify({ p: x.p, khoa: x.khoa, mo: x.mo, w: wr, bb: g.bb, vao, kq: s, doi_chieu: dl }));

  console.log('\n[5] DB trước và sau');
  const sau = sql(DAU_VET); let nguyen = true; try { assert.deepStrictEqual(sau, truoc); } catch (e) { nguyen = false; console.log(e.message.slice(0, 900)); }
  ok(nguyen, `${nen.bang.length} bảng (số dòng + băm nội dung): không đổi`); console.log('  ', Object.entries(sau).map(([k, v]) => k + ' ' + v.split(':')[0]).join(', '));
  console.log(fails ? `\n❌ ${fails} kiểm tra thất bại` : '\n✅ BỘ 2026 TRÊN DB THẬT (ROLLBACK): tất cả đạt'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error('❌', e.message); process.exit(1); });
