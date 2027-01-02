// SPEC-033, SPEC-034: quyền gọi Edge Function. SPEC-035: đếm đủ ca tiêu chảy theo phường/xã. hcdc-chatbot chỉ trả lời admin và tài khoản đã gán đơn vị. Chạy mã thật của hàm với Supabase và Gemini giả (không gọi mạng).
const fs = require('fs'), path = require('path'), assert = require('assert');
const { stripTypeScriptTypes } = require('node:module');
const src = fs.readFileSync(path.join(__dirname, '../supabase/functions/hcdc-chatbot/index.ts'), 'utf8').replace(/^import .*$/gm, '');
const NGUOI = { 'tk-admin': ['a', { role: 'admin', unit_id: null }], 'tk-tyt': ['t', { role: 'tyt', unit_id: 'u1' }], 'tk-tu-dang-ky': ['d', { role: 'tyt', unit_id: null }], 'tk-khong-ho-so': ['k', null], 'tk-loi': ['l', 'loi'] };

async function goi(token, khongDat = 1, loiBang = null, ca = [], { tongCa = ca.length, trangLoi = -1 } = {}) {
  const bang = [], gemini = [], cotCa = []; let handler;
  const from = (t) => {
    bang.push(t); let id, chon = '', dem = false, tu = 0, den = 999, xep = false;
    const q = new Proxy({}, { get: (_, k) => {
      if (k === 'then') return (ok, hong) => Promise.resolve(t === loiBang ? { data: null, count: null, error: { message: 'het thoi gian' } } : t === 'threshold_configs' ? { data: [] }
        : t === 'view_report_results' ? (chon === '*' ? { data: Array.from({ length: Math.min(50, khongDat) }, () => ({ csccn_name: 'A' })), count: dem ? khongDat : null } : { count: 2515 })
        : t === 'epidemic_diarrhea' ? (dem ? { count: tongCa } : tu === trangLoi ? { data: null, error: { message: 'trang loi' } } : { data: ca.slice(tu, Math.min(den, tu + 999) + 1), xep })
        : { data: [], count: 0 }).then(ok, hong);
      if (k === 'select') return (c, o) => { chon = c; dem = !!o && o.count === 'exact'; if (t === 'epidemic_diarrhea') cotCa.push(c); return q; };
      if (k === 'range') return (a, b) => { assert.ok(xep, 'phân trang phải có thứ tự cố định'); tu = a; den = b; return q; };
      if (k === 'limit') return (n) => { den = tu + n - 1; return q; };
      if (k === 'order') return (c) => { xep = c === 'id'; return q; };
      if (k === 'eq') return (c, v) => { if (c === 'id') id = v; return q; };
      if (k === 'maybeSingle') return async () => { const h = Object.values(NGUOI).find((x) => x[0] === id)[1]; return h === 'loi' ? { data: null, error: { message: 'mat ket noi' } } : { data: h, error: null }; };
      return () => q;
    } });
    return q;
  };
  const sb = { from, rpc: async () => ({ data: [] }), auth: { getUser: async (tk) => (NGUOI[tk] ? { data: { user: { id: NGUOI[tk][0] } }, error: null } : { data: { user: null }, error: { message: 'invalid JWT' } }) } };
  const fetchGia = async (u, o) => { gemini.push(o.body); return { json: async () => (u.includes('embedContent') ? { embedding: { values: [0] } } : { candidates: [{ content: { parts: [{ text: '{"intent":"data_query","start":"2025-01-01","end":"2025-12-31","answer":"xong"}' }] } }] }) }; };
  new Function('serve', 'createClient', 'Deno', 'fetch', 'console', stripTypeScriptTypes(src))((h) => { handler = h; }, () => sb, { env: { get: () => 'x' } }, fetchGia, { log() {}, error() {} });
  const r = await handler(new Request('http://x', { method: 'POST', headers: token ? { Authorization: 'Bearer ' + token } : {}, body: '{"prompt":"hỏi"}' }));
  return { ma: r.status, cors: r.headers.get('Access-Control-Allow-Origin'), kq: await r.json(), bang, gemini, cotCa };
}

// SPEC-034: generate-embeddings chỉ chạy với khóa service_role
const srcVec = fs.readFileSync(path.join(__dirname, '../supabase/functions/generate-embeddings/index.ts'), 'utf8').replace(/^import .*$/gm, '');
async function goiVec(token, khoa = 'khoa-may-chu') {
  let handler, truyVan = 0, gemini = 0, ghi = 0;
  const q = { select: () => q, is: () => q, limit: async () => ({ data: [{ id: 1, content: 'x' }], error: null }), update: () => { ghi++; return q; }, eq: async () => ({ error: null }) };
  new Function('serve', 'createClient', 'Deno', 'fetch', 'console', stripTypeScriptTypes(srcVec))((h) => { handler = h; }, () => ({ from: () => { truyVan++; return q; } }),
    { env: { get: (k) => (k === 'SUPABASE_SERVICE_ROLE_KEY' ? khoa : 'x') } }, async () => { gemini++; return { json: async () => ({ embedding: { values: [0] } }) }; }, { log() {}, error() {} });
  const r = await handler(new Request('http://x', { method: 'POST', headers: token === null ? {} : { Authorization: 'Bearer ' + token } }));
  return [r.status, truyVan, gemini, ghi];
}

