// =====================================================================
// MODULE 2 — Trang AHP cho chuyên gia (/ahp.html?expert=CG01)
// ---------------------------------------------------------------------
// Toàn bộ ma trận được SINH ĐỘNG từ delphi_criteria WHERE trang_thai=
// 'giu_lai' (không hard-code số lượng nhóm/tiêu chí). Mọi phép tính
// trọng số/CR dùng chung ahp-core.js (đã kiểm định qua test/ahp_test.js).
// =====================================================================
const IS_LOCAL_HOST = ['localhost', '127.0.0.1'].includes(window.location.hostname);
const SUPABASE_URL = IS_LOCAL_HOST ? window.location.origin : 'https://yjtbvlydphuvuebsyavh.supabase.co';
const SUPABASE_KEY = IS_LOCAL_HOST ? 'local-proxy-key' : 'sb_publishable_8LF17KEVZ3XqMyAnyA6S-Q_hCGqhA5v';
const supabaseClient = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

const GROUP_LABEL = { KN: 'Khả năng (KN)', HQ: 'Hậu quả (HQ)', DBP: 'DBP (Điểm mù/mật độ)' };

let currentExpert = null;
let hierarchy = null; // kết quả AHPCore.buildAhpHierarchy
// matrixState: { [ma_tran_key]: { items:[...], n, pairValues:{'i-j':signedValue}, result:{...} } }
let matrixState = {};

