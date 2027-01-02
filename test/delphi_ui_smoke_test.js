// SPEC-036: delphi.js thật với DOM giả. Vòng 2 không chọn sẵn ô nào; điểm vòng 1 chỉ là chữ; đã nộp vòng 2 thì thấy lại điểm vòng 2.
const fs = require('fs'), vm = require('vm'), assert = require('assert');
const Core = require('../delphi-import-core.js');
function ve(v2) {
  const el = {}, c = { console, URLSearchParams, DelphiImportCore: Core, location: { hash: '', search: '', pathname: '/', origin: '' }, history: { replaceState() {} }, addEventListener() {},
    document: { getElementById: (i) => (el[i] = el[i] || { style: {}, innerHTML: '', classList: { toggle() {}, add() {}, remove() {} }, querySelectorAll: () => [] }), querySelectorAll: () => [], querySelector: () => null, addEventListener() {} },
    supabase: { createClient: () => ({ rpc: async () => ({ data: null, error: { message: 'x' } }) }) } };
  c.window = c; const tk = (m) => ({ mqi: m, mdqi: m, qqi: 0.5 });
  c.CTX = { criteria: [{ ma_tieu_chi: 'KN01', ten_tieu_chi: 'A', nhom: 'KN', stats1: { n: 9, ...tk(4.11), phu_hop: tk(3.22), kha_thi: tk(2.33) }, v1: { can_thiet: 4, phu_hop: 3, kha_thi: 2, kha_nang_do: 1 }, v2 }] };
  vm.runInNewContext(fs.readFileSync(__dirname + '/../delphi.js', 'utf8') + ';refresh = () => {}; ctx = CTX; render();', c);
  return el.list.innerHTML;
}
const chon = (h) => [...h.matchAll(/name="KN01__(\w+)" value="(\d)" checked/g)].map((m) => m[1] + m[2]);
let h = ve(null); assert.deepStrictEqual(chon(h), [], 'không được chọn sẵn điểm vòng 1');
['Vòng 1: 4', 'Vòng 1: 3', 'Vòng 1: 2', '4.11', '3.22', '2.33'].forEach((t) => assert.ok(h.replace(/,/g, '.').includes(t), t));
h = ve({ can_thiet: 5, phu_hop: 4, kha_thi: 3, kha_nang_do: 2 }); assert.deepStrictEqual(chon(h).sort(), ['can_thiet5', 'kha_nang_do2', 'kha_thi3', 'phu_hop4']);
console.log('✅ delphi_ui_smoke: tất cả đạt');
