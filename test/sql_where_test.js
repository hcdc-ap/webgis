// Kênh API của Supabase bật safeupdate: UPDATE/DELETE không có WHERE bị từ chối, kể cả trong hàm SECURITY DEFINER và trên bảng tạm.
// Test SQL chạy bằng quyền quản trị nên không bắt được lỗi này; phải quét mã. Cố ý sửa mọi dòng thì ghi "where true".
const assert = require('assert'), fs = require('fs'), path = require('path');
function thieuWhere(sql) {
  let s = sql.replace(/--[^\n]*/g, '').replace(/'(?:[^']|'')*'/g, "''"), t;
  do { t = s; s = s.replace(/\([^()]*\)/g, ' '); } while (s !== t);   // bỏ ngoặc: WHERE của truy vấn con không tính
  return (s.match(/\b(?:update\s+(?!set\b)[\w."]+(?:\s+(?!set\b)\w+)?\s+set|delete\s+from)\b[^;]*/gi) || []).filter((x) => !/\bwhere\b/i.test(x)).map((x) => x.replace(/\s+/g, ' ').slice(0, 90));
}
assert.strictEqual(thieuWhere('update _t set a = (select 1 from b where c);').length, 1);
assert.strictEqual(thieuWhere('update t q set a = 1; delete from t;').length, 2);
assert.deepStrictEqual(thieuWhere("update t set a = 1 where true; insert into t values (1) on conflict (id) do update set a = 2; select 1 for update of w; -- update t set a = 1;"), []);
const D = path.join(__dirname, '../sql'), loi = [];
fs.readdirSync(D).filter((f) => /^research_.*\.sql$/.test(f)).forEach((f) => thieuWhere(fs.readFileSync(path.join(D, f), 'utf8')).forEach((x) => loi.push(f + ': ' + x)));
assert.deepStrictEqual(loi, [], 'UPDATE/DELETE thiếu WHERE');
console.log('✅ sql_where: tất cả đạt');