// Mã bí mật nằm ở #fragment (không gửi lên máy chủ/Referer); vẫn đọc ?query để tương thích.
const linkParams = new URLSearchParams(window.location.hash ? window.location.hash.slice(1) : window.location.search);
let expertToken = (linkParams.get('k') || '').trim();
let existingSubmissions = [];
function getExpertFromQuery() {
  return (linkParams.get('expert') || '').trim().toUpperCase();
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function showFatalError(message) {
  const box = document.getElementById('ahp-error-box');
  box.style.display = 'block';
  box.innerHTML = `<i class="fa-solid fa-triangle-exclamation"></i> ${message}`;
  document.getElementById('ahp-matrices-container').innerHTML = '';
  document.getElementById('ahp-guide').style.display = 'none';
  document.getElementById('ahp-overall-status').innerText = 'Không thể tiếp tục.';
  document.getElementById('btn-ahp-submit').disabled = true;
}

/**
 * Sinh danh sách lựa chọn Saaty có dấu (âm = vế phải quan trọng hơn) cho
 * <select>, dùng chung AHPCore.saatyOptions() để không lặp lại mô tả.
 */
function buildSignedSaatySelectOptions(labelLeft, labelRight) {
  const base = AHPCore.saatyOptions(); // [{value:1..9,label}]
  const opts = [];
  for (let k = 9; k >= 2; k--) {
    opts.push({ value: k, text: `Mức ${k}: ${labelLeft} quan trọng hơn` });
  }
  opts.push({ value: 1, text: 'Mức 1: ngang nhau' });
  for (let k = 2; k <= 9; k++) {
    opts.push({ value: -k, text: `Mức ${k}: ${labelRight} quan trọng hơn` });
  }
  return opts;
}

async function initAhpPage() {
  currentExpert = getExpertFromQuery();
  if (!currentExpert) {
    return showFatalError(
      'Thiếu tham số <b>?expert=MÃ_CHUYÊN_GIA</b> trên đường dẫn. Vui lòng sử dụng đúng link đã được cấp.'
    );
  }
  document.getElementById('expert-code').innerText = currentExpert;

  // 1+2. Xác thực (mã + bí mật) và nạp tiêu chí 'giu_lai' + bài đã nộp qua RPC; sai mã/bí mật/không active đều báo chung
  const { data: ctx, error: ctxErr } = await supabaseClient.rpc('ahp_context', { p_expert: currentExpert, p_token: expertToken });
  if (ctxErr) {
    return showFatalError(/^Bước so sánh cặp chưa mở/.test(ctxErr.message) ? 'Bước so sánh cặp chưa mở. Nhóm nghiên cứu sẽ gửi thư mời khi đã chốt danh sách tiêu chí.'
      : /đủ hai vòng Delphi/.test(ctxErr.message) ? 'Bước so sánh cặp dành cho chuyên gia đã trả lời đủ hai vòng Delphi. Nếu Anh/Chị đã trả lời cả hai vòng, xin báo nhóm nghiên cứu.'
      : 'Liên kết không hợp lệ hoặc chưa được kích hoạt. Vui lòng liên hệ quản trị viên để được cấp lại link.');
  }
  if (ctx.ho_ten) {
    document.getElementById('expert-code').innerText = `${currentExpert} - ${ctx.ho_ten}`;
  }
  const criteria = ctx.criteria || [];
  existingSubmissions = ctx.submissions || [];
  if (criteria.length === 0) {
    return showFatalError(
      'Chưa có tiêu chí nào được KAMET chốt "giữ lại". Vui lòng quay lại sau khi Module 1 hoàn tất.'
    );
  }

  document.getElementById('ahp-guide').style.display = 'block';
  hierarchy = AHPCore.buildAhpHierarchy(criteria);
  renderAllMatrices();
}

/**
 * Dựng danh sách các ma trận cần hiển thị, dựa 100% trên hierarchy động:
 *  - GROUP: chỉ nếu hierarchy.needsGroupMatrix
 *  - Mỗi nhóm: chỉ nếu hierarchy.needsLocalMatrix[nhom]
 * Với các ca đặc biệt (1 nhóm / 1 tiêu chí), không sinh ma trận và trọng
 * số tương ứng mặc định = 1 (được xử lý trong AHPCore.computeGlobalWeights
 * ở bước tổng hợp Admin, ở đây chỉ cần KHÔNG bắt buộc gửi ma trận đó).
 */
function renderAllMatrices() {
  const container = document.getElementById('ahp-matrices-container');
  container.innerHTML = '';
  matrixState = {};

  if (hierarchy.needsGroupMatrix) {
    const groupItems = hierarchy.groups.map((g) => ({
      ma_tieu_chi: g,
      ten_tieu_chi: GROUP_LABEL[g] || g,
      nhom: 'GROUP',
    }));
    initMatrixState('GROUP', groupItems, 'So sánh giữa các NHÓM tiêu chí');
  }

  hierarchy.groups.forEach((g) => {
    if (hierarchy.needsLocalMatrix[g]) {
      const items = hierarchy.itemsByGroup[g];
      initMatrixState(
        g,
        items,
        `So sánh các tiêu chí con trong nhóm "${GROUP_LABEL[g] || g}"`
      );
    }
  });

  // Ghi chú các ca đặc biệt (không cần nhập) để chuyên gia không thắc mắc
  if (!hierarchy.needsGroupMatrix) {
    const note = document.createElement('div');
    note.className = 'ahp-single-note';
    note.innerHTML =
      '<i class="fa-solid fa-circle-info"></i> Chỉ còn 1 nhóm tiêu chí sau KAMET nên không cần so sánh giữa các nhóm (trọng số nhóm = 1).';
    container.appendChild(note);
  }
  hierarchy.groups.forEach((g) => {
    if (!hierarchy.needsLocalMatrix[g]) {
      const note = document.createElement('div');
      note.className = 'ahp-single-note';
      note.innerHTML = `<i class="fa-solid fa-circle-info"></i> Nhóm "${
        GROUP_LABEL[g] || g
      }" chỉ còn 1 tiêu chí sau KAMET nên không cần so sánh cặp (trọng số cục bộ = 1).`;
      container.appendChild(note);
    }
  });

  updateOverallSubmitState();
  loadExistingSubmissions();
}

function initMatrixState(key, items, title) {
  const n = items.length;
  matrixState[key] = {
    items: items,
    n: n,
    pairValues: {}, // '0-1' -> giá trị Saaty có dấu (âm nghĩa là vế sau lớn hơn)
    result: null,
    lan: 0, // số lần đã nộp ma trận này (tối đa 2)
  };
  renderMatrixCard(key, items, title);
}

function renderMatrixCard(key, items, title) {
  const container = document.getElementById('ahp-matrices-container');
  const card = document.createElement('div');
  card.className = 'ahp-matrix-card';
  card.id = `matrix-card-${key}`;

  let pairsHtml = '';
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const selId = `sel-${key}-${i}-${j}`;
      const optsHtml = buildSignedSaatySelectOptions(
        items[i].ten_tieu_chi || items[i].ma_tieu_chi,
        items[j].ten_tieu_chi || items[j].ma_tieu_chi
      )
        .map((o) => `<option value="${o.value}">${o.text}</option>`)
        .join('');

      pairsHtml += `
        <div class="ahp-pair-row">
          <span class="item-label">${items[i].ten_tieu_chi || items[i].ma_tieu_chi}</span>
          <select id="${selId}" onchange="onPairChange('${key}', ${i}, ${j}, this.value)">
            <option value="">-- Chọn mức so sánh --</option>
            ${optsHtml}
          </select>
          <span class="item-label">${items[j].ten_tieu_chi || items[j].ma_tieu_chi}</span>
        </div>`;
    }
  }

  card.innerHTML = `
    <h3><i class="fa-solid fa-layer-group"></i> ${title}</h3>
    <small style="color:#888">Mã ma trận: <b>${key}</b> · ${items.length} phần tử · cần nhập ${
    (items.length * (items.length - 1)) / 2
  } cặp so sánh</small>
    <div class="ahp-pairs">${pairsHtml}</div>
    <div class="ahp-cr-box" id="cr-box-${key}">Chưa nhập cặp nào.</div>
  `;
  container.appendChild(card);
}

