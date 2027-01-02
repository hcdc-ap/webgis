// SPEC-033, SPEC-034: quyền gọi Edge Function. hcdc-chatbot chỉ trả lời admin và tài khoản đã gán đơn vị. Chạy mã thật của hàm với Supabase và Gemini giả (không gọi mạng).
const fs = require('fs'), path = require('path'), assert = require('assert');
const { stripTypeScriptTypes } = require('node:module');
const src = fs.readFileSync(path.join(__dirname, '../supabase/functions/hcdc-chatbot/index.ts'), 'utf8').replace(/^import .*$/gm, '');
const NGUOI = { 'tk-admin': ['a', { role: 'admin', unit_id: null }], 'tk-tyt': ['t', { role: 'tyt', unit_id: 'u1' }], 'tk-tu-dang-ky': ['d', { role: 'tyt', unit_id: null }], 'tk-khong-ho-so': ['k', null], 'tk-loi': ['l', 'loi'] };

async function goi(token, khongDat = 1, loiBang = null) {
  const bang = [], gemini = []; let handler;
  const from = (t) => {
    bang.push(t); let id, chon = '', dem = false;
    const q = new Proxy({}, { get: (_, k) => {
      if (k === 'then') return (ok, hong) => Promise.resolve(t === loiBang ? { data: null, count: null, error: { message: 'het thoi gian' } } : t === 'threshold_configs' ? { data: [] }
        : t === 'view_report_results' ? (chon === '*' ? { data: Array.from({ length: Math.min(50, khongDat) }, () => ({ csccn_name: 'A' })), count: dem ? khongDat : null } : { count: 2515 })
        : { data: [], count: 0 }).then(ok, hong);
      if (k === 'select') return (c, o) => { chon = c; dem = !!o && o.count === 'exact'; return q; };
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
  return { ma: r.status, cors: r.headers.get('Access-Control-Allow-Origin'), kq: await r.json(), bang, gemini };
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
  console.log('✅ chatbot_quyen_test: 12 nhóm ca đạt');
})().catch((e) => { console.error('❌', e.message); process.exit(1); });
