// Trang Delphi vòng 2 cho chuyên gia: /delphi.html?expert=CG01&k=<mã bí mật>
// Chỉ gọi 2 RPC delphi_r2_context / delphi_r2_submit (SECURITY DEFINER, cần đủ mã + bí mật). Xem sql/delphi_round2_20261212.sql.
const IS_LOCAL_HOST = ['localhost', '127.0.0.1'].includes(window.location.hostname);
const SUPABASE_URL = IS_LOCAL_HOST ? window.location.origin : 'https://yjtbvlydphuvuebsyavh.supabase.co';
const SUPABASE_KEY = IS_LOCAL_HOST ? 'local-proxy-key' : 'sb_publishable_8LF17KEVZ3XqMyAnyA6S-Q_hCGqhA5v';
const sb = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

const DIMS = [['can_thiet', 'Cần thiết'], ['phu_hop', 'Phù hợp'], ['kha_thi', 'Khả thi']];
const DO_LUONG = [[3, 'Có sẵn ngay'], [2, 'Có thể thu thập trong kỳ'], [1, 'Chưa có dữ liệu']];
const KEYS = DIMS.map((d) => d[0]).concat('kha_nang_do');
const { DINH_NGHIA, THANG } = DelphiImportCore;   // Bảng 2.2, Phụ lục 4 của đề cương
const GROUP = { KN: 'Nhóm 1 – Khả năng xảy ra suy giảm chất lượng nước', HQ: 'Nhóm 2 – Hậu quả đối với cộng đồng', DBP: 'Nhóm 3 – Độ bao phủ giám sát' };
// Mã bí mật đặt ở phần #fragment (không gửi lên máy chủ/Referer); vẫn đọc được dạng ?query để tương thích link cũ.
const qs = new URLSearchParams(location.hash ? location.hash.slice(1) : location.search);
const EXPERT = (qs.get('expert') || '').trim().toUpperCase(), TOKEN = (qs.get('k') || '').trim();
let ctx = null;

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const f2 = (v) => (v == null ? '—' : Number(v).toFixed(2).replace('.', ','));
function show(id, html) { const e = document.getElementById(id); e.style.display = 'block'; e.innerHTML = html; }

function render() {
  const wrap = document.getElementById('list');
  wrap.innerHTML = ctx.criteria.map((c) => {
    const prev = c.v2 || {}, v1 = c.v1 || {}, st = c.stats1 || {};
    const rows = DIMS.map(([k, lab]) => {
      const cells = [1, 2, 3, 4, 5].map((n) => `<td><input type="radio" aria-label="${lab}: ${n}" name="${esc(c.ma_tieu_chi)}__${k}" value="${n}" ${prev[k] === n ? 'checked' : ''} onchange="refresh()"></td>`).join('');
      return `<tr data-k="${k}" data-v1="${v1[k] == null ? '' : v1[k]}"><td>${lab}</td>${cells}<td class="prev">Vòng 1: ${v1[k] == null ? '—' : v1[k]}</td></tr>`;
    }).join('');
    return `<div class="card" data-code="${esc(c.ma_tieu_chi)}"><div class="grp">${esc(GROUP[c.nhom] || c.nhom)}</div><h3>${esc(c.ten_tieu_chi)}</h3>
      <div class="stats"><b>Định nghĩa:</b> ${esc(DINH_NGHIA[c.ma_tieu_chi] || '')}</div>
      <div class="stats">Ý kiến nhóm ở vòng 1 (${st.n || 0} chuyên gia):${DIMS.map(([k, lab]) => { const t = (k === 'can_thiet' ? st : st[k]) || {}; return `<br><b>${lab}</b>: trung vị <b>${f2(t.mdqi)}</b> · trung bình <b>${f2(t.mqi)}</b> · độ phân tán (Qqi) <b>${f2(t.qqi)}</b>`; }).join('')}</div>
      <table class="grid"><tr><th></th>${[1, 2, 3, 4, 5].map((n) => `<th>${n}</th>`).join('')}<th></th></tr>${rows}</table>
      <div class="stats">${Object.values(THANG).map(esc).join('<br>')}</div>
      <div class="stats" role="radiogroup" aria-label="Khả năng đo lường" data-k="kha_nang_do" data-v1="${v1.kha_nang_do == null ? '' : v1.kha_nang_do}"><b>Khả năng đo lường:</b> ${DO_LUONG.map(([n, l]) => `<label style="margin-right:14px"><input type="radio" name="${esc(c.ma_tieu_chi)}__kha_nang_do" value="${n}" ${prev.kha_nang_do === n ? 'checked' : ''} onchange="refresh()"> ${l}</label>`).join('')}
        <span class="prev">Vòng 1: ${(DO_LUONG.find((d) => d[0] === v1.kha_nang_do) || [0, '—'])[1]}</span></div></div>`;
  }).join('');
  document.getElementById('guide').style.display = 'block';
  document.getElementById('bar').style.display = 'flex';
  refresh();
}

