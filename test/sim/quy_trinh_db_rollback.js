// TOÀN QUY TRÌNH trên lược đồ, RLS và RPC THẬT của Supabase, trong MỘT giao dịch rồi ROLLBACK (không để lại gì).
// 10 phiếu giả: phiếu Google Form qua kênh tự động (anon + khóa) -> mở vòng 2 -> nộp vòng 2 (anon) -> chốt KAMET -> nộp AHP (anon) -> lưu trọng số
// -> chấm R trên 1.330 điểm thật -> kiểm chứng thống kê. Đếm dòng và băm nội dung trước/sau để chứng minh DB không đổi.
// Chạy: node test/sim/quy_trinh_db_rollback.js   (cần `supabase` đã link; khóa các bảng Delphi/AHP vài giây)
const fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process'), assert = require('assert');
const A = require('../../ahp-core.js'), SC = require('../../scoring-core.js'), IMP = require('../../delphi-import-core.js'), PL = require('../../pipeline-core.js');
const ROOT = path.join(__dirname, '../..');
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? '  ✅' : '  ❌', m); };
function sql(text) {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'qt-')), 'q.sql'); fs.writeFileSync(f, text);
  try {
    const o = cp.execSync(`supabase db query --linked --output-format json -f "${f}"`, { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe'] });
    const j = JSON.parse(o.slice(o.search(/[[{]/), Math.max(o.lastIndexOf('}'), o.lastIndexOf(']')) + 1)); return (j.rows || j)[0].x;
  } catch (e) { throw new Error(String(e.stderr || e.message).slice(-1500)); }
  finally { fs.rmSync(path.dirname(f), { recursive: true }); }
}
const J = (v) => '$dl$' + JSON.stringify(v) + '$dl$::jsonb';
const BANG = ['delphi_experts', 'delphi_expert_tokens', 'delphi_criteria', 'delphi_responses', 'ahp_submissions', 'criteria_weights', 'monitoring_points', 'point_attributes', 'analysis_runs'];
const DAU_VET = `select json_build_object('bang', json_build_object(${BANG.map((b) => `'${b}', (select count(*) || ':' || coalesce(md5(string_agg(t::text, '|' order by t::text)), '') from public.${b} t)`).join(',')}),
  'cot', (select md5(string_agg(table_name || column_name || data_type, ',' order by table_name, column_name)) from information_schema.columns where table_schema = 'public'),
  'rang_buoc', (select md5(string_agg(conname || pg_get_constraintdef(oid), ',' order by conname, conrelid)) from pg_constraint where connamespace = 'public'::regnamespace),
  'chinh_sach', (select md5(string_agg(tablename || policyname || coalesce(qual, '') || coalesce(with_check, ''), ',' order by tablename, policyname)) from pg_policies where schemaname = 'public'),
  'ham', (select md5(string_agg(md5(prosrc) || proname, ',' order by proname, oid)) from pg_proc where pronamespace = 'public'::regnamespace)) as x;`;

let a = 20261225; const rnd = () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; };
const kep = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(v)));