/** Đổi 1 ô so sánh: lưu giá trị có dấu rồi dựng lại ma trận. */
function onPairChange(key, i, j, rawValue) {
  const state = matrixState[key];
  if (!state) return;
  const v = rawValue === '' ? null : Number(rawValue);
  state.pairValues[`${i}-${j}`] = v;
  recomputeMatrix(key);
}

/**
 * Chuyển giá trị có dấu (vd: -5 nghĩa là vế j quan trọng hơn mức 5) thành
 * hệ số Saaty chuẩn a_ij (i so với j) dùng cho AHPCore.buildFullMatrix.
 */
function signedToSaaty(signedValue) {
  if (signedValue === null || signedValue === undefined) return null;
  if (signedValue > 0) return signedValue; // i quan trọng hơn j theo mức đó
  if (signedValue < 0) return 1 / Math.abs(signedValue); // j quan trọng hơn i
  return 1;
}

function recomputeMatrix(key) {
  const state = matrixState[key];
  const n = state.n;
  const requiredPairs = (n * (n - 1)) / 2;
  const filledPairs = Object.values(state.pairValues).filter((v) => v !== null && v !== undefined).length;
  state.matrix = state.result = null;
  if (filledPairs === requiredPairs) {
    state.matrix = AHPCore.buildFullMatrix(n, (i, j) => signedToSaaty(state.pairValues[`${i}-${j}`]));
    state.result = AHPCore.computeWeights(state.matrix);
  }
  // Không hiện CR khi đang điền và không bao giờ hiện trọng số (đề cương: CR lần 1 phải là đánh giá ban đầu)
  if (!state.lan) datHop(key, filledPairs === requiredPairs ? '<i class="fa-solid fa-check-circle"></i> Đã điền đủ.' : `<i class="fa-solid fa-hourglass-half"></i> Đã nhập ${filledPairs}/${requiredPairs} cặp so sánh.`, filledPairs === requiredPairs ? 'ok' : 'cho');
  updateOverallSubmitState();
}