function collect() {
  const out = []; let missing = 0, changed = 0;
  document.querySelectorAll('.card').forEach((card) => {
    const a = { ma_tieu_chi: card.dataset.code }; let cardChanged = false;
    KEYS.forEach((k) => {
      const r = card.querySelector(`input[name="${card.dataset.code}__${k}"]:checked`);
      if (!r) missing++; else { a[k] = parseInt(r.value, 10); const v1 = card.querySelector(`[data-k="${k}"]`).dataset.v1; if (v1 !== '' && parseInt(v1, 10) !== a[k]) cardChanged = true; }
    });
    card.classList.toggle('changed', cardChanged); if (cardChanged) changed++;
    out.push(a);
  });
  return { answers: out, missing, changed };
}
function refresh() {
  const { missing, changed } = collect();
  document.getElementById('status').innerHTML = missing ? `Còn <b>${missing}</b> ô chưa chọn.` : `Đã chọn đủ. Bạn đã đổi điểm ở <b>${changed}</b> tiêu chí so với vòng 1.`;
  document.getElementById('btn').disabled = missing > 0;
}
let submitting = false;
async function submitR2() {
  if (submitting) return;
  const { answers, missing } = collect(); if (missing) return;
  submitting = true;
  const btn = document.getElementById('btn'); btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Đang gửi...';
  const { data, error } = await sb.rpc('delphi_r2_submit', { p_expert: EXPERT, p_token: TOKEN, p_answers: answers });
  btn.innerHTML = '<i class="fa-solid fa-paper-plane"></i> GỬI PHIẾU'; btn.disabled = false;
  submitting = false;
  if (error) { show('err', '<i class="fa-solid fa-triangle-exclamation"></i> ' + esc(error.message || 'Gửi không thành công')); window.scrollTo(0, 0); return; }
  document.getElementById('err').style.display = 'none';
  show('ok', '<i class="fa-solid fa-circle-check"></i> Đã ghi nhận phiếu vòng 2 của bạn (' + esc(data && data.n) + ' dòng). Cảm ơn bạn. Bạn vẫn có thể sửa và gửi lại cho đến khi vòng 2 đóng.');
  window.scrollTo(0, 0);
}
async function init() {
  document.getElementById('code').textContent = EXPERT || '—';
  if (!EXPERT || !TOKEN) return show('err', '<i class="fa-solid fa-triangle-exclamation"></i> Liên kết không đầy đủ. Vui lòng dùng đúng đường dẫn được gửi cho bạn.');
  const { data, error } = await sb.rpc('delphi_r2_context', { p_expert: EXPERT, p_token: TOKEN });
  if (error) return show('err', '<i class="fa-solid fa-triangle-exclamation"></i> ' + esc(error.message));
  ctx = data;
  if (!ctx.criteria.length) return show('err', '<i class="fa-solid fa-circle-info"></i> Hiện chưa có tiêu chí nào cần đánh giá ở vòng 2 (vòng 2 chưa mở hoặc đã đóng).');
  render();
}
init();
