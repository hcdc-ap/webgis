import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2"

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const tuChoi = (status: number, answer: string) =>
  new Response(JSON.stringify({ answer, suggestions: [] }), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

const thresholdCache = { data: null, timestamp: 0, TTL: 86400000 };

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );

    // SPEC-033: hàm chạy bằng service_role nên phải tự kiểm người gọi, trước mọi truy vấn dữ liệu và lượt gọi Gemini.
    // Tài khoản tự đăng ký có hồ sơ nhưng chưa được gán đơn vị: không được dùng.
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
    const { data: { user }, error: authErr } = await supabase.auth.getUser(token);
    if (authErr || !user) return tuChoi(401, 'Cần đăng nhập để dùng chatbot.');
    const { data: hoSo, error: hoSoErr } = await supabase.from('profiles').select('role, unit_id').eq('id', user.id).maybeSingle();
    if (hoSoErr || !hoSo || (hoSo.role !== 'admin' && !hoSo.unit_id)) {
      return tuChoi(403, 'Tài khoản chưa được gán đơn vị. Liên hệ quản trị.');
    }

    const { prompt } = await req.json();
    const apiKey = Deno.env.get('GEMINI_API_KEY');

    // ========== BƯỚC 1: AI PHÂN TÍCH Ý ĐỊNH & THỜI GIAN ==========
    const analysisRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{
            parts: [{
              text: `Hôm nay là ${new Date().toLocaleDateString('vi-VN')}. Phân tích câu hỏi: "${prompt}". 
              Xác định:
              1. intent: "data_query" (hỏi về số liệu) hoặc "legal_consult" (hỏi lý thuyết).
              2. start, end: Khoảng thời gian YYYY-MM-DD (mặc định 7 ngày nếu không tìm thấy).
              Trả về JSON: {"intent": "...", "start": "...", "end": "..."}`
            }]
          }],
          generationConfig: { responseMimeType: "application/json" }
        })
      }
    ).then(res => res.json());

    const analysis = JSON.parse(analysisRes.candidates[0].content.parts[0].text);
    console.log('✅ Analysis:', analysis);

    // ========== BƯỚC 2: CACHE THRESHOLD ==========
    if (!thresholdCache.data || (Date.now() - thresholdCache.timestamp > thresholdCache.TTL)) {
      const { data } = await supabase
        .from('threshold_configs')
        .select('param_code, limit_min, limit_max');
      thresholdCache.data = data;
      thresholdCache.timestamp = Date.now();
    }

    // SPEC-035: đọc đủ ca của kỳ theo trang, chỉ hai cột cần để gộp (không tải thông tin người bệnh)
    const docCaTieuChay = async () => {
      const data = [];
      for (;;) {
        const trang = await supabase
          .from('epidemic_diarrhea')
          .select('ward_commune, classification')
          .eq('diagnosis', 'Tiêu chảy')
          .gte('admission_date', analysis.start)
          .lte('admission_date', analysis.end)
          .order('id')
          .range(data.length, data.length + 999);
        if (trang.error) return { data: null, error: trang.error };
        data.push(...trang.data);
        if (trang.data.length < 1000) return { data, error: null };
      }
    };

    // ========== BƯỚC 3: TRUY XUẤT DỮ LIỆU SONG SONG ==========
    const [embedRes, dbTotal, dbFailed, diarrheaTotal, epidemicData] = await Promise.all([
      // 1. Embedding
      fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-2:embedContent?key=${apiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            content: { parts: [{ text: prompt }] },
            taskType: "RETRIEVAL_QUERY"
          })
        }
      ).then(res => res.json()),

      // 2. ✅ ĐẾM tổng mẫu (sửa: select('id') không select('*'))
      supabase
        .from('view_report_results')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'approved') // SPEC-032
        .gte('sampling_date', analysis.start)
        .lte('sampling_date', analysis.end),

      // 3. Lấy chi tiết mẫu không đạt
      supabase
        .from('view_report_results')
        .select('*', { count: 'exact' }) // danh sách tối đa 50 dòng, số lượng lấy từ count
        .eq('status', 'approved') // SPEC-032
        .eq('danh_gia_tu_dong', 'Không đạt')
        .gte('sampling_date', analysis.start)
        .lte('sampling_date', analysis.end)
        .limit(50),

      // 4. ✅ ĐẾM ca tiêu chảy (sửa: select('id') không select('*'))
      supabase
        .from('epidemic_diarrhea')
        .select('id', { count: 'exact', head: true })
        .eq('diagnosis', 'Tiêu chảy')
        .gte('admission_date', analysis.start)
        .lte('admission_date', analysis.end),

      // 5. Ca tiêu chảy để gộp theo phường/xã
      docCaTieuChay()
    ]);

    // Truy vấn lỗi trả data/count rỗng: không được báo thành "0 mẫu, 0 ca"; đọc thiếu ca cũng không được trả lời
    if (analysis.intent !== 'legal_consult' && ([dbTotal, dbFailed, diarrheaTotal, epidemicData].some((r) => r.error)
      || epidemicData.data.length !== diarrheaTotal.count)) {
      throw new Error('Không đọc được số liệu, vui lòng thử lại.');
    }

    // ========== BƯỚC 4: LẤY VECTOR EMBEDDING & LEGAL DOCS ==========
    const queryVector = embedRes?.embedding?.values;
    if (!queryVector) {
      throw new Error('Không thể tạo embedding');
    }

    const { data: legalDocs } = await supabase.rpc('match_knowledge', {
      query_embedding: queryVector,
      match_threshold: 0.2,
      match_count: 5
    });

    // ========== BƯỚC 5: XỬ LÝ & TÍNH TOÁN DỮ LIỆU ==========

    // 5.1 Chất lượng nước
    const totalCount = dbTotal.count || 0;
    const failedSamples = dbFailed.data || [];
    const failedCount = dbFailed.count ?? failedSamples.length;
    const thresholds = thresholdCache.data || [];

    const detailedErrors = failedSamples
      .map(r => {
        let errs = [];
        thresholds.forEach(t => {
          const v = r[t.param_code];
          if (v !== null && (v < t.limit_min || v > t.limit_max)) {
            errs.push(`${t.param_code}: ${v} (Chuẩn: ${t.limit_min}-${t.limit_max})`);
          }
        });
        return `${r.csccn_name || 'N/A'}: ${errs.join(', ') || 'Lỗi không xác định'}`;
      })
      .join('; ');

    console.log('✅ Lỗi nước:', detailedErrors);

    // 5.2 Tiêu chảy
    const diarrheaCount = diarrheaTotal.count || 0;
    const epidemicSamples = epidemicData.data || [];

    // ✅ Thống kê tiêu chảy theo khu vực (thêm classification)
    const epiByWard = {};
    (epidemicSamples || []).forEach(r => {
      const ward = (r.ward_commune?.trim() || 'Chưa xác định').normalize('NFC'); // có ca lưu tên dạng tổ hợp (NFD)
      if (!epiByWard[ward]) {
        epiByWard[ward] = {
          count: 0,
          classificationBreakdown: {}
        };
      }
      epiByWard[ward].count += 1;

      // ✅ Thống kê classification (từng khu vực)
      if (r.classification) {
        epiByWard[ward].classificationBreakdown[r.classification] =
          (epiByWard[ward].classificationBreakdown[r.classification] || 0) + 1;
      }
    });

    // ✅ Format thống kê tiêu chảy (thêm classification)
    const detailedEpiStatistics = Object.entries(epiByWard)
      .sort(([a, x], [b, y]) => y.count - x.count || a.localeCompare(b, 'vi'))
      .map(([ward, data]) => {
        // ✅ Classification chi tiết
        const classificationInfo = Object.entries(data.classificationBreakdown)
          .map(([cls, count]) => `${cls}(${count})`)
          .join(', ');

        return `${ward}: ${data.count} ca (phân loại: ${classificationInfo || 'N/A'})`;
      })
      .join('; ');

    console.log('✅ Thống kê tiêu chảy:', detailedEpiStatistics);

    // ========== BƯỚC 6: TẠO SYSTEM PROMPT THEO INTENT ==========

    const intent = analysis.intent || 'data_query';
    let systemPrompt = '';

    if (intent === 'legal_consult') {
      systemPrompt = `
        Bạn là SENTINEL-AI HCDC - chuyên gia tư vấn pháp lý lĩnh vực nước.
        
        GIAI ĐOẠN: ${analysis.start} đến ${analysis.end}
        INTENT: Tư vấn pháp lý/quy định
        
        KHO LUẬT ĐIỀU HÀNH:
        ${legalDocs?.map(d => `- ${d.title}: ${d.content}`).join('\n') || '- QCVN 01-1:2024/BYT: Quy chuẩn kỹ thuật quốc gia về chất lượng nước sạch sử dụng cho mục đích sinh hoạt'}
        
        YÊU CẦU:
        - Trả lời trực tiếp nội dung tư vấn pháp lý/quy định
        - KHÔNG hiển thị header số liệu hay bảng biểu
        - Tham chiếu luật lệ cụ thể khi trả lời
        - Gợi ý 3 câu hỏi tiếp theo liên quan đến pháp lý
        
        TRẢ VỀ JSON: {"answer": "...", "suggestions": ["...", "...", "..."]}
      `;
    } else if (intent === 'data_query') {
      systemPrompt = `
        Bạn là SENTINEL-AI HCDC - chuyên gia phân tích dữ liệu nước và dịch tễ.
        
        GIAI ĐOẠN: ${analysis.start} đến ${analysis.end}
        INTENT: Truy vấn/phân tích dữ liệu
        
        DỮ LIỆU CHẤT LƯỢNG NƯỚC:
        - Tổng mẫu: ${totalCount}
        - Mẫu không đạt: ${failedCount} (Tỷ lệ: ${totalCount > 0 ? ((failedCount / totalCount) * 100).toFixed(1) : '0'}%)
        - Chi tiết lỗi${failedCount > failedSamples.length ? ` (chỉ ${failedSamples.length}/${failedCount} mẫu)` : ''}: ${detailedErrors || 'Không có lỗi'}
        - Tiêu chuẩn áp dụng: ${thresholds.map(t => `${t.param_code}(${t.limit_min}-${t.limit_max})`).join(', ')}
        
        DỮ LIỆU DỊCH TỄ TIÊU CHẢY:
        - Tổng ca: ${diarrheaCount}
        - Chi tiết theo khu vực (ward_commune): ${detailedEpiStatistics || 'Không có dữ liệu'}
          * Phân loại (classification): Được phân loại theo tiêu chí y tế
        
        YÊU CẦU:
        - Báo cáo rõ ràng các con số, tỷ lệ theo từng khu vực
        - "Vạch mặt" chính xác thông số lỗi nước dựa trên danh sách chi tiết
        - Phân tích mối liên kết giữa chất lượng nước và dịch tễ tiêu chảy
        - Chỉ ra các khu vực có risk cao (nhiều ca, phân loại ca bệnh)
        - Gợi ý 3 câu hỏi tiếp theo liên quan đến dữ liệu
        
        TRẢ VỀ JSON: {"answer": "...", "suggestions": ["...", "...", "..."]}
      `;
    } else {
      // Default: Alert/Risk
      systemPrompt = `
        Bạn là SENTINEL-AI HCDC - hệ thống cảnh báo sớm dịch bệnh.
        
        GIAI ĐOẠN: ${analysis.start} đến ${analysis.end}
        
        DẤU HIỆU CẢNH BÁO:
        1. Chất lượng nước: ${failedSamples.length > 0 ? '⚠️ CÓ LỖI' : '✅ Bình thường'}
           ${detailedErrors ? `Chi tiết: ${detailedErrors}` : ''}
        2. Dịch tễ tiêu chảy: 
           ${detailedEpiStatistics ? `Chi tiết: ${detailedEpiStatistics}` : ''}
        3. Phân loại bệnh: ${
          Object.values(epiByWard).some(w => 
            Object.keys(w.classificationBreakdown).length > 0
          ) ? '📊 Có phân loại chi tiết theo tiêu chí y tế' : 'Chưa phân loại'
        }
        
        YÊU CẦU:
        - Đánh giá mức độ rủi ro (Thấp/Trung bình/Cao/Khẩn cấp)
        - Chỉ ra điểm nóng (hot spot) theo ward_commune
        - Khuyến nghị hành động ưu tiên (bắt buộc kiểm tra nước, khám sàng lọc, v.v.)
        - Gợi ý 3 câu hỏi tiếp theo để mitigate rủi ro
        
        TRẢ VỀ JSON: {"answer": "...", "risk_level": "...", "suggestions": ["...", "...", "..."]}
      `;
    }

    console.log('✅ SystemPrompt tạo xong');

    // ========== BƯỚC 7: GỌI GEMINI VỚI SYSTEM PROMPT ==========

    const finalRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: systemPrompt }]
          },
          contents: [{
            role: 'user',
            parts: [{ text: prompt }]
          }],
          generationConfig: { temperature: 0.1, responseMimeType: "application/json" }
        })
      }
    ).then(res => res.json());

    const aiResponse = finalRes.candidates[0].content.parts[0].text;

    // ========== BƯỚC 8: RETURN RESPONSE ==========

    return new Response(aiResponse, {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });

  } catch (error) {
    console.error('❌ Lỗi:', error.message);
    return new Response(JSON.stringify({
      answer: "⚠️ Lỗi: " + error.message,
      suggestions: ["Kiểm tra lại dữ liệu", "Hỏi về QCVN 01-1:2024", "Thử lại sau vài phút"]
    }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
})