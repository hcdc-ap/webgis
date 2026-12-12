/**********************************************************************
 * MÃ HÓA & ĐỒNG BỘ THUỘC TÍNH ĐIỂM 2025 -> SUPABASE (UPSERT, không xóa bảng)
 * Dán vào Apps Script của sheet THU THẬP DỮ LIỆU (sheet "Data").
 * Script Properties cần có: SHEET_ID, SUPABASE_URL, SUPABASE_KEY (service_role).
 * ĐỪNG dán script này vào bản sheet chia sẻ cho đơn vị cấp nước: khóa service_role
 * nằm trong Script Properties, ai có quyền sửa script đều xem được. Dùng bản sao riêng của bạn.
 *
 * Quy trình: 1) Mã hóa  ->  rà sheet Convert_Warnings  ->  2) Đẩy (upsert)  ->  3) Đối chiếu
 *            ->  (tùy chọn) 4) Dọn điểm không còn trong sheet.
 *
 * Script CHỈ ghi các cột do đơn vị cấp nước cung cấp. KHÔNG đụng tới các cột hệ thống tự tính:
 * gan_o_nhiem (KN08, PostGIS), ma_xa, do_tin_cay_toa_do, mat_do_dan_cu, gan_co_so_nhay_cam, ca_benh_tieu_hoa, vung_mu, khoang_cach_diem,
 * diem_bat_loi, xam_nhap_man, bien_dong_mua, moi_dau_noi. Nên chạy lại SQL (hq_dbp, toa_do_tin_cay) chỉ khi
 * có điểm MỚI hoặc đổi tọa độ.
 * Ô trống trong sheet KHÔNG ghi đè giá trị đã có (gan_o_nhiem là KN08 do PostGIS tính; water_age_gio từ EPANET). Ghi chú trống không có nghĩa là "không có".
 **********************************************************************/

// Chỉ các cột này được ghi lên Supabase (đúng tên cột trong point_attributes).
const PUSH_COLS = ['point_code','lat','lng','khu_vuc','phuong_xa','vi_tri_mang','ap_luc_yeu','qua_be_chua',
  'nguon_gieng','tuoi_ong_nam','vat_lieu_ong','water_age_gio','co_khieu_nai','ghi_chu'];
// Vùng tọa độ hợp lệ (TP.HCM + vùng lân cận trong nghiên cứu); ngoài vùng chỉ CẢNH BÁO, không loại.
const LAT_RANGE = [10.0, 11.5], LNG_RANGE = [106.0, 107.5];

function onOpen() {
  SpreadsheetApp.getUi().createMenu('⚙️ Xử lý dữ liệu 2025')
    .addItem('1) Mã hóa Data → Convert_Data', 'convertData')
    .addItem('2) Đẩy Convert_Data → Supabase (UPSERT)', 'pushToSupabase')
    .addItem('3) Đối chiếu số điểm', 'reconcileCounts')
    .addItem('4) Dọn điểm không còn trong sheet (hỏi xác nhận)', 'pruneRemovedPoints')
    .addToUi();
}

// ---------------------------------------------------------------------
// PHẦN THUẦN (không gọi Google/Supabase) - có test bằng node: test/appscript_convert_test.js
// ---------------------------------------------------------------------
function _s(v){ return (v===null||v===undefined)?'':v.toString().trim(); }
function _num(v){
  if (typeof v === 'number') return isFinite(v) ? v : null;
  const t=_s(v).replace(/\s/g,''); if(t==='') return null;
  // "1.234,5" -> 1234.5 ; "12,5" -> 12.5 ; "12.5" -> 12.5
  const n=parseFloat(t.indexOf(',')>=0 ? t.replace(/\./g,'').replace(',','.') : t);
  return isNaN(n)?null:n;
}
function _yesno(v){ const t=_s(v).toLowerCase(); if(!t) return null;
  if(/^(có|co|x|true|1|yes)$/.test(t)) return true;
  if(/^(không|khong|no|false|0)$/.test(t)) return false; return null; }
// Giá trị CHUẨN theo scoring-core (ordinalMap): 'Đầu' | 'Giữa' | 'Cuối'
function _vitri(v){ const t=_s(v).toLowerCase();
  if(t.indexOf('cuối')>=0||t.indexOf('cuoi')>=0) return 'Cuối';
  if(t.indexOf('giữa')>=0||t.indexOf('giua')>=0) return 'Giữa';
  if(t.indexOf('đầu')>=0||t.indexOf('dau')>=0) return 'Đầu'; return null; }