(async () => {
  const [truoc, nen] = [sql(DAU_VET), sql(`select json_build_object('crit', (select json_agg(c order by thu_tu) from delphi_criteria c), 'mp', (select json_agg(m) from monitoring_points m), 'at', (select json_agg(p) from point_attributes p),
    'cg', (select json_agg(ma_chuyen_gia order by ma_chuyen_gia) from delphi_experts)) as x;`)];
  const CG = nen.cg.slice(0, 10), LAB = ['Rất không đồng ý', 'Không đồng ý', 'Trung lập', 'Đồng ý', 'Rất đồng ý'], DO = ['Chưa có dữ liệu', 'Có thể thu thập trong kỳ nghiên cứu', 'Có sẵn ngay'];
  const crit = nen.crit.map((c) => Object.assign({}, c, { trang_thai: 'ung_vien' })), tok = Object.fromEntries(CG.map((c, i) => [c, ('t' + i).repeat(16)]));

  console.log('\n[1] CSV theo cấu trúc form mới -> bộ nhập của webapp');
  // kịch bản: tiêu chí 0 bị chấm thấp (loại), tiêu chí 1 chia rẽ, tiêu chí 2 chưa có dữ liệu (dự trữ), còn lại đồng thuận
  const diem = (i, e, vong) => (i === 0 ? kep(2 + rnd() * 0.6, 1, 5) : i === 1 ? (e % 2 ? 5 : 2) : kep(4.3 + (rnd() - 0.5) * (vong === 1 ? 1.6 : 0.8), 1, 5));
  const head = ['Timestamp', 'Mã chuyên gia', 'Họ và tên'].concat(...crit.map((c) => ['Cần thiết', 'Phù hợp', 'Khả thi', 'Khả năng đo lường'].map((k) => `Nhóm:\n${c.ten_tieu_chi} [${k}]`)));
  const dong = CG.map((cg, e) => ['t', cg, 'Người thử ' + e].concat(...crit.map((c, i) => [LAB[diem(i, e, 1) - 1], LAB[kep(4.4 + rnd() * 0.6, 1, 5) - 1], LAB[3 + (rnd() < 0.5 ? 1 : 0)], DO[i === 2 ? 0 : 2]])));
  const imp = IMP.convert([head, ...dong].map((r) => r.map((v) => '"' + v + '"').join(',')).join('\n'), 1, nen.cg, crit, {});
  ok(!imp.errors.length && imp.records.length === CG.length * crit.length, `nhập ${imp.experts.length} phiếu × ${crit.length} tiêu chí = ${imp.records.length} dòng ${imp.errors[0] || ''}`);

  const k1 = A.phanTichDelphi(crit, imp.records); ok(k1.every((r) => r.de_xuat === 'vong_sau'), 'sau vòng 1 mọi tiêu chí sang vòng 2');
  const tl2 = {}; CG.forEach((cg, e) => { tl2[cg] = crit.map((c, i) => ({ ma_tieu_chi: c.ma_tieu_chi, can_thiet: diem(i, e, 2), phu_hop: kep(4.4 + rnd() * 0.6, 1, 5), kha_thi: 4, kha_nang_do: i === 2 ? 1 : 3 })); });
  const r2 = CG.flatMap((cg) => tl2[cg].map((x) => Object.assign({ ma_chuyen_gia: cg, vong: 2 }, x)));
  const k2 = A.phanTichDelphi(crit, imp.records.concat(r2)), giu = crit.filter((c, i) => k2[i].de_xuat === 'giu_lai'), H = A.buildAhpHierarchy(giu);
  const nop = {}; CG.forEach((cg) => {
    const mt = (key, ds) => { const w = ds.map((_, i) => 1 + i * 0.5 + rnd() * 0.4), m = A.buildFullMatrix(ds.length, (i, j) => Math.max(1 / 9, Math.min(9, w[i] / w[j]))), r = A.computeWeights(m);
      return { ma_tran_key: key, lan_nop: 1, items: ds.map((x) => ({ ma_tieu_chi: x })), matrix: m, weights: r.weights, lambda_max: r.lambdaMax, ci: r.ci, cr: r.cr }; };
    nop[cg] = (H.needsGroupMatrix ? [mt('GROUP', H.groups)] : []).concat(H.groups.filter((g) => H.needsLocalMatrix[g]).map((g) => mt(g, H.itemsByGroup[g].map((x) => x.ma_tieu_chi))));
  });
  const phieu = CG.flatMap((cg) => nop[cg].map((s) => Object.assign({ ma_chuyen_gia: cg }, s))), agg = A.tongHopAhp(H, phieu, CG);
  const attr = Object.fromEntries(nen.at.map((x) => [x.point_code, x])), nrm = SC.computeNormalizationParams(nen.at, giu.map((c) => c.ma_tieu_chi));
  const ranked = SC.rankAndGroupByQuartile(nen.mp.map((p) => { const o = SC.computeRiskScoreForPoint(attr[p.point_code] || null, agg.globalWeights, nrm, { minCoverage: 0.5 }); return Object.assign({}, p, { R: o.R }); }));
  const diemR = ranked.map((p) => ({ point_code: p.point_code, diem_r: p.R, xep_hang: p.xep_hang, nhom_uu_tien: p.nhom_uu_tien }));

  console.log('\n[2] Giao dịch trên Supabase thật (ROLLBACK)');
  const mig = ['delphi_round2_20261212', 'ahp_server_validation_20261211', 'delphi_ahp_de_cuong_20261225', 'delphi_tu_dong_20261225', 'research_protocol_20261225', 'research_validation_20261225', 'research_bam_de_cuong_20261226', 'kamet_commit_20261230', 'de_cuong_a_20270102', 'de_cuong_b_20270102', 'boc_ham_definer_20261231'].map((f) => fs.readFileSync(path.join(ROOT, 'sql', f + '.sql'), 'utf8').replace(/^\s*(begin|commit);\s*$/gm, '')).join('\n'); // SPEC-032: bọc lại 22 hàm cuối cùng, bỏ begin/commit để không thoát giao dịch
  const admin = `set local role authenticated; select set_config('request.jwt.claims', json_build_object('sub', ad, 'role', 'authenticated')::text, true) from _id;`, anon = `set local role anon; select set_config('request.jwt.claims', '{"role":"anon"}', true);`;
  // chốt đúng như giao diện: RPC commit_kamet kèm nội dung phiếu đã dùng để tính (SPEC-025)
  const chot = (k, phieuDung) => `do $$ begin assert commit_kamet(${J(k.map((r) => Object.assign({}, r, { trang_thai: r.de_xuat })))}, ${J(phieuDung)}) = ${crit.length}, 'chot KAMET'; end $$;`;
  const x = sql(`begin; set local lock_timeout = '5s';
${mig}
create temp table _id as select (select id from public.profiles where role::text = 'admin' limit 1) as ad; grant select on _id to authenticated, anon;
insert into delphi_expert_tokens (ma_chuyen_gia, token) select key, value #>> '{}' from jsonb_each(${J(tok)}) on conflict (ma_chuyen_gia) do update set token = excluded.token;
${admin}
update delphi_experts set active = true where ma_chuyen_gia in (select jsonb_array_elements_text(${J(CG)}));
update delphi_criteria set trang_thai = 'ung_vien';
reset role; insert into delphi_kenh_khoa (id, khoa_bam) values (1, encode(sha256(repeat('k', 40)::bytea), 'hex')) on conflict (id) do update set khoa_bam = excluded.khoa_bam;
${anon}
${CG.map((cg) => `do $$ begin assert (delphi_form_submit(repeat('k', 40), ${J(imp.records.filter((r) => r.ma_chuyen_gia === cg))})->>'n')::int = ${crit.length}, 'phieu form'; end $$;`).join('\n')}
do $$ begin assert (delphi_kenh_trang_thai(repeat('k', 40)) #>> '{chuyen_gia,9,da_nop}')::boolean, 'kenh: da nop du'; end $$;
reset role; ${admin}
${chot(k1, imp.records)}
reset role; ${anon}
${CG.map((cg) => `do $$ begin assert jsonb_array_length(delphi_r2_context('${cg}', '${tok[cg]}')->'criteria') = ${crit.length}, 'mo vong 2'; assert (delphi_r2_submit('${cg}', '${tok[cg]}', ${J(tl2[cg])})->>'n')::int = ${crit.length}, 'nop vong 2'; end $$;`).join('\n')}
reset role; ${admin}
${chot(k2, imp.records.concat(r2))}
reset role;   -- SPEC-036: chốt danh sách qua RPC trên bộ thử, giữ mọi tiêu chí sau Delphi
insert into research_datasets (id, ten, loai, ky_xet_tu, ky_xet_den) values ('sim', 'sim', 'chinh', '2026-01-01', '2026-12-31');
insert into research_points (dataset_id, diem_id, lat, lng, muc_dinh_vi, can_tinh_lai) values ('sim', 'S1', 10.77, 106.7, 1, false);
${admin}
do $$ begin assert research_chot_danh_sach_ahp('sim', ${J({ tieu_chi: giu.map((c) => ({ ma: c.ma_tieu_chi, giu: true })) })}, (select max(cap_nhat) from research_points where dataset_id = 'sim')) = ${giu.length}, 'chot danh sach AHP'; end $$;
reset role; ${anon}
${CG.map((cg) => `do $$ begin assert jsonb_array_length(ahp_context('${cg}', '${tok[cg]}')->'criteria') = ${giu.length}, 'mo AHP'; assert ahp_submit('${cg}', '${tok[cg]}', ${J(nop[cg])}) = ${nop[CG[0]].length}, 'nop AHP'; end $$;`).join('\n')}
reset role; ${admin}
do $$ declare n int; begin
  assert save_criteria_weights(${J(agg.globalWeights)}, (select count(*)::int from ahp_submissions), (select max(thoi_gian) from ahp_submissions)) = ${giu.length}, 'luu trong so';
  update monitoring_points m set diem_r = v.diem_r, xep_hang = v.xep_hang, nhom_uu_tien = v.nhom_uu_tien from jsonb_populate_recordset(null::monitoring_points, ${J(diemR)}) v where m.point_code = v.point_code;
  get diagnostics n = row_count; assert n = ${nen.mp.length}, 'luu R';
end $$;
create temp table _kq as select json_build_object('resp', (select json_agg(r) from delphi_responses r), 'crit', (select json_agg(c order by thu_tu) from delphi_criteria c), 'ahp', (select json_agg(s) from ahp_submissions s),
  'w', (select json_agg(w) from criteria_weights w), 'mp', (select json_agg(m) from monitoring_points m)) as x;
reset role; select x from _kq;
rollback;`);
  ok(true, '10 migration, 10 phiếu vòng 1 qua kênh form (anon), 10 phiếu vòng 2 (anon), chốt, 10 phiếu AHP (anon), lưu trọng số, lưu R: không lỗi, không vướng RLS');

  console.log('\n[3] Tính lại từ dữ liệu ĐỌC NGƯỢC khỏi DB');
  const dem = {}; x.crit.forEach((c) => { dem[c.trang_thai] = (dem[c.trang_thai] || 0) + 1; });
  const lai = A.phanTichDelphi(x.crit, x.resp); ok(lai.every((r, i) => r.de_xuat === x.crit[i].trang_thai && Math.abs(r.mqi - x.crit[i].mqi) < 1e-9), 'KAMET tính lại khớp trạng thái đã chốt: ' + JSON.stringify(dem));
  ok(x.crit[0].trang_thai === 'loai' && x.crit[1].trang_thai === 'khong_dong_thuan' && x.crit[2].trang_thai === 'du_tru', '3 tiêu chí cài sẵn đáp án: loại / không đồng thuận / dự trữ');
  const g2 = A.tongHopAhp(A.buildAhpHierarchy(x.crit.filter((c) => c.trang_thai === 'giu_lai')), x.ahp, CG), wDb = Object.fromEntries(x.w.map((w) => [w.ma_tieu_chi, Number(w.w_toan_cuc)]));
  const lech = Math.max(...g2.globalWeights.map((g) => Math.abs(g.w_toan_cuc - wDb[g.ma_tieu_chi]))); ok(!g2.so_bo && x.w.length === giu.length && lech < 1e-6, `trọng số: ${g2.hop_le.length} chuyên gia hợp lệ, ${x.w.length} tiêu chí, lệch tối đa ${lech.toExponential(1)}`);
  const coR = x.mp.filter((p) => p.diem_r != null); ok(coR.length > 0 && coR.every((p) => p.diem_r >= 0 && p.diem_r <= 1), `R: ${coR.length}/${x.mp.length} điểm có điểm trong [0,1]`);
  const t = PL.assess({ experts: CG.map((ma) => ({ ma, active: true })), r1: CG, r2: CG, r2cells: r2.map((r) => r.ma_chuyen_gia + '|' + r.ma_tieu_chi), criteria: x.crit.map((c) => ({ ma: c.ma_tieu_chi, nhom: c.nhom, trang_thai: c.trang_thai, vqi: c.vqi })),
    ahpSubs: x.ahp.map((s) => ({ ma: s.ma_chuyen_gia, key: s.ma_tran_key, items: s.items.map((i) => i.ma_tieu_chi), cr: Number(s.cr), lan: s.lan_nop })), chotAhpAt: 1, lastAhpAt: 1, weightsCount: x.w.length, weightsAt: 2, pointsWithR: coR.length, lastScoringAt: 3, lastValidationAt: 4 });
  ok(t.next.id === 'report', 'bảng điều phối đi tới bước cuối: ' + t.next.title);

  console.log('\n[4] Kiểm chứng thống kê (stats_core.py)');
  const gm = { 'Thấp': 'thap', 'Trung bình': 'tb', 'Trung bình-cao': 'tb_cao', 'Ưu tiên cao': 'cao' };
  const pts = coR.map((p) => { const f = {}; giu.forEach((c) => { const cf = SC.CRITERIA_MAP[c.ma_tieu_chi], v = cf && attr[p.point_code] ? SC.getFeatureValue(attr[p.point_code], cf) : null; if (v !== null) f[c.ma_tieu_chi] = v; }); return { khong_dat: p.khong_dat, R: Number(p.diem_r), nhom_uu_tien: gm[p.nhom_uu_tien], features: f, n_mau: p.n_mau, cluster: (attr[p.point_code] || {}).ma_xa || 'na', coord_conf: 'goc' }; });
  const o = cp.spawnSync('python', ['-I', '-X', 'utf8', path.join(__dirname, 'stats_runner.py')], { input: JSON.stringify({ points: pts, bootstrap_n: 200 }), encoding: 'utf8', timeout: 90000 });
  const s = o.status === 0 ? JSON.parse(o.stdout) : {}; ok(s.n === pts.length && s.auc > 0 && s.auc < 1, `chạy hết trên ${s.n} điểm, có AUC và khoảng tin cậy (trọng số giả nên không diễn giải) ${o.status ? o.stderr.slice(-300) : ''}`);

  console.log('\n[5] DB trước và sau');
  const sau = sql(DAU_VET); let nguyen = true; try { assert.deepStrictEqual(sau, truoc); } catch (e) { nguyen = false; console.log(e.message.slice(0, 900)); }
  ok(nguyen, `${BANG.length} bảng (số dòng + băm nội dung), cột, ràng buộc, chính sách, hàm: không đổi`);
  console.log(fails ? `\n❌ ${fails} kiểm tra thất bại` : '\n✅ TOÀN QUY TRÌNH TRÊN DB THẬT (ROLLBACK): tất cả đạt'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error('❌', e.message); process.exit(1); });