(async () => {
  for (const [token, khoa] of [[null], ['sb_publishable_x'], ['tk-admin'], [null, '']]) assert.deepStrictEqual(await goiVec(token, khoa), [401, 0, 0, 0], 'tạo vector: phải chặn ' + token);
  assert.deepStrictEqual(await goiVec('khoa-may-chu'), [200, 2, 1, 1], 'tạo vector: đúng khóa thì chạy');
  for (const [token, ma] of [[null, 401], ['sb_publishable_x', 401], ['tk-khong-ho-so', 403], ['tk-tu-dang-ky', 403], ['tk-loi', 403]]) {
    const r = await goi(token);
    assert.strictEqual(r.ma, ma, `${token}: mã ${r.ma}`); assert.ok(r.kq.answer && r.cors === '*', `${token}: có lời giải thích và CORS`);
    assert.deepStrictEqual([r.bang.filter((t) => t !== 'profiles'), r.gemini.length], [[], 0], `${token}: không đọc dữ liệu, không gọi Gemini`);
  }
  for (const token of ['tk-tyt', 'tk-admin']) { const r = await goi(token); assert.deepStrictEqual([r.ma, r.kq.answer, r.gemini.length], [200, 'xong', 3], token); }
  const nhieu = (await goi('tk-admin', 359)).gemini.at(-1);
  assert.ok(nhieu.includes('Mẫu không đạt: 359 (Tỷ lệ: 14.3%)') && nhieu.includes('(chỉ 50/359 mẫu)'), 'kỳ có trên 50 mẫu không đạt phải báo đủ số');
  assert.ok(!(await goi('tk-admin', 3)).gemini.at(-1).includes('(chỉ '), 'dưới 50 mẫu thì không ghi chú');
  for (const b of ['view_report_results', 'epidemic_diarrhea']) { const r = await goi('tk-admin', 3, b); assert.ok(/Không đọc được số liệu/.test(r.kq.answer) && !r.gemini.some((g) => g.includes('Mẫu không đạt:')), b + ' lỗi thì không được báo 0'); }
  // SPEC-035: 2.647 ca trên 3 trang; phường cao nhất nằm ở cuối danh sách, tên NFC và NFD là một
  const lap = (n, ten, loai) => Array.from({ length: n }, () => ({ ward_commune: ten, classification: loai }));
  const ca = [...lap(600, 'Phường B', 'X'), ...lap(600, 'Phường A', 'X'), ...lap(200, 'Phường Tân Mỹ'.normalize('NFC'), 'X'), ...lap(100, 'Phường Tân Mỹ'.normalize('NFD'), 'Y'), ...lap(40, null, null), ...lap(7, '  ', null), ...lap(1100, 'Phường C', 'X')];
  const du = await goi('tk-admin', 1, null, ca), nhac = JSON.parse(du.gemini.at(-1)).systemInstruction.parts[0].text;
  assert.ok(nhac.includes('Tổng ca: 2647') && nhac.includes('Phường C: 1100 ca (phân loại: X(1100)); Phường A: 600 ca (phân loại: X(600)); Phường B: 600 ca (phân loại: X(600)); Phường Tân Mỹ: 300 ca (phân loại: X(200), Y(100)); Chưa xác định: 47 ca (phân loại: N/A)'), 'đếm đủ ca theo phường, xếp giảm dần');
  assert.deepStrictEqual([...new Set(du.cotCa)].sort(), ['id', 'ward_commune, classification'], 'không đọc cột thông tin người bệnh');
  assert.ok((await goi('tk-admin', 1, null, lap(1000, 'Phường A', 'X'))).gemini.at(-1).includes('Phường A: 1000 ca'), 'đúng 1.000 ca, tròn một trang');
  for (const [ten, o] of [['trang 2 lỗi', { trangLoi: 1000 }], ['thiếu dòng', { tongCa: 2648 }]]) { const r = await goi('tk-admin', 1, null, ca, o); assert.ok(/Không đọc được số liệu/.test(r.kq.answer) && r.gemini.length === 2, ten + ': phải báo lỗi'); }
  console.log('✅ chatbot_quyen_test: 17 nhóm ca đạt');
})().catch((e) => { console.error('❌', e.message); process.exit(1); });