const MAU_HOP = { ok: ['ahp-cr-box ahp-cr-ok', '', '', ''], sai: ['ahp-cr-box ahp-cr-bad', '', '', ''], cho: ['ahp-cr-box', '#fef9e7', '#8a5a00', '1px solid #b9770e'] };
function datHop(key, html, kieu) {
  const o = document.getElementById(`cr-box-${key}`);
  [o.className, o.style.background, o.style.color, o.style.border] = MAU_HOP[kieu];
  o.innerHTML = html;
}

/** Đề cương 2.3.3: chỉ ma trận CR > 0,10 được xem lại, và chỉ một lần. */
const canXemLai = (state) => state.lan === 1 && state.cr > AHPCore.NGUONG.cr + 1e-9;
const conMo = (state) => !state.lan || canXemLai(state);

function khoaO(key, khoa) {
  for (let i = 0; i < matrixState[key].n; i++) for (let j = i + 1; j < matrixState[key].n; j++) document.getElementById(`sel-${key}-${i}-${j}`).disabled = khoa;
}

/** Hiện kết quả sau khi nộp và khóa các ô không còn được sửa. */
function hienSauNop(key) {
  const state = matrixState[key];
  khoaO(key, !conMo(state));
  if (!state.lan) return;
  if (!canXemLai(state)) return datHop(key, '<i class="fa-solid fa-check-circle"></i> Đã ghi nhận phần này, không cần làm gì thêm.', 'ok');
  const [a, b] = AHPCore.capMauThuanNhat(state.matrix, state.result.weights).map((i) => escapeHtml(state.items[i].ten_tieu_chi || state.items[i].ma_tieu_chi));
  datHop(key, `<i class="fa-solid fa-triangle-exclamation"></i> Các so sánh ở phần này còn mâu thuẫn với nhau: CR = ${state.cr.toFixed(4).replace('.', ',')}, mức chấp nhận là không quá 0,10.
    <br>Cặp lệch nhiều nhất so với các so sánh còn lại: <b>${a}</b> và <b>${b}</b>. Anh/Chị có thể xem lại các cặp của phần này rồi gửi <b>một lần nữa</b>; nếu thấy đánh giá đã đúng ý thì gửi lại y nguyên để xác nhận.`, 'sai');
}

/** Trạng thái chung và nút Gửi: mở khi mọi phần còn được sửa đã điền đủ. */
function updateOverallSubmitState() {
  const statusEl = document.getElementById('ahp-overall-status');
  const btn = document.getElementById('btn-ahp-submit');
  const keys = Object.keys(matrixState), mo = keys.filter((k) => conMo(matrixState[k])), xemLai = mo.some((k) => matrixState[k].lan);
  const thieu = mo.filter((k) => !matrixState[k].result).length;
  btn.disabled = !mo.length || thieu > 0;
  btn.innerHTML = `<i class="fa-solid fa-paper-plane"></i> ${xemLai ? 'GỬI BẢN XEM LẠI' : 'GỬI KẾT QUẢ'}`;
  statusEl.innerHTML = !mo.length
    ? '<span style="color:#1e7e34"><i class="fa-solid fa-check-circle"></i> Anh/Chị đã hoàn thành phiếu so sánh. Xin cảm ơn.</span>'
    : thieu ? `<i class="fa-solid fa-hourglass-half"></i> Còn ${thieu}/${mo.length} phần chưa điền đủ.`
    : xemLai ? `<i class="fa-solid fa-circle-info"></i> Còn ${mo.length} phần có thể xem lại một lần.`
    : '<i class="fa-solid fa-check-circle"></i> Đã điền đủ, có thể gửi.';
}

