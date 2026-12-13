// Sinh sql/water_units_seed_20261213.sql và test/fixtures/ward_zone.json từ
// hcdc-public-health/src/data/water-supply-zones.ts (đọc tệp, không sửa).
// Chạy: node tools/gen_water_zones.mjs [đường_dẫn_water-supply-zones.ts]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = process.argv[2] || path.resolve(root, '..', 'hcdc-public-health', 'src', 'data', 'water-supply-zones.ts');
const ts = fs.readFileSync(src, 'utf8');

const pad = (c) => String(c).padStart(8, '0');
const q = (s) => "'" + String(s).replace(/'/g, "''") + "'";

function block(startMarker) {
  const i = ts.indexOf(startMarker);
  if (i < 0) throw new Error('Không thấy ' + startMarker);
  const j = ts.indexOf('\n};', i);
  return ts.slice(i, j);
}

const units = [...ts.matchAll(/^\s*Z\("([^"]+)",\s*"([^"]+)",\s*"([^"]+)"/gm)].map((m) => ({ code: m[1], name: m[2], provider: m[3] }));
// Mọi dòng dạng "mã: ..." phải đọc được, nếu không dừng (tránh sinh SQL xóa nhầm ánh xạ hợp lệ).
function expectAll(blk, regex, name) {
  const lines = blk.split('\n').filter((l) => /^\s*\d+\s*:/.test(l)).length;
  const got = [...blk.matchAll(regex)];
  if (got.length !== lines) throw new Error(`${name}: đọc được ${got.length}/${lines} dòng — định dạng nguồn đã đổi, dừng.`);
  return got;
}
const primary = expectAll(block('export const WARD_ZONE'), /^\s*(\d+):\s*["']([^"']+)["']/gm, 'WARD_ZONE').map((m) => [pad(m[1]), m[2]]);
const secondary = [];
for (const m of expectAll(block('export const WARD_SECONDARY_ZONES'), /^\s*(\d+):\s*\[([^\]]*)\]/gm, 'WARD_SECONDARY_ZONES')) {
  for (const z of m[2].matchAll(/["']([^"']+)["']/g)) secondary.push([pad(m[1]), z[1]]);
}

const known = new Set(units.map((u) => u.code));
for (const [w, z] of [...primary, ...secondary]) if (!known.has(z)) throw new Error(`Vùng lạ ${z} ở phường ${w}`);
if (new Set(primary.map((p) => p[0])).size !== primary.length) throw new Error('Phường có hơn 1 vùng chính');

const sql = [
  '-- SINH TỰ ĐỘNG bởi tools/gen_water_zones.mjs từ water-supply-zones.ts — KHÔNG sửa tay.',
  '-- Vùng cấp nước là ước lượng theo địa bàn phường/xã (xác nhận với đơn vị cấp nước).',
  'insert into public.water_units(unit_code, ten_don_vi, nha_cung_cap) values',
  units.map((u) => `  (${q(u.code)}, ${q(u.name)}, ${q(u.provider)})`).join(',\n'),
  'on conflict (unit_code) do update set ten_don_vi = excluded.ten_don_vi, nha_cung_cap = excluded.nha_cung_cap;',
  '',
  '-- Đồng bộ ánh xạ trong 1 giao dịch: xóa rồi chèn lại (đảo vai trò chính/phối hợp không vướng chỉ mục duy nhất).',
  'delete from public.ward_water_unit where true;',
  'insert into public.ward_water_unit(ma_xa, unit_code, la_chinh) values',
  [...primary.map(([w, z]) => `  (${q(w)}, ${q(z)}, true)`), ...secondary.map(([w, z]) => `  (${q(w)}, ${q(z)}, false)`)].join(',\n'),
  ';',
  '',
].join('\n').replace(/^/, 'begin;\n') + 'commit;\n';

fs.writeFileSync(path.join(root, 'sql', 'water_units_seed_20261213.sql'), sql);
fs.mkdirSync(path.join(root, 'test', 'fixtures'), { recursive: true });
fs.writeFileSync(
  path.join(root, 'test', 'fixtures', 'ward_zone.json'),
  JSON.stringify({ units: units.map((u) => u.code), primary: Object.fromEntries(primary), secondary: secondary.reduce((a, [w, z]) => ((a[w] = (a[w] || []).concat(z)), a), {}) }, null, 1)
);
console.log(`OK: ${units.length} vùng, ${primary.length} phường (chính), ${secondary.length} liên kết phối hợp`);