// nguon_gieng: true = nước giếng, false = nước mặt
function _gieng(v){ const t=_s(v).toLowerCase(); if(!t) return null;
  if(t.indexOf('giếng')>=0||t.indexOf('gieng')>=0) return true;
  if(t.indexOf('mặt')>=0||t.indexOf('mat')>=0) return false; return null; }
// Cờ từ ô Ghi chú: có cụm khớp và KHÔNG có phủ định -> true; còn lại NULL (chưa khảo sát), không bao giờ false.
function _flagFromNote(note, kws){
  const t=note.toLowerCase(); if(!t) return null;
  if(/(^|[^a-zà-ỹ])(không|khong|chưa|chua)([^a-zà-ỹ]|$)/.test(t)) return null;
  return kws.some(function(k){ return t.indexOf(k)>=0; }) ? true : null;
}
function _normHeader(h){ return _s(h).replace(/\s+/g,' ').toLowerCase(); }

/** rows = getValues() của sheet Data (dòng 0 là tiêu đề). Trả {records:[{...PUSH_COLS}], warnings:[..]}. */
function convertRows(rows){
  const header = rows[0].map(_normHeader);
  const col = function(kw){ return header.findIndex(function(h){ return h.indexOf(kw)>=0; }); };
  const need = {lat:'vĩ độ', lng:'kinh độ', vitri:'vị trí mạng', apluc:'áp lực', bechua:'bể chứa', nguon:'nguồn nước',
    tuoi:'tuổi ống', vatlieu:'vật liệu', water:'thời gian lưu', ghichu:'ghi chú', khu:'khu vực', phuong:'phường'};
  const idx = {}; const missing = [];
  Object.keys(need).forEach(function(k){ idx[k]=col(need[k]); if(idx[k]<0) missing.push(need[k]); });
  if (idx.lat<0 || idx.lng<0) return {records:[], warnings:[], fatal:'Không tìm thấy cột Vĩ độ/Kinh độ'};
  const warnings = missing.map(function(m){ return 'THIẾU CỘT "'+m+'" trong sheet Data → cột tương ứng sẽ để trống'; });

  const records=[]; const seen={};
  for(let r=1;r<rows.length;r++){
    const row=rows[r]; if(row.join('').trim()==='') continue;
    const line = 'Dòng '+(r+1);
    const lat=_num(row[idx.lat]), lng=_num(row[idx.lng]);
    if(lat===null||lng===null){ warnings.push(line+': thiếu/sai tọa độ → BỎ QUA'); continue; }
    if(lat<LAT_RANGE[0]||lat>LAT_RANGE[1]||lng<LNG_RANGE[0]||lng>LNG_RANGE[1]) warnings.push(line+': tọa độ ngoài vùng nghiên cứu ('+lat+', '+lng+') — kiểm tra lại (nhầm lat/lng?)');
    // Làm tròn 5 chữ số giống ScoringCore.makePointCode
    const pc = (Math.round(lat*1e5)/1e5).toFixed(5)+'_'+(Math.round(lng*1e5)/1e5).toFixed(5);
    if(seen[pc]){ warnings.push(line+': trùng điểm '+pc+' với dòng '+seen[pc]+' → giữ dòng đầu'); continue; }
    seen[pc]=r+1;

    const get = function(k){ return idx[k]>=0 ? row[idx[k]] : ''; };
    const rawVitri=_s(get('vitri')), rawAp=_s(get('apluc')), rawBe=_s(get('bechua')), rawNguon=_s(get('nguon'));
    const vitri=_vitri(rawVitri), ap=_yesno(rawAp), be=_yesno(rawBe), gieng=_gieng(rawNguon);
    if(vitri===null) warnings.push(line+' ('+pc+'): '+(rawVitri?'Vị trí mạng lạ "'+rawVitri+'"':'thiếu Vị trí mạng'));
    if(ap===null)    warnings.push(line+' ('+pc+'): '+(rawAp?'Áp lực yếu lạ "'+rawAp+'" (chỉ nhận Có/Không)':'thiếu Áp lực nước yếu'));
    if(be===null)    warnings.push(line+' ('+pc+'): '+(rawBe?'Bể chứa lạ "'+rawBe+'" (chỉ nhận Có/Không)':'thiếu Bể chứa trung gian'));
    if(gieng===null) warnings.push(line+' ('+pc+'): '+(rawNguon?'Nguồn nước lạ "'+rawNguon+'"':'thiếu Nguồn nước cấp'));

    const tuoiRaw=_s(get('tuoi')), tuoi=_num(get('tuoi'));
    if(tuoiRaw!=='' && (tuoi===null||tuoi<0||tuoi>150)) warnings.push(line+' ('+pc+'): Tuổi ống bất thường "'+tuoiRaw+'"');
    const waterRaw=_s(get('water')), water=_num(get('water'));
    if(waterRaw!=='' && (water===null||water<0)) warnings.push(line+' ('+pc+'): Thời gian lưu nước bất thường "'+waterRaw+'"');

    const note=_s(get('ghichu'));
    const rec={};
    PUSH_COLS.forEach(function(c){ rec[c]=null; });
    rec.point_code=pc; rec.lat=Math.round(lat*1e5)/1e5; rec.lng=Math.round(lng*1e5)/1e5;
    rec.khu_vuc=_s(get('khu'))||null; rec.phuong_xa=_s(get('phuong'))||null;
    rec.vi_tri_mang=vitri; rec.ap_luc_yeu=ap; rec.qua_be_chua=be; rec.nguon_gieng=gieng;
    rec.tuoi_ong_nam=(tuoi!==null&&tuoi>=0&&tuoi<=150)?tuoi:null;
    rec.vat_lieu_ong=_s(get('vatlieu'))||null;
    rec.water_age_gio=(water!==null&&water>=0)?water:null;
    // gan_o_nhiem (KN08) do PostGIS tính (bãi rác/lò mổ trong 300 m), KHÔNG lấy từ ghi chú của đơn vị để tránh ghi đè.
    rec.co_khieu_nai=_flagFromNote(note, ['khiếu nại','khieu nai']);
    rec.ghi_chu=note||null;
    records.push(rec);
  }
  return {records:records, warnings:warnings};
}