/** Khôi phục lần nộp cuối của chính chuyên gia này theo MÃ tiêu chí; bộ tiêu chí đã đổi thì để trống, không gán điểm cũ sang cặp khác. */
function loadExistingSubmissions() {
  AHPCore.lanNopCuoi(existingSubmissions).forEach((row) => {
    const state = matrixState[row.ma_tran_key];
    if (!state) return; // ma trận này không còn tồn tại trong hierarchy hiện tại
    const savedMatrix = AHPCore.xepLaiMaTran(row, state.items.map((it) => it.ma_tieu_chi));
    if (!savedMatrix) return datHop(row.ma_tran_key, '<i class="fa-solid fa-triangle-exclamation ic-warn"></i> Bộ tiêu chí đã thay đổi, xin so sánh lại phần này.', 'cho');
    for (let i = 0; i < state.n; i++) {
      for (let j = i + 1; j < state.n; j++) {
        const aij = savedMatrix[i][j], signed = aij >= 1 ? Math.round(aij) : -Math.round(1 / aij);
        state.pairValues[`${i}-${j}`] = signed;
        document.getElementById(`sel-${row.ma_tran_key}-${i}-${j}`).value = String(signed);
      }
    }
    state.lan = row.lan_nop || 1;
    state.cr = Number(row.cr);
    recomputeMatrix(row.ma_tran_key);
    hienSauNop(row.ma_tran_key);
  });
  updateOverallSubmitState();
}

/** Gửi các ma trận còn được sửa. Máy chủ tự đánh số lần nộp, tính lại CR và từ chối lần thứ ba. */
async function submitAhpAll() {
  const keys = Object.keys(matrixState).filter((k) => conMo(matrixState[k])), xemLai = keys.some((k) => matrixState[k].lan);
  const h = await Swal.fire({
    icon: 'question', title: xemLai ? 'Gửi bản xem lại?' : 'Gửi kết quả?',
    text: xemLai ? 'Đây là lần gửi cuối cùng, sau đó phiếu được đóng.' : 'Sau khi gửi, chỉ những phần có so sánh mâu thuẫn mới được mở lại, mỗi phần một lần.',
    showCancelButton: true, confirmButtonText: 'Gửi', cancelButtonText: 'Xem lại', confirmButtonColor: '#008b99',
  });
  if (!h.isConfirmed) return;
  const payload = keys.map((key) => {
    const state = matrixState[key];
    return {
      ma_tran_key: key,
      lan_nop: state.lan + 1,
      items: state.items.map((it) => ({ ma_tieu_chi: it.ma_tieu_chi, nhom: it.nhom })),
      matrix: state.matrix,
      weights: state.result.weights,
      lambda_max: state.result.lambdaMax,
      ci: state.result.ci,
      cr: state.result.cr,
    };
  });

  const btn = document.getElementById('btn-ahp-submit');
  keys.forEach((k) => khoaO(k, true)); // đang gửi thì không cho sửa, để màn hình khớp bản đã lưu
  btn.disabled = true;
  btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> ĐANG GỬI...';

  try {
    const { error } = await supabaseClient.rpc('ahp_submit', { p_expert: currentExpert, p_token: expertToken, p_rows: payload });
    if (error) throw error;
    keys.forEach((k) => { const st = matrixState[k]; st.lan += 1; st.cr = st.result.cr; hienSauNop(k); });
    const con = keys.filter((k) => canXemLai(matrixState[k])).length;
    await Swal.fire({
      icon: con ? 'info' : 'success',
      title: con ? 'Đã ghi nhận, còn phần nên xem lại' : 'Đã gửi thành công',
      text: con ? `Có ${con} phần mà các so sánh còn mâu thuẫn với nhau. Phần đó được đánh dấu trên trang, kèm cặp nên xem trước. Anh/Chị có thể sửa và gửi thêm một lần, ngay bây giờ hoặc mở lại đường dẫn này sau.`
        : 'Anh/Chị đã hoàn thành phiếu so sánh cặp. Xin cảm ơn.',
      confirmButtonColor: '#008b99',
    });
  } catch (err) {
    keys.forEach((k) => khoaO(k, !conMo(matrixState[k])));
    console.error('Lỗi gửi AHP:', err);
    Swal.fire({
      icon: 'error',
      title: 'Gửi thất bại',
      text: err.message || 'Vui lòng thử lại hoặc liên hệ nhóm nghiên cứu.',
    });
  } finally {
    updateOverallSubmitState();
  }
}

document.addEventListener('DOMContentLoaded', initAhpPage);