/**
 * Chuẩn bị payload upsert: ô trống (null) KHÔNG được gửi, để không ghi đè giá trị đã có (đặc biệt gan_o_nhiem = KN08 do PostGIS tính,
 * water_age_gio từ EPANET). PostgREST yêu cầu mọi phần tử trong 1 yêu cầu có cùng bộ khóa => gom theo bộ khóa không-null.
 * Trả về [{keys:[...], rows:[{...}]}]
 */
function buildPushGroups(records, nowIso){
  const groups={};
  records.forEach(function(r){
    const keys=PUSH_COLS.filter(function(c){ return c==='point_code' || (r[c]!==null && r[c]!==undefined); }).concat(['updated_at']);
    const sig=keys.join('|'); const o={}; keys.forEach(function(c){ o[c]=(c==='updated_at'?nowIso:r[c]); });
    (groups[sig]=groups[sig]||{keys:keys,rows:[]}).rows.push(o);
  });
  return Object.keys(groups).map(function(k){ return groups[k]; });
}

// ---------------------------------------------------------------------
// PHẦN GỌI GOOGLE / SUPABASE
// ---------------------------------------------------------------------
// Sheet thu thập dữ liệu: ID đặt trong Script Properties (SHEET_ID) để không lộ trong mã nguồn công khai.
function _ss(){
  const id=PropertiesService.getScriptProperties().getProperty('SHEET_ID');
  if(!id) throw new Error('Thiếu SHEET_ID trong Script Properties.');
  return SpreadsheetApp.openById(id);
}
function _cfg(){
  const p=PropertiesService.getScriptProperties();
  const URL=p.getProperty('SUPABASE_URL'), KEY=p.getProperty('SUPABASE_KEY');
  if(!URL||!KEY) throw new Error('Thiếu SUPABASE_URL / SUPABASE_KEY trong Script Properties.');
  return {URL:URL.replace(/\/+$/,''), H:{apikey:KEY, Authorization:'Bearer '+KEY}};
}

// ============ 1) Mã hóa Data -> Convert_Data (xem trước, chưa đẩy) ============
function convertData(){
  const ui=SpreadsheetApp.getUi(), SS=_ss();
  const src=SS.getSheetByName('Data');
  if(!src){ ui.alert('Không tìm thấy sheet "Data"'); return; }
  const res=convertRows(src.getDataRange().getValues());
  if(res.fatal){ ui.alert(res.fatal); return; }

  let dst=SS.getSheetByName('Convert_Data'); if(dst) dst.clear(); else dst=SS.insertSheet('Convert_Data');
  const out=[PUSH_COLS].concat(res.records.map(function(o){ return PUSH_COLS.map(function(c){ return o[c]===null?'':o[c]; }); }));
  dst.getRange(1,1,out.length,PUSH_COLS.length).setValues(out);
  dst.getRange(1,1,1,PUSH_COLS.length).setFontWeight('bold'); dst.setFrozenRows(1);

  let w=SS.getSheetByName('Convert_Warnings'); if(w) w.clear(); else w=SS.insertSheet('Convert_Warnings');
  w.getRange(1,1).setValue('CẢNH BÁO ('+res.warnings.length+' mục) — rà trước khi đẩy:').setFontWeight('bold');
  if(res.warnings.length) w.getRange(2,1,Math.min(res.warnings.length,5000),1).setValues(res.warnings.slice(0,5000).map(function(x){ return [x]; }));
  ui.alert('✅ Mã hóa xong: '+res.records.length+' điểm duy nhất.\n'+res.warnings.length+' cảnh báo (xem sheet Convert_Warnings).');
}

// ============ 2) Đẩy Convert_Data -> Supabase bằng UPSERT (không xóa bảng) ============
function pushToSupabase(){
  const ui=SpreadsheetApp.getUi();
  const sh=_ss().getSheetByName('Convert_Data');
  if(!sh){ ui.alert('Chưa có Convert_Data. Chạy bước 1 trước.'); return; }
  const data=sh.getDataRange().getValues(); const header=data[0];
  const bad=PUSH_COLS.filter(function(c){ return header.indexOf(c)<0; });
  if(bad.length){ ui.alert('Convert_Data thiếu cột: '+bad.join(', ')+'. Chạy lại bước 1.'); return; }
  const records=data.slice(1).map(function(row){ const o={}; PUSH_COLS.forEach(function(c){ const v=row[header.indexOf(c)]; o[c]=(v===''?null:v); }); return o; });
  if(!records.length){ ui.alert('Convert_Data rỗng.'); return; }
  if(ui.alert('UPSERT','Sẽ cập nhật/thêm '+records.length+' điểm vào point_attributes (chỉ các cột do đơn vị cấp nước cung cấp). Không xóa điểm nào, không đụng ma_xa/độ tin cậy/HQ/DBP; ô TRỐNG trong sheet không ghi đè giá trị đã có. Tiếp tục?',ui.ButtonSet.YES_NO)!==ui.Button.YES) return;

  const cfg=_cfg(); const now=new Date().toISOString();
  const CHUNK=500; let ok=0; const fails=[];
  buildPushGroups(records, now).forEach(function(g, gi){
    for(let i=0;i<g.rows.length;i+=CHUNK){
      const batch=g.rows.slice(i,i+CHUNK);
      const res=UrlFetchApp.fetch(cfg.URL+'/rest/v1/point_attributes?on_conflict=point_code',{
        method:'post', contentType:'application/json',
        headers:Object.assign({}, cfg.H, {Prefer:'resolution=merge-duplicates,return=minimal'}),
        payload:JSON.stringify(batch), muteHttpExceptions:true});
      if(res.getResponseCode()<300) ok+=batch.length;
      else fails.push('Nhóm '+(gi+1)+' lô '+(i/CHUNK+1)+' (HTTP '+res.getResponseCode()+'): '+res.getContentText().slice(0,200));
    }
  });
  fails.forEach(function(f){ Logger.log(f); });
  ui.alert('Upsert xong: '+ok+'/'+records.length+' điểm.'+(fails.length?'\n\n⚠️ '+fails.length+' lô lỗi (đã ghi vào Log). Chạy lại bước 2 là an toàn vì upsert không tạo trùng:\n'+fails.join('\n'):'')+
    '\n\nNếu có điểm MỚI hoặc đổi tọa độ: chạy lại SQL toa_do_tin_cay và hq_dbp cho các điểm đó.');
}

// ---- đếm / liệt kê point_code trên Supabase ----
function _countTable(cfg,t){
  const res=UrlFetchApp.fetch(cfg.URL+'/rest/v1/'+t+'?select=point_code',{method:'get',
    headers:Object.assign({}, cfg.H, {Prefer:'count=exact', Range:'0-0'}), muteHttpExceptions:true});
  const h=res.getHeaders(); const cr=h['content-range']||h['Content-Range']||''; const m=cr.match(/\/(\d+)$/);
  return m?parseInt(m[1],10):null;
}
function _allCodes(cfg,t){
  const codes=[]; for(let from=0;;from+=1000){
    const res=UrlFetchApp.fetch(cfg.URL+'/rest/v1/'+t+'?select=point_code&order=point_code',{method:'get',
      headers:Object.assign({}, cfg.H, {Range:from+'-'+(from+999), 'Range-Unit':'items'}), muteHttpExceptions:true});
    if(res.getResponseCode()>=300) throw new Error('Đọc '+t+' lỗi: '+res.getContentText().slice(0,150));
    const rows=JSON.parse(res.getContentText()); rows.forEach(function(r){ codes.push(r.point_code); });
    if(rows.length<1000) break;
  } return codes;
}

// ============ 3) Đối chiếu ============
function reconcileCounts(){
  const ui=SpreadsheetApp.getUi(), cfg=_cfg();
  const sh=_ss().getSheetByName('Convert_Data');
  const nConvert=sh?Math.max(0,sh.getLastRow()-1):0;
  const nPoint=_countTable(cfg,'point_attributes'), nMon=_countTable(cfg,'monitoring_points');
  ui.alert('ĐỐI CHIẾU SỐ ĐIỂM:\n• Convert_Data (sheet): '+nConvert+'\n• point_attributes: '+(nPoint===null?'?':nPoint)+
    '\n• monitoring_points: '+(nMon===null?'?':nMon)+'\n\n'+
    ((nPoint!==null&&nConvert===nPoint)?'✅ Convert khớp point_attributes.\n':'⚠️ Convert ≠ point_attributes (có thể còn điểm cũ không còn trong sheet: dùng mục 4).\n')+
    ((nPoint!==null&&nMon!==null&&nPoint===nMon)?'✅ point_attributes khớp monitoring_points.':'⚠️ point_attributes ≠ monitoring_points: điểm có thuộc tính nhưng không có mẫu XN, hoặc ngược lại — cần rà.'));
}

// ============ 4) Dọn điểm không còn trong sheet ============
function pruneRemovedPoints(){
  const ui=SpreadsheetApp.getUi(), cfg=_cfg();
  const sh=_ss().getSheetByName('Convert_Data');
  if(!sh){ ui.alert('Chưa có Convert_Data.'); return; }
  const inSheet={}; sh.getRange(2,1,Math.max(sh.getLastRow()-1,1),1).getValues().forEach(function(r){ if(r[0]!=='') inSheet[r[0]]=true; });
  if(Object.keys(inSheet).length<100){ ui.alert('Convert_Data có quá ít điểm ('+Object.keys(inSheet).length+') — từ chối dọn để tránh xóa nhầm.'); return; }
  const extra=_allCodes(cfg,'point_attributes').filter(function(c){ return !inSheet[c]; });
  if(!extra.length){ ui.alert('Không có điểm thừa.'); return; }
  const sample=extra.slice(0,15).join('\n');
  if(extra.length>Object.keys(inSheet).length*0.2){ ui.alert('Có '+extra.length+' điểm thừa (>20% số điểm trong sheet). Từ chối tự xóa; kiểm tra lại Convert_Data.\n\n'+sample); return; }
  if(ui.alert('XÓA '+extra.length+' điểm','Các điểm sau có trong Supabase nhưng KHÔNG còn trong Convert_Data (hiển thị tối đa 15):\n'+sample+'\n\nXóa khỏi point_attributes?',ui.ButtonSet.YES_NO)!==ui.Button.YES) return;
  let done=0; for(let i=0;i<extra.length;i+=50){
    const list=extra.slice(i,i+50).map(function(c){ return '"'+c+'"'; }).join(',');
    const res=UrlFetchApp.fetch(cfg.URL+'/rest/v1/point_attributes?point_code=in.('+encodeURIComponent(list)+')',{method:'delete',headers:cfg.H,muteHttpExceptions:true});
    if(res.getResponseCode()>=300){ ui.alert('Lỗi khi xóa: '+res.getContentText().slice(0,200)); return; } done+=Math.min(50,extra.length-i);
  }
  ui.alert('Đã xóa '+done+' điểm thừa khỏi point_attributes.');
}

if (typeof module !== 'undefined') module.exports = { buildPushGroups, convertRows, _num, _vitri, _flagFromNote, _gieng, _yesno, PUSH_COLS };