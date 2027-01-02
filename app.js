        // ============================================================
        // BẢO MẬT: Không còn lưu trực tiếp Supabase URL/Key thật ở đây.
        // Toàn bộ request (REST/Auth/Realtime/Functions) sẽ được gửi tới
        // CHÍNH Local Server (server.js) đang serve trang này, sau đó
        // Server mới gắn API Key thật (đọc từ .env) rồi chuyển tiếp lên
        // Supabase Cloud. Xem chi tiết tại server.js.
        // ============================================================
        // Localhost: đi qua server.js (giữ khóa thật ở .env). GitHub Pages / host tĩnh: gọi thẳng Supabase
        // bằng publishable key (khóa công khai, an toàn khi RLS đúng).
        const IS_LOCAL_HOST = ['localhost', '127.0.0.1'].includes(window.location.hostname);
        const SUPABASE_URL = IS_LOCAL_HOST ? window.location.origin : 'https://yjtbvlydphuvuebsyavh.supabase.co';
        const SUPABASE_KEY = IS_LOCAL_HOST ? 'local-proxy-key' : 'sb_publishable_8LF17KEVZ3XqMyAnyA6S-Q_hCGqhA5v';
        const supabaseClient = supabase.createClient(
          SUPABASE_URL,
          SUPABASE_KEY
        );
        // Chống XSS: escape mọi chuỗi từ CSDL/AI trước khi chèn vào innerHTML / popup.
        function escapeHtml(v) {
          return String(v ?? '').replace(
            /[&<>"']/g,
            (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
          );
        }
        // Escape đệ quy cho đối tượng/mảng/chuỗi (dùng cho dữ liệu hành động AI)
        function escapeDeep(v) {
          if (Array.isArray(v)) return v.map(escapeDeep);
          if (v && typeof v === 'object')
            return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, escapeDeep(x)]));
          return typeof v === 'string' ? escapeHtml(v) : v;
        }
        // Đăng ký Service Worker để biến Web thành App
        if ('serviceWorker' in navigator) {
          window.addEventListener('load', () => {
            navigator.serviceWorker
              .register('sw.js')
              .then((reg) => console.log('PWA đã sẵn sàng!'))
              .catch((err) => console.log('Lỗi PWA:', err));
          });
        }
        // --- 1. KHAI BÁO BIẾN TOÀN CỤC ---
        // --- NẠP LƯỜI THƯ VIỆN NẶNG (chỉ cần khi nhập/xuất file) ---
        const LAZY_LIBS = {
          xlsx: { url: 'https://cdn.sheetjs.com/xlsx-0.20.1/package/dist/xlsx.full.min.js', ready: () => window.XLSX },
          jspdf: { url: 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js', ready: () => window.jspdf },
          chartjs: { url: 'https://cdn.jsdelivr.net/npm/chart.js@4.6.1/dist/chart.umd.min.js', sri: 'sha384-Emf5ZVIUiarAdhkgtqK+5/Z5qIvM6QoVrS+qAVtfyZVuD5lIHrac0me485+Antp0', ready: () => window.Chart },
          html2canvas: { url: 'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js', ready: () => window.html2canvas },
        };
        const lazyLibPromises = {};
        function loadLib(name) {
          const lib = LAZY_LIBS[name];
          if (lib.ready()) return Promise.resolve();
          if (!lazyLibPromises[name]) {
            lazyLibPromises[name] = new Promise((resolve, reject) => {
              const el = document.createElement('script');
              el.src = lib.url;
              el.async = true;
              if (lib.sri) { el.integrity = lib.sri; el.crossOrigin = 'anonymous'; }
              el.onload = () => resolve();
              el.onerror = () => {
                delete lazyLibPromises[name];
                reject(new Error('Không tải được thư viện ' + name));
              };
              document.head.appendChild(el);
            });
          }
          return lazyLibPromises[name];
        }
        window.loadLib = loadLib;

        let allData = []; // chỉ mẫu đã duyệt (SPEC-032)
        let pendingData = []; // mẫu chờ duyệt: chỉ admin có, không vào thống kê
        let allUnits = [];
        let currentReportTags = {}; // thẻ của bản xem trước báo cáo đang mở (SPEC-022)
        let filteredData = [];
        let statsData = []; // Dữ liệu dùng riêng cho Thống kê
        let markerLookup = {};
        let analyticsCharts = {};
        let hcmGeoJSON;
        let boundaryLayer = L.layerGroup(); // Lớp ranh giới TPHCM
        let idwLayer;
        let riskData = []; // Biến toàn cục chứa dữ liệu nguồn nguy cơ
        let idwDebounceTimer;
        let animationTimer = null;
        let currentDateIndex = 0;
        let currentOptimalData = []; // Biến lưu trữ kết quả tối ưu mới nhất
        let dateList = [];
        let isAnimating = false;

        let hexLayer; // Biến toàn cục quản lý lớp lưới lục giác
        // Thêm 2 biến cache ở ngoài hàm để tránh tải lại danh mục liên tục
        let cacheUnits = null;
        let cacheThresholds = null;
        let tempValidData = []; // Lưu trữ dữ liệu sạch chờ xác nhận nạp
        // Khai báo Layer Group toàn cục
        let riskLayer = L.layerGroup();
        let THRESHOLDS = {};
        const VALID_LOAI_MAU = [
          'NTM',
          'NMQB-VT',
          'TCN > 1000 m3',
          'NGHD',
          'NMN',
          'TCN < 1000 m3',
          'NNON',
          'NTH',
          'NCC, ON',
          'NMQKC',
          'NCC, HD',
          'NCC',
        ];
        // SPEC-016: chỉ 'Không đạt' mới là không đạt; 'Chưa đánh giá' (hl_vs trống) là nhóm riêng
        const isDanhGiaFail = (v) => v === 'Không đạt';
        const WATER_PARAMS = [
          // ================= VI SINH =================
          { name: 'Coliform tổng số', key: 'coli_tong' },
          { name: 'E.Coli hoặc Coliform chịu nhiệt', key: 'ecoli' },
          { name: 'Trực khuẩn mủ xanh', key: 'ps_aeruginosa' },
          { name: 'Tụ cầu vàng', key: 'staphylococcus_aureus' },

          // ================= CẢM QUAN - VẬT LÝ =================
          { name: 'Màu sắc', key: 'mau' },
          { name: 'Mùi vị', key: 'muivi' },
          { name: 'Độ pH', key: 'ph' },
          { name: 'Độ đục', key: 'do_duc' },
          { name: 'Clo dư', key: 'clo_du' },
          { name: 'Chỉ số Pecmanganat', key: 'pec' },

          // ================= HÓA HỌC VÔ CƠ =================
          { name: 'Amoni', key: 'amoni' },
          { name: 'Arsenic (As)', key: 'asen' },
          { name: 'Antimon', key: 'antimon' },
          { name: 'Bari', key: 'bari' },
          { name: 'Bor', key: 'bo' },
          { name: 'Cadimi', key: 'cadimi' },
          { name: 'Chì (Pb)', key: 'pb' },
          { name: 'Chloride', key: 'clorua' },
          { name: 'Chromi', key: 'chrom' },
          { name: 'Đồng (Cu)', key: 'cu' },
          { name: 'Độ cứng (CaCO3)', key: 'docung_caco3' },
          { name: 'Florua', key: 'florua' },
          { name: 'Kẽm (Zn)', key: 'zn' },
          { name: 'Mangan', key: 'mangan' },
          { name: 'Natri', key: 'natri' },
          { name: 'Nhôm', key: 'nhom' },
          { name: 'Niken', key: 'niken' },
          { name: 'Nitrat', key: 'nitrat' },
          { name: 'Nitrit', key: 'nitrit' },
          { name: 'Sắt (Fe)', key: 'fe' },
          { name: 'Selen', key: 'selen' },
          { name: 'Sunphat', key: 'sunphat' },
          { name: 'Sunfua', key: 'sunfua' },
          { name: 'Thủy ngân', key: 'thuy_ngan' },
          { name: 'Tổng chất rắn hòa tan (TDS)', key: 'tds' },
          { name: 'Xyanua', key: 'xyanua' },

          // ================= HÓA CHẤT HỮU CƠ BAY HƠI =================
          { name: '1,1,1-Tricloroetan', key: 't_1_1_1_tricloroetan' },
          { name: '1,2-Dicloroetan', key: 't_1_2_dicloroetan' },
          { name: '1,2-Dicloroeten', key: 't_1_2_dicloroeten' },
          { name: 'Cacbontetraclorua', key: 'cacbontetraclorua' },
          { name: 'Diclorometan', key: 'diclorometan' },
          { name: 'Tetracloroeten', key: 'tetracloroeten' },
          { name: 'Tricloroeten', key: 'tricloroeten' },
          { name: 'Vinyl clorua', key: 'vinyl_clorua' },

          // ================= HỢP CHẤT THƠM =================
          { name: 'Benzen', key: 'benzen' },
          { name: 'Etylbenzen', key: 'etylbenzen' },
          { name: 'Styren', key: 'styren' },
          { name: 'Toluen', key: 'toluen' },
          { name: 'Xylen', key: 'xylen' },

          // ================= PHENOL & DẪN XUẤT =================
          { name: 'Pentachlorophenol', key: 'pentachlorophenol' },
          { name: '2,4,6-Triclorophenol', key: 't_2_4_6_triclorophenol' }, // SPEC-011: key = tên cột của view = threshold_configs.param_code

          // ================= CLOROBENZEN =================
          { name: '1,2-Diclorobenzen', key: 't_1_2_diclorobenzen' },
          { name: 'Monoclorobenzen', key: 'monoclorobenzen' },
          { name: 'Triclorobenzen', key: 'triclorobenzen' },

          // ================= CHẤT ĐỘC KHÁC =================
          { name: 'Acrylamide', key: 'acrylamide' },
          { name: 'Epiclohydrin', key: 'epiclohydrin' },
          { name: 'Hexacloro butadien', key: 'hexacloro_butadien' },
          {
            name: '1,2-Dibromo-3-cloropropan',
            key: 't_1_2_dibromo_3_cloropropan',
          },
          { name: '1,2-Dicloropropan', key: 't_1_2_dicloropropan' },
          { name: '1,3-Dichloropropen', key: 't_1_3_dichloropropen' },

          // ================= THUỐC BVTV =================
          { name: '2,4-D', key: 't_2_4_d' },
          { name: '2,4-DB', key: 't_2_4_db' },
          { name: 'Alachlor', key: 'alachlor' },
          { name: 'Aldicarb', key: 'aldicarb' },
          { name: 'Atrazine', key: 'atrazine' },
          { name: 'Carbofuran', key: 'carbofuran' },
          { name: 'Chlorpyrifos', key: 'chlorpyrifos' },
          { name: 'Clodane', key: 'clodane' },
          { name: 'Clorotoluron', key: 'clorotoluron' },
          { name: 'Cyanazine', key: 'cyanazine' },
          { name: 'DDT', key: 'ddt' },
          { name: 'Dichloprop', key: 'dichloprop' },
          { name: 'Fenoprop', key: 'fenoprop' },
          { name: 'Hydroxyatrazine', key: 'hydroxyatrazine' },
          { name: 'Isoproturon', key: 'isoproturon' },
          { name: 'MCPA', key: 'mcpa' },
          { name: 'Mecoprop', key: 'mecoprop' },
          { name: 'Methoxychlor', key: 'methoxychlor' },
          { name: 'Molinate', key: 'molinate' },
          { name: 'Pendimetalin', key: 'pendimetalin' },
          { name: 'Permethrin', key: 'permethrin' },
          { name: 'Propanil', key: 'propanil' },
          { name: 'Simazine', key: 'simazine' },
          { name: 'Trifuralin', key: 'trifuralin' },

          // ================= PHỤ PHẨM KHỬ TRÙNG =================
          { name: 'Bromat', key: 'bromat' },
          { name: 'Formaldehyde', key: 'formaldehyde' },
          { name: 'Monochloramine', key: 'monochloramine' },
          { name: 'Bromodichloromethane', key: 'bromodichloromethane' },
          { name: 'Bromoform', key: 'bromoform' },
          { name: 'Chloroform', key: 'chloroform' },
          { name: 'Dibromochloromethane', key: 'dibromochloromethane' },
          { name: 'Dibromoacetonitrile', key: 'dibromoacetonitrile' },
          { name: 'Dichloroacetonitrile', key: 'dichloroacetonitrlle' },
          { name: 'Trichloroacetonitrile', key: 'trichloroaxetonitril' },
          { name: 'Monochloroacetic acid', key: 'monochloroacetic_acid' },
          { name: 'Dichloroacetic acid', key: 'dichloroacetic_acid' },
          { name: 'Trichloroacetic acid', key: 'trichloroacetic_acid' },

          // ================= PHÓNG XẠ =================
          {
            name: 'Tổng hoạt độ phóng xạ Anpha',
            key: 'tong_hoat_do_phong_xa_anpha',
          },
          {
            name: 'Tổng hoạt độ phóng xạ Beta',
            key: 'tong_hoat_do_phong_xa_beta',
          },
        ];
        // Ngưỡng giới hạn (Ví dụ một số thông số chính, bạn có thể điền tiếp)
        const LIMITS = {
          ph: {
            min: 6.0,
            max: 8.5,
          },
          clo_du: {
            min: 0.2,
            max: 1.0,
          },
          do_duc: {
            max: 2.0,
          },
          coli_tong: {
            max: 0,
          },
          ecoli: {
            max: 0,
          },
          // Thêm các thông số khác vào đây...
        };
        const Toast = Swal.mixin({
          toast: true,
          position: 'top-end', // Hiện ở góc trên bên phải
          showConfirmButton: false,
          timer: 3000, // Tự đóng sau 3 giây
          timerProgressBar: true, // Thanh tiến trình chạy ở dưới
          showClass: {
            popup: 'animate__animated animate__fadeInRight', // Hiệu ứng bay vào từ bên phải
          },
          hideClass: {
            popup: 'animate__animated animate__fadeOutRight', // Hiệu ứng bay ra
          },
          didOpen: (toast) => {
            // Dừng đếm ngược khi di chuột vào, chạy tiếp khi di chuột ra
            toast.addEventListener('mouseenter', Swal.stopTimer);
            toast.addEventListener('mouseleave', Swal.resumeTimer);
          },
        });
        // Bounding box xấp xỉ của TP.HCM mới (bao gồm cả Cần Giờ và các huyện giáp ranh)
        const HCM_BOUNDS = {
          latMin: 10.3,
          latMax: 11.2,
          lngMin: 106.3,
          lngMax: 107.1,
        };
        // Định nghĩa màu sắc/icon cho từng loại
        const riskStyles = {
          hospital: {
            color: '#008b99',
            icon: 'fa-hospital',
          }, // Đỏ - Y tế
          clinic: {
            color: '#008b99',
            icon: 'fa-stethoscope',
          },
          cemetery: {
            color: '#7f8c8d',
            icon: 'fa-monument',
          }, // Xám - Nghĩa trang
          landfill: {
            color: '#f39c12',
            icon: 'fa-trash-alt',
          }, // Cam - Rác thải
          slaughterhouse: {
            color: '#f26522',
            icon: 'fa-khanda',
          }, // Tím - Giết mổ
          school: {
            color: 'var(--success)',
            icon: 'fa-graduation-cap',
          }, // Xanh dương - Trường học
          default: {
            color: '#2c3e50',
            icon: 'fa-exclamation-triangle',
          },
        };
        // --- 2. CẤU HÌNH BẢN ĐỒ NỀN (BASEMAPS) ---
        // 2.1. Định nghĩa các loại bản đồ nền
        // OSM đã ngừng các subdomain a/b/c (ERR_CONNECTION_REFUSED): chỉ dùng tile.openstreetmap.org
        const streetMap = L.tileLayer(
          'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
          {
            maxZoom: 19,
            attribution: '© OpenStreetMap',
          }
        );
        // Lớp nền dự phòng khi OpenStreetMap bị chặn: Esri World Street Map (CartoDB bị bỏ vì nay yêu cầu API key: ô tải về chỉ hiện chữ "API KEY REQUIRED")
        const esriMap = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', {
          maxZoom: 19,
          attribution: 'Tiles © Esri',
        });
        // OSM hay bị chặn mạng (ERR_CONNECTION_REFUSED) nên Esri là nền mặc định; chọn OSM thủ công mà lỗi tải thì báo một lần
        let osmWarned = false;
        streetMap.on('tileerror', () => {
          if (osmWarned) return;
          osmWarned = true;
          if (typeof showToast === 'function') showToast('warning', 'Không tải được OpenStreetMap trên mạng này, hãy chọn lớp Esri World Street Map');
        });
        const satelliteMap = L.tileLayer(
          'https://mt1.google.com/vt/lyrs=s&x={x}&y={y}&z={z}',
          {
            attribution: '© Google Satellite',
          }
        );
        const hybridMap = L.tileLayer(
          'https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}',
          {
            attribution: '© Google Hybrid',
          }
        );
        // 2.2. Khởi tạo bản đồ với lớp Esri mặc định
        const map = L.map('map', {
          preferCanvas: true,
          center: [10.7626, 106.6602],
          zoom: 11,
          layers: [esriMap], // Lớp hiện lên đầu tiên
        });
        // --- 3. CÁC LỚP DỮ LIỆU CHUYÊN MÔN (OVERLAYS) ---
        const markers = L.markerClusterGroup();
        const monitoringPointsLayer = L.layerGroup();
        const heatmapLayer = L.heatLayer([], {
          radius: 25,
          blur: 15,
          max: 1.0,
        });
        // --- 4. BỔ SUNG TÍNH NĂNG NÂNG CAO (GEOCODER & PRINT) ---
        idwLayer = L.geoJson(null);
        // 4.1. Bộ tìm kiếm địa chỉ (Geocoder)
        const geocoder = L.Control.geocoder({
          defaultMarkGeocode: false,
          placeholder: 'Tìm địa chỉ/vị trí...',
        })
          .on('markgeocode', function (e) {
            const bbox = e.geocode.bbox;
            // Bước 1: Tạm thời tắt IDW nếu nó đang bật để tránh đơ
            const isIDWActive = map.hasLayer(idwLayer);
            if (isIDWActive) map.removeLayer(idwLayer);
            // Bước 2: Di chuyển bản đồ không hiệu ứng
            map.fitBounds(bbox, {
              animate: false,
            });
            // Bước 3: Thêm marker điểm tìm được
            L.marker(e.geocode.center)
              .addTo(map)
              .bindPopup(e.geocode.name)
              .openPopup();
            // Bước 4: Sau khi xong xuôi 500ms mới bật lại IDW (nếu trước đó đang bật)
            if (isIDWActive) {
              setTimeout(() => {
                map.addLayer(idwLayer);
                updateIDW(document.getElementById('idw-selector').value);
              }, 500);
            }
          })
          .addTo(map);
        // 4.2. Nút In bản đồ (Print)
        L.control
          .browserPrint({
            title: 'In bản đồ giám sát',
            documentTitle: 'Báo cáo giám sát chất lượng nước HCDC',
            printLayer: esriMap, // Sử dụng Esri làm nền in mặc định
            closePopupsOnPrint: false,
          })
          .addTo(map);
        // --- 5. QUẢN LÝ LỚP (LAYER CONTROL) ---
        const baseMaps = {
          "<i class='fas fa-map'></i> OpenStreetMap": streetMap,
          "<i class='fas fa-road'></i> Esri World Street Map": esriMap,
          "<i class='fas fa-satellite'></i> Google Maps": satelliteMap,
          "<i class='fas fa-globe-asia'></i> Satellite": hybridMap,
        };
        const overlayMaps = {
          "<i class='fas fa-layer-group'></i> Points": monitoringPointsLayer,
          "<i class='fas fa-layer-group'></i> Clusters": markers,
          "<i class='fas fa-fire'></i> Heatmap": heatmapLayer,
          "<i class='fas fa-braille'></i> IDW": idwLayer,
          "<i class='fas fa-draw-polygon'></i> HCM City": boundaryLayer,
          "<i class='fas fa-draw-suqare'></i> Vị trí nguy cơ": riskLayer,
        };
        // Đưa tất cả vào bộ điều khiển Layer
        L.control
          .layers(baseMaps, overlayMaps, {
            collapsed: true,
            position: 'topright',
          })
          .addTo(map);

        // Lớp vùng đệm (bán kính quanh điểm không đạt) — trước đây chưa được khai báo -> ReferenceError khi bấm điểm.
        const bufferLayer = L.layerGroup().addTo(map);
        window.bufferLayer = bufferLayer;

        // Tắt vùng đệm + danh sách "Nguồn nguy cơ lân cận" để thao tác việc khác
        function clearRiskBuffer() {
          bufferLayer.clearLayers();
          const panel = document.getElementById('risk-analysis-panel');
          if (panel) panel.style.display = 'none';
          const btn = document.getElementById('btn-clear-buffer');
          if (btn) btn.style.display = 'none';
        }
        window.clearRiskBuffer = clearRiskBuffer;
        // Nút trên bản đồ (chỉ hiện khi đang có vùng đệm)
        const ClearBufferControl = L.Control.extend({
          options: { position: 'topleft' },
          onAdd() {
            const btn = L.DomUtil.create('button', 'btn btn-sm btn-danger shadow-sm');
            btn.id = 'btn-clear-buffer';
            btn.type = 'button';
            btn.style.display = 'none';
            btn.textContent = 'Tắt vùng đệm';
            btn.setAttribute('aria-label', 'Tắt vùng đệm');
            L.DomEvent.disableClickPropagation(btn);
            L.DomEvent.on(btn, 'click', clearRiskBuffer);
            return btn;
          },
        });
        new ClearBufferControl().addTo(map);

        function createBufferZone(lat, lng, radiusKm = 0.5) {
          bufferLayer.clearLayers();
          const center = [lng, lat]; // Turf dùng [lng, lat]
          const buffer = turf.buffer(turf.point(center), radiusKm, {
            units: 'kilometers',
          });
          // Vẽ vùng đệm lên bản đồ
          L.geoJson(buffer, {
            style: {
              color: '#f26522',
              weight: 2,
              fillColor: '#f26522',
              fillOpacity: 0.2,
              dashArray: '5, 5',
            },
          }).addTo(bufferLayer);
          const clearBtn = document.getElementById('btn-clear-buffer');
          if (clearBtn) clearBtn.style.display = 'block';
          // Tìm các trạm khác nằm trong vùng nguy cơ này
          const pointsInside = statsData.filter((d) => {
            const pt = turf.point([parseFloat(d.lng), parseFloat(d.lat)]);
            return turf.booleanPointInPolygon(pt, buffer);
          });
          console.log(
            `Có ${pointsInside.length} trạm nằm trong vùng ảnh hưởng.`
          );
        }
        // --- 6. TẠO BẢNG CHÚ GIẢI (LEGEND) Ở GÓC TRÁI ---
        const legend = L.control({
          position: 'bottomleft',
        }); // Đổi sang góc dưới bên trái
        legend.onAdd = function (map) {
          const div = L.DomUtil.create('div', 'info legend');
          div.innerHTML = updateLegendContent(false);
          return div;
        };
        legend.addTo(map);
        // Hàm tạo nội dung (giữ nguyên logic thông minh của chúng ta)
        function updateLegendContent(isHeatmapActive) {
          let html = `
          <div role="heading" aria-level="2" style="margin-bottom:10px; border-bottom:1px solid #34495e; padding-bottom:5px; font-weight: 500;">Legend</div>
          <div class="legend-item"><i style="background: #008b99;"></i> <span>Mẫu đạt</span></div>
          <div class="legend-item"><i style="background: #f26522;"></i> <span>Mẫu Không đạt</span></div>
          <div class="legend-item"><span class="legend-line" style="background: #34495e;"></span> <span>Ranh giới hành chính</span></div>
        `;

          // --- THÊM CHÚ GIẢI HEATMAP ---
          if (isHeatmapActive) {
            html += `
      <div class="legend-item" style="margin-top:10px; border-top:1px solid #ddd; padding-top:5px;">
        <small><b>MẬT ĐỘ KHÔNG ĐẠT (HEATMAP)</b></small><br>
        <div style="background: linear-gradient(to right, blue, lime, yellow, red); height:10px; width:100%; border-radius:3px; margin-top:5px;"></div>
        <div style="display:flex; justify-content: space-between; font-size:10px;">
          <span>Thấp</span><span>Cao</span>
        </div>
      </div>
    `;
          }

          return html;
        }
        // --- 7. LẮNG NGHE SỰ KIỆN (BẮT BUỘC ĐỂ CẬP NHẬT LEGEND) ---
        map.on('overlayadd', function (e) {
          if (e.name.includes('Heatmap')) {
            const div = document.querySelector('.info.legend');

            if (div) div.innerHTML = updateLegendContent(true);
          }
          if (e.name.includes('Hexagonal Risk Grid')) {
            const div = document.querySelector('.info.legend');

            if (div) div.innerHTML = updateLegendContent(true);
          }
          if (e.name.includes('IDW')) {
            // Hiển thị thông báo đang xử lý nếu muốn
            console.log('Đang tính toán IDW...');
            setTimeout(() => {
              const param = document.getElementById('idw-selector').value;
              updateIDW(param);
            }, 100); // Cho trình duyệt 100ms để "thở" và cập nhật giao diện nút bấm trước khi tính toán
          }
        });
        map.on('overlayremove', function (eventLayer) {
          if (eventLayer.name.includes('Heatmap')) {
            const div = document.querySelector('.info.legend');
            if (div) div.innerHTML = updateLegendContent(false);
          }
          if (eventLayer.name.includes('Hexagonal Risk Grid')) {
            const div = document.querySelector('.info.legend');
            if (div) div.innerHTML = updateLegendContent(false);
          }
        });
        // Thêm các lớp mặc định muốn hiện ngay từ đầu
        map.addLayer(markers);
        map.addLayer(boundaryLayer);

        function getIDWColor(val, param) {
          if (val === null || val === undefined) return '#dcdde1'; // Màu xám cho dữ liệu trống
          switch (param) {
            case 'ph':
              // Ngưỡng: 6.0 - 8.5
              return val < 6.0 || val > 8.5 ? '#f26522' : '#008b99';
            case 'clo_du':
              // Ngưỡng: 0.2 - 1.0 (Dưới 0.2: Đỏ, Trên 1.0: Cam cảnh báo)
              return val < 0.2 ? '#f26522' : val > 1.0 ? '#f39c12' : '#008b99';
            case 'mau':
              // Ngưỡng: <= 15 TCU
              return val > 15 ? '#f26522' : '#008b99';
            case 'do_duc':
              // Ngưỡng: <= 2 NTU
              return val > 2.0 ? '#f26522' : '#008b99';
            case 'fe':
              // Ngưỡng: <= 0.3 mg/L
              return val > 0.3 ? '#f26522' : '#008b99';
            case 'mangan':
              // Ngưỡng: <= 0.1 mg/L
              return val > 0.1 ? '#f26522' : '#008b99';
            case 'pec':
              // Chỉ số Pecmanganat - Ngưỡng: <= 2 mg/L
              return val > 2.0 ? '#f26522' : '#008b99';
            case 'asen':
              // Ngưỡng: <= 0.01 mg/L
              return val > 0.01 ? '#f26522' : '#008b99';
            // Nhóm vi sinh vật: Chỉ cần > 0 là không đạt (Màu Đỏ)
            case 'coli_tong':
            case 'ecoli':
            case 'ps_aeruginosa':
            case 'staphylococcus_aureus':
              return val > 0 ? '#f26522' : '#008b99';
            default:
              // Nếu là các thông số khác hoặc chưa định nghĩa, mặc định màu xanh dương nhẹ
              return 'var(--success)';
          }
        }

        function updateIDW(parameter) {
          if (dangXemChoDuyet()) return void idwLayer.clearLayers(); // nội suy tính từ mẫu đã duyệt, không đặt cạnh mẫu chờ duyệt
          console.group('🚀 Update IDW Clipped - HCM (maTinh=701)');
          // Thêm ngay đầu hàm updateIDW
          const PARAMETER_NAMES = {
            clo_du: 'Clo dư',
            ph: 'Độ pH',
            do_duc: 'Độ đục',
            mau: 'Màu',
            fe: 'Sắt',
            mangan: 'Mangan',
            pec: 'Chỉ số pecmanganat',
            asen: 'Asen',
            coli_tong: 'Coli',
            ecoli: 'E.Coli',
            ps_aeruginosa: 'Trực khuẩn mủ xanh',
            staphylococcus_aureus: 'Tụ cầu vàng',
          };
          // 1. KIỂM TRA ĐIỀU KIỆN CƠ BẢN
          if (!window.hcmGeoJSON) {
            console.error(
              '❌ Chưa load HCM Boundary. Hãy chạy loadHCMBoundary() trước.'
            );
            idwLayer.clearLayers();
            console.groupEnd();
            return;
          }
          if (typeof turf === 'undefined') {
            console.error('❌ Turf.js chưa load. Cần phiên bản >=6.5.0');
            console.groupEnd();
            return;
          }
          try {
            // 2. 🔍 LỌC CHÍNH XÁC RANH GIỚI HCM TỪ GEOJSON
            let hcmFeatures = [];
            // Xử lý cả FeatureCollection và Feature đơn
            if (window.hcmGeoJSON.type === 'FeatureCollection') {
              hcmFeatures = window.hcmGeoJSON.features.filter((f) => {
                const props = f.properties || {};
                const ma = props.maTinh; // Giữ nguyên kiểu số (701)
                const ten = String(props.tenTinh || '')
                  .toLowerCase()
                  .trim();
                return (
                  ma === 701 || // So sánh trực tiếp với số 701
                  ten.includes('hồ chí minh') ||
                  ten.includes('hcm') ||
                  ten.includes('sài gòn')
                );
              });
            } else if (window.hcmGeoJSON.type === 'Feature') {
              const props = window.hcmGeoJSON.properties || {};
              const ma = props.maTinh;
              const ten = String(props.tenTinh || '')
                .toLowerCase()
                .trim();
              if (ma === 701 || ten.includes('hồ chí minh')) {
                hcmFeatures = [window.hcmGeoJSON];
              }
            }
            console.log(
              `🔍 Tìm thấy ${hcmFeatures.length} features thuộc HCM (maTinh=701)`
            );
            // 3. 🧩 GỘP RANH GIỚI THÀNH 1 ĐA GIÁC DUY NHẤT (SỬA LỖI MultiPolygon)
            let hcmPoly = null;
            if (hcmFeatures.length > 0) {
              try {
                // BƯỚC 1: CHUYỂN TẤT CẢ MultiPolygon → Polygon
                const fc = turf.featureCollection(hcmFeatures);
                const flattened = turf.flatten(fc); // ✅ CHÌA KHÓA GIẢI QUYẾT LỖI
                // BƯỚC 2: DÙNG dissolve TRÊN Polygon ĐÃ FLATTEN
                const dissolved = turf.dissolve(flattened, {
                  propertyName: 'maTinh',
                });
                if (dissolved.features.length > 0) {
                  hcmPoly = dissolved.features[0];
                  console.log(
                    '✅ Ranh giới HCM đã được flatten + dissolve thành công!'
                  );
                  // BƯỚC 3: CHUYỂN MultiPolygon (nếu có) → Polygon DUY NHẤT
                  if (hcmPoly.geometry.type === 'MultiPolygon') {
                    console.warn(
                      '⚠️ Ranh giới vẫn là MultiPolygon, dùng first polygon'
                    );
                    hcmPoly.geometry = {
                      type: 'Polygon',
                      coordinates: hcmPoly.geometry.coordinates[0],
                    };
                  }
                }
              } catch (e) {
                console.error('❌ Lỗi sau khi flatten:', e);
                hcmPoly = hcmFeatures[0]; // Fallback: dùng feature đầu tiên
              }
            }
            // 4. 📏 XÁC ĐỊNH BOUNDING BOX AN TOÀN
            let bbox = [106.3, 10.3, 107.1, 11.1]; // BBox mặc định TPHCM
            if (hcmPoly) {
              try {
                bbox = turf.bbox(hcmPoly);
                console.log('🗺️ BBox thực tế:', bbox);
              } catch (e) {
                console.warn('⚠️ Lỗi tính bbox, dùng BBox mặc định');
              }
            }
            // 5. 📊 XỬ LÝ ĐIỂM DỮ LIỆU
            const validPoints = statsData.filter((p) => {
              const val = parseFloat(p[parameter]);
              return (
                !isNaN(p.lng) && !isNaN(p.lat) && !isNaN(val) && val >= 0 // Loại bỏ giá trị âm (nếu có)
              );
            });
            if (validPoints.length < 3) {
              console.warn(
                `⚠️ Chỉ có ${validPoints.length} điểm dữ liệu hợp lệ (cần >=3)`
              );
              idwLayer.clearLayers();
              console.groupEnd();
              return;
            }
            const pointsFC = turf.featureCollection(
              validPoints.map((p) =>
                turf.point([+p.lng, +p.lat], {
                  val: +p[parameter],
                })
              )
            );
            // 6. 🌐 TẠO GRID + NỘI SUY IDW + CLIP AN TOÀN
            const grid = turf.squareGrid(bbox, 0.63, {
              units: 'kilometers',
            });
            const finalFeatures = [];
            grid.features.forEach((cell) => {
              const center = turf.centerOfMass(cell);
              let sumW = 0,
                sumV = 0;
              // Tính trọng số IDW
              pointsFC.features.forEach((pt) => {
                const d = turf.distance(center, pt, {
                  units: 'kilometers',
                });
                if (d < 0.001) return; // Tránh chia cho 0
                const w = 1 / (d * d);
                sumW += w;
                sumV += w * pt.properties.val;
              });
              if (sumW === 0) return;
              const val = sumV / sumW;
              // ✂️ CLIP AN TOÀN (KIỂM TRA HÌNH HỌC TRƯỚC)
              if (hcmPoly) {
                // Turf 6.5.0 không có booleanValid nên trước đây nhánh intersect luôn ném lỗi
                // và rơi vào kiểm tra tâm ô. Giữ đúng kết quả đó nhưng bỏ chi phí ném lỗi mỗi ô.
                if (turf.booleanPointInPolygon(center, hcmPoly)) {
                  cell.properties = {
                    val,
                  };
                  finalFeatures.push(cell);
                }
              } else {
                // Trường hợp không có ranh giới HCM
                cell.properties = {
                  val,
                };
                finalFeatures.push(cell);
              }
            });
            // 7. 🎨 VẼ KẾT QUẢ - CHỈ HIỂN THỊ IDW, KHÔNG VIỀN ĐỎ
            console.log(`✅ Đã tạo ${finalFeatures.length} ô màu IDW`);
            idwLayer.clearLayers();
            if (finalFeatures.length > 0) {
              L.geoJSON(turf.featureCollection(finalFeatures), {
                style: (f) => ({
                  fillColor: getIDWColor(f.properties.val, parameter),
                  fillOpacity: 0.5,
                  color: 'transparent',
                  weight: 0,
                }),
                onEachFeature: (f, layer) => {
                  // 🔑 PHỤC HỒI PHẦN DỰ BÁO THÔNG SỐ (GIỐNG NGUYÊN BẢN)
                  const displayName = PARAMETER_NAMES[parameter] || parameter;
                  layer.bindTooltip(
                    `Dự đoán ${displayName}: ${f.properties.val.toFixed(2)}`,
                    {
                      sticky: true,
                    }
                  );
                },
              }).addTo(idwLayer);
            }
          } catch (err) {
            console.error('❌ LỖI CHẾT TRONG updateIDW:', err);
            console.error('Chi tiết lỗi:', {
              message: err.message,
              stack: err.stack,
              hcmGeoJSON: window.hcmGeoJSON,
            });
            // Xóa lớp IDW khi có lỗi nghiêm trọng
            idwLayer.clearLayers();
          }
          console.groupEnd();
        }
        // Giả sử riskData là biến toàn cục chứa dữ liệu từ loadRiskLocations

        async function loadRiskLocations() {
          const { data, error } = await supabaseClient
            .from('risk_locations')
            .select('*');
          if (error) {
            console.error('Lỗi kết nối Supabase:', error.message);
            return;
          }
          // THÊM DÒNG NÀY ĐỂ KIỂM TRA
          console.log('Dữ liệu thô từ Supabase:', data);
          riskData = data || [];
          renderRiskMarkers(); // Sau đó mới gọi hàm vẽ
        }

        function findNearbyRisks(lat, lng, radiusKm) {
          const center = turf.point([lng, lat]);
          // Lọc danh sách các nguồn nguy cơ nằm trong bán kính
          const nearby = riskData.filter((loc) => {
            const riskPt = turf.point([loc.lng, loc.lat]);
            const distance = turf.distance(center, riskPt, {
              units: 'kilometers',
            });
            return distance <= radiusKm;
          });
          // Sắp xếp theo khoảng cách từ gần đến xa
          nearby.sort((a, b) => {
            const distA = turf.distance(center, turf.point([a.lng, a.lat]));
            const distB = turf.distance(center, turf.point([b.lng, b.lat]));
            return distA - distB;
          });
          return nearby;
        }

        function updateRiskPanel(lat, lng, radiusKm) {
          const panel = document.getElementById('risk-analysis-panel');
          const list = document.getElementById('risk-list');
          if (!panel || !list) return;
          // 1. Dùng allData để tìm các trạm xung quanh (vì biến này chắc chắn có dữ liệu)
          const nearbyStations = allData.filter((s) => {
            if (!s.lat || !s.lng) return false;
            const dist = turf.distance(
              turf.point([lng, lat]),
              turf.point([s.lng, s.lat]),
              {
                units: 'kilometers',
              }
            );
            // Bán kính 1km và không tính chính trạm mình đang click
            return dist > 0 && dist <= radiusKm;
          });
          // 2. Lọc nguồn nguy cơ (nếu biến riskData đã nạp từ Supabase)
          const nearbyRisks =
            typeof riskData !== 'undefined'
              ? riskData.filter((loc) => {
                  const dist = turf.distance(
                    turf.point([lng, lat]),
                    turf.point([loc.lng, loc.lat]),
                    {
                      units: 'kilometers',
                    }
                  );
                  return dist <= radiusKm;
                })
              : [];
          // Gộp theo TÊN ĐƠN VỊ: một dòng cho mỗi đơn vị (lấy điểm gần nhất), cộng dồn số mẫu / số mẫu không đạt
          const stationMap = new Map();
          nearbyStations.forEach((s) => {
            const key = String(s.csccn_name || '').trim().toLowerCase();
            const dd = turf.distance(turf.point([lng, lat]), turf.point([s.lng, s.lat]), { units: 'kilometers' });
            const ptKey = `${Number(s.lat).toFixed(5)}|${Number(s.lng).toFixed(5)}`;
            let g = stationMap.get(key);
            if (!g) {
              g = { name: s.csccn_name, lat: s.lat, lng: s.lng, d: dd, total: 0, fail: 0, pts: new Set() };
              stationMap.set(key, g);
            }
            g.total++;
            g.pts.add(ptKey);
            if (isDanhGiaFail(s.danh_gia_tu_dong)) g.fail++;
            if (dd < g.d) { g.d = dd; g.lat = s.lat; g.lng = s.lng; }
          });
          const stations = [...stationMap.values()].sort((a, b) => a.d - b.d);
          // 3. Vẽ lên giao diện
          list.innerHTML = '';
          panel.style.display = 'block';
          // Hiện các điểm lấy mẫu lân cận (đã gộp theo điểm)
          stations.forEach((g) => {
            const color = g.fail > 0 ? '#f26522' : 'var(--success)';
            list.innerHTML += `
      <div class="risk-item" style="border-left: 4px solid ${color}; cursor:pointer" onclick="map.flyTo([${
        Number(g.lat)
      }, ${Number(g.lng)}], 16)">
        <div class="risk-info">
          <span class="risk-name"><i class="fa-solid fa-location-dot"></i> ${escapeHtml(g.name)}</span>
          <span class="risk-type" title="${g.pts.size > 1 ? g.pts.size + ' điểm · ' : ''}${g.total} mẫu${g.fail > 0 ? ' · ' + g.fail + ' không đạt' : ' · đạt'}">${g.pts.size > 1 ? `${g.pts.size} điểm · ` : ''}${g.total} mẫu${g.fail > 0 ? ` · ${g.fail} không đạt` : ' · đạt'}</span>
        </div>
        <span class="risk-distance" style="background:${color}">${g.d.toFixed(2)}km</span>
      </div>`;
          });
          // Hiện Nguồn nguy cơ (màu đỏ - nếu có)
          nearbyRisks.forEach((loc) => {
            list.innerHTML += `
      <div class="risk-item" style="border-left: 4px solid #008b99;">
        <div class="risk-info">
          <span class="risk-name"><i class="fa-solid fa-triangle-exclamation ic-warn"></i> ${escapeHtml(loc.name)}</span>
          <span class="risk-type">${escapeHtml(loc.type)}</span>
        </div>
      </div>`;
          });
          if (stations.length === 0 && nearbyRisks.length === 0) {
            list.innerHTML =
              '<div class="risk-empty">Không tìm thấy đối tượng nào trong bán kính 1km.</div>';
          }
        }
        // 2. Hàm vẽ markers lên riskLayer
        function renderRiskMarkers() {
  riskLayer.clearLayers();
  
  if (!riskData || riskData.length === 0) {
    console.warn('⚠️ Không có dữ liệu nguồn nguy cơ để hiển thị.');
    return;
  }

  riskData.forEach((loc) => {
    if (loc.lat && loc.lng) {
      const style = riskStyles[loc.type] || riskStyles['default'];
      
      // 1. Dùng L.divIcon để có thể render HTML (FontAwesome)
      const customIcon = L.divIcon({
        className: 'custom-risk-icon', // Class để sếp tinh chỉnh CSS nếu cần
        html: `
          <div style="
            background-color: ${style.color}; 
            width: 17px; 
            height: 17px; 
            border-radius: 50%; 
            display: flex; 
            align-items: center; 
            justify-content: center; 
            border: 2px solid white; 
            box-shadow: 0 2px 5px rgba(0,0,0,0.3);
            color: white;
          ">
            <i class="fa-solid ${style.icon}" style="font-size: 12px;"></i>
          </div>
        `,
        iconSize: [7, 7],
        iconAnchor: [4, 4],
        popupAnchor: [0, -4]
      });

      // 2. Sử dụng L.marker thay vì L.circleMarker
      const marker = L.marker([loc.lat, loc.lng], {
        icon: customIcon
      });

      marker.bindPopup(`
        <div style="text-align:left; min-width: 150px;">
            <strong style="color:${style.color}; font-size: 1.1em; display: block; margin-bottom: 5px;">
                <i class="fa-solid ${style.icon}"></i> ${escapeHtml(loc.name)}
            </strong>
            <b>Phân loại:</b> ${escapeHtml(loc.type)}<br>
            <hr style="margin: 8px 0">
            <button class="btn btn-sm btn-primary w-100" 
                    onclick="map.flyTo([${loc.lat}, ${loc.lng}], 17)">
                <i class="fa-solid fa-search-plus"></i> Zoom in
            </button>
        </div>
      `);

      riskLayer.addLayer(marker);
    }
  });
}
        // --- 3. CÁC HÀM XỬ LÝ DỮ LIỆU ---
        let initPromise = null;
        function init() {
          // Gộp các lần gọi trùng (onload + đăng nhập + nạp Excel) vào một lượt tải duy nhất
          if (initPromise) return initPromise;
          initPromise = initInternal().finally(() => {
            initPromise = null;
          });
          return initPromise;
        }
        // SPEC-010: tải view_report_results song song. Trang 0 trả về tổng số dòng (count exact), các trang còn lại chạy đồng thời
        // (tối đa MAX_CONCURRENT_PAGES). Thứ tự toàn cục xác định nhờ khóa id; ghép theo chỉ số trang; lệch tổng thì thử lại 1 lần.
        async function fetchReportRows() {
          const { select, skipped } = InitCore.buildReportSelect(WATER_PARAMS.map((p) => p.key));
          if (skipped.length) console.warn('Khóa chỉ tiêu không phải cột của view (bỏ qua):', skipped.join(', '));
          const page = (from, to, withCount) => {
            let q = supabaseClient
              .from('view_report_results')
              .select(select, withCount ? { count: 'exact' } : undefined);
            if (window.userRole !== 'admin') q = q.eq('status', 'approved'); // SPEC-032: chỉ admin tải mẫu chờ duyệt
            return q
              .order('sampling_date', { ascending: false })
              .order('sample_code', { ascending: true })
              .order('id', { ascending: true }) // khóa phân xử duy nhất khi trùng ngày và mã mẫu
              .range(from, to);
          };
          return InitCore.loadAllReportRows(page);
        }
        async function initInternal() {
          try {
            console.log('🚀 Đang khởi tạo hệ thống Sentinel-AI...');
            const thresholdsReady = loadThresholdConfigs();
            loadLib('chartjs').catch(() => {}); // tải sẵn Chart.js song song với dữ liệu; lỗi thì các hàm vẽ biểu đồ tự báo
            // SPEC-010: bắt đầu NGAY và song song: units, ranh giới HCM, nguồn nguy cơ (bản đồ phụ tự nuốt lỗi như trước)
            // Truy vấn Supabase chỉ chạy khi được await/then: Promise.resolve(...) gọi then ngay nên yêu cầu được gửi tức thì
            const unitsPromise = Promise.resolve(supabaseClient.from('units').select('*'));
            const mapExtrasReady = Promise.all([loadHCMBoundary(), loadRiskLocations()]);
            mapExtrasReady.catch(() => {}); // tránh cảnh báo promise bị bỏ rơi nếu bước tải mẫu lỗi trước; lỗi thật vẫn nổi lên ở bước await bên dưới

            // 1. Tải toàn bộ mẫu: trang 0 kèm tổng số dòng, các trang còn lại song song (giới hạn đồng thời), chỉ gán khi ĐỦ
            const allFetchedData = await fetchReportRows();
            const { data: unitData, error: unitError } = await unitsPromise;
            if (unitError) throw unitError;

            // Tiền xử lý dữ liệu: Ép kiểu Date ngay từ đầu để tránh lỗi "Invalid Date"
            allData = allFetchedData
              .map((d) => ({
                ...d,
                sampling_date: d.sampling_date
                  ? new Date(d.sampling_date)
                  : null,
              }))
              .filter(
                (d) => d.sampling_date && !isNaN(d.sampling_date.getTime())
              )
              .sort((a, b) => a.sampling_date - b.sampling_date || (a.id > b.id ? 1 : a.id < b.id ? -1 : 0));

            console.log(`📊 Tổng kho: ${allData.length} mẫu. Năm tìm thấy:`, [
              ...new Set(allData.map((d) => d.sampling_date.getFullYear())),
            ]);
            // ✅ QUAN TRỌNG: Gán vào biến toàn cục đã khai báo ở đầu file
            allUnits = unitData;

            console.log(`📡 Đã tải ${allUnits.length} đơn vị vào bộ nhớ.`);

            // Gắn chế độ nội kiểm/ngoại kiểm cho từng mẫu (view không có cột mode:
            // suy ra từ đơn vị lấy mẫu maphuong_temp tra units.mode) để phục vụ bộ lọc.
            const normMode = (s) => (s ? s.toString().trim().toLowerCase() : '');
            const unitByCode = new Map(
              allUnits.map((u) => [normMode(u.maphuong), u])
            );
            // View join phân biệt hoa/thường nên mẫu ngoại kiểm hiển thị mã (vd. XABINHM) thay vì tên.
            // Alias cho mã nhập sai trong dữ liệu gốc (khuyến nghị sửa tại water_reports).
            const CODE_ALIAS = { xabinhmy: 'xabinhm' };
            allData.forEach((d) => {
              const code = normMode(d.maphuong_temp);
              const u = unitByCode.get(code) || unitByCode.get(CODE_ALIAS[code]);
              d._mode = normMode(d.mode) || (u ? normMode(u.mode) : '');
              // SPEC-013: mẫu của cơ sở không còn hoạt động vẫn tra được, chỉ gắn nhãn trạng thái
              d._trang_thai = CsccnCore.statusLabel(u);
              d._trang_thai_ghi_chu = CsccnCore.statusNote(u);
              // Chưa có tên đơn vị (đang hiển thị lại mã) -> lấy csccn_name từ bảng units
              if (u && u.csccn_name && (!d.csccn_name || normMode(d.csccn_name) === code)) {
                d.csccn_name = u.csccn_name;
              }
            });
            // SPEC-032: từ đây allData chỉ còn mẫu đã duyệt, mọi bản đồ/thống kê đọc allData đều không tính mẫu chờ duyệt
            ({ daDuyet: allData, choDuyet: pendingData } = InitCore.tachTheoDuyet(allData));
            capNhatOChoDuyet();
            // 2. Khởi tạo danh sách Đơn vị (CSCCN)
            const wards = [...new Set(allData.map((d) => d.csccn_name))]
              .filter((w) => w)
              .sort();
            const wSelect = document.getElementById('f-ward');
            wSelect.innerHTML = '<option value="all">-- Tất cả --</option>';
            const wardBadge = new Map();
            allData.forEach((d) => { if (d.csccn_name && d._trang_thai && !wardBadge.has(d.csccn_name)) wardBadge.set(d.csccn_name, d); });
            wards.forEach((w) => {
              const option = document.createElement('option');
              option.value = w; // giá trị lọc giữ nguyên; chỉ nhãn hiển thị có hậu tố trạng thái (SPEC-013)
              const wb = wardBadge.get(w);
              option.textContent = wb ? w + ' (' + wb._trang_thai + ')' : w;
              if (wb && wb._trang_thai_ghi_chu) option.title = wb._trang_thai_ghi_chu;
              wSelect.appendChild(option);
            });

            // 3. Tải ranh giới & bản đồ phụ
            await mapExtrasReady;

            await thresholdsReady;
            // 4. Cấu hình Slider (Tầm nhìn từ 2024, Tiêu điểm 2026)
            setupSlider();

            // 5. Lọc và vẽ lần đầu
            applyFilters();

            // 6. Realtime Listener
            setupRealtime();

            // Resize logic
            window.addEventListener('resize', handleResize);
            console.log('✅ Hệ thống WebGIS HCDC đã sẵn sàng.');
          } catch (err) {
            console.error('❌ Lỗi khởi tạo:', err.message);
            showToast('error', 'Không thể kết nối cơ sở dữ liệu.');
          }
        }
        async function setupRealtime() {
          try {
            console.log('📡 Đang thiết lập kênh Realtime cho Sentinel-AI...');

            // 1. Dọn dẹp kênh cũ để tránh bị trùng lặp listener khi refresh
            await supabaseClient.removeChannel(
              supabaseClient.channel('hcdc-realtime')
            );

            // 2. Khởi tạo kênh mới lắng nghe bảng water_reports
            const channel = supabaseClient
              .channel('hcdc-realtime')
              .on(
                'postgres_changes',
                {
                  event: '*', // Lắng nghe mọi sự kiện: INSERT, UPDATE, DELETE
                  schema: 'public',
                  table: 'water_reports',
                },
                async (payload) => {
                  console.log('🔔 Có cập nhật mới từ hiện trường:', payload);

                  // Khi có dữ liệu mới, mình cần làm 2 việc:
                  // A. Thông báo cho người dùng
                  showToast(
                    'info',
                    'Hệ thống vừa nhận được dữ liệu lấy mẫu mới.'
                  );

                  // B. Tải lại dữ liệu hoặc cập nhật UI (tùy sếp muốn reload nhẹ hay nặng)
                  // Cách nhẹ nhất: Gọi lại hàm init để đồng bộ lại toàn bộ kho dữ liệu
                  // Hoặc đơn giản là thông báo sếp nhấn F5 để làm mới hoàn toàn.
                  if (typeof updateUI === 'function') {
                    updateUI();
                    // Nếu sếp đã có hàm updateUI riêng để xử lý payload thì gọi ở đây
                    // Nếu không, sếp có thể dùng: location.reload(); để "chắc cú"
                  }
                }
              )
              .subscribe((status) => {
                if (status === 'SUBSCRIBED') {
                  console.log(
                    '✅ Kênh Realtime đã thông suốt. Đang canh gác dữ liệu!'
                  );
                }
              });
          } catch (err) {
            console.error('❌ Lỗi thiết lập Realtime:', err);
          }
        }

        // SPEC-032: ô "Chỉ xem mẫu chờ duyệt" (ô nằm trong khối admin-only nên tài khoản thường không có)
        const dangXemChoDuyet = () => !!document.getElementById('f-cho-duyet')?.checked;
        function capNhatOChoDuyet() {
          const box = document.getElementById('f-cho-duyet');
          if (!box) return;
          if (!pendingData.length) box.checked = false;
          document.getElementById('f-cho-duyet-n').textContent = pendingData.length.toLocaleString('vi-VN');
          document.getElementById('f-cho-duyet-group').style.display = pendingData.length ? '' : 'none';
        }
        // Thống kê và xuất bảng chỉ dùng mẫu đã duyệt: chặn khi màn hình đang hiện mẫu chờ duyệt để số liệu không lệch với bảng
        function chanKhiXemChoDuyet() {
          if (!dangXemChoDuyet()) return false;
          showToast('warning', 'Đang xem mẫu chờ duyệt. Bỏ chọn "Chỉ xem mẫu chờ duyệt" trước khi thống kê hoặc xuất dữ liệu.');
          return true;
        }

        let applyFiltersTimer = null;
        function scheduleApplyFilters() {
          clearTimeout(applyFiltersTimer);
          applyFiltersTimer = setTimeout(applyFilters, 150);
        }

        function applyFilters() {
          clearTimeout(applyFiltersTimer);
          const slider = document.getElementById('time-slider');
          if (!slider || !slider.noUiSlider) return;

          const [start, end] = slider.noUiSlider.get().map((v) => parseInt(v));
          const general = document.getElementById('f-general').value;
          const ward = document.getElementById('f-ward').value;
          const modeSel = document.getElementById('f-mode')?.value || 'all';
          const checkedParams = Array.from(
            document.querySelectorAll('.f-param:checked')
          ).map((c) => c.value);

          // 1. Lọc dữ liệu theo thời gian và địa bàn
          statsData = allData.filter((d) => {
            const time = d.sampling_date.getTime();
            return (
              time >= start &&
              time <= end &&
              (ward === 'all' || d.csccn_name === ward) &&
              (modeSel === 'all' || d._mode === modeSel)
            );
          });

          // 2. Lọc sâu cho Bản đồ và Bảng (Dữ liệu này sẽ đẩy vào Analytics)
          filteredData = statsData.filter((d) => {
            const mGen =
              general === 'all' ||
              (general === 'fail'
                ? isDanhGiaFail(d.danh_gia_tu_dong)
                : d.danh_gia_tu_dong === general);
            const mParam =
              checkedParams.length === 0 ||
              checkedParams.some((p) => d[p] === 'K');
            return mGen && mParam;
          });

          updateUI(); // Cập nhật Map, Table chính

          // 3. Cập nhật các lớp phân tích (Debounce để mượt mà)
          clearTimeout(idwDebounceTimer);
          idwDebounceTimer = setTimeout(() => {
            const param = document.getElementById('idw-selector').value;
            updateIDW(param);

            // CHỖ NÀY QUAN TRỌNG: Nếu sếp đang mở bảng phân tích, cập nhật nó luôn bằng dữ liệu vừa lọc
            if (
              document.getElementById('tables-overlay').style.display === 'flex'
            ) {
              loadAnalyticsData();
            }

            if (
              document.getElementById('analytics-overlay').style.display ===
              'flex'
            ) {
              renderCharts();
            }
          }, 300);
        }

        function updateUI() {
          // 1. Dọn dẹp các lớp dữ liệu cũ
          if (markers) markers.clearLayers(); // Lớp Cluster
          if (monitoringPointsLayer) monitoringPointsLayer.clearLayers(); // Lớp điểm đơn lẻ

          const choDuyet = dangXemChoDuyet();
          const rows = choDuyet ? pendingData : filteredData;
          const nhanChoDuyet = choDuyet ? ' <span class="badge" style="background:#fff3cd;color:#7a5b00;border-radius:8px;padding:0 6px">Chờ duyệt</span>' : '';
          const heatPoints = [];
          const tbody = document.getElementById('table-body');
          if (tbody) tbody.innerHTML = '';

          // Cập nhật số lượng tìm thấy
          const statCountEl = document.getElementById('stat-count');
          if (statCountEl) {
            statCountEl.innerHTML = `Tìm thấy: <span class="highlight">${rows.length}</span> mẫu${choDuyet ? ' chờ duyệt' : ''}`;
          }

          const newMarkers = [];
          const rowsFrag = document.createDocumentFragment();
          rows.forEach((p) => {
            const isFail = isDanhGiaFail(p.danh_gia_tu_dong);
            const errs = geterrs(p);

            // --- BƯỚC 1: XỬ LÝ VẼ LÊN BẢN ĐỒ (CHỐNG LỖI LAT/LNG NULL) ---
            let marker = null;
            if (p.lat && p.lng && !isNaN(p.lat) && !isNaN(p.lng)) {
              marker = L.circleMarker([p.lat, p.lng], {
                radius: 8,
                id: p.id,
                fillColor: isFail ? '#f26522' : '#008b99',
                color: '#fff',
                weight: 1,
                fillOpacity: 0.8,
              });

              // Gán Popup (Đã dùng formatDateDisplay chuẩn)
              marker.bindPopup(`
        <div style="min-width: 200px">
            <strong style="font-size:1.1rem">${escapeHtml(p.csccn_name)}</strong>${p._trang_thai ? ` <span class="badge bg-secondary" title="${escapeHtml(p._trang_thai_ghi_chu || '')}">${escapeHtml(p._trang_thai)}</span>` : ''}${nhanChoDuyet}<br>
            <hr style="margin: 5px 0">
            <b>Ngày lấy mẫu:</b> ${formatDateDisplay(p.sampling_date)}<br>
            <b>Kết quả:</b> <span style="color:${
              isFail ? 'red' : 'green'
            }"><b>${p.danh_gia_tu_dong}</b></span><br>
            <b style="color:#f26522">Thông số không đạt:</b> ${
              errs.join(', ') || 'Không có'
            }
        </div>
      `);

              // Sự kiện Click trên bản đồ
              marker.on('click', (e) => {
                if (isFail) {
                  createBufferZone(
                    e.latlng.lat,
                    e.latlng.lng,
                    1.0,
                    p.csccn_name
                  );
                  updateRiskPanel(e.latlng.lat, e.latlng.lng, 1.0);
                  if (!map.hasLayer(riskLayer)) map.addLayer(riskLayer);
                } else {
                  clearRiskBuffer();
                }
                marker.openPopup();
              });

              // Thêm vào các lớp hiển thị (gom lại, thêm một lượt sau vòng lặp)
              newMarkers.push(marker);
              if (isFail) heatPoints.push([p.lat, p.lng, 0.8]);
            }

            // --- BƯỚC 2: ĐỔ DỮ LIỆU VÀO BẢNG (ĐỊNH DẠNG LẠI NGÀY) ---
            if (tbody) {
              const row = document.createElement('tr');
              row.innerHTML = `
        <td style="white-space:nowrap">${formatDateDisplay(
          p.sampling_date
        )}</td>
        <td>${escapeHtml(p.csccn_name || 'N/A')}${p._trang_thai ? ` <span class="badge bg-secondary" title="${escapeHtml(p._trang_thai_ghi_chu || '')}">${escapeHtml(p._trang_thai)}</span>` : ''}${nhanChoDuyet}</td>
        <td style="color:${isFail ? 'red' : 'green'}"><b>${
                p.danh_gia_tu_dong
              }</b></td>
        <td style="color:red; font-size:0.9em">${errs.join(', ')}</td>
      `;

              // Sự kiện click dòng trong bảng để bay tới điểm đó
              row.onclick = () => {
                if (p.lat && p.lng) {
                  map.flyTo([p.lat, p.lng], 15);
                  if (marker) marker.openPopup();

                  if (isFail) {
                    createBufferZone(p.lat, p.lng, 1.0, p.csccn_name);
                    updateRiskPanel(p.lat, p.lng, 1.0);
                  }
                } else {
                  showToast(
                    'warning',
                    'Mẫu này không có tọa độ để hiển thị trên bản đồ.'
                  );
                }
              };
              rowsFrag.appendChild(row);
            }
          });

          // Thêm hàng loạt: nhanh hơn nhiều so với addLayer/appendChild từng phần tử
          if (newMarkers.length) {
            markers.addLayers(newMarkers);
            newMarkers.forEach((m) => monitoringPointsLayer.addLayer(m));
          }
          if (tbody) tbody.appendChild(rowsFrag);

          // Cập nhật lớp nhiệt
          if (heatmapLayer) heatmapLayer.setLatLngs(heatPoints);
        }
        // FIX LỖI SAI BIẾN Ở ĐÂY
        function geterrs(p) {
          const errs = [];
          if (p.ph < 6.0 || p.ph > 8.5) errs.push(`pH:${p.ph}`);
          if (p.clo_du < 0.2 || p.clo_du > 1) errs.push(`Clo dư:${p.clo_du}`);
          if (
            p.muivi !== null &&
            p.muivi !== undefined &&
            String(p.muivi) !== '0' &&
            !WaterValueCore.khongMui(p.muivi)
          ) {
            errs.push(`Mùi vị: ${escapeHtml(p.muivi)}`); // cột chữ tự do, đi thẳng vào HTML
          }
          if (p.mau > 15) errs.push(`Màu:${p.mau}`);
          if (p.do_duc > 2) errs.push(`Độ đục:${p.do_duc}`);
          if (p.fe > 0.3) errs.push(`Sắt:${p.fe}`);
          if (p.mangan > 0.1) errs.push(`Mangan:${p.mangan}`);
          if (p.pec > 2) errs.push(`Chỉ số pecmanganat:${p.pec}`);
          if (p.asen > 0.01) errs.push(`Asen:${p.asen}`);
          if (p.coli_tong > 0) errs.push(`Coli:${p.coli_tong}`);
          if (p.ecoli > 0) errs.push(`E.Coli:${p.ecoli}`);
          if (p.ps_aeruginosa > 0)
            errs.push(`Trực khuẩn mủ xanh:${p.ps_aeruginosa}`);
          if (p.staphylococcus_aureus > 0)
            errs.push(`Tụ cầu vàng:${p.staphylococcus_aureus}`);
          // vs / hl_xn / hl_mt / hl_vs là cờ TỔNG HỢP suy ra từ các thông số chi tiết ở trên
          // (vd. Mangan -> hl_xn -> hl_vs) nên KHÔNG liệt kê như thông số không đạt riêng.
          return errs;
        }

        function renderCharts() {
          // Chart.js nạp lười: chưa có thì đợi tải xong rồi gọi lại đúng hàm này
          if (typeof Chart === 'undefined') {
            loadLib('chartjs').then(() => renderCharts()).catch((e) => showToast('error', e.message));
            return;
          }
          // SPEC-016: mẫu "Chưa đánh giá" (hl_vs trống) không vào tử số lẫn mẫu số
          const total = statsData.filter((d) => d.danh_gia_tu_dong === 'Đạt' || isDanhGiaFail(d.danh_gia_tu_dong)).length;
          // Tìm phần tử hiển thị thời gian trên Dashboard
          const displayElement = document.getElementById('dashboard-period');
          // Tìm phần tử chứa ngày ở Sidebar
          const sourceElement = document.getElementById('date-label');
          if (displayElement && sourceElement) {
            const currentPeriod = sourceElement.innerText;
            // Nếu source có dữ liệu thì mới hiển thị, nếu không thì báo "Toàn thời gian"
            displayElement.innerHTML = `<i class="far fa-calendar-alt"></i> Giai đoạn báo cáo: ${
              currentPeriod || 'Tất cả'
            }`;
          }
          if (total === 0) return;
          const pass = statsData.filter(
            (d) => d.danh_gia_tu_dong === 'Đạt'
          ).length;
          const fail = statsData.filter((d) => isDanhGiaFail(d.danh_gia_tu_dong)).length;
          const passRate = ((pass / total) * 100).toFixed(1);
          const failRate = ((fail / total) * 100).toFixed(1);
          const unitCount = [...new Set(statsData.map((d) => d.csccn_name))]
            .length;
          // 1. Cập nhật 4 KPI
          document.getElementById('kpi-total').innerText = total;
          document.getElementById('kpi-pass-rate').innerText = passRate + '%';
          document.getElementById('kpi-fail').innerText = fail;
          document.getElementById('kpi-units').innerText = unitCount;
          const clean = (id) => {
            if (analyticsCharts[id]) analyticsCharts[id].destroy();
          };
          // --- BIỂU ĐỒ 1: TỔNG QUAN (CÓ % TRÊN LABEL) ---
          clean('gen');
          analyticsCharts.gen = new Chart(
            document.getElementById('chartGeneral'),
            {
              type: 'doughnut',
              data: {
                labels: [`Đạt chuẩn (${passRate}%)`, `Vi phạm (${failRate}%)`],
                datasets: [
                  {
                    data: [pass, fail],
                    backgroundColor: ['#008b99', '#f26522'],
                    borderWidth: 0,
                  },
                ],
              },
              options: {
                plugins: {
                  title: {
                    display: true,
                    text: 'PHÂN TÍCH CHẤT LƯỢNG TỔNG THỂ',
                    font: {
                      size: 14,
                    },
                  },
                  legend: {
                    position: 'bottom',
                  },
                },
                cutout: '65%',
              },
            }
          );
          // --- BIỂU ĐỒ 2: THÔNG SỐ LỖI NHIỀU NHẤT (BAR NGANG) ---
          const paramCounts = {};
          statsData
            .filter((d) => isDanhGiaFail(d.danh_gia_tu_dong))
            .forEach((p) => {
              geterrs(p).forEach((err) => {
                const name = err.split(':')[0];
                paramCounts[name] = (paramCounts[name] || 0) + 1;
              });
            });
          const sortedParams = Object.entries(paramCounts)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 7);
          clean('params');
          analyticsCharts.params = new Chart(
            document.getElementById('chartParamViolations'),
            {
              type: 'bar',
              data: {
                labels: sortedParams.map((i) => i[0]),
                datasets: [
                  {
                    label: 'Số lần vi phạm',
                    data: sortedParams.map((i) => i[1]),
                    backgroundColor: '#f26522',
                    borderRadius: 4,
                  },
                ],
              },
              options: {
                indexAxis: 'y',
                plugins: {
                  title: {
                    display: true,
                    text: 'TOP THÔNG SỐ KHÔNG ĐẠT',
                    font: {
                      size: 14,
                    },
                  },
                  legend: {
                    display: false,
                  },
                },
              },
            }
          );
          // --- BIỂU ĐỒ 3: NHÓM CHỈ TIÊU (POLAR AREA) ---
          const groups = {
            'Vi sinh': 'vs',
            'Hóa lý': 'hl_xn',
            'Hiện trường': 'hl_mt',
            'Đánh giá chung': 'hl_vs',
          };
          const groupValues = Object.keys(groups).map((key) => {
            const count = statsData.filter(
              (d) => (d.danh_gia_tu_dong === 'Đạt' || isDanhGiaFail(d.danh_gia_tu_dong)) && d[groups[key]] === 'K'
            ).length; // SPEC-016: cùng tập đã đánh giá với mẫu số `total`
            const percent = ((count / total) * 100).toFixed(1);
            return {
              label: `${key} (${percent}%)`,
              value: count,
            };
          });
          clean('group');
          analyticsCharts.group = new Chart(
            document.getElementById('chartByGroup'),
            {
              type: 'polarArea',
              data: {
                labels: groupValues.map((i) => i.label),
                datasets: [
                  {
                    data: groupValues.map((i) => i.value),
                    backgroundColor: [
                      'rgba(155, 89, 182, 0.7)',
                      'rgba(52, 152, 219, 0.7)',
                      '#f26522',
                      '#008b99',
                    ],
                  },
                ],
              },
              options: {
                plugins: {
                  title: {
                    display: true,
                    text: 'TỶ LỆ KHÔNG ĐẠT THEO NHÓM THÔNG SỐ',
                    font: {
                      size: 14,
                    },
                  },
                  legend: {
                    position: 'bottom',
                    labels: {
                      boxWidth: 12,
                      font: {
                        size: 11,
                      },
                    },
                  },
                },
              },
            }
          );
        }
        async function loadHCMBoundary() {
          console.group('🔍 Chẩn đoán tải bản đồ TPHCM');
          try {
            const { data, error } = await supabaseClient
              .from('settings')
              .select('geojson, name')
              .eq('name', 'HCM_Boundaries');
            if (error || !data || data.length === 0) {
              console.error('❌ Không lấy được dữ liệu HCM_Boundaries', error);
              return;
            }
            const geoData = data[0].geojson;
            if (!geoData) {
              console.error('❌ Cột geojson trống!');
              return;
            }
            // === QUAN TRỌNG: LƯU RA GLOBAL ===
            window.hcmGeoJSON = geoData; // ← Dòng này là then chốt
            console.log(
              `✅ Đã load HCM GeoJSON thành công: ${
                geoData.features?.length || 'N/A'
              } features`
            );
            // Vẽ boundary (giữ nguyên)
            boundaryLayer.clearLayers();
            const hcmGeoJson = L.geoJSON(geoData, {
              style: {
                color: '#34495e',
                weight: 1,
                opacity: 1,
                fillColor: '#f39c12',
                fillOpacity: 0.05,
              },
              onEachFeature: (feature, layer) => {
                if (feature.properties?.tenXa) {
                  layer.bindTooltip(feature.properties.tenXa, {
                    sticky: true,
                  });
                }
              },
            }).addTo(boundaryLayer);
            const bounds = hcmGeoJson.getBounds();
            if (bounds.isValid()) map.fitBounds(bounds);
          } catch (err) {
            console.error('❌ Lỗi load boundary:', err);
          } finally {
            console.groupEnd();
          }
        }

        function setupSlider() {
          const slider = document.getElementById('time-slider');
          const startInput = document.getElementById('input-start');
          const endInput = document.getElementById('input-end');
          const label = document.getElementById('date-label');

          if (!allData.length || !slider) return;

          // 1. Tính toán dải dữ liệu
          const dates = allData.map((d) => d.sampling_date.getTime());
          const minDate = Math.min(...dates);
          const now = new Date().getTime();
          const maxDateInData = Math.max(...dates);
          const finalMax = maxDateInData > now ? maxDateInData : now;

          // Mốc mặc định: 30 ngày gần nhất
          const oneMonthInMs = 30 * 24 * 60 * 60 * 1000;
          let defaultStart = now - oneMonthInMs;
          if (defaultStart < minDate) defaultStart = minDate;

          // 2. Khởi tạo Slider
          if (slider.noUiSlider) slider.noUiSlider.destroy();

          noUiSlider.create(slider, {
            start: [defaultStart, finalMax],
            connect: true,
            range: {
              min: minDate,
              max: finalMax,
            },
            step: 24 * 60 * 60 * 1000, // Bước nhảy 1 ngày
            handleAttributes: [
              { 'aria-label': 'Ngày bắt đầu' },
              { 'aria-label': 'Ngày kết thúc' },
            ],
          });

          // Hàm phụ: Convert Timestamp sang YYYY-MM-DD cho ô Input
          const toISO = (ts) => new Date(ts).toISOString().split('T')[0];

          // --- A. ĐỒNG BỘ: SLIDER -> INPUT ---
          slider.noUiSlider.on('update', function (values, handle) {
            const s = parseInt(values[0]);
            const e = parseInt(values[1]);

            // Cập nhật nhãn Text (dd/mm/yyyy)
            label.innerText = `${new Date(s).toLocaleDateString(
              'vi-VN'
            )} - ${new Date(e).toLocaleDateString('vi-VN')}`;

            // Cập nhật giá trị ô Input (yyyy-mm-dd)
            if (handle === 0) startInput.value = toISO(s);
            if (handle === 1) endInput.value = toISO(e);

            // Gộp các sự kiện update liên tiếp (lúc tạo slider, lúc kéo) thành một lần lọc
            scheduleApplyFilters();
          });

          // --- B. ĐỒNG BỘ: INPUT -> SLIDER ---
          const handleInputChange = () => {
            const valStart = new Date(startInput.value).getTime();
            const valEnd = new Date(endInput.value).getTime();

            // Kiểm tra tính hợp lệ trước khi set lại Slider
            if (valStart && valEnd && valStart <= valEnd) {
              // Chặn việc set vượt quá giới hạn của Slider
              const s = Math.max(minDate, Math.min(valStart, finalMax));
              const e = Math.max(minDate, Math.min(valEnd, finalMax));

              slider.noUiSlider.set([s, e]);
            }
          };

          startInput.addEventListener('change', handleInputChange);
          endInput.addEventListener('change', handleInputChange);
        }

        function toggleTable() {
          const tableArea = document.getElementById('table-area'); // Tác động vào khung tổng
          const icon = document.getElementById('table-toggle-icon');
          // Kiểm tra xem nó đang đóng hay mở
          if (tableArea.classList.contains('table-collapsed')) {
            // ĐANG ĐÓNG -> MỞ RA
            tableArea.classList.remove('table-collapsed');
            icon.classList.replace('fa-chevron-up', 'fa-chevron-down');
            // Nếu map của bạn bị đen khi mở bảng, hãy gọi dòng này:
            // setTimeout(() => { map.invalidateSize(); }, 300);
          } else {
            // ĐANG MỞ -> ĐÓNG LẠI
            tableArea.classList.add('table-collapsed');
            icon.classList.replace('fa-chevron-down', 'fa-chevron-up');
          }
        }

        function exportExcel() {
          if (chanKhiXemChoDuyet()) return;
          if (filteredData.length === 0)
            return showToast('warning', 'Không có dữ liệu để xuất.');
          if (event) event.stopPropagation();
          let csv =
            '\uFEFFNgày lấy mẫu,Đơn vị/ CSCCN,Kết luận,Thông số không đạt\n';
          filteredData.forEach((p) => {
            const errs = []; // Thống nhất dùng tên này
            // Kiểm tra các chỉ tiêu số
            if (p.ph < 6.0 || p.ph > 8.5) errs.push(`pH:${p.ph}`);
            if (p.clo_du < 0.2 || p.clo_du > 1) errs.push(`Clo dư:${p.clo_du}`);
            if (
              p.muivi !== null &&
              p.muivi !== undefined &&
              String(p.muivi) !== '0' &&
              !WaterValueCore.khongMui(p.muivi)
            ) {
              errs.push(`Mùi vị: ${p.muivi}`);
            }
            if (p.mau > 15) errs.push(`Màu:${p.mau}`);
            if (p.do_duc > 2) errs.push(`Độ đục:${p.do_duc}`);
            if (p.fe > 0.3) errs.push(`Sắt:${p.fe}`);
            if (p.mangan > 0.1) errs.push(`Mangan:${p.mangan}`);
            if (p.pec > 2) errs.push(`Chỉ số pecmanganat:${p.pec}`);
            if (p.asen > 0.01) errs.push(`Asen:${p.asen}`);
            if (p.coli_tong > 0) errs.push(`Coli:${p.coli_tong}`);
            if (p.ecoli > 0) errs.push(`E.Coli:${p.ecoli}`);
            if (p.ps_aeruginosa > 0)
              errs.push(`Trực khuẩn mủ xanh:${p.ps_aeruginosa}`);
            if (p.staphylococcus_aureus > 0)
              errs.push(`Tụ cầu vàng:${p.staphylococcus_aureus}`);
            // Cờ tổng hợp vs/hl_xn/hl_mt/hl_vs là hệ quả của thông số chi tiết -> không liệt kê.
            const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
            const d = p.sampling_date instanceof Date ? p.sampling_date.toISOString().slice(0, 10) : p.sampling_date;
            csv += `${d},${q(p.csccn_name)},${q(p.danh_gia_tu_dong)},${q(errs.join('|'))}\n`;
          });
          const blob = new Blob([csv], {
            type: 'text/csv;charset=utf-8;',
          });
          const link = document.createElement('a');
          link.href = URL.createObjectURL(blob);
          link.download = `webGIS_Water_HCDC_${new Date().toLocaleDateString()}.csv`;
          link.click();
        }
        // --- HÀM ĐÓNG/MỞ DASHBOARD ---
        function toggleAnalytics(show) {
          if (show && chanKhiXemChoDuyet()) return;
          const overlay = document.getElementById('analytics-overlay');
          if (!overlay) return;
          if (show) {
            overlay.style.display = 'flex';
            // Khi mở lên thì vẽ lại biểu đồ ngay để cập nhật số liệu mới nhất
            renderCharts();
          } else {
            overlay.style.display = 'none';
          }
        }

        // 1. TẠO DANH SÁCH NGÀY TỪ date-label (KHÔNG DÙNG SLIDER)
        function generateDateListFromLabel() {
          const dateLabel = document.getElementById('date-label');
          if (!dateLabel) return [];
          // Lấy text từ date-label (ví dụ: "01/03/2026 - 31/03/2026")
          const dateRange = dateLabel.textContent.trim();
          if (!dateRange.includes(' - ')) return [];
          const [startStr, endStr] = dateRange.split(' - ');
          // Parse dd/mm/yyyy → Date object
          const parseDate = (str) => {
            const [day, month, year] = str.split('/').map(Number);
            return new Date(year, month - 1, day);
          };
          try {
            const start = parseDate(startStr);
            const end = parseDate(endStr);
            // Tạo danh sách ngày
            const dates = [];
            let current = new Date(start);
            while (current <= end) {
              dates.push(new Date(current));
              current.setDate(current.getDate() + 1);
            }
            return dates;
          } catch (e) {
            console.error('❌ Lỗi parse date từ label:', e);
            return [];
          }
        }

        function toggleAnimation() {
          const btn = document.getElementById('btn-play');
          const slider = document.getElementById('time-slider');
          if (!slider || !slider.noUiSlider) return;
          // Nếu đang chạy -> Bấm để DỪNG
          if (animationTimer) {
            clearInterval(animationTimer);
            animationTimer = null;
            isAnimating = false;
            // Giữ nguyên ngày hiện tại trên nút để biết đang dừng ở đâu
            const pausedDay = new Date(dateList[currentDateIndex]);
            const dayStr = `${pausedDay
              .getDate()
              .toString()
              .padStart(2, '0')}/${(pausedDay.getMonth() + 1)
              .toString()
              .padStart(2, '0')}`;
            btn.innerHTML = `▶ Tiếp tục <span class="ml-1 date-badge">${dayStr}</span>`;
            btn.classList.remove('btn-danger', 'animate-pulse');
            btn.classList.add('btn-primary');
            return;
          }
          // Nếu đang dừng -> Bấm để CHẠY
          isAnimating = true;
          // 1. Chỉ tạo lại dateList nếu nó đang trống hoặc đã chạy hết
          if (
            dateList.length === 0 ||
            currentDateIndex >= dateList.length - 1
          ) {
            const [startRange, endRange] = slider.noUiSlider
              .get()
              .map((v) => parseInt(v));
            const oneDay = 24 * 60 * 60 * 1000;
            dateList = [];
            for (let t = startRange; t <= endRange; t += oneDay) {
              dateList.push(t);
            }
            currentDateIndex = 0; // Reset về đầu chỉ khi bắt đầu chu kỳ mới
          }
          btn.classList.remove('btn-primary');
          btn.classList.add('btn-danger', 'animate-pulse');
          animationTimer = setInterval(() => {
            if (currentDateIndex >= dateList.length) {
              clearInterval(animationTimer);
              animationTimer = null;
              isAnimating = false;
              btn.innerHTML = `▶ Play`;
              btn.classList.remove('btn-danger', 'animate-pulse');
              btn.classList.add('btn-primary');
              return;
            }
            const currentTimestamp = dateList[currentDateIndex];
            // 🚀 CHẾ ĐỘ SNAPSHOT: Hiện duy nhất ngày hiện tại 🚀
            // Hai giá trị giống nhau [tại đây, tại đây] sẽ ép slider chỉ lấy 1 ngày
            slider.noUiSlider.set([currentTimestamp, currentTimestamp]);
            const d = new Date(currentTimestamp);
            const dayStr = `${d.getDate().toString().padStart(2, '0')}/${(
              d.getMonth() + 1
            )
              .toString()
              .padStart(2, '0')}`;
            btn.innerHTML = `⏸ Tạm dừng <span class="ml-1 date-badge">${dayStr}</span>`;
            applyFilters();
            currentDateIndex++;
          }, 500); // 500ms là tốc độ vừa phải để kịp nhìn bảng thay đổi
        }
        // 3. THÊM CSS CHO HIỆU ỨNG
        const style = document.createElement('style');
        style.textContent = `
  .date-badge {
    background: rgba(0,0,0,0.1);
    padding: 2px 6px;
    border-radius: 4px;
    font-size: 0.8em;
    margin-left: 5px;
    min-width: 40px;
    text-align: center;
  }
  .animate-pulse {
    animation: pulse 1s infinite;
  }
  @keyframes pulse {
    0% { box-shadow: 0 0 0 0 rgba(220, 53, 69, 0.4); }
    70% { box-shadow: 0 0 0 10px rgba(220, 53, 69, 0); }
  }
`;
        document.head.appendChild(style);
        // 4. KHỞI TẠO
        document.addEventListener('DOMContentLoaded', () => {
          const playBtn = document.getElementById('btn-play');
          if (playBtn) {
            // CẬP NHẬT NGÀY BAN ĐẦU CHO NÚT PLAY
            dateList = generateDateListFromLabel();
            if (dateList.length > 0) {
              const firstDay = dateList[0];
              const dayStr = `${firstDay
                .getDate()
                .toString()
                .padStart(2, '0')}/${(firstDay.getMonth() + 1)
                .toString()
                .padStart(2, '0')}`;
              playBtn.innerHTML = `▶ Play <span class="ml-1 date-badge">${dayStr}</span>`;
            }
            playBtn.addEventListener('click', toggleAnimation);
          }
        });
        // NHẬP EXCEL

        function openImportModal() {
          document.getElementById('import-modal').style.display = 'flex';
        }

        function closeImportModal() {
          document.getElementById('import-modal').style.display = 'none';
          // Reset form
          document.getElementById('excel-file').value = '';
          document.getElementById('import-summary').style.display = 'none';
          document.getElementById('preview-container').style.display = 'none';
          tempValidData = [];
        }
        // Hàm tải cấu hình ngưỡng từ Supabase
        async function loadThresholdConfigs() {
          const { data, error } = await supabaseClient
            .from('threshold_configs')
            .select('*');
          if (error) {
            console.error('❌ Không thể tải ngưỡng giá trị:', error);
            return;
          }
          // Chuyển mảng dữ liệu thành đối tượng để tra cứu nhanh: { ph: { min: 6, max: 8.5 }, ... }
          data.forEach((item) => {
            THRESHOLDS[item.parameter_name] = {
              min: item.min_val,
              max: item.max_val,
            };
          });
        }
        // Được gọi trong initInternal() (sau khi đăng nhập) thay vì ngay khi tải trang
        /**
         * @param {string} icon - 'success', 'error', 'warning', 'info'
         * @param {string} title - Nội dung thông báo
         */
        function showToast(icon, title) {
          Toast.fire({
            icon: icon,
            title: title,
          });
        }
        // 1. Hàm xem trước và đối soát dữ liệu
async function previewExcel(input) {
  if (!input.files[0]) return;
  const file = input.files[0];
  const reader = new FileReader();
  
  reader.onload = async function (e) {
    try {
      await loadLib('xlsx');
      const data = new Uint8Array(e.target.result);
      // Đọc file với cellDates để xử lý ngày tháng chuẩn
      const workbook = XLSX.read(data, {
        type: 'array',
        cellDates: true,
      });
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      const jsonData = XLSX.utils.sheet_to_json(sheet, {
        range: 3,
      });
      const tbody = document.getElementById('preview-body');
      const summaryDiv = document.getElementById('import-summary');
      const containerDiv = document.getElementById('preview-container');
      
      // Reset giao diện
      tbody.innerHTML = '';
      summaryDiv.style.display = 'block'; 
      containerDiv.style.display = 'block';
      tempValidData = [];
      let validCount = 0,
        invalidCount = 0,
        duplicateCount = 0;

      // --- BƯỚC MỚI: Gom tất cả mã mẫu từ Excel để gọi DB cho nhẹ ---
      const excelSampleCodes = [
        ...new Set(
          jsonData.map((row) => row.mamau?.toString().trim()).filter(Boolean)
        ),
      ];

      // 1. TẢI DỮ LIỆU ĐỐI SOÁT (Chỉ tải những mã mẫu có trong file Excel)
      // DB có 2 ràng buộc UNIQUE: (maphuong_temp, sampling_date, sample_code) VÀ sample_code riêng lẻ.
      // => mã mẫu là khóa thật sự; đối soát theo sample_code. Chia lô để URL không quá dài với file lớn.
      const fetchExistingReports = async () => {
        let rows = [];
        for (let i = 0; i < excelSampleCodes.length; i += 150) {
          const { data, error } = await supabaseClient
            .from('water_reports')
            .select('maphuong_temp, sampling_date, sample_code')
            .in('sample_code', excelSampleCodes.slice(i, i + 150));
          if (error) throw error;
          rows = rows.concat(data || []);
        }
        return { data: rows };
      };
      const [resReports, resUnits, resThr] = await Promise.all([
        fetchExistingReports(),
        supabaseClient.from('units').select('*').range(0, 10000), // '*': chạy được cả khi DB chưa có cột SPEC-012
        supabaseClient.from('threshold_configs').select('param_code, limit_min, limit_max'), // SPEC-016: đọc ND/<x theo ngưỡng
      ]);
      const thrMap = new Map((resThr.data || []).map((t) => [t.param_code, t]));
      const loaiMauLa = new Set();

      // --- BƯỚC MỚI: Tạo bộ khóa 3 cột (Composite Key) từ DB trả về ---
      const usedSampleCodes = new Set(
        resReports.data?.map((d) => String(d.sample_code).trim()) || []
      );

      const validMaphuongSet = new Set(
        resUnits.data
          ?.map((u) => u.maphuong?.toString().trim().toLowerCase())
          .filter(Boolean) || []
      );
      const VALID_KHUVUC = ['KHUVUC1', 'KHUVUC2', 'KHUVUC3'];
      // SPEC-013: mã cơ sở không hoạt động vẫn hợp lệ (chỉ cảnh báo, không chặn nhập)
      const inactiveByCode = new Map((resUnits.data || []).filter((u) => u.maphuong && !CsccnCore.isActive(u)).map((u) => [u.maphuong.toString().trim().toLowerCase(), CsccnCore.statusLabel(u)]));
      const inactiveHits = new Map();
      
      // 2. XỬ LÝ TỪNG HÀNG TRONG EXCEL
      // Theo dõi mã mẫu đã gặp TRONG FILE: executeImport() gộp các dòng trùng mamau
      // (dòng sau thắng) nên nếu không báo ở đây, số mẫu nhập sẽ ít hơn "Tổng cộng" mà không rõ lý do.
      const seenCodeStt = new Map();
      jsonData.forEach((row, index) => {
        let rowErrors = [];
        let isDuplicate = false;
        const sttExcel = row.stt || index + 5;
        
        // --- ĐỐI SOÁT MÃ QUẬN (MAQUAN) ---
        const inputMaquan = row.maquan?.toString().trim();
        const inputMaquanLower = inputMaquan?.toLowerCase();

        if (inputMaquan) {
          const isKhuVucValid = VALID_KHUVUC.includes(inputMaquan);
          const isStationIDValid = validMaphuongSet.has(inputMaquanLower);

          if (!isKhuVucValid && !isStationIDValid) {
            rowErrors.push(
              `Mã quận '${inputMaquan}' không hợp lệ. Phải là mã khu vực (KHUVUC1/2/3) hoặc mã định danh Trạm/CSCCN.`
            );
          }
        }

        // --- ĐỐI SOÁT MÃ PHƯỜNG (MAPHUONG_TEMP) ---
        const inputMaphuong = (
          row.maphuong ||
          row['Đơn vị/CSCCN'] ||
          row.maphuong_excel ||
          row.maphuong_temp
        )?.toString().trim();

        const inputMaphuongLower = inputMaphuong?.toLowerCase();

        if (!inputMaphuong) {
          rowErrors.push('Trống mã phường (Đơn vị lấy mẫu)');
        } else if (!validMaphuongSet.has(inputMaphuongLower)) {
          rowErrors.push(
            `Mã phường '${inputMaphuong}' không tồn tại trong hệ thống`
          );
        }
        
        // --- XỬ LÝ NGÀY THÁNG ---
        let displayDate = '';
        let dbDate = '';
        if (row.ngaylaymau) {
          let d = row.ngaylaymau;
          if (d instanceof Date && !isNaN(d)) {
            // SheetJS (cellDates) trả về Date là 00:00 GIỜ ĐỊA PHƯƠNG của ngày trong ô Excel (có thể lệch vài giây).
            // Cộng thêm 12 giờ rồi đọc thành phần giờ địa phương => luôn ra đúng ngày, không bị lùi 1 ngày ở múi giờ UTC+7.
            // (Trước đây cộng getTimezoneOffset() làm lùi 7 giờ nên mọi mẫu bị lưu sớm 1 ngày.)
            const localDate = new Date(d.getTime() + 12 * 3600 * 1000);
            let day = String(localDate.getDate()).padStart(2, '0');
            let month = String(localDate.getMonth() + 1).padStart(2, '0');
            let year = localDate.getFullYear();
            displayDate = `${day}-${month}-${year}`;
            dbDate = `${year}-${month}-${day}`;
          } else if (typeof d === 'string') {
            const parts = d.trim().split(/[-/]/);
            if (parts.length === 3) {
              displayDate = `${parts[0].padStart(2, '0')}-${parts[1].padStart(2, '0')}-${parts[2]}`;
              dbDate = `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
            }
          }
        }
        if (!dbDate) rowErrors.push('Ngày sai định dạng (dd-mm-yyyy)');
        
        // --- ĐỐI SOÁT TRÙNG DB DỰA TRÊN 3 CỘT (Khớp 100% với Database) ---
        const sampleCode = row.mamau?.toString().trim();
        const rowCompositeKey = `${inputMaphuong}_${dbDate}_${sampleCode}`;

        if (!sampleCode) {
          rowErrors.push('Thiếu mã mẫu (mamau)');
        } else if (seenCodeStt.has(sampleCode)) {
          rowErrors.push(
            `Mã mẫu '${escapeHtml(sampleCode)}' trùng với dòng STT ${seenCodeStt.get(sampleCode)} trong cùng file (mỗi mã mẫu chỉ lưu 1 lần)`
          );
        } else if (usedSampleCodes.has(sampleCode)) {
          isDuplicate = true; // Mã mẫu đã có trên DB (khóa UNIQUE)
        }
        
        if (sampleCode && !seenCodeStt.has(sampleCode)) seenCodeStt.set(sampleCode, sttExcel);
        // --- SPEC-016: chuẩn hóa thông số (ND, <x, dấu phẩy) và mã loại mẫu ---
        // Cùng kết quả này dùng cho bảng xem trước VÀ payload INSERT (cleanData bên dưới).
        const norm = WaterValueCore.normalizeReportRow(row, {
          paramKeys: WATER_PARAMS.map((p) => p.key).filter((k) => k !== 'muivi'), // muivi là cột text
          numericExtra: ['lat', 'lng'], // '10,8' không được parseFloat thành 10
          thresholds: thrMap,
          validLoaiMau: VALID_LOAI_MAU,
        });
        norm.errors.forEach((e) => rowErrors.push(escapeHtml(((WATER_PARAMS.find((p) => p.key === e.key) || {}).name || e.key) + ': ' + e.note)));
        const paramVals = norm.values;
        const lm = norm.loaiMau;
        if (!lm.known) loaiMauLa.add(lm.code);
        const isValid = rowErrors.length === 0;
        if (isValid && inputMaphuongLower && inactiveByCode.has(inputMaphuongLower)) inactiveHits.set(inputMaphuong, inactiveByCode.get(inputMaphuongLower)); // chỉ dòng hợp lệ (SPEC-013)
        if (isValid) {
          validCount++;
          if (isDuplicate) duplicateCount++;
          
          let cleanData = { ...row, ...paramVals };
          cleanData.sample_code = sampleCode;
          cleanData.maphuong_temp = inputMaphuong;
          cleanData.sampling_date = dbDate;
          cleanData.lat = paramVals.lat === undefined ? parseFloat(row.lat) : paramVals.lat;
          cleanData.lng = paramVals.lng === undefined ? parseFloat(row.lng) : paramVals.lng;
          delete cleanData.mamau; 
          delete cleanData.maphuong;
          delete cleanData.ngaylaymau;
          delete cleanData.maquan; 
          
          if (window.userRole === 'admin') cleanData.status = 'approved'; // SPEC-032: mẫu admin nhập là mẫu đã duyệt

          tempValidData.push(cleanData);
        } else {
          invalidCount++;
        }
        
        // --- HIỂN THỊ DỮ LIỆU LÊN BẢNG ---
        const tr = document.createElement('tr');
        if (!isValid) tr.className = 'table-danger';
        else if (isDuplicate) tr.className = 'table-warning';
        
        tr.innerHTML = `
          <td class="text-center"><strong>${sttExcel}</strong></td>
          <td>${inputMaphuong || '---'}</td>
          <td>${escapeHtml(row.diachi || '---')}</td>
          <td>${escapeHtml(String(row.loaimau_id || '---'))}</td>
          <td>${displayDate || row.ngaylaymau || '---'}</td>
          <td>${sampleCode || '---'}</td>
          <td class="text-center"><strong>${
            row.vs || row.danh_gia_tu_dong || '---'
          }</strong></td>
          <td>${row.lat || '---'}</td>
          <td>${row.lng || '---'}</td>
          <td class="small">
            ${
              isValid
                ? isDuplicate
                  ? '<span class="badge badge-warning"><i class="fa-solid fa-triangle-exclamation ic-warn"></i> Đã có trên DB</span>'
                  : '<span class="badge badge-success"><i class="fa-solid fa-check-circle ic-ok"></i> OK</span>'
                : `<div class="text-danger"><strong><i class="fa-solid fa-xmark ic-no"></i> Lỗi:</strong><br>${rowErrors.join(
                    '<br>'
                  )}</div>`
            }
          </td>
        `;
        tbody.appendChild(tr);
      });
      
      // 3. HIỂN THỊ TỔNG KẾT
      summaryDiv.innerHTML = `
        <div class="import-dashboard shadow-sm">
            <div class="dashboard-item">
                <div class="dashboard-value text-dark">${jsonData.length}</div>
                <div class="dashboard-label">Tổng cộng</div>
            </div>
            <div class="dashboard-item">
                <div class="dashboard-value text-success">${
                  validCount - duplicateCount
                }</div>
                <div class="dashboard-label">Mới</div>
            </div>
            <div class="dashboard-item">
                <div class="dashboard-value text-warning">${duplicateCount}</div>
                <div class="dashboard-label">Trùng (Cần ghi đè)</div>
            </div>
            <div class="dashboard-item">
                <div class="dashboard-value text-danger">${invalidCount}</div>
                <div class="dashboard-label">Lỗi</div>
            </div>
        </div>
      `;
      
      document.getElementById('btn-final-import').disabled = validCount === 0;
      if (loaiMauLa.size) showToast('warning', 'Mã loại mẫu không thuộc 12 mã chuẩn (vẫn nhập, hãy kiểm tra): ' + [...loaiMauLa].map(escapeHtml).join(', '));
      if (inactiveHits.size) showToast('warning', 'Lưu ý: ' + [...inactiveHits].map(([c, l]) => c + ' (' + l + ')').join(', ') + ' không còn hoạt động; các dòng này vẫn được nhập bình thường.');
      input.value = ''; 
    } catch (err) {
      console.error('Lỗi previewExcel:', err);
      showToast('error', 'Không thể đọc dữ liệu: ' + err.message);
    }
  };
  reader.readAsArrayBuffer(file);
}
        // EXCEUTE WRITING EXCEL TO DATABASE
async function executeImport() {
  if (tempValidData.length === 0) return;

  const btn = document.getElementById('btn-final-import');
  const isOverwrite = document.getElementById('overwrite-checkbox').checked;

  btn.disabled = true;
  btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Đang xử lý...';

  try {
    // --- BƯỚC 1: Lọc trùng nội bộ file dựa trên 3 CỘT chuẩn ---
    // Khóa gộp (Composite Key) để kiểm tra trùng: maphuong + ngay + mamau
    // Lọc trùng nội bộ file theo sample_code (khóa UNIQUE thật của DB; dòng sau thắng dòng trước)
    const uniqueData = Array.from(
      new Map(tempValidData.map((item) => [item.sample_code, item])).values()
    );

    console.log(
      `Đang nạp: ${uniqueData.length} dòng (Đã lọc bỏ trùng lặp nội bộ dựa trên 3 cột định danh)`
    );

    let result;
    if (isOverwrite) {
      // --- BƯỚC 2: Dùng upsert với onConflict khớp 100% DB ---
      result = await supabaseClient
        .from('water_reports')
        .upsert(uniqueData, {
          onConflict: 'sample_code', // sample_code là khóa UNIQUE; ghi đè cả khi đổi phường/ngày
        });
    } else {
      // Dùng insert nếu không ghi đè
      result = await supabaseClient
        .from('water_reports')
        .insert(uniqueData);
    }

    if (result.error) throw result.error;

    // Lưu ý: Thông báo này chỉ mang tính chất báo "Đã quét và xử lý thành công X dòng từ file Excel".
    // Việc ghi đè hay thêm mới đã được DB tự động làm ngầm.
    showToast(
      'success',
      `Thành công. Đã quét và xử lý ${uniqueData.length} mẫu vào hệ thống.`
    );
    
    closeImportModal();
    if (typeof init === 'function') init();
    
  } catch (err) {
    console.error('Lỗi insert/upsert:', err);
    
    let msg = err.message;
    // Bắt lỗi khi không tick "Ghi đè" nhưng dữ liệu lại bị trùng
    if (err.code === '23505') {
      msg = isOverwrite
        ? 'Vi phạm ràng buộc duy nhất dù đã chọn ghi đè: ' + (err.details || err.message)
        : "Phát hiện mã mẫu đã tồn tại trong hệ thống. Vui lòng chọn 'Đồng ý ghi đè' để cập nhật.";
    }
    if (err.code === '21000') {
      msg = 'Có lỗi cấu trúc dữ liệu, vui lòng kiểm tra lại file Excel.';
    }

    showToast('error', 'Lỗi: ' + msg);
  } finally {
    btn.disabled = false;
    btn.innerHTML = '<i class="fas fa-cloud-upload-alt"></i> Xác nhận nhập vào Database';
  }
}
        // Hàm hỗ trợ xử lý ngày tháng Excel (vẫn giữ lại từ bước trước vì rất quan trọng)
        function formatExcelDate(serial) {
          if (!serial) return null;
          if (typeof serial === 'string' && serial.includes('/')) {
            const [d, m, y] = serial.split('/');
            return `${y}-${m}-${d}`;
          }
          // Nếu Excel trả về số Serial (ví dụ 45352)
          const date = XLSX.utils.format_cell({
            t: 'd',
            v: serial,
          });
          return date; // YYYY-MM-DD
        }
        //TABLE ANALYTICS
        async function loadAnalyticsData() {
          // 1. Xác định giai đoạn để hiển thị tiêu đề (Giữ nguyên logic của sếp)
          const sourceElement = document.getElementById('date-label');
          let startDate = '',
            endDate = '';
          if (sourceElement) {
            const dates = sourceElement.innerText.split(' - ');
            if (dates.length === 2) {
              startDate = formatDateForQuery(dates[0]);
              endDate = formatDateForQuery(dates[1]);
            }
          }

          const displayElement = document.getElementById('table-period');
          if (displayElement) {
            displayElement.innerHTML = `<i class="far fa-calendar-alt me-2"></i> Giai đoạn: <b>${formatDateDisplay(
              startDate
            )}</b> đến <b>${formatDateDisplay(endDate)}</b>`;
          }

          try {
            // 2. Tải danh mục (Chỉ tải 1 lần duy nhất)
            if (!cacheUnits || !cacheThresholds) {
              const [resUnits, resThresholds] = await Promise.all([
                supabaseClient
                  .from('units')
                  .select('*') // '*': chạy được cả khi DB chưa có cột SPEC-012 (CsccnCore coi thiếu cột là hoạt động)
                  .eq('mode', 'noikiem'),
                supabaseClient
                  .from('threshold_configs')
                  .select('param_code, limit_min, limit_max'),
              ]);
              cacheUnits = resUnits.data;
              cacheThresholds = resThresholds.data;
            }

            // 3. CHIẾN THUẬT ĐỒNG BỘ:
            // Nếu filteredData đã có (do người dùng bóp filter), ta dùng nó luôn.
            // Nếu chưa có (mới load trang), ta mới đi fetch từ Supabase.
            let dataToAnalyze = [];

            if (
              typeof filteredData !== 'undefined' &&
              filteredData.length > 0
            ) {
              // Dùng ngay dữ liệu sếp vừa lọc ở ngoài Map/Table
              dataToAnalyze = filteredData;
            } else {
              // Trường hợp dự phòng nếu chưa có dữ liệu lọc
              showToast('info', 'Đang tải dữ liệu gốc...');
              let from = 0;
              let to = 999;
              let hasMore = true;
              while (hasMore) {
                const { data: batch, error } = await supabaseClient
                  .from('water_reports')
                  .select('*')
                  .eq('status', 'approved') // SPEC-032
                  .filter('sampling_date', 'gte', startDate || '2024-01-01')
                  .filter('sampling_date', 'lte', endDate || '2026-12-31')
                  .range(from, to);
                if (error) throw error;
                dataToAnalyze = dataToAnalyze.concat(batch);
                if (batch.length < 1000) hasMore = false;
                else {
                  from += 1000;
                  to += 1000;
                }
              }
            }

            // 4. CHUẨN BỊ MAP & RENDER (Đồng bộ 100% với Filter)
            const thresholdMap = new Map(
              cacheThresholds.map((t) => [t.param_code, t])
            );
            // Tên đơn vị cho MỌI chế độ (nội + ngoại kiểm), tra không phân biệt hoa/thường
            // (cacheUnits chỉ chứa nội kiểm nên trước đây ngoại kiểm hiển thị mã).
            const nameSource =
              typeof allUnits !== 'undefined' && allUnits && allUnits.length
                ? allUnits
                : cacheUnits;
            const nameByCode = new Map(
              nameSource.map((u) => [String(u.maphuong || '').trim().toLowerCase(), u.csccn_name])
            );
            const unitMap = new Proxy(
              {},
              {
                get: (_, k) =>
                  typeof k === 'string' ? nameByCode.get(k.trim().toLowerCase()) : undefined,
              }
            );

            renderComplianceTable(dataToAnalyze, cacheUnits);
            renderSummaryTable(dataToAnalyze, unitMap, thresholdMap);
            renderDetailTable(dataToAnalyze, thresholdMap);
            renderAlertTable(dataToAnalyze, unitMap, thresholdMap);

            showToast(
              'success',
              `Phân tích hoàn tất trên ${dataToAnalyze.length} mẫu đã chọn.`
            );
          } catch (err) {
            console.error('Lỗi phân tích:', err);
            showToast('error', 'Lỗi dữ liệu: ' + err.message);
          }
        }

        // Hàm hỗ trợ định dạng dd-mm-yyyy để hiển thị
        function formatDateDisplay(dateInput) {
          if (!dateInput) return '';

          // Nếu là đối tượng Date (do mình đã convert ở hàm init)
          if (dateInput instanceof Date) {
            if (isNaN(dateInput.getTime())) return '';
            const d = String(dateInput.getDate()).padStart(2, '0');
            const m = String(dateInput.getMonth() + 1).padStart(2, '0');
            const y = dateInput.getFullYear();
            return `${d}-${m}-${y}`;
          }

          // Nếu là chuỗi (String) dạng YYYY-MM-DD
          if (typeof dateInput === 'string' && dateInput.includes('-')) {
            const parts = dateInput.split('T')[0].split('-'); // Cắt bỏ phần giờ nếu có
            if (parts.length === 3)
              return `${parts[2]}-${parts[1]}-${parts[0]}`;
          }

          return dateInput;
        }
        function handleResize() {
          const mapContainer = document.getElementById('map');
          const tableContainer = document.getElementById('table-area');
          const mainContainer = document.getElementById('main');

          if (map) {
            map.invalidateSize(); // Quan trọng: Yêu cầu Leaflet tính toán lại khung nhìn
          }

          if (mainContainer && mapContainer && tableContainer) {
            const containerHeight = mainContainer.offsetHeight;
            const mapHeight = mapContainer.offsetHeight;
            // Tính toán lại chiều cao bảng để không bị tràn màn hình
            tableContainer.style.maxHeight =
              containerHeight - mapHeight - 20 + 'px';
          }
        }
        /**
         * Tìm và zoom đến điểm trên bản đồ dựa vào ID mẫu tin
         * @param {string} id - ID của record trong water_reports
         */
        function focusMap(id) {
          // 1. Tắt ngay cái bảng đang che mắt chúng ta
          toggleTables(false);

          // 2. Tìm điểm trên bản đồ (marker là circleMarker nằm trong cluster `markers`,
          //    có thể không nằm trực tiếp trên map nên tìm trong layer group).
          const sid = String(id);
          let targetMarker = null;
          if (typeof markers !== 'undefined' && markers && markers.getLayers) {
            targetMarker = markers
              .getLayers()
              .find((l) => l.options && String(l.options.id) === sid);
          }

          // Mẫu có thể đang bị bộ lọc ẩn -> lấy tọa độ từ kho dữ liệu gốc
          const rec = allData.concat(pendingData).find((d) => String(d.id) === sid);
          const lat = targetMarker ? targetMarker.getLatLng().lat : rec && Number(rec.lat);
          const lng = targetMarker ? targetMarker.getLatLng().lng : rec && Number(rec.lng);

          if (!lat || !lng || isNaN(lat) || isNaN(lng)) {
            showToast('warning', 'Mẫu này không có tọa độ để hiển thị trên bản đồ.');
            return;
          }

          // Đợi bảng đóng xong, tính lại kích thước bản đồ rồi mới bay tới
          setTimeout(() => {
            map.invalidateSize();
            map.flyTo([lat, lng], 18, { animate: true, duration: 1.5 });
            if (targetMarker) {
              setTimeout(() => {
                // Marker là circleMarker (không có icon) nên KHÔNG dùng markers.zoomToShowLayer
                // (gây lỗi '_icon' của markercluster). Bay tới rồi mở popup trực tiếp.
                targetMarker.openPopup();
              }, 1700);
            } else {
              showToast('info', 'Mẫu đang bị bộ lọc ẩn; đã chuyển đến vị trí trên bản đồ.');
            }
          }, 150);
        }
        // HÀM SỬA LỖI CHÍNH: Kiểm tra và tạo tbody nếu thiếu
        function getTableBody(tableId, headHtml) {
          const table = document.getElementById(tableId);
          if (!table) return null;

          if (table.innerHTML.trim() === '') {
            table.innerHTML = headHtml + '<tbody></tbody>';
          }
          return table.querySelector('tbody');
        }
        function formatDateForQuery(dateStr) {
          if (!dateStr) return '';
          const parts = dateStr.trim().split('/');
          if (parts.length === 3) {
            // parts[2]: YYYY, parts[1]: MM, parts[0]: DD
            return `${parts[2]}-${parts[1].padStart(
              2,
              '0'
            )}-${parts[0].padStart(2, '0')}`;
          }
          return dateStr;
        }
        /**
         * Render bảng Cảnh báo vi phạm (Tab 3)
         * Tích hợp 12 quy tắc cảnh báo từ lý hóa đến vi sinh
         */
        function renderAlertTable(reports, unitMap, thresholdMap) {
          const head = `
        <thead class="table-light sticky-top text-center">
            <tr>
                <th style="width: 20%">Đơn vị Giám sát</th>
                <th style="width: 15%" class="text-center">Mức độ</th>
                <th style="width: 50%">Nội dung cảnh báo</th>
                <th style="width: 15%" class="text-center">Hành động</th>
            </tr>
        </thead>`;

          const tbody = getTableBody('table-analytic-canhbao', head);
          if (!tbody) return;

          const alerts = [];

          reports.forEach((p) => {
            let errs = [];
            let isCritical = false;

            // --- NHÓM VI SINH & ĐỘC CHẤT (NGHIÊM TRỌNG) ---
            if (
              p.ecoli > 0 ||
              (typeof p.ecoli === 'string' && p.ecoli.includes('Dương'))
            ) {
              errs.push(
                `<span class="text-danger fw-bold">E.Coli: ${p.ecoli}</span>`
              );
              isCritical = true;
            }
            if (p.coli_tong > 0) {
              errs.push(`Coliform: ${p.coli_tong}`);
              isCritical = true;
            }
            if (p.ps_aeruginosa > 0) {
              errs.push(`Trực khuẩn mủ xanh: ${p.ps_aeruginosa}`);
              isCritical = true;
            }
            if (p.asen > 0.01) {
              errs.push(`Asen: ${p.asen}`);
              isCritical = true;
            }

            // --- NHÓM LÝ HÓA & CẢM QUAN (NHẮC NHỞ) ---
            if (p.ph < 6.0 || p.ph > 8.5) errs.push(`pH: ${p.ph}`);
            if (p.clo_du < 0.2 || p.clo_du > 1)
              errs.push(`Clo dư: ${p.clo_du}`);
            if (
              p.muivi !== null &&
              p.muivi !== undefined &&
              String(p.muivi) !== '0' &&
              !WaterValueCore.khongMui(p.muivi)
            ) {
              errs.push(`Mùi vị: ${escapeHtml(p.muivi)}`); // cột chữ tự do, đi thẳng vào HTML
            }
            if (p.mau > 15) errs.push(`Màu sắc: ${p.mau}`);
            if (p.do_duc > 2) errs.push(`Độ đục: ${p.do_duc}`);
            if (p.fe > 0.3) errs.push(`Sắt: ${p.fe}`);
            if (p.mangan > 0.1) errs.push(`Mangan: ${p.mangan}`);
            if (p.pec > 2) errs.push(`Chỉ số Pecmanganat: ${p.pec}`);

            // Nếu có lỗi thì đẩy vào danh sách hiển thị
            if (errs.length > 0) {
              const levelBadge = isCritical
                ? '<span class="badge bg-danger">NGHIÊM TRỌNG</span>'
                : '<span class="badge bg-warning text-dark">NHẮC NHỞ</span>';

              alerts.push(`
                <tr>
                    <td class="fw-bold text-dark">${
                      escapeHtml(unitMap[p.maphuong_temp] || p.maphuong_temp)
                    }</td>
                    <td class="text-center">${levelBadge}</td>
                    <td class="small">
                        <div class="d-flex flex-wrap gap-1">
                            ${errs
                              .map(
                                (e) =>
                                  `<span class="border rounded px-1 bg-light">${e}</span>`
                              )
                              .join('')}
                        </div>
                        <div class="mt-1 text-muted italic" style="font-size: 10px;">Ngày lấy mẫu: ${formatDateDisplay(
                          p.sampling_date
                        )}</div>
                    </td>
                    <td class="text-center">
                        <button class="btn btn-sm btn-outline-danger shadow-sm" title="Định vị trên bản đồ" onclick="focusMap('${
                          p.id
                        }')">
                            <i class="fas fa-map-marker-alt"></i>
                        </button>
                    </td>
                </tr>`);
            }
          });

          tbody.innerHTML = alerts.length
            ? alerts.join('')
            : '<tr><td colspan="4" class="text-center p-4 text-success"><i class="fas fa-check-circle me-2"></i>Không có vi phạm nào được ghi nhận.</td></tr>';
        }

        // Tương tự, hãy cập nhật renderDetailTable và renderSummaryTable dùng hàm getTableBody
        function checkStatus(paramCode, value, thresholdMap) {
          // SPEC-016: đọc/so ngưỡng ở WaterValueCore (ND, <x, dấu phẩy). Thiếu dữ liệu hoặc không có
          // cấu hình ngưỡng -> true (không tính là không đạt); giá trị không đọc được/bị chặn -> false.
          const config = thresholdMap.get(paramCode);
          const r = WaterValueCore.evaluateValue(value, config, paramCode); // thiếu cấu hình: số hợp lệ vẫn đạt, '<x'/chữ rác bị chặn
          return r.ok === null ? true : r.ok;
        }
        /**
         * Render bảng Tổng hợp (Tab 1) - 12 cột
         */
        function renderSummaryTable(reports, unitMap, thresholdMap) {
          const headSummary = `
        <thead class="table-light sticky-top text-center">
            <tr>
                <th rowspan="2" class="align-middle bg-light">Đơn vị Giám sát</th>
                <th rowspan="2" class="align-middle bg-light">Số Mẫu</th>
                <th colspan="3" class="bg-primary text-white">Hóa lý</th>
                <th colspan="3" class="bg-success text-white">Vi sinh</th>
                <th colspan="3" class="bg-warning text-dark">Đánh giá chung</th>
            </tr>
            <tr class="small">
                <th>Đạt</th><th>Không đạt</th><th>Tỷ lệ đạt (%)</th>
                <th>Đạt</th><th>Không đạt</th><th>Tỷ lệ đạt (%)</th>
                <th>Đạt</th><th>Không đạt</th><th>Tỷ lệ đạt (%)</th>
            </tr>
        </thead>`;

          const tbody = getTableBody('table-analytic-tonghop', headSummary);
          if (!tbody) return;

          const MICRO_KEYS = [
            'coli_tong',
            'ecoli',
            'ps_aeruginosa',
            'staphylococcus_aureus',
          ];
          const summary = {};

          // Khởi tạo biến lưu tổng cộng toàn thành phố
          const grandTotal = {
            total: 0,
            hl_ok: 0,
            hl_fail: 0,
            vs_ok: 0,
            vs_fail: 0,
            all_ok: 0,
            all_fail: 0,
          };

          reports.forEach((r) => {
            const wardId = r.maphuong_temp;
            if (!summary[wardId]) {
              summary[wardId] = {
                total: 0,
                hl_ok: 0,
                hl_fail: 0,
                vs_ok: 0,
                vs_fail: 0,
                all_ok: 0,
                all_fail: 0,
              };
            }

            const s = summary[wardId];
            s.total++;
            grandTotal.total++;

            let isHlFail = false;
            let isVsFail = false;

            Object.keys(r).forEach((key) => {
              const val = r[key];
              if (
                val !== undefined &&
                val !== null &&
                val !== '' &&
                thresholdMap.has(key)
              ) {
                if (!checkStatus(key, val, thresholdMap)) {
                  if (MICRO_KEYS.includes(key)) isVsFail = true;
                  else isHlFail = true;
                }
              }
            });

            if (!isHlFail) {
              s.hl_ok++;
              grandTotal.hl_ok++;
            } else {
              s.hl_fail++;
              grandTotal.hl_fail++;
            }
            if (!isVsFail) {
              s.vs_ok++;
              grandTotal.vs_ok++;
            } else {
              s.vs_fail++;
              grandTotal.vs_fail++;
            }
            if (!isHlFail && !isVsFail) {
              s.all_ok++;
              grandTotal.all_ok++;
            } else {
              s.all_fail++;
              grandTotal.all_fail++;
            }
          });

          const getRate = (ok, total) =>
            total > 0 ? ((ok / total) * 100).toFixed(1) : '0.0';

          // Tạo hàng cho từng đơn vị
          let rowsHtml = Object.entries(summary)
            .map(([id, data]) => {
              return `
            <tr>
                <td class="fw-bold">${escapeHtml(unitMap[id] || id)}</td>
                <td class="text-center fw-bold bg-light">${data.total}</td>
                <td class="text-center text-success">${data.hl_ok}</td>
                <td class="text-center ${
                  data.hl_fail > 0 ? 'text-danger fw-bold' : 'text-muted'
                }">${data.hl_fail}</td>
                <td class="text-center small">${getRate(
                  data.hl_ok,
                  data.total
                )}%</td>
                <td class="text-center text-success">${data.vs_ok}</td>
                <td class="text-center ${
                  data.vs_fail > 0 ? 'text-danger fw-bold' : 'text-muted'
                }">${data.vs_fail}</td>
                <td class="text-center small">${getRate(
                  data.vs_ok,
                  data.total
                )}%</td>
                <td class="text-center text-success">${data.all_ok}</td>
                <td class="text-center ${
                  data.all_fail > 0 ? 'text-danger fw-bold' : 'text-muted'
                }">${data.all_fail}</td>
                <td class="text-center fw-bold bg-light">${getRate(
                  data.all_ok,
                  data.total
                )}%</td>
            </tr>`;
            })
            .join('');

          // Thêm hàng TỔNG CỘNG vào cuối
          if (grandTotal.total > 0) {
            rowsHtml += `
            <tr class="table-secondary fw-bold border-top border-dark">
                <td class="text-center uppercase">TỔNG CỘNG</td>
                <td class="text-center bg-dark text-white">${
                  grandTotal.total
                }</td>
                <td class="text-center text-success">${grandTotal.hl_ok}</td>
                <td class="text-center text-danger">${grandTotal.hl_fail}</td>
                <td class="text-center">${getRate(
                  grandTotal.hl_ok,
                  grandTotal.total
                )}%</td>
                <td class="text-center text-success">${grandTotal.vs_ok}</td>
                <td class="text-center text-danger">${grandTotal.vs_fail}</td>
                <td class="text-center">${getRate(
                  grandTotal.vs_ok,
                  grandTotal.total
                )}%</td>
                <td class="text-center text-success">${grandTotal.all_ok}</td>
                <td class="text-center text-danger">${grandTotal.all_fail}</td>
                <td class="text-center bg-warning text-dark">${getRate(
                  grandTotal.all_ok,
                  grandTotal.total
                )}%</td>
            </tr>`;
          }

          tbody.innerHTML =
            rowsHtml ||
            '<tr><td colspan="11" class="text-center p-3">Không có dữ liệu trong khoảng thời gian này.</td></tr>';
        }
        /**
         * Render bảng Chi tiết thông số (Tab 2)
         */
        function renderDetailTable(reports, thresholdMap) {
          const headDetail = `
        <thead class="table-dark sticky-top text-center">
            <tr>
                <th>Tên thông số</th>
                <th>Mã thông số</th>
                <th>Số mẫu đo</th>
                <th>Số mẫu Đạt</th>
                <th>Số mẫu không đạt</th>
                <th>Tỷ lệ đạt (%)</th>
            </tr>
        </thead>`;

          const tbody = getTableBody('table-analytic-chitieu', headDetail);
          if (!tbody) return;

          const rows = WATER_PARAMS.map((param) => {
            let count = 0,
              ok = 0,
              fail = 0;

            reports.forEach((r) => {
              const val = r[param.key];
              const ev = WaterValueCore.evaluateValue(val, thresholdMap.get(param.key), param.key);
              if (ev.ok !== null) { // thiếu/N/A/chuỗi trắng không vào mẫu số
                count++;
                if (ev.ok) ok++;
                else fail++;
              }
            });

            if (count === 0) return ''; // Không hiện nếu không có dữ liệu

            const rate = ((ok / count) * 100).toFixed(1);
            return `
            <tr>
                <td class="fw-bold">${param.name}</td>
                <td class="text-center"><code class="small">${
                  param.key
                }</code></td>
                <td class="text-center fw-bold">${count}</td>
                <td class="text-center text-success">${ok}</td>
                <td class="text-center ${
                  fail > 0 ? 'text-danger fw-bold' : 'text-muted'
                }">${fail || '-'}</td>
                <td class="text-center">
                    <span class="badge ${
                      fail > 0 ? 'bg-danger' : 'bg-success'
                    } shadow-sm">${rate}%</span>
                </td>
            </tr>`;
          }).join('');

          tbody.innerHTML =
            rows ||
            '<tr><td colspan="6" class="text-center p-3">Chưa có thông số đo.</td></tr>';
        }
        // Khởi tạo tab
        // LƯU Ý: nhiều nhóm tab khác nhau dùng CHUNG class "tab-button"
        // (vd tab-nav "Thống kê & Phân tích" dùng data-tab, còn tab-nav
        // modal "KẾT QUẢ NGHIÊN CỨU" - Module 5 - dùng data-research-tab
        // và tự xử lý qua switchResearchTab()). Listener này CHỈ được xử
        // lý cho nhóm dùng data-tab; nếu nút bấm không có data-tab (vd
        // nút của modal nghiên cứu) thì bỏ qua, tránh gọi getElementById
        // với id rỗng/không tồn tại rồi crash .classList trên null.
        document.addEventListener('click', function (e) {
          if (e.target.classList.contains('tab-button')) {
            const tabId = e.target.getAttribute('data-tab');
            if (!tabId) return; // Nút thuộc nhóm tab khác (vd data-research-tab) -> bỏ qua

            // Active nút
            document
              .querySelectorAll('.tab-button')
              .forEach((btn) => btn.classList.remove('active'));
            e.target.classList.add('active');

            // Active nội dung
            document
              .querySelectorAll('.tab-panel')
              .forEach((panel) => panel.classList.remove('active'));
            const targetPanel = document.getElementById('tab-' + tabId);
            if (targetPanel) {
              targetPanel.classList.add('active');
            } else {
              console.warn(`⚠️ Không tìm thấy panel #tab-${tabId} (kiểm tra lại id trong index.html).`);
            }
          }
        });
        // Chuyển tab
        function switchTab(tabName) {
          // Xóa active tất cả button
          document.querySelectorAll('.tab-button').forEach((btn) => {
            btn.classList.remove('active');
          });

          // Thêm active cho button được chọn
          const activeBtn = document.querySelector(
            `.tab-button[data-tab="${tabName}"]`
          );
          if (activeBtn) activeBtn.classList.add('active');

          // Ẩn tất cả panel
          document.querySelectorAll('.tab-panel').forEach((panel) => {
            panel.classList.remove('active');
          });

          // Hiện panel tương ứng
          const panel = document.getElementById(`tab-${tabName}`);
          if (panel) panel.classList.add('active');
        }

        // Khởi tạo sự kiện click cho tab
        function initTabEvents() {
          document.querySelectorAll('.tab-button').forEach((button) => {
            button.addEventListener('click', () => {
              const tabName = button.getAttribute('data-tab');
              switchTab(tabName);
            });
          });
        }

        // Toggle overlay
        function toggleTables(show) {
          if (show && chanKhiXemChoDuyet()) return;
          const overlay = document.getElementById('tables-overlay');
          if (!overlay) return;

          if (show) {
            overlay.style.display = 'flex';

            // Mở tab mặc định là "Tổng hợp"
            setTimeout(() => {
              switchTab('tonghop');
              if (typeof loadAnalyticsData === 'function') {
                loadAnalyticsData();
              }
            }, 100);
          } else {
            overlay.style.display = 'none';
          }
        }
        /**
         * Tính định mức mẫu dựa trên công suất (Hàm của bạn)
         */
        function getRequiredSamples(capacity) {
          if (!capacity || capacity <= 0) return 0;
          let monthlyQuota = 0;
          if (capacity < 1000) monthlyQuota = 2;
          else if (capacity < 15000) monthlyQuota = 3;
          else if (capacity < 30000) monthlyQuota = 4;
          else monthlyQuota = 4 + Math.floor((capacity - 30000) / 15000);

          return monthlyQuota * 3; // Định mức Quý
        }

        /**
         * Render bảng theo dõi tiến độ nộp mẫu (Bản đã sửa lỗi Filter)
         */
        function renderComplianceTable(reports, units) {
          const head = `
    <thead class="table-dark sticky-top">
        <tr>
            <th>Đơn vị/CSCCN</th>
            <th class="text-center">Công suất (m³/đêm)</th>
            <th class="text-center">Định mức (Quý)</th>
            <th class="text-center">Thực tế nộp</th>
            <th class="text-center">Tỷ lệ hoàn thành</th>
            <th class="text-center">Trạng thái</th>
        </tr>
    </thead>`;

          const tbody = getTableBody('table-analytic-tiendo', head);
          if (!tbody) return;

          // --- BƯỚC QUAN TRỌNG: LỌC ĐƠN VỊ THEO FILTER ---
          // Lấy giá trị ward đang chọn ở ngoài giao diện
          const currentWardFilter =
            document.getElementById('f-ward')?.value || 'all';

          // Chỉ giữ lại những đơn vị khớp với lựa chọn của sếp
          const filteredUnits = units.filter(
            (u) =>
              currentWardFilter === 'all' || u.csccn_name === currentWardFilter
          );

          // 1. Thống kê số mẫu nộp (Chỉ tính từ danh sách reports đã lọc)
          const actualCountMap = {};
          reports.forEach((r) => {
            // Lưu ý: Dùng maphuong_temp hoặc maphuong tùy theo cấu trúc data của sếp
            const id = r.maphuong_temp || r.maphuong;
            actualCountMap[id] = (actualCountMap[id] || 0) + 1;
          });

          // Khởi tạo các biến tích lũy cho hàng Tổng cộng
          let totalCap = 0,
            totalReq = 0,
            totalAct = 0;

          // 2. Duyệt danh sách đơn vị ĐÃ LỌC để tạo hàng dữ liệu
          // SPEC-013: cơ sở không hoạt động chỉ hiện khi có mẫu trong kỳ; không cộng vào tổng công suất/định mức/tiến độ
          const progressRows = CsccnCore.unitsForProgress(filteredUnits, actualCountMap);
          let hasInactiveRow = false;
          let rowsHtml = progressRows
            .map((pr) => {
              const u = pr.unit;
              if (!pr.active) {
                hasInactiveRow = true;
                return `
        <tr class="text-muted">
            <td>${escapeHtml(u.csccn_name)} <span class="badge bg-secondary" title="${escapeHtml(pr.note)}">${escapeHtml(pr.badge)}</span></td>
            <td class="text-center small">${(u.capacity || 0).toLocaleString()}</td>
            <td class="text-center">—</td>
            <td class="text-center">${pr.count}</td>
            <td class="text-center">—</td>
            <td class="text-center"><span class="badge bg-secondary" title="${escapeHtml(pr.note)}">${escapeHtml(pr.badge)}</span></td>
        </tr>`;
              }
              const cap = u.capacity || 0;
              const required = getRequiredSamples(cap);
              const actual = actualCountMap[u.maphuong] || 0;
              const progress =
                required > 0 ? ((actual / required) * 100).toFixed(1) : 0;

              // Tích lũy số liệu (Chỉ tích lũy những gì đang hiển thị)
              totalCap += cap;
              totalReq += required;
              totalAct += actual;

              let status =
                actual >= required
                  ? '<span class="badge bg-success"><i class="fas fa-check"></i> Đạt</span>'
                  : `<span class="badge bg-warning text-dark">Thiếu ${
                      required - actual
                    }</span>`;

              return `
        <tr>
            <td class="fw-bold">${escapeHtml(u.csccn_name)}</td>
            <td class="text-center text-muted small">${cap.toLocaleString()}</td>
            <td class="text-center fw-bold text-primary">${required}</td>
            <td class="text-center">${actual}</td>
            <td class="text-center">
                <div class="progress" style="height: 8px; margin-bottom: 2px;">
                    <div class="progress-bar ${
                      progress >= 100 ? 'bg-success' : 'bg-info'
                    }" 
                         style="width: ${Math.min(progress, 100)}%"></div>
                </div>
                <small style="font-size: 10px;">${progress}%</small>
            </td>
            <td class="text-center">${status}</td>
        </tr>`;
            })
            .join('');

          // 3. THÊM HÀNG TỔNG CỘNG (Chỉ hiện nếu có dữ liệu)
          if (progressRows.length > 0) {
            const totalProgress =
              totalReq > 0 ? ((totalAct / totalReq) * 100).toFixed(1) : 0;

            rowsHtml += `
    <tr class="table-secondary fw-bold border-top border-dark">
        <td class="text-center">${
          currentWardFilter === 'all'
            ? 'TỔNG CỘNG HỆ THỐNG'
            : 'TỔNG CỘNG LỰA CHỌN'
        }</td>
        <td class="text-center">${totalCap.toLocaleString()}</td>
        <td class="text-center text-primary">${totalReq}</td>
        <td class="text-center text-dark">${totalAct}</td>
        <td class="text-center">
            <div class="progress" style="height: 12px; margin-bottom: 2px;">
                <div class="progress-bar ${
                  totalProgress >= 100 ? 'bg-success' : 'bg-warning'
                }" 
                     style="width: ${Math.min(totalProgress, 100)}%"></div>
            </div>
            <span class="small">${totalProgress}%</span>
        </td>
        <td class="text-center">
            ${
              totalAct >= totalReq
                ? '<span class="text-success small">HOÀN THÀNH</span>'
                : `<span class="text-danger small">THIẾU ${
                    totalReq - totalAct
                  } MẪU</span>`
            }
        </td>
    </tr>`;
          }

          if (hasInactiveRow) {
            rowsHtml += '<tr><td colspan="6" class="small text-muted">Dòng màu xám là cơ sở không còn hoạt động nhưng có mẫu trong kỳ: hiển thị để tra cứu, không cộng vào tổng công suất, định mức và tiến độ.</td></tr>';
          }
          tbody.innerHTML =
            rowsHtml ||
            '<tr><td colspan="6" class="text-center p-4 text-muted">Không tìm thấy đơn vị phù hợp với bộ lọc.</td></tr>';
        }
        /**
         * Xuất dữ liệu từ 3 bảng thống kê ra 1 file Excel đa sheet
         */
        async function exportAnalyticsToExcel() {
          try {
            await loadLib('xlsx');
          } catch (err) {
            showToast('error', err.message);
            return;
          }
          showToast('info', 'Đang khởi tạo file Excel...');

          // 1. Lấy thông tin giai đoạn để đặt tên file cho chuẩn
          const periodText =
            document.getElementById('table-period')?.innerText ||
            'Bao_cao_giam_sat';
          const fileName = `${periodText.replace(/[:\/]/g, '-')}.xlsx`;

          try {
            // 2. Tạo một Workbook mới (Sách bài tập Excel)
            const wb = XLSX.utils.book_new();

            // 3. Chuyển đổi bảng "Tổng hợp"
            const table1 = document.getElementById('table-analytic-tonghop');
            if (table1) {
              const ws1 = XLSX.utils.table_to_sheet(table1);
              XLSX.utils.book_append_sheet(wb, ws1, 'Tổng hợp');
            }

            // 4. Chuyển đổi bảng "Chỉ tiêu chi tiết"
            const table2 = document.getElementById('table-analytic-chitieu');
            if (table2) {
              const ws2 = XLSX.utils.table_to_sheet(table2);
              XLSX.utils.book_append_sheet(wb, ws2, 'Chi tiết');
            }

            // 5. Chuyển đổi bảng "Cảnh báo"
            const table3 = document.getElementById('table-analytic-canhbao');
            if (table3) {
              const ws3 = XLSX.utils.table_to_sheet(table3);
              XLSX.utils.book_append_sheet(wb, ws3, 'Cảnh báo');
            }
            const table4 = document.getElementById('table-analytic-tiendo');
            if (table4) {
              const ws4 = XLSX.utils.table_to_sheet(table4);
              XLSX.utils.book_append_sheet(wb, ws4, 'Tiến độ');
            }
            // 6. Xuất file và tải xuống
            XLSX.writeFile(wb, fileName);

            showToast('success', 'Xuất file Excel thành công.');
          } catch (err) {
            console.error('Lỗi xuất Excel:', err);
            showToast('error', 'Không thể xuất file Excel.');
          }
        }

        async function handleLogin(event) {
          event.preventDefault();

          // Lấy thông tin từ các ID đã đặt trong HTML của bạn
          const email = document.getElementById('login-email').value;
          const password = document.getElementById('login-password').value;

          showToast('info', 'Đang kiểm tra quyền truy cập...');

          try {
            // 1. Xác thực tài khoản qua Supabase Auth
            const {
              data: { user },
              error: authError,
            } = await supabaseClient.auth.signInWithPassword({
              email: email,
              password: password,
            });

            if (authError) throw authError;

            // 2. Lấy thông tin vai trò từ bảng profiles dựa trên UUID
            const { data: profile, error: profileError } = await supabaseClient
              .from('profiles')
              .select('role, full_name') // Lấy cột role và full_name
              .eq('id', user.id)
              .single();

            if (profileError || !profile) {
              // Trường hợp tài khoản có trong Auth nhưng bạn quên chưa thêm vào bảng profiles
              await supabaseClient.auth.signOut();
              throw new Error(
                'Tài khoản chưa được phân quyền. Vui lòng liên hệ Admin.'
              );
            }

            // 3. Authority: Lưu vai trò vào biến toàn cục và điều hướng
            window.userRole = profile.role;
            showToast('success', `Chào mừng ${profile.full_name || email}!`);

            // Ẩn trang Login và hiển thị WebGIS
            document.getElementById('login-overlay').style.display = 'none';

            // Khởi tạo các module dựa trên quyền
            applyPermissions(profile.role);
            init();
          } catch (error) {
            console.error('Authority Error:', error.message);
            showToast('error', error.message);
          }
        }

        /**
         * Hàm ẩn/hiện chức năng dựa trên quyền hạn (Authority)
         */
        function applyPermissions(role) {
          const sidebar = document.querySelector('.sidebar');
          if (sidebar) {
            const changePwBtn = document.createElement('a');
            changePwBtn.href = '#';
            changePwBtn.className = 'sidebar-item';
            changePwBtn.innerHTML = '<i class="fas fa-key"></i> Đổi mật khẩu';
            changePwBtn.onclick = function (e) {
              e.preventDefault();
              openChangePasswordPage();
            };
            sidebar.appendChild(changePwBtn);
          }
          if (role === 'admin') {
            console.log('Quyền Admin: Mở toàn bộ tính năng.');
            // Hiện các nút quản trị, xóa dữ liệu, v.v.
          } else {
            console.log('Quyền User: Hạn chế một số module.');
            // Ẩn các nút nhạy cảm
            const adminElements = document.querySelectorAll('.admin-only');
            adminElements.forEach((el) => el.remove());
          }
        }

        // ================================================================
        // MODULE 1 — KAMET: Phân tích ý kiến chuyên gia (Delphi)
        // ----------------------------------------------------------------
        // Toàn bộ số liệu (Mdqi/Mqi/Qqi/Vqi) tính 100% từ dữ liệu thô của
        // bảng delphi_responses (phương diện "can_thiet"), KHÔNG hard-code
        // danh sách hay ngưỡng tiêu chí. Chỉ ADMIN mới xem/duyệt được vì
        // dữ liệu delphi_responses có thể định danh chuyên gia (RLS chặn
        // vai trò khác đọc bảng này).
        // Công thức và quy tắc: AHPCore.phanTichDelphi (Bảng 1.3 và mục 2.4.2 đề cương, SPEC-018).
        // ================================================================
        let kametAnalysisResult = []; // Cache kết quả tính toán gần nhất (chưa commit)
        let kametPhieu = []; // phiếu đã dùng để tính: máy chủ so lại khi chốt
        let kametCoverage = { r1: 0, r2: 0 }; // số chuyên gia đã nộp vòng 1 / vòng 2 (cảnh báo chốt khi thiếu phiếu vòng 2)

        function kametBadge(status) {
          const map = {
            giu_lai: '<span class="badge bg-success">GIỮ LẠI</span>',
            loai: '<span class="badge bg-danger">LOẠI</span>',
            vong_sau: '<span class="badge bg-warning text-dark">VÒNG SAU</span>',
            ung_vien: '<span class="badge bg-secondary">ỨNG VIÊN</span>',
            khong_dong_thuan: '<span class="badge bg-warning text-dark">KHÔNG ĐỒNG THUẬN</span>',
            du_tru: '<span class="badge bg-info text-dark">DỰ TRỮ</span>',
          };
          return (
            map[status] ||
            `<span class="badge bg-secondary">${status || '—'}</span>`
          );
        }

        function fmtNum(v, digits = 2) {
          return v === null || v === undefined || isNaN(v)
            ? '—'
            : Number(v).toFixed(digits);
        }

        /**
         * Nạp dữ liệu delphi_criteria + delphi_responses từ Supabase,
         * tính toán KAMET và render bảng để Admin xem/duyệt.
         * KHÔNG ghi gì vào DB ở bước này (chỉ tính toán phía client).
         */
        async function loadKametAnalysis() {
          const tableEl = document.getElementById('kamet-table');
          const summaryBar = document.getElementById('kamet-summary-bar');
          if (!tableEl) return;
          tableEl.innerHTML =
            '<tbody><tr><td class="p-3">⏳ Đang tải dữ liệu Delphi...</td></tr></tbody>';

          try {
            const [
              { data: criteria, error: errCrit },
              responses,
            ] = await Promise.all([
              supabaseClient
                .from('delphi_criteria')
                .select('*')
                .order('thu_tu', { ascending: true }),
              fetchAllRows('delphi_responses', 'ma_chuyen_gia, ma_tieu_chi, vong, can_thiet, phu_hop, kha_thi, kha_nang_do', (q) => q.order('id')),
            ]);

            if (errCrit) throw errCrit;

            kametAnalysisResult = AHPCore.phanTichDelphi(criteria || [], responses);
            kametPhieu = responses;
            const coverOf = (v) => new Set(responses.filter((r) => r.vong === v).map((r) => r.ma_chuyen_gia)).size;
            kametCoverage = { r1: coverOf(1), r2: coverOf(2) };

            renderKametSummary(kametAnalysisResult, responses.length);
            renderKametTable(kametAnalysisResult);
            return true;
          } catch (err) {
            kametAnalysisResult = []; // không để cache cũ bị chốt nhầm sau khi tải lỗi
            console.error('❌ Lỗi tải phân tích KAMET:', err);
            tableEl.innerHTML = `<tbody><tr><td class="p-3 text-danger">Lỗi: ${err.message}</td></tr></tbody>`;
            showToast('error', 'Không thể tải dữ liệu Delphi: ' + err.message);
            return false;
          }
        }

        function renderKametSummary(results, nResponses) {
          const summaryBar = document.getElementById('kamet-summary-bar');
          if (!summaryBar) return;
          const counts = { giu_lai: 0, loai: 0, vong_sau: 0, khong_dong_thuan: 0, du_tru: 0 };
          results.forEach((r) => counts[r.de_xuat]++);
          summaryBar.innerHTML = `
            <span class="kamet-summary-chip kamet-chip-giu"><i class="fa-solid fa-check-circle ic-ok"></i> Đề xuất giữ: ${counts.giu_lai}</span>
            <span class="kamet-summary-chip kamet-chip-loai"><i class="fa-solid fa-xmark ic-no"></i> Đề xuất loại: ${counts.loai}</span>
            <span class="kamet-summary-chip kamet-chip-vongsau"><i class="fa-solid fa-rotate"></i> Đề xuất vòng sau: ${counts.vong_sau}</span>
            <span class="kamet-summary-chip kamet-chip-vongsau">Không đồng thuận: ${counts.khong_dong_thuan}</span>
            <span class="kamet-summary-chip kamet-chip-vongsau">Dự trữ: ${counts.du_tru}</span>
            <span class="kamet-summary-chip" style="background:#eef;border:1px solid #99a;color:#334">S-CVI/Ave: ${fmtNum(AHPCore.scviAve(results))} (yêu cầu ≥ 0,90)</span>
            <span class="kamet-summary-chip" style="background:#eef;border:1px solid #99a;color:#334">
              Tổng ${results.length} tiêu chí · ${nResponses} lượt trả lời
            </span>`;
        }

        function renderKametTable(results) {
          const tableEl = document.getElementById('kamet-table');
          if (!tableEl) return;
          const groupLabel = {
            KN: 'Khả năng',
            HQ: 'Hậu quả',
            DBP: 'DBP (Điểm mù/mật độ)',
          };
          const head = `
            <thead class="table-dark sticky-top">
              <tr>
                <th>Mã</th><th>Tên tiêu chí</th><th>Nhóm</th>
                <th>Vòng dùng</th><th>N.CG</th><th>Mdqi</th>
                <th>Mqi</th><th>Qqi</th><th>Vqi (%)</th>
                <th>Đổi tối đa</th><th title="Số chuyên gia đổi từ 2 mức trở lên và rời xa trung vị vòng 2">Số người rời xa</th><th>I-CVI</th><th>TB khả thi</th><th>Chưa có dữ liệu</th>
                <th>Đề xuất (mới)</th><th>Trạng thái hiện tại</th>
              </tr>
            </thead>`;

          const sorted = [...results].sort((a, b) => {
            if (a.nhom !== b.nhom) return a.nhom.localeCompare(b.nhom);
            return a.ma_tieu_chi.localeCompare(b.ma_tieu_chi);
          });

          const rowsHtml = sorted
            .map((r) => {
              const isDiff = r.de_xuat !== r.trang_thai_hien_tai;
              const warn = r.canh_bao
                ? `<br><small class="kamet-diff-flag"><i class="fa-solid fa-triangle-exclamation"></i> ${r.canh_bao}</small>`
                : '';
              return `
              <tr>
                <td><b>${r.ma_tieu_chi}</b></td>
                <td>${escapeHtml(r.ten_tieu_chi)}${warn}</td>
                <td>${groupLabel[r.nhom] || r.nhom}</td>
                <td>${r.vong_dung ?? '—'}</td>
                <td>${r.n_chuyen_gia}</td>
                <td>${fmtNum(r.mdqi)}</td>
                <td>${fmtNum(r.mqi)}</td>
                <td>${fmtNum(r.qqi)}</td>
                <td>${r.vqi === null ? '—' : fmtNum(r.vqi, 1) + '%'}</td>
                <td>${r.doi_toi_da ?? '—'}</td>
                <td>${r.so_roi_xa ?? '—'}</td>
                <td>${fmtNum(r.icvi)}</td>
                <td>${fmtNum(r.mqi_kha_thi)}</td>
                <td>${r.ty_le_chua_co_dl === null ? '—' : fmtNum(r.ty_le_chua_co_dl * 100, 0) + '%'}</td>
                <td>${kametBadge(r.de_xuat)}${
                isDiff ? ' <span class="kamet-diff-flag">●</span>' : ''
              }</td>
                <td>${kametBadge(r.trang_thai_hien_tai)}</td>
              </tr>`;
            })
            .join('');

          tableEl.innerHTML = head + `<tbody>${rowsHtml}</tbody>`;
        }

        function openKametModal() {
          const modal = document.getElementById('modal-kamet');
          if (!modal) return;
          modal.style.display = 'block';
          loadKametAnalysis();
        }

        function closeKametModal() {
          const modal = document.getElementById('modal-kamet');
          if (modal) modal.style.display = 'none';
        }

        /**
         * CHỐT KẾT QUẢ: Ghi trang_thai (+ mqi/mdqi/qqi/vqi) đã tính vào
         * bảng delphi_criteria. Yêu cầu Admin xác nhận trước (theo đề bài:
         * "Cho người dùng xem/duyệt trước khi chốt"). RLS phía Supabase
         * chỉ cho phép role='admin' UPDATE bảng này.
         */
        async function commitKametResults() {
          if (!kametAnalysisResult || kametAnalysisResult.length === 0) {
            return showToast(
              'warning',
              'Chưa có dữ liệu phân tích để chốt. Hãy bấm "Tính lại" trước.'
            );
          }

          const counts = { giu_lai: 0, loai: 0, vong_sau: 0, khong_dong_thuan: 0, du_tru: 0 };
          kametAnalysisResult.forEach((r) => counts[r.de_xuat]++);

          const confirmResult = await Swal.fire({
            icon: 'question',
            title: 'Xác nhận CHỐT kết quả KAMET?',
            html: `Sẽ cập nhật <b>trang_thai</b> (và các chỉ số) cho ${kametAnalysisResult.length} tiêu chí vào bảng <code>delphi_criteria</code>:<br><br>
                   <i class="fa-solid fa-check-circle ic-ok"></i> Giữ lại: <b>${counts.giu_lai}</b> &nbsp;|&nbsp;
                   <i class="fa-solid fa-xmark ic-no"></i> Loại: <b>${counts.loai}</b> &nbsp;|&nbsp;
                   <i class="fa-solid fa-rotate"></i> Vòng sau: <b>${counts.vong_sau}</b> &nbsp;|&nbsp;
                   Không đồng thuận: <b>${counts.khong_dong_thuan}</b> &nbsp;|&nbsp; Dự trữ: <b>${counts.du_tru}</b><br><br>
                   ${counts.vong_sau && !kametCoverage.r2 ? `<div style="color:#c0392b;font-weight: 500;margin-bottom:6px"><i class="fa-solid fa-triangle-exclamation ic-warn"></i> Đã có ${kametCoverage.r1} chuyên gia nộp vòng 1. Chốt sẽ ĐÓNG vòng 1 và mở vòng 2; phiếu vòng 1 nộp sau đó bị từ chối.</div>` : ''}
                   ${kametCoverage.r2 > 0 && kametCoverage.r2 < kametCoverage.r1 ? `<div style="color:#c0392b;font-weight: 500;margin-bottom:6px"><i class="fa-solid fa-triangle-exclamation ic-warn"></i> Vòng 2 mới có ${kametCoverage.r2}/${kametCoverage.r1} chuyên gia nộp phiếu. Chốt bây giờ sẽ dựa trên phiếu chưa đủ.</div>` : ''}
                   <small style="color:#c0392b">Hành động này sẽ ghi đè trạng thái hiện tại.</small>`,
            showCancelButton: true,
            confirmButtonText: 'Xác nhận CHỐT',
            cancelButtonText: 'Hủy bỏ',
            confirmButtonColor: '#f26522',
          });

          if (!confirmResult.isConfirmed) return;

          const btn = document.getElementById('btn-kamet-commit');
          if (btn) {
            btn.disabled = true;
            btn.innerHTML =
              '<i class="fa-solid fa-spinner fa-spin"></i> ĐANG LƯU...';
          }

          try {
            // Một giao dịch: ghi đủ hoặc không ghi gì; máy chủ từ chối nếu phiếu đã khác phiếu dùng để tính
            const { data: n, error } = await supabaseClient.rpc('commit_kamet', {
              p_rows: kametAnalysisResult.map((r) => ({
                ma_tieu_chi: r.ma_tieu_chi,
                trang_thai: r.de_xuat,
                mdqi: r.mdqi,
                mqi: r.mqi,
                qqi: r.qqi,
                vqi: r.vqi,
                doi_toi_da: r.doi_toi_da,
                icvi: r.icvi,
                mqi_kha_thi: r.mqi_kha_thi,
                ty_le_chua_co_dl: r.ty_le_chua_co_dl,
              })),
              p_phieu: kametPhieu,
            });
            if (error) throw error;
            showToast('success', `Đã chốt trạng thái cho ${n} tiêu chí.`);

            await loadKametAnalysis(); // Tải lại để phản ánh trạng thái mới
          } catch (err) {
            console.error('❌ Lỗi chốt KAMET:', err);
            showToast('error', 'Chưa chốt được: ' + err.message);
          } finally {
            if (btn) {
              btn.disabled = false;
              btn.innerHTML =
                '<i class="fa-solid fa-check-double"></i> CHỐT KẾT QUẢ VÀO delphi_criteria';
            }
          }
        }

        // ================================================================
        // MODULE 2 — Tổng hợp trọng số AHP (nhiều chuyên gia) — chỉ Admin
        // ----------------------------------------------------------------
        // Toàn bộ dùng chung ahp-core.js (đã kiểm định qua test/ahp_test.js)
        // để KHÔNG viết lại công thức AHP ở nơi khác.
        // ================================================================
        let ahpAggregateResult = null; // cache kết quả tính lần gần nhất (chưa lưu)

        async function loadAhpAggregate() {
          const tableEl = document.getElementById('ahp-agg-table');
          const summaryBar = document.getElementById('ahp-agg-summary-bar');
          if (!tableEl) return;
          tableEl.innerHTML =
            '<tbody><tr><td class="p-3">⏳ Đang tải dữ liệu AHP...</td></tr></tbody>';

          try {
            const [
              { data: criteria, error: errCrit },
              { data: submissions, error: errSub },
              phieu,
              { data: nhomCg, error: errCg },
            ] = await Promise.all([
              supabaseClient
                .from('delphi_criteria')
                .select('ma_tieu_chi, ten_tieu_chi, nhom, thu_tu')
                .eq('trang_thai', 'giu_lai')
                .order('thu_tu', { ascending: true }),
              supabaseClient
                .from('ahp_submissions')
                .select('ma_chuyen_gia, ma_tran_key, items, matrix, lan_nop, thoi_gian'),
              fetchAllRows('delphi_responses', 'ma_chuyen_gia, vong', (q) => q.order('id')),
              supabaseClient.from('delphi_experts').select('ma_chuyen_gia, nhom_chuyen_gia'),
            ]);

            if (errCrit) throw errCrit;
            if (errSub) throw errSub;
            if (errCg) throw errCg;

            if (!criteria || criteria.length === 0) {
              tableEl.innerHTML =
                '<tbody><tr><td class="p-3 text-warning">Chưa có tiêu chí nào ở trạng thái "giu_lai". Hãy hoàn tất Module 1 (KAMET) trước.</td></tr></tbody>';
              summaryBar.innerHTML = '';
              ahpAggregateResult = null;
              return false;
            }

            const hierarchy = AHPCore.buildAhpHierarchy(criteria);
            const hoiDong = AHPCore.hoiDongAhp(phieu);
            ahpAggregateResult = AHPCore.tongHopAhp(hierarchy, submissions || [], hoiDong);
            const bcn = AHPCore.boNhomCapNuoc(hierarchy, submissions || [], hoiDong, nhomCg || []);
            ahpAggregateResult.chuaGhiNhom = bcn.chua_ghi;
            ahpAggregateResult.boCapNuoc = bcn.kq;
            // máy chủ từ chối lưu nếu có phiếu nộp sau mốc này
            ahpAggregateResult.soPhieu = (submissions || []).length;
            ahpAggregateResult.phieuMoiNhat = (submissions || []).map((s) => s.thoi_gian).sort().pop() || null;

            renderAhpAggSummary(ahpAggregateResult, submissions || []);
            renderAhpAggTable(ahpAggregateResult);
            return true;
          } catch (err) {
            ahpAggregateResult = null; // không để cache cũ bị lưu nhầm
            console.error('❌ Lỗi tải tổng hợp AHP:', err);
            tableEl.innerHTML = `<tbody><tr><td class="p-3 text-danger">Lỗi: ${err.message}</td></tr></tbody>`;
            showToast('error', 'Không thể tải dữ liệu AHP: ' + err.message);
            return false;
          }
        }

        function renderAhpAggSummary(agg, submissions) {
          const bar = document.getElementById('ahp-agg-summary-bar');
          if (!bar) return;
          const experts = new Set(submissions.map((s) => s.ma_chuyen_gia));
          const sumOk = Math.abs(agg.sumGlobal - 1) < 0.001;
          let html = `
            <span class="kamet-summary-chip" style="background:#eef;border:1px solid #99a;color:#334">
              ${agg.hop_le.length} chuyên gia hợp lệ / ${experts.size} đã nộp · ${submissions.length} ma trận
            </span>
            <span class="kamet-summary-chip" style="background:#eef;border:1px solid #99a;color:#334">
              ${agg.phai_xem_lai.length} chuyên gia phải xem lại phiếu (CR lần 1 &gt; 0,10)
            </span>
            <span class="kamet-summary-chip ${sumOk ? 'kamet-chip-giu' : 'kamet-chip-loai'}">
              Tổng trọng số toàn cục = ${agg.sumGlobal.toFixed(4)} ${
            sumOk ? '<i class="fa-solid fa-check-circle ic-ok"></i>' : '<i class="fa-solid fa-xmark ic-no"></i> (sai lệch >0.001)'
          }
            </span>`;
          agg.warnings.forEach((w) => {
            html += `<span class="kamet-summary-chip kamet-chip-vongsau"><i class="fa-solid fa-triangle-exclamation"></i> ${escapeHtml(w)}</span>`;
          });
          bar.innerHTML = html;
        }

        function renderAhpAggTable(agg) {
          const tableEl = document.getElementById('ahp-agg-table');
          if (!tableEl) return;

          let matrixRows = Object.keys(agg.matrixResults)
            .map((key) => {
              const r = agg.matrixResults[key];
              const crOk = r.cr <= 0.1;
              return `<tr>
                <td><b>${key}</b></td>
                <td>${r.nExperts}</td>
                <td>${r.lambdaMax.toFixed(3)}</td>
                <td>${r.ci.toFixed(4)}</td>
                <td class="${crOk ? '' : 'kamet-diff-flag'}">${r.cr.toFixed(4)} ${
                crOk ? '<i class="fa-solid fa-check-circle ic-ok"></i>' : '<i class="fa-solid fa-xmark ic-no"></i>'
              }</td>
              </tr>`;
            })
            .join('');

          const groupLabel = { KN: 'Khả năng', HQ: 'Hậu quả', DBP: 'DBP' };
          const bcn = agg.boCapNuoc && agg.boCapNuoc.hop_le.length ? new Map(agg.boCapNuoc.globalWeights.map((r) => [r.ma_tieu_chi, r.w_toan_cuc])) : null;
          let globalRows = [...agg.globalWeights]
            .sort((a, b) => b.w_toan_cuc - a.w_toan_cuc)
            .map(
              (r) => `<tr>
                <td><b>${r.ma_tieu_chi}</b></td>
                <td>${groupLabel[r.nhom] || r.nhom}</td>
                <td>${r.w_nhom.toFixed(4)}</td>
                <td>${r.w_cuc_bo.toFixed(4)}</td>
                <td><b>${r.w_toan_cuc.toFixed(4)}</b></td>
                <td>${bcn ? bcn.get(r.ma_tieu_chi).toFixed(4) : 'chưa tính'}</td>
                <td>${(1 / agg.globalWeights.length).toFixed(4)}</td>
              </tr>`
            )
            .join('');

          tableEl.innerHTML = `
            <thead class="table-dark">
              <tr><th colspan="5">CR tổng hợp theo từng ma trận (sau khi gộp chuyên gia)</th></tr>
              <tr><th>Ma trận</th><th>Số CG</th><th>λmax</th><th>CI</th><th>CR</th></tr>
            </thead>
            <tbody>${
              matrixRows || '<tr><td colspan="5" class="text-muted">Chưa có dữ liệu</td></tr>'
            }</tbody>
            <thead class="table-dark">
              <tr><th colspan="7">Trọng số toàn cục (w_nhom × w_cục_bộ). Hai cột cuối chỉ để so sánh, không được lưu${agg.chuaGhiNhom ? `; còn ${agg.chuaGhiNhom} chuyên gia chưa ghi nhóm nên chưa tính được phương án bỏ nhóm cấp nước` : bcn ? `; bỏ nhóm cấp nước còn ${agg.boCapNuoc.hop_le.length} chuyên gia` : ''}</th></tr>
              <tr><th>Mã</th><th>Nhóm</th><th>w_nhóm</th><th>w_cục_bộ</th><th>w_toàn_cục</th><th>Bỏ nhóm cấp nước</th><th>Trọng số bằng nhau</th></tr>
            </thead>
            <tbody>${
              globalRows || '<tr><td colspan="7" class="text-muted">Chưa có dữ liệu</td></tr>'
            }</tbody>
          `;
        }

        function openAhpAggregateModal() {
          const modal = document.getElementById('modal-ahp-aggregate');
          if (!modal) return;
          modal.style.display = 'block';
          loadAhpAggregate();
        }

        function closeAhpAggregateModal() {
          const modal = document.getElementById('modal-ahp-aggregate');
          if (modal) modal.style.display = 'none';
        }

        /**
         * Lưu trọng số toàn cục đã tính vào bảng criteria_weights (upsert
         * theo PK ma_tieu_chi) — đầu vào cho Module 3 (chấm điểm).
         */
        async function saveCriteriaWeights() {
          if (!ahpAggregateResult || !ahpAggregateResult.globalWeights.length) {
            return showToast(
              'warning',
              'Chưa có kết quả tổng hợp để lưu. Hãy bấm "Tính lại" trước.'
            );
          }

          if (Math.abs(ahpAggregateResult.sumGlobal - 1) >= 0.001) {
            return showToast(
              'error',
              `Tổng trọng số toàn cục = ${ahpAggregateResult.sumGlobal.toFixed(
                4
              )} (lệch quá 0.001). Không lưu để tránh sai số lan sang Module 3.`
            );
          }

          const confirmResult = await Swal.fire({
            icon: 'question',
            title: 'Lưu trọng số toàn cục?',
            html: `Sẽ ghi đè <b>${ahpAggregateResult.globalWeights.length}</b> dòng vào bảng <code>criteria_weights</code> (tiêu chí không còn trong bộ sẽ bị xóa khỏi bảng này), dùng làm đầu vào chấm điểm Module 3.${ahpAggregateResult.so_bo ? '<br><br><b style="color:#c0392b">Kết quả SƠ BỘ: dưới 8 chuyên gia hợp lệ.</b>' : ''}`,
            showCancelButton: true,
            confirmButtonText: 'Xác nhận LƯU',
            cancelButtonText: 'Hủy bỏ',
            confirmButtonColor: '#f26522',
          });
          if (!confirmResult.isConfirmed) return;

          const btn = document.getElementById('btn-ahp-agg-save');
          if (btn) {
            btn.disabled = true;
            btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> ĐANG LƯU...';
          }

          try {
            const { soPhieu, phieuMoiNhat } = ahpAggregateResult;
            const rows = ahpAggregateResult.globalWeights.map((r) => ({
              ma_tieu_chi: r.ma_tieu_chi,
              nhom: r.nhom,
              w_nhom: r.w_nhom,
              w_cuc_bo: r.w_cuc_bo,
              w_toan_cuc: r.w_toan_cuc,
            }));

            const { error } = await supabaseClient.rpc('save_criteria_weights', { p_rows: rows, p_so_phieu: soPhieu, p_phieu_moi_nhat: phieuMoiNhat });

            if (error) throw error;

            showToast(
              'success',
              `Đã lưu trọng số toàn cục cho ${rows.length} tiêu chí.`
            );
          } catch (err) {
            console.error('❌ Lỗi lưu criteria_weights:', err);
            showToast('error', 'Lỗi khi lưu trọng số: ' + err.message);
          } finally {
            if (btn) {
              btn.disabled = false;
              btn.innerHTML =
                '<i class="fa-solid fa-floppy-disk"></i> Lưu trọng số toàn cục';
            }
          }
        }

        /**
         * Tệp JSON cho bước đối chiếu hai người (tools/doi_chieu_2_nguoi.py): phiếu thô chỉ có mã chuyên gia
         * + kết quả webapp tính ngay từ chính phiếu đó. Không ghi gì vào DB.
         */
        async function xuatDoiChieu() {
          try {
            const [{ data: criteria, error: e1 }, responses, { data: subs, error: e2 }] = await Promise.all([
              supabaseClient.from('delphi_criteria').select('ma_tieu_chi, ten_tieu_chi, nhom, thu_tu, trang_thai').order('thu_tu'),
              fetchAllRows('delphi_responses', 'ma_chuyen_gia, ma_tieu_chi, vong, can_thiet, phu_hop, kha_thi, kha_nang_do', (q) => q.order('id')),
              supabaseClient.from('ahp_submissions').select('ma_chuyen_gia, ma_tran_key, items, matrix, lan_nop').order('ma_chuyen_gia').order('lan_nop'),
            ]);
            if (e1 || e2) throw e1 || e2;
            if (!responses.some((r) => r.vong === 2)) return showToast('warning', 'Chưa có phiếu Delphi vòng 2 nên chưa đối chiếu được.');
            const goi = AHPCore.goiDoiChieu(criteria, responses, subs || [], new Date().toISOString());
            const link = document.createElement('a');
            link.href = URL.createObjectURL(new Blob([JSON.stringify(goi, null, 1)], { type: 'application/json' }));
            link.download = 'doi_chieu_' + new Date().toISOString().slice(0, 10) + '.json';
            link.click();
          } catch (err) {
            console.error('❌ Lỗi xuất đối chiếu:', err);
            showToast('error', 'Không xuất được tệp đối chiếu: ' + err.message);
          }
        }

        // ================================================================
        // MODULE 3 — Gộp mẫu → điểm & Chấm điểm nguy cơ — chỉ Admin
        // ----------------------------------------------------------------
        // Dùng chung scoring-core.js (đã kiểm định qua test/scoring_test.js)
        // để KHÔNG viết lại công thức gộp/chuẩn hóa/chấm điểm ở nơi khác.
        // ================================================================
        let lastScoringRunResult = null; // cache kết quả lần chấm điểm gần nhất
        let riskMapLeaflet = null; // instance Leaflet của modal bản đồ ưu tiên

        // ----------------------------------------------------------------
        // HELPER DÙNG CHUNG: PostgREST/Supabase mặc định GIỚI HẠN 1000 dòng
        // mỗi truy vấn .select(). Mọi nơi cần LẤY TOÀN BỘ hàng của 1 bảng
        // (monitoring_points ~1.219, water_reports ~2.515, ...) BẮT BUỘC
        // phải phân trang bằng fetchAllRows() thay vì .select() trần trụi,
        // nếu không dữ liệu sẽ bị CẮT ÂM THẦM còn đúng 1000 dòng (không
        // báo lỗi) dẫn tới số liệu sai lệch nghiêm trọng ở mọi nơi dùng nó
        // (chấm điểm R, kiểm chứng thống kê, Tab 1...).
        // ----------------------------------------------------------------
        async function fetchAllRows(tableName, selectStr, applyFilters) {
          let allRows = [];
          let from = 0;
          const pageSize = 1000;
          let hasMore = true;
          while (hasMore) {
            let query = supabaseClient.from(tableName).select(selectStr);
            if (typeof applyFilters === 'function') query = applyFilters(query);
            const { data, error } = await query.range(from, from + pageSize - 1);
            if (error) throw error;
            allRows = allRows.concat(data || []);
            hasMore = (data || []).length === pageSize;
            from += pageSize;
          }
          return allRows;
        }

        /**
         * Đếm số dòng CHÍNH XÁC phía server (không tải dữ liệu về client),
         * dùng count:'exact', head:true để tránh giới hạn 1000 dòng và
         * tránh tải dữ liệu thừa chỉ để đếm .length.
         */
        async function countRows(tableName, applyFilters) {
          let query = supabaseClient
            .from(tableName)
            .select('*', { count: 'exact', head: true });
          if (typeof applyFilters === 'function') query = applyFilters(query);
          const { count, error } = await query;
          if (error) throw error;
          return count || 0;
        }

        function openScoringModal() {
          const modal = document.getElementById('modal-scoring');
          if (!modal) return;
          modal.style.display = 'block';
          document.getElementById('scoring-progress').innerHTML = '';
          document.getElementById('scoring-summary-bar').innerHTML = '';
          document.getElementById('scoring-table').innerHTML = '';
          ncHienKhoa();
        }

        function closeScoringModal() {
          const modal = document.getElementById('modal-scoring');
          if (modal) modal.style.display = 'none';
        }

        function setScoringProgress(html) {
          const el = document.getElementById('scoring-progress');
          if (el) el.innerHTML = html;
        }

        // ----------------------------------------------------------------
        // SPEC-018 đợt 2: bộ dữ liệu nghiên cứu 2026. Mọi công thức ở ScoringCore.chamBoDuLieu; ở đây chỉ đọc, hiện, gọi RPC.
        // Không truy vấn water_reports hay hl_vs trong khối này.
        // ----------------------------------------------------------------
        const NC_BO = 'nk2026';
        let ncCham = null; // kết quả chấm thử gần nhất, kèm mốc dữ liệu

        const ncTenKv = (p) => (MoTaCore.KHU_VUC.find((v) => v.tien_to === ScoringCore.khuVuc(p)) || { ten: 'Ngoài ranh giới' }).ten;
        const ncHien = (html) => { document.getElementById('nc-ket-qua').innerHTML = html; };
        const ncSo = (v, k = 3) => (v === null || v === undefined ? 'thiếu' : Number(v).toFixed(k).replace('.', ','));
        const ncPt = (v) => (100 * v).toFixed(1).replace('.', ',') + '%';
        async function ncRpc(ham, ts) {
          const { data, error } = await supabaseClient.rpc(ham, ts);
          if (error) throw error;
          return data;
        }
        async function ncChay(ten, viec) {
          const nut = document.querySelectorAll('#nc-nut button');
          nut.forEach((b) => { b.disabled = true; });
          try { return await viec(); } catch (err) {
            console.error('❌ ' + ten + ':', err);
            showToast('error', ten + ': ' + (err.message || err));
          } finally { nut.forEach((b) => { b.disabled = false; }); }
        }
        async function ncKhoaHienTai() {
          const { data, error } = await supabaseClient.from('research_locks').select('id, sha256, nguoi_lap, nguoi_tham_du, locked_at, nguong:payload->payload->nguong').eq('dataset_id', NC_BO).is('huy_luc', null).maybeSingle();
          if (error) throw error;
          return data;
        }
        // Bảng 2.2, Phụ lục 9: ngưỡng đã dùng và thay đổi so với đề cương nếu có
        function ncDongNguong(n) {
          const G = ScoringCore.NGUONG_DE_CUONG, doi = Object.keys(G).filter((k) => n[k] !== G[k]), so = (v) => String(Number(v)).replace('.', ',');
          return `Ngưỡng: XR02 dưới ${so(n.XR02)} m cột nước; XR08 trong ${so(n.XR08)} m; HQ02 trong ${so(n.HQ02)} m. ${doi.length ? `Khác đề cương: ${doi.map((k) => `${k} (đề cương ${G[k]} m)`).join(', ')}.` : 'Đúng theo đề cương.'}`;
        }
        function ncHienKhoa() {
          return ncChay('Không đọc được trạng thái khóa', async () => {
            const k = await ncKhoaHienTai();
            document.getElementById('nc-khoa').innerHTML = k ? '<i class="fa-solid fa-lock-open"></i> Hủy khóa' : '<i class="fa-solid fa-lock"></i> Khóa tiêu chí và trọng số';
            ncHien(k ? `<b>Đang khóa</b> từ ${new Date(k.locked_at).toLocaleString('vi-VN')}, người lập ${escapeHtml(k.nguoi_lap)}; tham dự: ${escapeHtml(k.nguoi_tham_du)}.${k.nguong ? `<br>${ncDongNguong(k.nguong)}` : ''}<br>Mã băm SHA-256: <code style="word-break:break-all">${escapeHtml(k.sha256)}</code>
              <p style="margin-top:10px"><button class="btn-secondary" style="margin:0" onclick="ncBanDoKhoa()"><i class="fa-solid fa-map"></i> Bản đồ R và R_NC</button></p>${await ncBienBan(k.id)}` : 'Chưa khóa.');
          });
        }

        function ncTinhTieuChi() {
          return ncChay('Không tính được tiêu chí', async () => {
            const { data: d, error } = await supabaseClient.from('research_datasets').select('nguong_ap_luc_m, ban_kinh_o_nhiem_m').eq('id', NC_BO).maybeSingle();
            if (error) throw error;
            if (!d) throw new Error('chưa nạp bộ dữ liệu 2026');
            const h = await Swal.fire({
              title: 'Tính tiêu chí từ bản đồ', input: 'text', inputValue: String(d.nguong_ap_luc_m === null ? ScoringCore.NGUONG_DE_CUONG.XR02 : Number(d.nguong_ap_luc_m)).replace('.', ','),
              inputLabel: 'Ngưỡng áp lực thấp XR02 (m cột nước). Đề cương quy định 10; chỉ đổi khi có căn cứ ghi trong biên bản khóa.',
              showCancelButton: true, confirmButtonText: 'Tiếp', cancelButtonText: 'Hủy',
              inputValidator: (v) => (Number(v.trim().replace(',', '.')) > 0 && Number(v.replace(',', '.')) <= 200 ? undefined : 'Nhập số lớn hơn 0, không quá 200'),
            });
            if (!h.isConfirmed) return;
            const b = await Swal.fire({ title: 'Bán kính nguồn ô nhiễm XR08', input: 'text', inputValue: String(Number(d.ban_kinh_o_nhiem_m)), inputLabel: 'Đơn vị mét. Đề cương quy định 500; chỉ đổi khi có căn cứ ghi trong biên bản khóa.', showCancelButton: true, confirmButtonText: 'Tính', cancelButtonText: 'Hủy',
              inputValidator: (v) => (/^\d+$/.test(v.trim()) && Number(v) >= 50 && Number(v) <= 5000 ? undefined : 'Nhập số nguyên từ 50 đến 5000') });
            if (!b.isConfirmed) return;
            const v = h.value.trim(), k = await ncRpc('research_tinh_tieu_chi', { p_dataset: NC_BO, p_nguong_ap_luc_m: Number(v.replace(',', '.')), p_ban_kinh_o_nhiem_m: Number(b.value) });
            ncCham = null;
            ncHien(`Đã tính HQ01, HQ02, BP01, BP02 cho <b>${k.n}</b> điểm, dựa trên ${k.vi_tri_12_thang_truoc} vị trí ngoại kiểm trong 12 tháng trước kỳ xét (${k.mau_ngoai_kiem} mẫu ngoại kiểm; không dùng ${k.mau_noi_kiem} mẫu nội kiểm và ${k.mau_khong_ro} mẫu không tra được đơn vị lấy mẫu).
              ${k.vi_tri_12_thang_truoc ? '' : '<br><b>Không có mẫu ngoại kiểm nào trong 12 tháng đó: BP01 và BP02 để trống.</b>'}
              Vùng mù: ${k.BP01} điểm. Gần trường học, bệnh viện, phòng khám: ${k.HQ02} điểm. Cách ranh giới phường dưới 200 m: ${k.giap_ranh} điểm.
              ${k.ngoai_ranh_gioi ? `<br><b>${k.ngoai_ranh_gioi} điểm nằm ngoài ranh giới hành chính</b>, cần kiểm tra tọa độ.` : ''}
              <br>${k.XR08 === null || k.XR08 === undefined ? 'Chưa tính XR08: lớp ranh chưa nạp hoặc còn vùng chờ rà (nút "Rà lớp ranh XR08").' : `XR08: ${k.XR08} điểm cách khu công nghiệp, bãi chôn lấp hoặc nghĩa trang không quá ${k.ban_kinh_o_nhiem_m} m; chưa xét xâm nhập mặn.`} Chưa tính XR09 (chỉ tính khi tiêu chí được giữ lại sau Delphi).`);
          });
        }

        // SPEC-018 mục 4.7: gợi ý mức theo câu trả lời của đơn vị, admin quyết định
        const ncGoiYMuc = (x) => (/^Đúng – (đã đo GPS|khớp chính xác)/.test(x || '') ? 'Mức 1' : /^Gần đúng/.test(x || '') ? 'Mức 2' : 'chưa đủ căn cứ');
        async function ncBangToaDo() {
          const ds = await ncRpc('research_toado_cho', { p_dataset: NC_BO });
          ncHien(!ds.length ? 'Không có đề xuất tọa độ nào đang chờ duyệt.' : `<p><b>${ds.length}</b> đề xuất chờ duyệt, lệch nhiều xếp trước. Duyệt sẽ đổi tọa độ thật của điểm và mẫu; sau đó phải tính lại tiêu chí từ bản đồ.</p>
            <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:end;margin-bottom:10px">
              <label>Mức định vị<br><select id="nc-td-muc"><option value="">Chưa xếp</option><option value="1">Mức 1: GPS tại vòi hoặc khớp chính xác địa chỉ</option><option value="2">Mức 2: đúng đoạn đường, đúng phường, sai số tối đa 200 m</option><option value="3">Mức 3: còn lại</option></select></label>
              <label style="flex:1;min-width:220px">Căn cứ xếp mức, hoặc lý do từ chối<br><input id="nc-td-ghi-chu" type="text" maxlength="300" style="width:100%"></label>
              <button class="btn-execute" onclick="ncXuLyToaDo(true)">Duyệt điểm đã chọn</button><button class="btn-secondary" style="margin:0" onclick="ncXuLyToaDo(false)">Từ chối điểm đã chọn</button></div>
            <div class="table-responsive"><table class="table table-bordered"><thead><tr><th><input type="checkbox" aria-label="Chọn tất cả" onchange="document.querySelectorAll('.nc-td').forEach((o) => { o.checked = this.checked; })"></th><th>Mã điểm</th><th>Địa chỉ</th><th>Phường/xã cũ</th><th>Phường/xã mới</th><th>Lệch (m)</th><th>Tọa độ mới</th><th>Đơn vị xác nhận</th><th>Gợi ý mức</th></tr></thead><tbody>
            ${ds.map((d) => `<tr><td><input type="checkbox" class="nc-td" value="${Number(d.id)}" aria-label="Chọn ${escapeHtml(d.diem_id)}"></td><td>${escapeHtml(d.diem_id)}</td><td>${escapeHtml(d.dia_chi || '')}</td><td>${escapeHtml(d.xa_cu || 'ngoài ranh giới')}</td><td>${d.xa_cu === d.xa_moi ? escapeHtml(d.xa_moi) : `<b>${escapeHtml(d.xa_moi)}</b>`}</td>
              <td>${Number(d.lech_m) > 1000 ? `<b>${ncSo(d.lech_m, 0)} (trên 1 km)</b>` : ncSo(d.lech_m, 0)}</td><td>${Number(d.lat)}, ${Number(d.lng)}</td><td>${escapeHtml(d.xac_nhan || 'chưa trả lời')}</td><td>${ncGoiYMuc(d.xac_nhan)}</td></tr>`).join('')}</tbody></table></div>`);
        }
        function ncToaDo() { return ncChay('Không đọc được đề xuất tọa độ', ncBangToaDo); }
        function ncXuLyToaDo(duyet) {
          return ncChay(duyet ? 'Không duyệt được' : 'Không từ chối được', async () => {
            const ids = [...document.querySelectorAll('.nc-td')].filter((o) => o.checked).map((o) => Number(o.value));
            const muc = document.getElementById('nc-td-muc').value, ghiChu = document.getElementById('nc-td-ghi-chu').value.trim();
            if (!ids.length) throw new Error('chưa chọn điểm nào');
            if (!ghiChu && (!duyet || muc)) throw new Error(duyet ? 'xếp mức định vị thì phải ghi căn cứ' : 'phải ghi lý do từ chối');
            const h = await Swal.fire({ title: duyet ? `Đổi tọa độ thật của ${ids.length} điểm?` : `Từ chối ${ids.length} đề xuất?`, text: duyet ? 'Tọa độ cũ được lưu trong nhật ký.' : 'Đề xuất không hiện lại nếu số trên trang tính không đổi.', showCancelButton: true, confirmButtonText: duyet ? 'Duyệt' : 'Từ chối', cancelButtonText: 'Hủy' });
            if (!h.isConfirmed) return;
            const k = await ncRpc('research_toado_duyet', { p_dataset: NC_BO, p_ids: ids, p_duyet: duyet, p_ghi_chu: ghiChu, p_muc: duyet && muc ? Number(muc) : null });
            ncCham = null;
            showToast('success', duyet ? `Đã đổi tọa độ ${k.n} điểm (${k.mau} mẫu). Cần tính lại tiêu chí từ bản đồ.` : `Đã từ chối ${k.n} đề xuất.`);
            await ncBangToaDo();
          });
        }

        // SPEC-036 (5.2): chốt danh sách tiêu chí vào AHP. Quy tắc ở ScoringCore.chonTieuChi; không đọc kết cục.
        let ncChon = null;
        function ncXemDanhSachAhp() {
          return ncChay('Không lập được danh sách', async () => {
            ncChon = null;
            const [points, { data: tc, error: e1 }, { data: bo, error: e2 }] = await Promise.all([
              fetchAllRows('research_points', '*', (q) => q.eq('dataset_id', NC_BO).order('diem_id')),
              supabaseClient.from('delphi_criteria').select('ma_tieu_chi, nhom, bat_buoc, trang_thai, mqi, icvi'),
              supabaseClient.from('research_datasets').select('nguong_ap_luc_m, danh_sach_ahp, chot_ahp_luc, chot_ahp_boi').eq('id', NC_BO).maybeSingle(),
            ]);
            if (e1 || e2) throw e1 || e2;
            if (!points.length || !bo) throw new Error('chưa nạp bộ dữ liệu 2026');
            if (tc.some((t) => t.trang_thai === 'ung_vien' || t.trang_thai === 'vong_sau')) throw new Error('chưa chốt xong Delphi vòng 2');
            if (bo.nguong_ap_luc_m === null || points.some((p) => p.can_tinh_lai)) throw new Error('chưa có ngưỡng XR02, có điểm mới hoặc vừa đổi tọa độ. Bấm "Tính tiêu chí từ bản đồ" trước.');
            // đã chốt và còn hiệu lực thì xét lại đúng danh sách ban đầu, gồm cả tiêu chí đã bỏ ở bước này
            const hieuLuc = PipelineCore.chotAhp([bo], tc.map((t) => ({ ma: t.ma_tieu_chi, trang_thai: t.trang_thai }))), xet = hieuLuc ? bo.danh_sach_ahp.tieu_chi.map((t) => t.ma) : tc.filter((t) => t.trang_thai === 'giu_lai').map((t) => t.ma_tieu_chi);
            if (!xet.length) throw new Error('chưa có tiêu chí nào được giữ sau Delphi');
            const k = ScoringCore.chonTieuChi(points, tc.filter((t) => xet.includes(t.ma_tieu_chi))), giu = k.tieu_chi.filter((t) => t.giu), ten = ScoringCore.maHienThi;
            const kv = (ma) => (MoTaCore.KHU_VUC.find((x) => x.tien_to === ma) || { ten: ma }).ten, chan = k.chua_xep_muc ? `còn ${k.chua_xep_muc} điểm chưa xếp mức định vị` : giu.length < 2 ? 'còn dưới 2 tiêu chí' : '';
            if (!chan) ncChon = { k, capNhat: points.map((p) => p.cap_nhat).sort().pop() };
            ncHien(`<p>${bo.chot_ahp_luc ? `Đã chốt lúc ${new Date(bo.chot_ahp_luc).toLocaleString('vi-VN')}, người chốt ${escapeHtml(bo.chot_ahp_boi || '')}${hieuLuc ? '' : ' nhưng <b>không còn hiệu lực</b> vì tiêu chí được giữ đã đổi: AHP đang đóng, cần chốt lại'}.<br>` : ''}
              <b>${giu.length}/${k.tieu_chi.length}</b> tiêu chí vào AHP, tính trên ${k.n} điểm (bỏ ${k.bo_ngoai_pham_vi} điểm Mức 3 hoặc giếng khoan tự khai thác). Không dùng kết quả xét nghiệm.
              <br>${ncPt(k.du_bb.ty_le)} số điểm có đủ mọi tiêu chí bắt buộc${k.du_bb.khu_vuc.map((x) => `; ${escapeHtml(kv(x.ma))} ${ncPt(x.ty_le)}`).join('')}.</p>
              <div class="table-responsive"><table class="table table-bordered"><thead><tr><th>Tiêu chí</th><th>Mqi</th><th>I-CVI</th><th>Điểm có dữ liệu</th>${k.du_bb.khu_vuc.map((x) => `<th>${escapeHtml(kv(x.ma))}</th>`).join('')}<th>Dự kiến</th><th>Sau rà soát</th><th>Kết luận</th></tr></thead><tbody>
              ${k.tieu_chi.map((t) => `<tr><td>${escapeHtml(ten(t.ma))}</td><td>${ncSo(t.mqi, 2)}</td><td>${ncSo(t.icvi, 2)}</td><td>${t.n}/${t.tong} (${ncPt(t.ty_le)})</td>${t.khu_vuc.map((x) => `<td>${ncPt(x.ty_le)}</td>`).join('')}<td>${t.du_kien}</td><td>${t.chot}${t.ly_do_chuyen ? `. ${escapeHtml(t.ly_do_chuyen)}` : ''}</td><td>${t.giu ? 'Vào AHP' : `<b>Dự trữ.</b> ${escapeHtml(t.ly_do)}`}</td></tr>`).join('')}</tbody></table></div>
              ${chan ? `<p><b>Chưa chốt được:</b> ${chan}.</p>` : '<button class="btn-execute" onclick="ncChotDanhSachAhp()"><i class="fa-solid fa-list-check"></i> Chốt danh sách này</button>'}`);
          });
        }
        function ncChotDanhSachAhp() {
          return ncChay('Không chốt được', async () => {
            if (!ncChon) throw new Error('cần xem danh sách trước khi chốt');
            const { k, capNhat } = ncChon, giu = k.tieu_chi.filter((t) => t.giu).length;
            const h = await Swal.fire({ icon: 'warning', title: `Chốt ${giu} tiêu chí vào AHP?`, text: `${k.tieu_chi.length - giu} tiêu chí chuyển sang dự trữ. Sau khi chốt, thư mời AHP được gửi vào lượt tự động kế tiếp nếu kênh đang bật. Có phiếu AHP rồi thì không đổi danh sách được nữa.`, showCancelButton: true, confirmButtonText: 'Chốt', cancelButtonText: 'Để sau' });
            if (!h.isConfirmed) return;
            const n = await ncRpc('research_chot_danh_sach_ahp', { p_dataset: NC_BO, p_ket_qua: k, p_cap_nhat: capNhat });
            ncChon = null; ncCham = null; showToast('success', `Đã chốt ${n} tiêu chí vào AHP.`);
            setTimeout(ncXemDanhSachAhp);
          });
        }

        async function ncTaiVaCham() {
          const [points, { data: w, error: e1 }, { data: tc, error: e2 }, { data: bo, error: e3 }, { data: phieuAhp, error: e4 }, phieu, { data: cg, error: e5 }] = await Promise.all([
            fetchAllRows('research_points', '*', (q) => q.eq('dataset_id', NC_BO).order('diem_id')),
            supabaseClient.from('criteria_weights').select('ma_tieu_chi, w_toan_cuc').order('ma_tieu_chi'),
            supabaseClient.from('delphi_criteria').select('ma_tieu_chi, ten_tieu_chi, nhom, bat_buoc, trang_thai, thu_tu').order('thu_tu'),
            supabaseClient.from('research_datasets').select('nguong_ap_luc_m, ban_kinh_o_nhiem_m').eq('id', NC_BO).maybeSingle(),
            supabaseClient.from('ahp_submissions').select('ma_chuyen_gia, ma_tran_key, items, matrix, lan_nop'),
            fetchAllRows('delphi_responses', 'ma_chuyen_gia, vong', (q) => q.order('id')),
            supabaseClient.from('delphi_experts').select('ma_chuyen_gia, nhom_chuyen_gia'),
          ]);
          if (e1 || e2 || e3 || e4 || e5) throw e1 || e2 || e3 || e4 || e5;
          if (!points.length) throw new Error('chưa nạp bộ dữ liệu 2026');
          if (!bo || bo.nguong_ap_luc_m === null) throw new Error('chưa có ngưỡng XR02. Bấm "Tính tiêu chí từ bản đồ" trước.');
          if (points.some((p) => p.can_tinh_lai)) throw new Error('có điểm mới hoặc vừa đổi tọa độ. Bấm "Tính tiêu chí từ bản đồ" trước.');
          const giu = tc.filter((t) => t.trang_thai === 'giu_lai').map((t) => t.ma_tieu_chi).sort();
          if (!w.length || giu.join() !== w.map((x) => x.ma_tieu_chi).join()) throw new Error('bộ trọng số chưa khớp các tiêu chí được giữ sau Delphi. Cần chốt Delphi và lưu trọng số AHP trước.');
          const kq = ScoringCore.chamBoDuLieu(points, w, tc.filter((t) => t.bat_buoc).map((t) => t.ma_tieu_chi));
          kq.nguong = { XR02: Number(bo.nguong_ap_luc_m), XR08: Number(bo.ban_kinh_o_nhiem_m), HQ02: ScoringCore.NGUONG_DE_CUONG.HQ02 };
          // độ nhạy (xii): khóa kèm bộ trọng số bỏ nhóm cấp nước, hoặc lý do không có
          const bcn = AHPCore.boNhomCapNuoc(AHPCore.buildAhpHierarchy(tc.filter((t) => t.trang_thai === 'giu_lai')), phieuAhp || [], AHPCore.hoiDongAhp(phieu), cg || []);
          kq.trong_so_bo_cap_nuoc = bcn.ly_do ? null : Object.fromEntries(bcn.kq.globalWeights.map((r) => [r.ma_tieu_chi, r.w_toan_cuc]));
          kq.ly_do_bo_cap_nuoc = bcn.ly_do;
          return { kq, points, capNhat: points.map((p) => p.cap_nhat).sort().pop() };
        }

        // Phụ lục 9: mọi lần chấm được ghi TRƯỚC khi hiện kết quả; không ghi được thì không hiện
        async function ncGhiCham(kq, ghiChu) {
          const { error } = await supabaseClient.from('research_nhat_ky_cham').insert({ dataset_id: NC_BO, bam_trong_so: (await sha256Hex(stableStringify(kq.trong_so))).replace('sha256:', ''), so_diem_r: kq.n_r, ghi_chu: ghiChu });
          if (error) throw new Error('chưa ghi được nhật ký chấm điểm: ' + error.message);
        }
        function ncChamThu() {
          return ncChay('Không chấm được', async () => {
            const h0 = await Swal.fire({ title: 'Chấm thử R và R_NC', input: 'text', inputLabel: 'Lý do chấm lần này (ghi vào nhật ký, không sửa hay xóa được):', showCancelButton: true, confirmButtonText: 'Chấm', cancelButtonText: 'Để sau',
              inputValidator: (v) => (v.trim().length < 3 || v.trim().length > 500 ? 'Ghi lý do từ 3 đến 500 ký tự' : undefined) });
            if (!h0.isConfirmed) return;
            const x = await ncTaiVaCham();
            await ncGhiCham(x.kq, h0.value.trim());
            ncCham = x;
            const nhomDu = [['Khu vực', ncTenKv], ['Loại mẫu', MoTaCore.nhomLoaiMau]].map(([n, f]) => [n, ScoringCore.duDieuKienTheo(x.points, x.kq.diem, f)]);
            const k = ncCham.kq, ten = ScoringCore.maHienThi, dem = (g) => k.diem.filter((d) => d.nhom_nc === g).length;
            const top = k.diem.filter((d) => d.xep_hang).sort((a, b) => a.xep_hang - b.xep_hang).slice(0, 30);
            ncHien(`<p><b>${k.n_r}/${k.n}</b> điểm đủ điều kiện xếp hạng (${ncPt(k.ty_le_du_dieu_kien)}); <b>${k.n_r_nc}</b> điểm có R_NC.
              ${k.bo_muc3 || k.bo_gieng ? `<br>Không chấm: ${k.bo_muc3} điểm định vị Mức 3, ${k.bo_gieng} điểm giếng khoan tự khai thác.` : ''}
              ${k.bo_cung_gia_tri.length ? `<br>Bỏ khỏi phép tính vì cùng một giá trị ở mọi điểm: ${k.bo_cung_gia_tri.map(ten).join(', ')}.` : ''}
              <br>${k.r_trung_r_nc ? 'Không có tiêu chí Độ bao phủ nên R trùng R_NC: không báo cáo tương quan giữa hai điểm số.' : `Tương quan Spearman giữa R và R_NC: ${k.rho_r_r_nc === null ? 'chưa tính được (dưới 3 điểm có cả hai điểm số hoặc các điểm bằng nhau)' : ncSo(k.rho_r_r_nc)}.`}
              <br>Bộ trọng số bỏ nhóm cấp nước: ${k.trong_so_bo_cap_nuoc ? 'có, khóa kèm để phân tích độ nhạy' : `không có, ${escapeHtml(k.ly_do_bo_cap_nuoc)}`}.
              <br>${ncDongNguong(k.nguong)}
              ${k.xr07_cach_do ? `<br>XR07 dùng ${k.xr07_cach_do === 'ty_le' ? 'tỷ lệ hộ dùng nước giếng (từ 70% số điểm có tỷ lệ)' : 'Có/Không cho mọi điểm (dưới 70% số điểm có tỷ lệ)'}.` : ''}
              ${k.xr08_khong_xet_man ? '<br>XR08 chỉ xét nguồn ô nhiễm, chưa xét xâm nhập mặn.' : ''}
              ${k.ty_le_du_dieu_kien < 0.7 ? '<br><b>Dưới 70%:</b> theo đề cương, phải báo cáo là kết quả về tính khả thi và thực hiện phương án dự phòng.' : ''}</p>
              <div class="table-responsive"><table class="table table-bordered"><thead><tr><th>Tiêu chí</th><th>Trọng số</th><th>Điểm có dữ liệu</th><th>Tỷ lệ</th><th>Dự kiến</th><th>Sau rà soát</th></tr></thead><tbody>
              ${k.tieu_chi.map((t) => `<tr><td>${escapeHtml(ten(t.ma))}</td><td>${ncSo(k.trong_so[t.ma])}</td><td>${t.n}</td><td>${ncPt(t.ty_le)}</td><td>${t.du_kien}</td><td>${t.chot === t.du_kien ? t.chot : `<b>${t.chot}</b>. ${escapeHtml(t.ly_do_chuyen)}`}</td></tr>`).join('')}</tbody></table></div>
              <div class="table-responsive"><table class="table table-bordered"><caption>Điểm đủ điều kiện xếp hạng</caption><thead><tr><th>Nhóm</th><th>Đủ điều kiện</th><th>Tổng số điểm</th><th>Tỷ lệ</th></tr></thead><tbody>
              ${nhomDu.map(([n, ds]) => `<tr><th colspan="4">${n}</th></tr>${ds.map((d) => `<tr><td>${escapeHtml(d.ten)}</td><td>${d.n}</td><td>${d.tong}</td><td>${ncPt(d.ty_le)}</td></tr>`).join('')}`).join('')}</tbody></table></div>
              <p>${k.jenks_r_nc ? `Ngưỡng Jenks của R_NC: ${k.jenks_r_nc.map((x) => ncSo(x)).join(' và ')}. Thấp ${dem('Thấp')}, trung bình ${dem('Trung bình')}, cao ${dem('Cao')} điểm; trùng cách chia tertile ${ncPt(k.khop_tertile)}.` : 'Không phân nhóm được: R_NC có dưới 3 giá trị khác nhau.'}
              ${k.chong_lan.length ? `<br><b>Tiêu chí chồng lấn (Spearman từ 0,8):</b> ${k.chong_lan.map((c) => `${ten(c.a)} và ${ten(c.b)} (${ncSo(c.rho, 2)})`).join('; ')}. Cần bỏ một tiêu chí theo quy tắc của đề cương rồi làm lại AHP trước khi khóa.` : ''}</p>
              ${top.length ? `<div class="table-responsive"><table class="table table-bordered"><caption>30 điểm có R cao nhất. Khoảng R: thay mọi giá trị thiếu bằng 0 rồi bằng 1; hai điểm có khoảng chồng nhau thì thứ hạng giữa chúng chưa chắc chắn.</caption><thead><tr><th>Hạng</th><th>Mã điểm</th><th>R</th><th>Khoảng R</th><th>Độ phủ</th><th>R_NC</th><th>Nhóm R_NC</th></tr></thead><tbody>
              ${top.map((d) => `<tr><td>${d.xep_hang}</td><td>${escapeHtml(d.diem_id)}</td><td>${ncSo(d.r)}</td><td>${ncSo(d.r_thap)}–${ncSo(d.r_cao)}</td><td>${ncPt(d.do_phu_r)}</td><td>${ncSo(d.r_nc)}</td><td>${d.nhom_nc || 'chưa đủ dữ liệu'}</td></tr>`).join('')}</tbody></table></div>` : ''}`);
          });
        }

        function ncXuatCsv() {
          return ncChay('Không xuất được', async () => {
            const { kq, points } = await ncTaiVaCham(), codes = kq.tieu_chi.map((t) => t.ma);
            await ncGhiCham(kq, 'Xuất số liệu đối chiếu');
            const cb = ScoringCore.chuanBiDiem(points, false, kq.xr07_cach_do || undefined), f = (v) => (v === null || v === undefined ? 'NA' : typeof v === 'number' ? v.toFixed(6) : v);
            const dong = kq.diem.map((d, i) => {
              const p = cb[i], tho = codes.map((c) => ScoringCore.getFeatureValue(p, ScoringCore.CRITERIA_MAP[c]));
              const chuan = codes.map((c) => ScoringCore.normalizeValue(c, ScoringCore.getRawValue(p, ScoringCore.CRITERIA_MAP[c]), kq.chuan_hoa));
              return [d.diem_id, d.ngoai_pham_vi || 'trong', ...tho.map(f), ...chuan.map(f), f(d.do_phu_r), f(d.r_thap), f(d.r_cao), f(d.r), d.xep_hang || 'NA', f(d.do_phu_nc), f(d.r_nc), d.nhom_nc || 'NA'];
            });
            const dau = [['# trong_so', ...codes.map((c) => kq.trong_so[c])], ['# bat_buoc', ...kq.bat_buoc.map(ScoringCore.maHienThi)], ['# jenks_r_nc', ...(kq.jenks_r_nc || ['NA'])], ['# xr08_khong_xet_man', kq.xr08_khong_xet_man],
              ['# nguong_m', ...Object.entries(kq.nguong).flat()], ['# xr07_cach_do', kq.xr07_cach_do || 'NA'], ['# bo_cung_gia_tri', ...(kq.bo_cung_gia_tri.length ? kq.bo_cung_gia_tri.map(ScoringCore.maHienThi) : ['NA'])],
              ['ma_diem', 'pham_vi', ...codes.map((c) => ScoringCore.maHienThi(c) + '_tho'), ...codes.map((c) => ScoringCore.maHienThi(c) + '_chuan'), 'do_phu_R', 'R_thap', 'R_cao', 'R', 'hang', 'do_phu_R_NC', 'R_NC', 'nhom_R_NC']];
            const link = document.createElement('a');
            link.href = URL.createObjectURL(new Blob(['\ufeff' + dau.concat(dong).map((r) => r.map((v) => PlannerCore.csvSafe(v)).join(',')).join('\n')], { type: 'text/csv;charset=utf-8' }));
            link.download = 'doi_chieu_diem_nguy_co_' + new Date().toISOString().slice(0, 10) + '.csv'; link.click();
          });
        }

        function ncKhoa() {
          return ncChay('Không thực hiện được', async () => {
            const k = await ncKhoaHienTai();
            if (k) {
              const h = await Swal.fire({ icon: 'warning', title: 'Hủy khóa?', input: 'textarea', inputLabel: 'Lý do (bắt buộc, được lưu vĩnh viễn cùng bản khóa cũ). Điểm R và R_NC đã lưu sẽ bị xóa.', showCancelButton: true, confirmButtonText: 'Hủy khóa', cancelButtonText: 'Giữ khóa',
                inputValidator: (v) => (v.trim().length < 10 ? 'Ghi lý do ít nhất 10 ký tự' : undefined) });
              if (!h.isConfirmed) return;
              await ncRpc('research_unlock', { p_lock: k.id, p_ly_do: h.value.trim() });
              showToast('success', 'Đã hủy khóa.');
            } else {
              if (!ncCham) throw new Error('cần chấm thử và xem kết quả trước khi khóa');
              const { kq, points, capNhat } = ncCham, chuaMuc = points.filter((p) => !p.muc_dinh_vi).length;
              if (chuaMuc) throw new Error(`còn ${chuaMuc} điểm chưa xếp mức định vị: bấm nút Mức định vị để xếp theo Bảng 2.6 của đề cương`);
              if (kq.chong_lan.length) throw new Error('còn tiêu chí chồng lấn chưa xử lý');
              if (!kq.jenks_r_nc) throw new Error('chưa phân được 3 nhóm R_NC');
              const h = await Swal.fire({ icon: 'warning', title: 'Khóa tiêu chí và trọng số?', input: 'text', inputLabel: `${ncDongNguong(kq.nguong)} Sau khi khóa không sửa được phiếu, tiêu chí, trọng số và thuộc tính. ${kq.n_r}/${kq.n} điểm có R. Ghi tên những người tham dự:`, showCancelButton: true, confirmButtonText: 'Khóa', cancelButtonText: 'Để sau',
                inputValidator: (v) => (v.trim().length < 3 ? 'Ghi tên người tham dự' : undefined) });
              if (!h.isConfirmed) return;
              const { diem, ...payload } = kq;
              await ncRpc('research_lock', { p_dataset: NC_BO, p_payload: { ...payload, nguong_kamet: AHPCore.NGUONG, phien_ban: { scoring_core: 'spec036' } }, p_diem: diem, p_nguoi_tham_du: h.value.trim(), p_cap_nhat: capNhat });
              ncCham = null; showToast('success', 'Đã khóa tiêu chí và trọng số.');
            }
            setTimeout(ncHienKhoa);
          });
        }

        /**
         * SPEC-018 đợt 3 (mục 4.8, 4.9): lớp ranh XR08 và kiểm chứng sau khi khóa.
         * Điểm nguy cơ do ScoringCore tính, thống kê do stats_core.py tính; ở đây chỉ đọc, gọi, hiện.
         */
        const NC_LOAI_LOP = { khu_cong_nghiep: 'Khu công nghiệp', bai_chon_lap: 'Bãi chôn lấp', nghia_trang: 'Nghĩa trang' };
        const NC_TT_LOP = { cho_duyet: 'chờ rà', dung: 'dùng', loai: 'bỏ' };
        let ncKiem = null; // kết quả kiểm chứng gần nhất, để xuất đối chiếu
        async function ncBangLop() {
          const ds = await ncRpc('research_lop_xem', { p_dataset: NC_BO }), cho = ds.filter((d) => d.trang_thai === 'cho_duyet').length;
          ncHien(!ds.length ? 'Chưa nạp lớp ranh nào cho XR08.' : `<p>${ds.length} vùng từ OpenStreetMap (© OpenStreetMap contributors, ODbL), <b>${cho}</b> vùng chờ rà. Đối chiếu tên với danh mục khu công nghiệp chính thức.
            XR08 chỉ được tính khi không còn vùng chờ rà và có ít nhất một khu công nghiệp được dùng.</p>
            <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:10px"><button class="btn-execute" onclick="ncDuyetLop('dung')">Dùng vùng đã chọn</button><button class="btn-secondary" style="margin:0" onclick="ncDuyetLop('loai')">Bỏ vùng đã chọn</button></div>
            <div class="table-responsive"><table class="table table-bordered"><thead><tr><th><input type="checkbox" aria-label="Chọn tất cả" onchange="document.querySelectorAll('.nc-lop').forEach((o) => { o.checked = this.checked; })"></th><th>Loại</th><th>Tên</th><th>Diện tích (ha)</th><th>Điểm trong 1.000 m</th><th>Trạng thái</th><th>Bản đồ</th></tr></thead><tbody>
            ${ds.map((d) => `<tr><td><input type="checkbox" class="nc-lop" value="${escapeHtml(d.id)}" aria-label="Chọn ${escapeHtml(d.ten || d.id)}"></td><td>${NC_LOAI_LOP[d.loai]}</td><td>${escapeHtml(d.ten || 'không có tên')}</td><td>${ncSo(d.dien_tich_ha, 1)}</td><td>${Number(d.so_diem)}</td><td>${NC_TT_LOP[d.trang_thai]}</td><td><a href="https://www.openstreetmap.org/${escapeHtml(d.id)}" target="_blank" rel="noopener">Xem</a></td></tr>`).join('')}</tbody></table></div>`);
        }
        function ncLop() { return ncChay('Không đọc được lớp ranh', ncBangLop); }
        function ncDuyetLop(tt) {
          return ncChay('Không lưu được', async () => {
            const ids = [...document.querySelectorAll('.nc-lop')].filter((o) => o.checked).map((o) => o.value);
            if (!ids.length) throw new Error('chưa chọn vùng nào');
            const n = await ncRpc('research_lop_duyet', { p_ids: ids, p_trang_thai: tt });
            ncCham = null; showToast('success', `Đã cập nhật ${n} vùng. Cần tính lại tiêu chí từ bản đồ.`);
            await ncBangLop();
          });
        }

        // Mức định vị (Bảng 2.6 đề cương, mục 4.10): tải tệp, nhóm điền mức và căn cứ, nạp lại. Mức tự nhận từ câu trả lời của đơn vị cấp nước (mục 4.11);
        // admin bấm nhận theo bản đồ hoặc nạp tệp cho điểm phải xử lý riêng.
        const ncChoBanDo = (d) => !d.muc && d.ban_do === 'phu_hop' && (!d.xac_nhan || d.xac_nhan === 'Chưa kiểm tra được');
        async function ncBangDinhVi() {
          const ds = await ncRpc('research_dinh_vi_xem', { p_dataset: NC_BO }), dem = (m) => ds.filter((d) => d.muc === m).length, n12 = dem(1) + dem(2);
          const nguon = (k) => ds.filter((d) => d.nguon === k).length, tra = ds.filter((d) => d.xac_nhan).length, bd = ds.filter(ncChoBanDo).length, xem = ds.filter((d) => !d.muc && d.xac_nhan && d.xac_nhan !== 'Chưa kiểm tra được');
          ncHien(`<p>${ds.length} điểm: Mức 1 <b>${dem(1)}</b>, Mức 2 <b>${dem(2)}</b>, Mức 3 <b>${dem(3)}</b>, chưa xếp <b>${dem(null)}</b>. Đạt Mức 1 hoặc 2: ${ds.length ? ncPt(n12 / ds.length) : 'chưa có điểm'} (mục tiêu từ 90%).</p>
            <ul><li>Mức 1: GPS tại vòi hoặc khớp chính xác địa chỉ.</li><li>Mức 2: đúng đoạn đường và đúng phường, sai số không quá 200 m.</li><li>Mức 3: tâm đơn vị hành chính, ngoài ranh giới hoặc sai số lớn; bị loại khỏi kiểm chứng.</li></ul>
            <p>Theo câu trả lời của đơn vị cấp nước: <b>${nguon('don_vi')}</b>; theo đối chiếu bản đồ: <b>${nguon('ban_do')}</b>; do nhóm xếp: <b>${nguon('nhom')}</b>. Đơn vị đã trả lời ${tra}/${ds.length} điểm trên trang Data_2026; mức được cập nhật mỗi sáng.</p>
            ${bd ? `<p><button class="btn-secondary" style="margin:0" onclick="ncNhanBanDo()"><i class="fa-solid fa-map-pin"></i> Nhận Mức 2 cho ${bd} điểm khớp bản đồ</button></p>` : ''}
            ${xem.length ? `<div class="table-responsive"><table class="table table-bordered"><caption>${xem.length} điểm cần xem: đơn vị báo sai, hoặc báo đúng nhưng bản đồ cho thấy lệch</caption><thead><tr><th>Mã điểm</th><th>Địa chỉ</th><th>Đơn vị trả lời</th><th>Đối chiếu bản đồ</th></tr></thead><tbody>${xem.map((d) => `<tr><td>${escapeHtml(d.diem_id)}</td><td>${escapeHtml(d.dia_chi || '')}</td><td>${escapeHtml(d.xac_nhan)}</td><td>${escapeHtml(d.ban_do_mo_ta || 'chưa đối chiếu')}</td></tr>`).join('')}</tbody></table></div>` : ''}
            <p>Điểm phải xử lý riêng: tải tệp, điền hai cột "Mức định vị" và "Căn cứ", rồi nạp lại. Để trống mức nếu chưa có căn cứ. Không sửa mã điểm, tọa độ và hai cột "lúc tải tệp". Phải xếp đủ mới khóa được.</p>
            <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center"><button class="btn-secondary" style="margin:0" onclick="ncTaiDinhVi()"><i class="fa-solid fa-file-excel"></i> Tải tệp Excel</button>
            <label>Tệp đã điền: <input type="file" id="nc-dv-tep" accept=".xlsx"></label><button class="btn-execute" onclick="ncNapDinhVi()">Nạp mức định vị</button></div>`);
        }
        function ncDinhVi() { return ncChay('Không đọc được mức định vị', ncBangDinhVi); }
        function ncNhanBanDo() {
          return ncChay('Không ghi được', async () => {
            const h = await Swal.fire({ icon: 'question', title: 'Nhận Mức 2 theo bản đồ?', text: 'Áp dụng cho điểm đơn vị chưa trả lời, tọa độ đúng phường và cách đường cùng tên không quá 200 m trên bản đồ công khai. Khi đơn vị trả lời, câu trả lời đó được ưu tiên.', showCancelButton: true, confirmButtonText: 'Nhận', cancelButtonText: 'Hủy' });
            if (!h.isConfirmed) return;
            const n = await ncRpc('research_dinh_vi_ban_do', { p_dataset: NC_BO });
            ncCham = null; showToast('success', `Đã nhận Mức 2 cho ${n} điểm.`);
            await ncBangDinhVi();
          });
        }
        function ncTaiDinhVi() {
          return ncChay('Không tải được tệp', async () => {
            const [ds] = await Promise.all([ncRpc('research_dinh_vi_xem', { p_dataset: NC_BO }), loadLib('xlsx')]);
            const ws = XLSX.utils.json_to_sheet(ds.map((d) => ({ 'Mã điểm': d.diem_id, 'Địa chỉ': PlannerCore.csvSafe(d.dia_chi || ''), 'Vĩ độ': Number(d.lat), 'Kinh độ': Number(d.lng), 'Mức định vị': d.muc, 'Căn cứ': d.can_cu, 'Mức lúc tải tệp': d.muc, 'Căn cứ lúc tải tệp': d.can_cu, 'Đơn vị trả lời': PlannerCore.csvSafe(d.xac_nhan || ''), 'Đối chiếu bản đồ': d.ban_do_mo_ta, 'Mở bản đồ': `https://www.google.com/maps?q=${d.lat},${d.lng}` })));
            ws['!cols'] = [12, 55, 14, 14, 12, 50, 14, 20, 40, 50, 50].map((wch) => ({ wch }));
            const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Muc_dinh_vi');
            XLSX.writeFile(wb, 'muc_dinh_vi_2026_' + new Date().toISOString().slice(0, 10) + '.xlsx');
          });
        }
        function ncNapDinhVi() {
          return ncChay('Không nạp được', async () => {
            const f = document.getElementById('nc-dv-tep').files[0];
            if (!f) throw new Error('chưa chọn tệp');
            await loadLib('xlsx');
            const wb = XLSX.read(await f.arrayBuffer()), ws = wb.Sheets.Muc_dinh_vi;
            if (!ws) throw new Error('tệp không có trang Muc_dinh_vi');
            const { dong, loi, trong } = ScoringCore.docDinhVi(XLSX.utils.sheet_to_json(ws, { defval: null, blankrows: true }));
            if (loi.length) throw new Error(`${loi.length} dòng sai, chưa ghi gì: ${loi.slice(0, 5).join('; ')}`);
            if (!dong.length) throw new Error('tệp chưa có dòng nào được xếp mức mới');
            const dem = (m) => dong.filter((d) => d.muc === m).length;
            const h = await Swal.fire({ icon: 'question', title: `Ghi mức cho ${dong.length} điểm?`, text: `Mức 1: ${dem(1)}, Mức 2: ${dem(2)}, Mức 3: ${dem(3)}. ${trong} dòng để trống hoặc không sửa được bỏ qua.`, showCancelButton: true, confirmButtonText: 'Ghi', cancelButtonText: 'Hủy' });
            if (!h.isConfirmed) return;
            const r = await ncRpc('research_dinh_vi_nap', { p_dataset: NC_BO, p_dong: dong });
            ncCham = null; showToast('success', `Đã đổi ${r.doi} điểm, còn ${r.con_trong} điểm chưa xếp mức.`);
            await ncBangDinhVi();
          });
        }

        // Phụ lục 9 của đề cương: biên bản khóa, lập từ những gì máy chủ đã ghi. Ô nào hệ thống không biết thì nêu rõ là nhóm tự ghi.
        async function ncBienBan(lockId) {
          const [{ data: l, error: e1 }, nk, { data: huy, error: e4 }] = await Promise.all([
            supabaseClient.from('research_locks').select('*').eq('id', lockId).maybeSingle(),
            fetchAllRows('research_nhat_ky_cham', 'luc, nguoi, bam_trong_so, so_diem_r, ghi_chu', (q) => q.eq('dataset_id', NC_BO).order('id')),
            supabaseClient.from('research_locks').select('locked_at, huy_luc, huy_boi, ly_do_huy, outcome_opened_at').eq('dataset_id', NC_BO).not('huy_luc', 'is', null).order('locked_at'),
          ]);
          if (e1 || e4) throw e1 || e4;
          let kq = null, ra = []; // kết quả kiểm chứng gần nhất của đúng bản khóa này; chưa mở thì không đọc kết luận đã rà
          if (l.outcome_opened_at) {
            ra = await fetchAllRows('research_ra_ket_luan', 'sample_code, truoc, sau, nguoi_ra, can_cu, luc', (q) => q.eq('dataset_id', NC_BO).order('id'));
            const { data: run, error } = await supabaseClient.from('analysis_runs').select('ket_qua_kiem_dinh').like('mo_ta', 'Nghiên cứu 2026 - Kiểm chứng%').eq('ket_qua_kiem_dinh->khoa->>id', lockId).order('run_time', { ascending: false }).limit(1);
            if (error) throw error;
            kq = run && run[0] && run[0].ket_qua_kiem_dinh;
            if (kq && kq.so_ket_luan_ra !== ra.length) kq = null; // có kết luận được rà sau khi lần chạy cuối đọc kết cục: số cũ không còn đúng (bảng này chỉ thêm, không xóa)
          }
          const k = l.payload.payload, e = escapeHtml, ten = (m) => e(ScoringCore.maHienThi(m)), luc = (t) => new Date(t).toLocaleString('vi-VN'), c = kq && kq.chinh, tuGhi = '<i>Nhóm nghiên cứu ghi</i>', chuaMo = 'Chưa mở kết quả', chuaChay = l.outcome_opened_at ? 'Chưa chạy kiểm chứng với kết luận hiện tại' : chuaMo;
          const moi = k.tieu_chi.filter((t) => t.du_kien === 'BB'), doi = moi.filter((t) => t.chot !== 'BB'), du = ScoringCore.duDieuKienTheo;
          const diemTen = (await fetchAllRows('research_points', 'diem_id, ma_xa, loai_mau, muc_dinh_vi', (q) => q.eq('dataset_id', NC_BO).order('diem_id'))), theo = Object.fromEntries(l.payload.diem.map((d) => [d.diem_id, d]));
          const kv = du(diemTen, diemTen.map((p) => theo[p.diem_id] || {}), ncTenKv);
          const tl = (ds) => ds.map((x) => `${e(x.ten || ncTenKv({ ma_xa: x.ma }))} ${ncPt(x.ty_le)}`).join('; ');
          const dong = [
            ['Ngày khóa', luc(l.locked_at)],
            ['Người lập biên bản và người tham dự', `${e(l.nguoi_lap)}; ${e(l.nguoi_tham_du)}`],
            ['Tên tệp tiêu chí – trọng số – ngưỡng chuẩn hóa', `Bản khóa ${e(l.id)} lưu trên hệ thống`],
            ['Mã băm của tệp (SHA-256)', e(l.sha256)],
            ['Tiêu chí bắt buộc sau phân loại lại', `${k.bat_buoc.map(ten).join(', ') || 'Không có'}.${doi.length ? ` Chuyển sang tùy chọn: ${doi.map((t) => `${ten(t.ma)} (${e(t.ly_do_chuyen)})`).join('; ')}.` : ''}`],
            ['Tỷ lệ điểm có dữ liệu của từng tiêu chí, chung và theo khu vực', k.tieu_chi.map((t) => `${ten(t.ma)}: ${ncPt(t.ty_le)} (${tl(t.khu_vuc)})`).join('<br>')],
            ['Tỷ lệ điểm đủ điều kiện xếp hạng', `${ncPt(k.ty_le_du_dieu_kien)} (${tl(kv)})`],
            ['Tiêu chí bị bỏ khỏi phép tính vì có cùng một giá trị', k.bo_cung_gia_tri.map(ten).join(', ') || 'Không có'],
            ['Điểm không chấm', `${k.bo_muc3} điểm định vị Mức 3; ${k.bo_gieng} điểm giếng khoan tự khai thác`],
            ['Ngưỡng dùng cho XR02, XR08, HQ02', ncDongNguong(k.nguong)],
            ['Giá trị nhỏ nhất, lớn nhất dùng chuẩn hóa', Object.entries(k.chuan_hoa).map(([m, v]) => `${ten(m)}: ${ncSo(v.min, 2)} đến ${ncSo(v.max, 2)}`).join('; ') || 'Không có tiêu chí liên tục'],
            ['Ngưỡng Jenks của R_NC', k.jenks_r_nc.map((v) => ncSo(v)).join('; ')],
            ['Trọng số bỏ nhóm cấp nước', k.trong_so_bo_cap_nuoc ? Object.entries(k.trong_so_bo_cap_nuoc).map(([m, v]) => `${ten(m)} ${ncSo(v, 4)}`).join('; ') : `Không có, ${e(k.ly_do_bo_cap_nuoc)}`],
            ['Danh sách mẫu: mã băm', e(l.bam_mau || 'Bản khóa này chưa có mã băm')],
            ['Bảng ngưỡng quy chuẩn: mã băm', e(l.bam_nguong || 'Bản khóa này chưa có mã băm')],
            ['Nhật ký các lần chấm điểm trước khi khóa', (() => { const t = (nk || []).filter((x) => x.luc <= l.locked_at); return `${t.length} lần${t.length ? '<br>' : ''}${t.map((x) => `${luc(x.luc)}, ${e(x.nguoi)}: ${e(x.ghi_chu)}; ${x.so_diem_r} điểm có R; mã băm trọng số ${e(x.bam_trong_so.slice(0, 12))}`).join('<br>')}`; })()],
            ['Phiên bản công cụ tính', e(Object.entries(k.phien_ban || {}).map(([a, b]) => `${a} ${b}`).join('; ') || 'Không ghi')],
            ['Kết quả đối chiếu hai lần tính', tuGhi],
            ['Người tách và giữ tệp kết cục; xác nhận không truy cập cột kết cục trước khi khóa', tuGhi],
            ['Ngày mở cột kết cục và người mở', l.outcome_opened_at ? `${luc(l.outcome_opened_at)}, ${e(l.outcome_opened_by)}` : chuaMo],
            ['Mẫu có kết luận K/Đ không khớp và kết luận sau khi rà', l.outcome_opened_at ? (ra || []).map((x) => `${e(x.sample_code)}: trước ${e(x.truoc || 'trống')}, sau ${e(x.sau)}; ${e(x.nguoi_ra)}, ${luc(x.luc)}; căn cứ: ${e(x.can_cu)}`).join('<br>') || 'Không có mẫu nào đã rà' : chuaMo],
            ['Số điểm không đạt / tổng số điểm trong phân tích chính; số điểm không đạt bị loại do thiếu dữ liệu', c ? `${c.n_khong_dat} / ${c.n}; ${c.n_khong_dat_bi_loai}` : chuaChay],
            ['Mức kết luận áp dụng', c ? `${c.muc} điểm không đạt` : chuaChay],
            ['AUC; khoảng tin cậy theo hai cách; kết luận', c ? `${c.auc === undefined ? 'Không tính AUC' : `${ncSo(c.auc)}; ${ncKhoang(c)}`}. ${NC_KET_LUAN[c.ket_luan]}` : chuaChay],
            ['Bản khóa đã hủy, lý do', (huy || []).map((x) => `Khóa ${luc(x.locked_at)}, hủy ${luc(x.huy_luc)} bởi ${e(x.huy_boi)}${x.outcome_opened_at ? ' (<b>sau khi đã mở kết quả</b>)' : ''}: ${e(x.ly_do_huy)}`).join('<br>') || 'Không có'],
          ];
          return `<div class="table-responsive"><table id="nc-bien-ban" class="table table-bordered"><caption>Biên bản khóa (Bảng P9.1)</caption><thead><tr><th style="width:34%">Nội dung</th><th>Ghi nhận</th></tr></thead><tbody>${dong.map(([a, b]) => `<tr><td>${a}</td><td style="word-break:break-word">${b}</td></tr>`).join('')}</tbody></table></div>
            <button class="btn-secondary" style="margin:0" onclick="exportTableCSV('nc-bien-ban', 'bien_ban_khoa')"><i class="fa-solid fa-file-csv"></i> Xuất biên bản khóa</button>${ra.length ? NC_NUT_SUA : ''}`;
        }

        // Bản đồ từ điểm đã khóa: xem được ngay sau khi khóa, không đọc kết cục
        const NC_MAU = { Thấp: '#2e7d32', 'Trung bình': '#ef6c00', Cao: '#c62828' };
        const ncHtmlBanDo = (id, ten, mau) => `<h5>${ten}</h5><p>${Object.entries({ ...mau, 'không có điểm số': '#757575' }).map(([t, m]) => `<span style="color:${m}">●</span> ${t}`).join(' &nbsp; ')}</p><div id="${id}" style="height:420px;margin-bottom:12px"></div>`;
        function ncVeBanDo(id, points, diem, nhom, mau) {
          const map = L.map(id).setView([10.78, 106.7], 10);
          L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OpenStreetMap contributors' }).addTo(map);
          points.forEach((q, i) => { const d = diem[i]; L.circleMarker([Number(q.lat), Number(q.lng)], { radius: 6, weight: 1, color: '#fff', fillOpacity: 0.9, fillColor: mau[nhom[i]] || '#757575' }).bindPopup(`${escapeHtml(d.diem_id)}<br>R: ${ncSo(d.r)}, hạng ${d.xep_hang || 'thiếu'}<br>R_NC: ${ncSo(d.r_nc)}, nhóm ${d.nhom_nc || 'thiếu dữ liệu'}`).addTo(map); });
        }
        function ncBanDoKhoa() {
          return ncChay('Không vẽ được bản đồ', async () => {
            const k = await ncKhoaHienTai();
            if (!k) throw new Error('chưa khóa tiêu chí và trọng số');
            const { points, dn } = await ncDoiChieuKhoa(k.id), diem = dn.goc.diem;
            const tu = ScoringCore.rankAndGroupByQuartile(diem.map((d) => ({ point_code: d.diem_id, R: d.r }))).map((d) => d.nhom_uu_tien);
            ncHien(ncHtmlBanDo('nc-ban-do-r', 'Ưu tiên giám sát theo R (bốn nhóm theo tứ phân vị)', RISK_GROUP_COLORS) + ncHtmlBanDo('nc-ban-do', 'Nguy cơ theo R_NC (ba nhóm Jenks)', NC_MAU));
            ncVeBanDo('nc-ban-do-r', points, diem, tu, RISK_GROUP_COLORS); ncVeBanDo('nc-ban-do', points, diem, diem.map((d) => d.nhom_nc), NC_MAU);
          });
        }

        const NC_NUT_SUA = '<p><button class="btn-secondary" style="margin:0" onclick="ncSuaRa()"><i class="fa-solid fa-pen"></i> Sửa kết luận đã rà</button></p>';
        // SPEC-036 (5.3): mẫu có K/Đ lệch với từng thông số phải rà theo phiếu gốc TRƯỚC khi phân tích. Màn hình này không có R, R_NC.
        let ncLech = [];
        async function ncLechKetLuan() {
          const [{ data: b, error }, ma] = await Promise.all([supabaseClient.rpc('research_mo_ta_b', { p_dataset: NC_BO }), fetchAllRows('research_dataset_samples', 'sample_code, diem_id', (q) => q.eq('dataset_id', NC_BO).order('sample_code'))]);
          if (error) throw error;
          const theo = {}; ma.forEach((m) => { (theo[m.diem_id] = theo[m.diem_id] || []).push(m.sample_code); });
          // thứ tự mẫu trong cùng một điểm giống nhau ở hai nguồn: cả hai xếp theo mã mẫu
          const dem = {}; const ten = new Map([...b.ket_qua].sort((x, y) => x.stt - y.stt).map((k) => [k.stt, (theo[k.diem_id] || [])[(dem[k.diem_id] = (dem[k.diem_id] || 0) + 1) - 1]]));
          return MoTaCore.doiChieuKetLuan(b.ket_qua, b.nguong).map((x) => ({ ...x, mau: ten.get(x.stt) }));
        }
        const ncFormLech = () => `<label>Người rà <input id="nc-ra-nguoi" type="text" maxlength="200" /></label>
            <div class="table-responsive"><table class="table table-bordered"><thead><tr><th>Mã mẫu</th><th>Mã điểm</th><th>Kết luận đang ghi</th><th>Theo thông số</th><th>Thông số ngoài ngưỡng</th><th>Kết luận cuối</th><th>Căn cứ</th></tr></thead><tbody>
            ${ncLech.map((x, i) => `<tr><td>${escapeHtml(x.mau)}</td><td>${escapeHtml(x.diem_id)}</td><td>${escapeHtml(x.goc || 'trống')}${x.da_ra ? `; đã rà thành ${escapeHtml(x.cuoi)}` : ''}</td><td>${x.theo_thong_so}</td><td>${x.ngoai.map((t) => `${escapeHtml(t.ma)} = ${escapeHtml(t.gia_tri)}`).join(', ') || 'không có'}${x.khong_doc ? `; ${x.khong_doc} thông số không đọc được giá trị` : ''}</td>
              <td><select id="nc-ra-${i}" aria-label="Kết luận cuối của mẫu ${escapeHtml(x.mau)}"><option value="">${x.da_ra ? 'Giữ nguyên' : 'Chưa rà'}</option><option value="Đ">Đ (đạt)</option><option value="K">K (không đạt)</option></select></td><td><input id="nc-ra-cc-${i}" type="text" maxlength="500" aria-label="Căn cứ của mẫu ${escapeHtml(x.mau)}" /></td></tr>`).join('')}</tbody></table></div>
            <button class="btn-execute" onclick="ncLuuRa()">Lưu kết luận</button>`;
        function ncSuaRa() {
          return ncChay('Không đọc được kết luận đã rà', async () => {
            const ds = (await ncLechKetLuan()).filter((x) => x.da_ra);
            if (!ds.length) throw new Error('chưa có kết luận nào được rà');
            ncBangLech(ds, true);
          });
        }
        function ncBangLech(ds, sua) {
          ncLech = sua ? ds : ds.filter((x) => !x.da_ra);
          ncHien(sua ? `<h5>Sửa kết luận đã rà</h5><p>Chỉ chọn lại ở mẫu cần sửa. Kết luận trước vẫn được giữ trong biên bản, kết luận mới nhất có hiệu lực. Sửa xong phải chạy lại kiểm chứng.</p>` + ncFormLech() : `<h5>Rà kết luận trước khi kiểm chứng</h5>
            <p><b>${ncLech.length}</b> mẫu có kết luận ghi trong dữ liệu không khớp với kết quả từng thông số theo bảng ngưỡng đã khóa. Người rà xem phiếu kết quả gốc và không xem R, R_NC. Chưa rà hết thì chưa chạy kiểm chứng.</p>` + ncFormLech());
        }
        function ncLuuRa() {
          return ncChay('Không lưu được kết luận', async () => {
            const v = (id) => String(document.getElementById(id).value || '').trim(), nguoi = v('nc-ra-nguoi');
            const dong = ncLech.map((x, i) => ({ dataset_id: NC_BO, sample_code: x.mau, sau: v('nc-ra-' + i), nguoi_ra: nguoi, can_cu: v('nc-ra-cc-' + i) })).filter((d) => d.sau);
            if (!dong.length) throw new Error('chưa chọn kết luận cho mẫu nào');
            if (nguoi.length < 3) throw new Error('chưa ghi tên người rà');
            const thieu = dong.find((d) => d.can_cu.length < 5);
            if (thieu) throw new Error(`mẫu ${thieu.sample_code} chưa ghi căn cứ (ít nhất 5 ký tự)`);
            const h = await Swal.fire({ icon: 'warning', title: `Lưu kết luận của ${dong.length} mẫu?`, text: 'Kết luận được lưu vĩnh viễn cùng tên người rà và căn cứ, không sửa hay xóa được.', showCancelButton: true, confirmButtonText: 'Lưu', cancelButtonText: 'Xem lại' });
            if (!h.isConfirmed) return;
            const { error } = await supabaseClient.from('research_ra_ket_luan').insert(dong);
            if (error) throw error;
            showToast('success', `Đã lưu kết luận của ${dong.length} mẫu.`);
            // người rà không xem R, R_NC: không tự chạy kiểm chứng trên màn hình này
            const con = await ncLechKetLuan();
            if (con.some((y) => !y.da_ra)) ncBangLech(con); else ncHien('<p>Đã rà hết các mẫu lệch. Người phụ trách phân tích bấm <b>Mở kết quả và kiểm chứng</b> để chạy tiếp.</p>' + NC_NUT_SUA);
          });
        }

        // Tính lại phải trùng bản khóa, nếu không thì dữ liệu hoặc công thức đã đổi. Không đọc kết cục: gọi TRƯỚC khi mở.
        async function ncDoiChieuKhoa(lockId) {
          const [points, { data: l, error }] = await Promise.all([
            fetchAllRows('research_points', '*', (q) => q.eq('dataset_id', NC_BO).order('diem_id')),
            supabaseClient.from('research_locks').select('payload').eq('id', lockId).maybeSingle(),
          ]);
          if (error) throw error;
          const khoa = l.payload.payload, daKhoa = {};
          l.payload.diem.forEach((d) => { daKhoa[d.diem_id] = d; });
          const dn = ScoringCore.phuongAnDoNhay(points, khoa);
          const lech = dn.goc.diem.filter((d) => { const k = daKhoa[d.diem_id]; return !k || (d.r_nc === null) !== (k.r_nc === null) || Math.abs(d.r_nc - k.r_nc) > 1e-6 || d.nhom_nc !== k.nhom_nc || (d.r === null) !== (k.r === null) || Math.abs(d.r - k.r) > 1e-6; });
          if (lech.length || dn.goc.diem.length !== l.payload.diem.length) throw new Error(`điểm tính lại không trùng bản khóa (${lech.length} điểm lệch). Không chạy kiểm chứng.`);
          return { points, khoa, dn };
        }

        async function ncChayKiemChung(mo, { points, khoa, dn }) {
          const theo = {}, S = ScoringCore;
          mo.diem.forEach((d) => { theo[d.diem_id] = d; });
          if (points.some((p) => !theo[p.diem_id])) throw new Error('kết cục trả về thiếu điểm của bộ dữ liệu. Không chạy kiểm chứng.');
          const cb = S.chuanBiDiem(points, false, khoa.xr07_cach_do || undefined), codes = Object.keys(khoa.trong_so).filter((c) => /^(KN|HQ)/.test(c)).sort();
          const vao = points.map((p, i) => {
            const k = theo[p.diem_id], bien = {};
            codes.forEach((c) => { const v = S.getFeatureValue(cb[i], S.CRITERIA_MAP[c]); bien[S.maHienThi(c)] = v === null ? null : Number(v); });
            return { cum: p.ma_xa, nhom: dn.goc.diem[i].nhom_nc, r_nc: dn.goc.diem[i].r_nc, khong_dat: k.khong_dat, khong_dat_gop: k.khong_dat_gop_dot_xuat, khong_dat_mau_dau: k.khong_dat_mau_dau, n_mau: k.n_mau, du_nhom_a: k.du_nhom_a, khong_dat_nhom_a: k.khong_dat_nhom_a, muc_dinh_vi: p.muc_dinh_vi, giap_ranh: p.giap_ranh, bien };
          });
          const kq = await runStatsInBrowser({ che_do: 'nghien_cuu', points: vao, phuong_an: dn.phuong_an, alpha: 0.05, bootstrap_n: 2000, random_state: 42 }, (t) => ncHien(escapeHtml(t)));
          const giu = dn.phuong_an.filter((p) => p.giu_hang);
          kq.trong_so.forEach((t) => { const x = giu.filter((p) => Math.round(p.muc) === t.muc).map((p) => p.giu_hang); if (x.length) { const sp = x.map((o) => o.spearman).filter(Number.isFinite); t.spearman_thap = sp.length ? Math.min(...sp) : null; t.giu_top20_thap = Math.min(...x.map((o) => o.giu_top20)); } });
          kq.on_dinh = [['Khu vực', ncTenKv], ['Loại mẫu', MoTaCore.nhomLoaiMau]].map(([nhom, f]) => ({ nhom, dong: S.onDinhTheo(points, dn.goc.diem, dn.phuong_an, f) })); // đề cương, mục hạn chế rò rỉ thông tin (v)
          Object.assign(kq, { khoa: { id: mo.lock_id, sha256: mo.sha256, mo_luc: mo.mo_luc }, bo_sung: mo.bo_sung, xr08_khong_xet_man: !!khoa.xr08_khong_xet_man });
          return { kq, points, vao, dn };
        }

        const NC_KET_LUAN = {
          thieu_du_lieu: 'Không có điểm nào vừa có kết cục vừa có R_NC: chưa kiểm chứng được.',
          mot_lop: 'Mọi điểm đều không đạt: không tính được AUC.',
          mo_ta: 'Không có điểm không đạt: chỉ mô tả phân bố R_NC, không tính AUC.',
          khong_ket_luan: 'Dưới 10 điểm không đạt: báo cáo số liệu nhưng <b>không kết luận</b> về khả năng phân biệt từ bộ dữ liệu này.',
          co_tin_hieu: 'Từ 10 điểm không đạt, mức thăm dò: <b>có tín hiệu</b> R_NC phân biệt được điểm không đạt.',
          nguoc_chieu: 'Từ 10 điểm không đạt, mức thăm dò: kết quả <b>ngược chiều</b> giả thuyết. Xem AUC riêng nhóm Khả năng xảy ra và nhóm Hậu quả để tìm nguồn gốc.',
          chua_xac_dinh: 'Từ 10 điểm không đạt, mức thăm dò: <b>chưa xác định</b> được R_NC có phân biệt điểm không đạt hay không.',
        };
        const ncKc = (c, f = ncSo) => (c && c[0] !== null ? `${f(c[0])} đến ${f(c[1])}` : 'không tính được');
        const ncKhoang = (x) => (x.ly_do_ktc ? `không có khoảng tin cậy vì ${escapeHtml(x.ly_do_ktc)}` : `KTC 95% ${ncKc(x.ci95)} (bootstrap cụm), ${ncKc(x.ci95_hm)} (Hanley–McNeil)`);
        // Bảng 3.8 và 3.9 đúng khung đề cương. Chỉ số nào không có giá trị thì ô ghi lý do, không để trắng
        function ncBang38({ kq }) {
          const p = kq.phu, ld = p.ly_do || {}, n = (t) => (p.nhom || []).find((g) => g.nhom === t), o = (k, x) => (p[k] ? `${p[k].p_hien} (${x})` : `không tính, ${escapeHtml(ld[k])}`);
          const cot = { Cao: o('so_sanh_nhom', `kiểm định chung, ${p.so_sanh_nhom && p.so_sanh_nhom.phep}`), 'Trung bình': o('xu_huong', `xu hướng Cochran–Armitage${p.xu_huong && p.xu_huong.p_chinh_xac !== null ? ', chính xác' : ''}`), Thấp: '—' };
          return ['Cao', 'Trung bình', 'Thấp'].map((t) => { const g = n(t); return [t, g ? g.n : 0, g ? `${g.khong_dat} (${ncPt(g.ty_le)})` : 'không có điểm', cot[t]]; });
        }
        function ncBang39({ kq, points, dn }) {
          const c = kq.chinh, p = kq.phu, ld = p.ly_do || {}, e = escapeHtml, G = dn.goc, dn0 = (ma) => kq.do_nhay.find((x) => x.ma === ma);
          const a = (x) => (!x ? 'không có trong kết quả' : x.ly_do ? (x.ly_do.startsWith('không áp dụng') ? e(x.ly_do) : `không tính, ${e(x.ly_do)}`) : x.or_r_nc_moi_0_1 !== undefined ? `OR ${ncSo(x.or_r_nc_moi_0_1, 2)} cho mỗi 0,1 điểm R_NC; p ${ncSo(x.p)}` : `${ncSo(x.auc)}; ${ncKhoang(x)}; ${x.n_khong_dat}/${x.n} điểm không đạt`);
          const ph = G.diem.filter((d) => !d.ngoai_pham_vi).map((d) => d.do_phu_r).sort((x, y) => x - y), gv = ph.length % 2 ? ph[(ph.length - 1) / 2] : (ph[ph.length / 2 - 1] + ph[ph.length / 2]) / 2;
          const rieng = ['mau_dau', 'bang', 'gop_dot_xuat'], co = (k, f) => (p[k] ? f(p[k]) : `không tính, ${e(ld[k])}`);
          return [
            ['AUC của R_NC so với kết cục không đạt (phân tích chính)', c.auc === undefined ? NC_KET_LUAN[c.ket_luan] : `${ncSo(c.auc)}; ${ncKhoang(c)}`],
            ['AUC khi chỉ dùng mẫu đầu tiên của mỗi điểm', a(dn0('mau_dau'))], ['AUC riêng nhóm Khả năng xảy ra', a(p.auc_kn)], ['AUC riêng nhóm Hậu quả', a(p.auc_hq)],
            ['AUC của phương án trọng số bằng nhau', a(dn0('bang'))], ['AUC khi gộp thêm mẫu ngoại kiểm đột xuất', a(dn0('gop_dot_xuat'))],
            ...kq.do_nhay.filter((x) => !rieng.includes(x.ma)).map((x) => [`Độ nhạy: ${e(x.ten)}`, a(x)]),
            ['Độ nhạy tại ngưỡng Youden', co('youden', (y) => `${ncPt(y.do_nhay)}; KTC 95% ${ncKc(y.do_nhay_ci95, ncPt)}; ngưỡng ${ncSo(y.nguong)}`)], ['Độ đặc hiệu tại ngưỡng Youden', co('youden', (y) => `${ncPt(y.do_dac_hieu)}; KTC 95% ${ncKc(y.do_dac_hieu_ci95, ncPt)}`)],
            ['Tỷ lệ phát hiện ở 20% điểm có R_NC cao nhất', co('top20', (t) => `${ncPt(t.ty_le)}; KTC 95% ${ncKc(t.ci95, ncPt)}; ${t.so_diem} điểm`)],
            ['Hệ số tương quan hạng Spearman giữa R và R_NC', G.r_trung_r_nc ? 'không báo cáo, R trùng R_NC vì không có tiêu chí Độ bao phủ' : G.rho_r_r_nc === null ? 'không tính được' : ncSo(G.rho_r_r_nc)],
            ['p (Mann–Whitney)', co('mann_whitney', (m) => `${m.p_hien}${m.p_chinh_xac !== null ? ' (chính xác)' : ' (xấp xỉ chuẩn)'}; trung vị R_NC ${ncSo(m.trung_vi_khong_dat)} ở điểm không đạt, ${ncSo(m.trung_vi_dat)} ở điểm đạt`)],
            ['Số điểm không đạt / tổng số điểm trong phân tích chính; số điểm không đạt bị loại do thiếu dữ liệu', `${c.n_khong_dat} / ${c.n}; ${c.n_khong_dat_bi_loai}`],
            ['Tỷ lệ điểm đủ điều kiện xếp hạng (chung; theo khu vực)', `${ncPt(G.ty_le_du_dieu_kien)}; ${ScoringCore.duDieuKienTheo(points, G.diem, ncTenKv).map((x) => `${e(x.ten)} ${ncPt(x.ty_le)}`).join('; ')}`],
            ['Độ phủ trọng số của R (trung vị; thấp nhất – cao nhất)', ph.length ? `${ncPt(gv)}; ${ncPt(ph[0])} – ${ncPt(ph[ph.length - 1])}` : 'không có điểm trong phạm vi'],
            ['Hệ số tương quan hạng khi đổi trọng số ±10%, ±20% (thấp nhất)', kq.trong_so.map((t) => `±${t.muc}%: ${t.spearman_thap === null || t.spearman_thap === undefined ? 'không tính được' : ncSo(t.spearman_thap)}`).join('; ') || 'không tính, chỉ có một tiêu chí hoặc không có AUC'],
            ['Tỷ lệ vị trí ưu tiên tiếp cận và lấy mẫu được', 'điền sau khảo sát thực địa'],
          ];
        }
        // SPEC-026: khối kết quả theo bố cục Stata. Dòng nguồn nằm trong khung được chụp để hình chép đi vẫn ghi đúng công cụ.
        function ncHtmlStata(kq) {
          const nguon = `<div class="stata-nguon">${escapeHtml(StataCore.nguon(kq))}</div>`, roc = StataCore.rocSvg(kq);
          const khung = (ma, ten, than) => `<div class="stata-khoi"><div class="stata-dau"><b>${escapeHtml(ten)}</b><button class="btn-secondary" onclick="ncTaiHinhStata('${ma}', this)"><i class="fa-solid fa-image"></i> Tải hình</button></div><div class="stata-cuon" tabindex="0" role="region" aria-label="${escapeHtml(ten)}"><div class="stata-hinh" id="stata-${ma}">${than}${nguon}</div></div></div>`;
          const ds = StataCore.khoi(kq).map((k) => khung(k.ma, k.ten, `<pre>${k.dong.map((d) => (d.startsWith('. ') ? `<b>${escapeHtml(d)}</b>` : escapeHtml(d))).join('\n')}</pre>`));
          if (!ds.length) return '';
          return `<h5>Kết quả kiểm định, trình bày theo bố cục Stata</h5><p><button class="btn-secondary" onclick="ncChepStata()"><i class="fa-solid fa-copy"></i> Sao chép tất cả</button> <button class="btn-secondary" onclick="ncTaiStata()"><i class="fa-solid fa-file-lines"></i> Tải tệp .txt</button></p>${ds.join('')}${roc ? khung('roc', 'Đường cong ROC', roc) : ''}`;
        }
        function ncTaiTep(blob, ten, duoi) {
          const link = document.createElement('a');
          link.href = URL.createObjectURL(blob); link.download = `hcdc-sentinel_${ten}_${new Date().toISOString().slice(0, 10)}.${duoi}`; link.click();
          setTimeout(() => URL.revokeObjectURL(link.href), 10000);
        }
        async function ncTaiHinhStata(ma, nut) {
          nut.disabled = true;
          try {
            await loadLib('html2canvas');
            const o = document.getElementById('stata-' + ma), c = await html2canvas(o, { scale: 3, backgroundColor: '#ffffff', width: o.scrollWidth, windowWidth: Math.max(document.documentElement.clientWidth, o.scrollWidth + 40) });
            const b = await new Promise((r) => c.toBlob(r, 'image/png'));
            if (!b) throw new Error('trình duyệt không tạo được ảnh');
            ncTaiTep(b, ma, 'png');
          } catch (e) { showToast('error', 'Không tải được hình: ' + e.message); } finally { nut.disabled = false; }
        }
        async function ncChepStata() {
          try { await navigator.clipboard.writeText(StataCore.vanBan(ncKiem.kq)); showToast('success', 'Đã sao chép.'); } catch (e) { showToast('error', 'Trình duyệt không cho sao chép: dùng nút Tải tệp .txt.'); }
        }
        function ncTaiStata() { ncTaiTep(new Blob(['\ufeff' + StataCore.vanBan(ncKiem.kq).replace(/\n/g, '\r\n')], { type: 'text/plain;charset=utf-8' }), 'kiem_dinh_2026', 'txt'); }

        function ncBangKiem(x) {
          const { kq, points, dn } = x;
          const c = kq.chinh, p = kq.phu;
          const bang = (dau, than, chu, id) => `<div class="table-responsive"><table class="table table-bordered"${id ? ` id="${id}"` : ''}>${chu ? `<caption>${chu}</caption>` : ''}<thead><tr>${dau.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${than}</tbody></table></div>`;
          const o = (ds) => ds.map((d) => `<tr>${d.map((x) => `<td>${x}</td>`).join('')}</tr>`).join(''), csv = (id, ten) => `<button class="btn-secondary" style="margin:0 0 10px" onclick="exportTableCSV('${id}', '${ten}')"><i class="fa-solid fa-file-csv"></i> Xuất bảng</button>`;
          ncHien(`${kq.bo_sung ? '<p><b>Phân tích bổ sung:</b> tiêu chí đã được khóa lại sau khi mở kết quả. Theo đề cương, phải trình bày riêng và ghi lý do.</p>' : ''}
            <h5>Phân tích chính: AUC của R_NC, mẫu định kỳ</h5>
            <p>${c.auc === undefined ? '' : `<b>AUC ${ncSo(c.auc)}</b>; ${ncKhoang(c)}${c.ly_do_ktc ? '' : `; ${c.n_cum} phường/xã, ${c.n_lap_hop_le} lần lặp hợp lệ`}.<br>`}${c.n} điểm, <b>${c.n_khong_dat}</b> điểm không đạt; ${c.n_khong_co_ket_cuc} điểm không có kết cục định kỳ; ${c.n_khong_co_diem} điểm thiếu R_NC (trong đó ${c.n_khong_dat_bi_loai} điểm không đạt); ${c.n_muc_3} điểm định vị Mức 3 bị loại.<br>${NC_KET_LUAN[c.ket_luan]}
            ${c.vi_tri ? `<br>Vị trí điểm không đạt trong bảng xếp hạng R_NC: ${c.vi_tri.map((v) => `${escapeHtml(points[v.i].diem_id)} hạng ${v.hang}/${c.n}${v.cung_hang > 1 ? ` (${v.cung_hang} điểm đồng hạng)` : ''}`).join('; ')}.` : ''}
            ${kq.xr08_khong_xet_man ? '<br>XR08 chưa xét xâm nhập mặn.' : ''}</p>
            ${ncHtmlStata(kq)}
            ${bang(['Nhóm nguy cơ', 'Số điểm', 'Không đạt n (%)', 'p'], o(ncBang38(x)), 'Bảng 3.8. So sánh tỷ lệ không đạt theo nhóm nguy cơ (thăm dò)', 'nc-bang-3-8')}
            <p>Khoảng tin cậy 95% của tỷ lệ không đạt (Wilson): ${(p.nhom || []).map((g) => `${g.nhom} ${ncKc(g.ci95, ncPt)}`).join('; ') || 'không có điểm nào'}.</p>${csv('nc-bang-3-8', 'bang_3_8')}
            ${bang(['Chỉ số', 'Giá trị (KTC 95%)'], o(ncBang39(x)), 'Bảng 3.9. Chỉ số kiểm chứng bộ tiêu chí (thăm dò)', 'nc-bang-3-9')}${csv('nc-bang-3-9', 'bang_3_9')}
            ${kq.trong_so.length ? bang(['Đổi từng trọng số', 'AUC thấp nhất', 'AUC cao nhất', 'Spearman hạng R thấp nhất', 'Còn trong 20% cao nhất, thấp nhất'], kq.trong_so.map((t) => `<tr><td>±${t.muc}%</td><td>${ncSo(t.auc_thap)}</td><td>${ncSo(t.auc_cao)}</td><td>${ncSo(t.spearman_thap)}</td><td>${t.giu_top20_thap === undefined ? 'thiếu' : ncPt(t.giu_top20_thap)}</td></tr>`).join('')) : ''}
            ${kq.trong_so.length ? bang(['Nhóm', 'Số điểm có R', 'Spearman thấp nhất khi đổi ±10%', 'Spearman thấp nhất khi đổi ±20%'], kq.on_dinh.map((g) => `<tr><th colspan="4">${g.nhom}</th></tr>` + o(g.dong.map((d) => [escapeHtml(d.ten), d.n, ...[d.spearman_10, d.spearman_20].map((v) => (v === null ? 'không tính, dưới 3 điểm hoặc mọi điểm cùng R' : ncSo(v)))]))).join(''), 'Độ ổn định thứ hạng R khi đổi trọng số, theo khu vực và loại mẫu') : ''}
            <p>Hồi quy nhiều biến: ${kq.hoi_quy.ly_do ? `không chạy, ${kq.hoi_quy.ly_do} (${ncSo(kq.hoi_quy.epv, 1)}).` : 'đã chạy, xem tệp xuất.'}</p>
            <button class="btn-secondary" style="margin:0 0 10px" onclick="ncXuatKiemChung()"><i class="fa-solid fa-file-csv"></i> Xuất kết quả để người thứ hai tính lại</button>
            ${ncHtmlBanDo('nc-ban-do', 'Bản đồ nhóm R_NC', NC_MAU)}`);
          ncVeBanDo('nc-ban-do', points, dn.goc.diem, dn.goc.diem.map((d) => d.nhom_nc), NC_MAU);
        }

        function ncKiemChung() {
          return ncChay('Không kiểm chứng được', async () => {
            const { data: k, error } = await supabaseClient.from('research_locks').select('id, outcome_opened_at').eq('dataset_id', NC_BO).is('huy_luc', null).maybeSingle();
            if (error) throw error;
            if (!k) throw new Error('phải khóa tiêu chí và trọng số trước khi mở kết quả');
            const doiChieu = await ncDoiChieuKhoa(k.id);
            if (!k.outcome_opened_at) {
              const h = await Swal.fire({ icon: 'warning', title: 'Mở kết quả đạt/không đạt?', input: 'text', inputLabel: 'Thời điểm mở được ghi vĩnh viễn. Từ đây mọi thay đổi tiêu chí hoặc trọng số đều thành phân tích bổ sung. Gõ MO KET QUA để xác nhận:', showCancelButton: true, confirmButtonText: 'Mở và kiểm chứng', cancelButtonText: 'Để sau',
                inputValidator: (v) => (v.trim().toUpperCase() !== 'MO KET QUA' ? 'Gõ đúng: MO KET QUA' : undefined) });
              if (!h.isConfirmed) return;
            }
            ncKiem = null;
            const moKetCuc = () => ncRpc('research_open_outcome', { p_dataset: NC_BO, p_lock: k.id });
            await moKetCuc(); const lech = await ncLechKetLuan();
            if (lech.some((y) => !y.da_ra)) return ncBangLech(lech);
            const soRa = (await fetchAllRows('research_ra_ket_luan', 'id', (q) => q.eq('dataset_id', NC_BO).order('id'))).length; // đếm TRƯỚC khi đọc kết cục
            const mo = await moKetCuc(); // đọc lại sau khi biết đã rà hết: người khác có thể vừa lưu kết luận
            const x = await ncChayKiemChung(mo, doiChieu); x.kq.so_ket_luan_ra = soRa;
            const { data: { user } } = await supabaseClient.auth.getUser();
            const { error: e2 } = await supabaseClient.from('analysis_runs').insert({ run_time: new Date().toISOString(), nguoi_thuc_hien: (user && user.email) || 'admin', mo_ta: 'Nghiên cứu 2026 - Kiểm chứng R_NC' + (x.kq.bo_sung ? ' (phân tích bổ sung)' : ''),
              data_checksum: await sha256Hex(stableStringify(x.vao)), n_diem: x.kq.chinh.n, n_khong_dat: x.kq.chinh.n_khong_dat, ket_qua_kiem_dinh: x.kq, phien_ban_thu_vien: x.kq.metadata.library_versions });
            if (e2) throw new Error('không lưu được kết quả: ' + e2.message);
            ncKiem = x; ncBangKiem(x);
          });
        }

        function ncXuatKiemChung() {
          const { kq, points, vao, dn } = ncKiem, f = (v) => (v === null || v === undefined ? 'NA' : typeof v === 'boolean' ? Number(v) : v);
          const pa = dn.phuong_an.filter((p) => p.r_nc), cot = ['cum', 'nhom', 'r_nc', 'khong_dat', 'khong_dat_gop', 'khong_dat_mau_dau', 'khong_dat_nhom_a', 'n_mau', 'du_nhom_a', 'muc_dinh_vi', 'giap_ranh'], bien = Object.keys(vao[0].bien);
          const chiSo = (o, ten) => Object.entries(o || {}).flatMap(([k, v]) => (k === 'roc' ? [] : v && typeof v === 'object' ? chiSo(v, `${ten}.${v.ma || k}`) : [[`# ${ten}.${k}`, f(v)]]));
          const dong = [...chiSo({ khoa: kq.khoa, bo_sung: kq.bo_sung, xr08_khong_xet_man: kq.xr08_khong_xet_man, so_lan_lap: kq.metadata.bootstrap_n, seed: kq.metadata.random_state, chinh: kq.chinh, phu: kq.phu, do_nhay: kq.do_nhay, trong_so: kq.trong_so, hoi_quy: kq.hoi_quy }, 'kq'),
            ['ma_diem', ...cot, ...pa.map((p) => 'r_nc_' + ScoringCore.maHienThi(p.ma.replace(/^w_/, ''))), ...bien.map((b) => 'bien_' + b)], ...vao.map((v, i) => [points[i].diem_id, ...cot.map((c) => f(v[c])), ...pa.map((p) => f(p.r_nc[i])), ...bien.map((b) => f(v.bien[b]))])];
          const o = (v) => { const x = String(PlannerCore.csvSafe(v)); return /[",\n]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x; };
          const link = document.createElement('a');
          link.href = URL.createObjectURL(new Blob(['\ufeff' + dong.map((r) => r.map(o).join(',')).join('\n')], { type: 'text/csv;charset=utf-8' }));
          link.download = 'kiem_chung_2026_' + new Date().toISOString().slice(0, 10) + '.csv'; link.click();
        }

        /**
         * BƯỚC 1 (3.1): Gộp water_reports (2025, approved, lat/lng hợp lệ)
         * thành danh sách điểm duy nhất, upsert vào monitoring_points.
         * Đây là phần dữ liệu ĐÃ CÓ THẬT (2.515 mẫu) nên chạy trực tiếp.
         */
        async function runAggregateSamplesToPoints() {
          const btn = document.getElementById('btn-run-aggregate-points');
          if (btn) {
            btn.disabled = true;
            btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> ĐANG GỘP...';
          }
          setScoringProgress('⏳ Đang tải mẫu nước 2025 đã duyệt từ water_reports...');

          try {
            // Tải toàn bộ mẫu hợp lệ theo trang (tránh giới hạn 1000 dòng mặc định)
            let allSamples = [];
            let from = 0;
            const pageSize = 1000;
            let hasMore = true;
            while (hasMore) {
              const { data, error } = await supabaseClient
                .from('water_reports')
                .select('lat, lng, hl_vs, maphuong_temp, sampling_date, status')
                .gte('sampling_date', '2025-01-01')
                .lte('sampling_date', '2025-12-31')
                .eq('status', 'approved')
                .not('lat', 'is', null)
                .not('lng', 'is', null)
                .order('id')
                .range(from, from + pageSize - 1);

              if (error) throw error;
              allSamples = allSamples.concat(data || []);
              hasMore = (data || []).length === pageSize;
              from += pageSize;
            }

            setScoringProgress(
              `⏳ Đã tải ${allSamples.length} mẫu. Đang gộp theo tọa độ (làm tròn 5 chữ số)...`
            );

            // 'K' = Không đạt (theo cột hl_vs thực tế của water_reports)
            const points = ScoringCore.aggregateSamplesToPoints(allSamples, 'K');

            setScoringProgress(
              `⏳ Đã gộp thành ${points.length} điểm. Đang lưu vào monitoring_points...`
            );

            // Upsert theo lô để tránh payload quá lớn
            const CHUNK = 500;
            for (let i = 0; i < points.length; i += CHUNK) {
              const chunk = points.slice(i, i + CHUNK).map((p) => ({
                point_code: p.point_code,
                lat: p.lat,
                lng: p.lng,
                khu_vuc: p.khu_vuc,
                n_mau: p.n_mau,
                khong_dat: p.khong_dat,
                ty_le_khong_dat: p.ty_le_khong_dat,
                updated_at: new Date().toISOString(),
              }));
              const { error: upsertErr } = await supabaseClient
                .from('monitoring_points')
                .upsert(chunk, { onConflict: 'point_code' });
              if (upsertErr) throw upsertErr;
            }

            const nKhongDat = points.filter((p) => p.khong_dat === 1).length;
            setScoringProgress(
              `<i class="fa-solid fa-check-circle ic-ok"></i> Hoàn tất Bước 1: <b>${points.length}</b> điểm giám sát (từ ${allSamples.length} mẫu), trong đó <b>${nKhongDat}</b> điểm có ≥1 mẫu không đạt (${((nKhongDat / points.length) * 100).toFixed(1)}%).`
            );
            showToast('success', `Đã gộp ${allSamples.length} mẫu thành ${points.length} điểm giám sát.`);
            return true;
          } catch (err) {
            console.error('❌ Lỗi gộp mẫu -> điểm:', err);
            setScoringProgress(`<i class="fa-solid fa-xmark ic-no"></i> Lỗi: ${err.message}`);
            showToast('error', 'Lỗi khi gộp mẫu thành điểm: ' + err.message);
            return false;
          } finally {
            if (btn) {
              btn.disabled = false;
              btn.innerHTML = '<i class="fa-solid fa-layer-group"></i> BƯỚC 1: GỘP MẪU → ĐIỂM';
            }
          }
        }

        /**
         * Hàm băm chuỗi đơn giản (FNV-1a 32-bit) dùng để tạo checksum dữ
         * liệu cho analysis_runs (bằng chứng tái lập), không cần thư viện
         * ngoài. Đủ tốt để phát hiện thay đổi dữ liệu giữa các lần chạy.
         */
        // JSON với khóa đối tượng sắp theo thứ tự cố định (checksum không phụ thuộc thứ tự truy vấn).
        function stableStringify(v) {
          if (Array.isArray(v)) return '[' + v.map(stableStringify).join(',') + ']';
          if (v && typeof v === 'object') {
            return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + stableStringify(v[k])).join(',') + '}';
          }
          return JSON.stringify(v === undefined ? null : v);
        }

        // SHA-256 (hex) cho checksum bằng chứng tái lập; không có crypto.subtle (http) thì dùng FNV-1a.
        async function sha256Hex(str) {
          if (window.crypto && window.crypto.subtle) {
            const buf = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
            return 'sha256:' + Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
          }
          return 'fnv1a:' + fnv1aHash(str);
        }

        function fnv1aHash(str) {
          let hash = 0x811c9dc5;
          for (let i = 0; i < str.length; i++) {
            hash ^= str.charCodeAt(i);
            hash = Math.imul(hash, 0x01000193);
          }
          return (hash >>> 0).toString(16);
        }

        /**
         * BƯỚC 2 (3.2 + 3.3): Chấm điểm nguy cơ R cho từng điểm trong
         * monitoring_points, dựa trên criteria_weights + point_attributes.
         * CHẠY AN TOÀN khi point_attributes rỗng/thiếu: không crash, chỉ
         * báo "chưa đủ dữ liệu thuộc tính để chấm điểm" và không tính R.
         */
        async function runRiskScoring() {
          const btn = document.getElementById('btn-run-risk-scoring');
          if (btn) {
            btn.disabled = true;
            btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> ĐANG CHẤM ĐIỂM...';
          }
          setScoringProgress('⏳ Đang tải trọng số toàn cục (criteria_weights)...');

          try {
            const { data: weightRows, error: wErr } = await supabaseClient
              .from('criteria_weights')
              .select('ma_tieu_chi, nhom, w_toan_cuc, updated_at');
            if (wErr) throw wErr;

            if (!weightRows || weightRows.length === 0) {
              setScoringProgress(
                '<i class="fa-solid fa-triangle-exclamation ic-warn"></i> Chưa có trọng số nào trong <code>criteria_weights</code>. Vui lòng hoàn tất Module 2 (Tổng hợp trọng số AHP) trước khi chấm điểm.'
              );
              showToast('warning', 'Chưa có trọng số toàn cục để chấm điểm.');
              return;
            }

            const weightsVersion = weightRows
              .map((r) => r.updated_at)
              .sort()
              .slice(-1)[0]; // dùng mốc updated_at mới nhất làm "phiên bản" trọng số

            setScoringProgress('⏳ Đang tải danh sách điểm giám sát (monitoring_points)...');
            // LƯU Ý: dùng fetchAllRows() (phân trang) để KHÔNG bị PostgREST
            // cắt còn 1000 dòng — monitoring_points hiện có ~1.219 điểm.
            const points = await fetchAllRows(
              'monitoring_points',
              'point_code, lat, lng, khu_vuc, n_mau, khong_dat, ty_le_khong_dat',
              (q) => q.order('point_code')
            );
            console.log(`📊 [Module 3] Đã tải ${points.length} điểm từ monitoring_points (phân trang, không giới hạn 1000).`);

            if (!points || points.length === 0) {
              setScoringProgress(
                '<i class="fa-solid fa-triangle-exclamation ic-warn"></i> Chưa có điểm giám sát nào. Vui lòng chạy "Bước 1: Gộp mẫu → điểm" trước.'
              );
              showToast('warning', 'Chưa có điểm giám sát để chấm điểm.');
              return;
            }

            setScoringProgress(`⏳ Đang tải thuộc tính điểm (point_attributes) cho ${points.length} điểm...`);
            const pointCodes = points.map((p) => p.point_code);
            let attrRows = [];
            const CHUNK_Q = 300;
            for (let i = 0; i < pointCodes.length; i += CHUNK_Q) {
              const chunkCodes = pointCodes.slice(i, i + CHUNK_Q);
              const { data, error } = await supabaseClient
                .from('point_attributes')
                .select('*')
                .in('point_code', chunkCodes);
              if (error) throw error;
              attrRows = attrRows.concat(data || []);
            }

            if (attrRows.length === 0) {
              setScoringProgress(
                '<i class="fa-solid fa-triangle-exclamation ic-warn"></i> <b>Chưa đủ dữ liệu thuộc tính để chấm điểm</b>: bảng <code>point_attributes</code> hiện chưa có dữ liệu (đang chờ import). Bước "Gộp mẫu → điểm" vẫn đã hoàn tất, nhưng điểm nguy cơ R sẽ được tính sau khi có thuộc tính GIS/hạ tầng.'
              );
              showToast(
                'warning',
                'Chưa có dữ liệu point_attributes — chưa thể chấm điểm R.'
              );
              return;
            }

            return await runRiskScoringCore(points, attrRows, weightRows, weightsVersion);
          } catch (err) {
            console.error('❌ Lỗi chấm điểm nguy cơ:', err);
            setScoringProgress(`<i class="fa-solid fa-xmark ic-no"></i> Lỗi: ${err.message}`);
            showToast('error', 'Lỗi khi chấm điểm: ' + err.message);
            return false;
          } finally {
            if (btn) {
              btn.disabled = false;
              btn.innerHTML = '<i class="fa-solid fa-calculator"></i> BƯỚC 2: CHẤM ĐIỂM NGUY CƠ';
            }
          }
        }

        /**
         * Lõi tính toán: chuẩn hóa tiêu chí (3.2), tính R + xếp hạng (3.3),
         * lưu kết quả vào monitoring_points, ghi 1 analysis_run bất biến.
         * Tách riêng khỏi runRiskScoring() để test/scoring_test.js có thể
         * tái sử dụng chính xác cùng luồng logic (qua scoring-core.js).
         */
        // Điểm có tổng trọng số gốc của tiêu chí CÓ dữ liệu < ngưỡng này không được chấm R
        // (tránh điểm thiếu dữ liệu bị đẩy cao do chuẩn hóa lại trọng số).
        const MIN_CRITERIA_COVERAGE = 0.5;

        async function runRiskScoringCore(points, attrRows, weightRows, weightsVersion) {
          setScoringProgress('⏳ Đang chuẩn hóa tiêu chí (min–max/nhị phân/thứ hạng)...');

          const attrByCode = {};
          attrRows.forEach((a) => (attrByCode[a.point_code] = a));

          const criteriaCodes = weightRows.map((w) => w.ma_tieu_chi);
          const normParams = ScoringCore.computeNormalizationParams(
            attrRows,
            criteriaCodes
          );

          setScoringProgress('⏳ Đang tính điểm nguy cơ R cho từng điểm...');

          const scored = points.map((p) => {
            const attr = attrByCode[p.point_code] || null;
            const result = ScoringCore.computeRiskScoreForPoint(
              attr,
              weightRows,
              normParams,
              { minCoverage: MIN_CRITERIA_COVERAGE }
            );
            return Object.assign({}, p, {
              coverage: result.coverage,
              R: result.R,
              usedCriteria: result.usedCriteria,
              missingCriteria: result.missingCriteria,
            });
          });

          const ranked = ScoringCore.rankAndGroupByQuartile(scored);
          const withR = ranked.filter((p) => p.R !== null && p.R !== undefined);

          setScoringProgress(`⏳ Đã tính R cho ${withR.length}/${points.length} điểm. Đang lưu kết quả...`);

          // Lưu kết quả vào monitoring_points theo lô
          const CHUNK = 500;
          for (let i = 0; i < ranked.length; i += CHUNK) {
            const chunk = ranked.slice(i, i + CHUNK).map((p) => ({
              point_code: p.point_code,
              lat: p.lat,
              lng: p.lng,
              khu_vuc: p.khu_vuc,
              n_mau: p.n_mau,
              khong_dat: p.khong_dat,
              ty_le_khong_dat: p.ty_le_khong_dat,
              diem_r: p.R,
              xep_hang: p.xep_hang,
              nhom_uu_tien: p.nhom_uu_tien,
              weights_version: weightsVersion,
              updated_at: new Date().toISOString(),
            }));
            const { error } = await supabaseClient
              .from('monitoring_points')
              .upsert(chunk, { onConflict: 'point_code' });
            if (error) throw error;
          }

          // Lưu xong (R=null cho điểm bị loại, xóa R/hạng cũ) mới báo nếu không điểm nào có R
          if (withR.length === 0) {
            setScoringProgress(
              '<i class="fa-solid fa-triangle-exclamation ic-warn"></i> <b>Chưa đủ dữ liệu thuộc tính để chấm điểm</b>: không điểm nào có đủ ít nhất 1 tiêu chí khớp dữ liệu trong point_attributes.'
            );
            showToast('warning', 'Không đủ dữ liệu thuộc tính hợp lệ để tính R.');
            return false;
          }

          // Ghi 1 analysis_run bất biến làm bằng chứng (checksum + N + trọng số dùng)
          // Checksum bao phủ TOÀN BỘ đầu vào: điểm (kể cả kết cục), thuộc tính, trọng số, tham số chuẩn hóa.
          const checksumInput = stableStringify({
            diem: ranked
              .map((p) => [p.point_code, p.n_mau, p.khong_dat, p.R, p.xep_hang, p.nhom_uu_tien, attrByCode[p.point_code] || null])
              .sort((a, b) => (a[0] > b[0] ? 1 : -1)),
            trong_so: weightRows
              .map((w) => [w.ma_tieu_chi, Number(w.w_toan_cuc)])
              .sort((a, b) => (a[0] > b[0] ? 1 : -1)),
            chuan_hoa: normParams,
            min_phu: MIN_CRITERIA_COVERAGE,
          });
          const dataChecksum = await sha256Hex(checksumInput);
          const nKhongDat = ranked.filter((p) => p.khong_dat === 1).length;

          const {
            data: { user },
          } = await supabaseClient.auth.getUser();

          const runPayload = {
            run_time: new Date().toISOString(),
            nguoi_thuc_hien: (user && user.email) || 'admin',
            mo_ta: 'Module 3 - Chấm điểm nguy cơ R theo criteria_weights + point_attributes',
            data_checksum: dataChecksum,
            n_diem: ranked.length,
            n_khong_dat: nKhongDat,
            trong_so: weightRows,
            ket_qua_kiem_dinh: {
              n_diem_co_R: withR.length,
              n_diem_thieu_thuoc_tinh: ranked.length - withR.length,
              min_criteria_coverage: MIN_CRITERIA_COVERAGE,
              do_phu_trung_binh: ranked.reduce((s, p) => s + (p.coverage || 0), 0) / ranked.length,
              min_R: Math.min.apply(null, withR.map((p) => p.R)),
              max_R: Math.max.apply(null, withR.map((p) => p.R)),
              normalization_params: normParams,
              weights_version: weightsVersion,
            },
            phien_ban_thu_vien: { scoring_core: '1.0', ahp_core: '1.0' },
          };

          const { error: runErr } = await supabaseClient
            .from('analysis_runs')
            .insert(runPayload);

          lastScoringRunResult = { ranked, normParams, weightRows, weightsVersion, dataChecksum };

          renderScoringSummary(ranked, normParams, weightsVersion);
          renderScoringTable(ranked);

          if (runErr) {
            console.error('Không ghi được analysis_run:', runErr);
            setScoringProgress(`<i class="fa-solid fa-xmark ic-no"></i> R đã lưu nhưng chưa có bằng chứng (${escapeHtml(runErr.message)}). Hãy chạy lại Bước 2.`);
            showToast('error', 'R đã lưu nhưng chưa có bằng chứng, hãy chạy lại.');
            return false;
          }

          setScoringProgress(
            `<i class="fa-solid fa-check-circle ic-ok"></i> Hoàn tất Bước 2: đã tính R cho <b>${withR.length}/${ranked.length}</b> điểm. Đã lưu vào monitoring_points và ghi 1 analysis_run.`
          );
          showToast('success', `Đã chấm điểm nguy cơ cho ${withR.length} điểm.`);
          return true;
        }

        function renderScoringSummary(ranked, normParams, weightsVersion) {
          const bar = document.getElementById('scoring-summary-bar');
          if (!bar) return;
          const withR = ranked.filter((p) => p.R !== null && p.R !== undefined);
          const groupCounts = {};
          withR.forEach((p) => (groupCounts[p.nhom_uu_tien] = (groupCounts[p.nhom_uu_tien] || 0) + 1));
          const minR = withR.length ? Math.min.apply(null, withR.map((p) => p.R)) : null;
          const maxR = withR.length ? Math.max.apply(null, withR.map((p) => p.R)) : null;

          let html = `
            <span class="kamet-summary-chip" style="background:#eef;border:1px solid #99a;color:#334">
              N=${ranked.length} điểm · ${withR.length} có điểm R · weights_version=${
            weightsVersion ? new Date(weightsVersion).toLocaleString('vi-VN') : '—'
          }
            </span>
            <span class="kamet-summary-chip" style="background:#eef;border:1px solid #99a;color:#334">
              R: min=${minR !== null ? minR.toFixed(4) : '—'} · max=${maxR !== null ? maxR.toFixed(4) : '—'}
            </span>`;
          ['Ưu tiên cao', 'Trung bình-cao', 'Trung bình', 'Thấp'].forEach((g) => {
            const cls =
              g === 'Ưu tiên cao'
                ? 'kamet-chip-loai'
                : g === 'Thấp'
                ? 'kamet-chip-giu'
                : 'kamet-chip-vongsau';
            html += `<span class="kamet-summary-chip ${cls}">${g}: ${groupCounts[g] || 0}</span>`;
          });
          bar.innerHTML = html;
        }

        function renderScoringTable(ranked) {
          const tableEl = document.getElementById('scoring-table');
          if (!tableEl) return;

          const normParamsUsed = lastScoringRunResult ? lastScoringRunResult.normParams : {};
          const normRows = Object.keys(normParamsUsed)
            .map((code) => {
              const p = normParamsUsed[code];
              return `<tr><td>${code}</td><td>${p.min}</td><td>${p.max}</td><td>${p.n}</td></tr>`;
            })
            .join('');

          const sorted = [...ranked]
            .filter((p) => p.R !== null && p.R !== undefined)
            .sort((a, b) => b.R - a.R)
            .slice(0, 100); // hiển thị top 100 để tránh render quá nặng

          const pointRows = sorted
            .map(
              (p) => `<tr>
                <td>${p.xep_hang}</td>
                <td>${p.point_code}</td>
                <td>${p.khu_vuc || '—'}</td>
                <td>${p.n_mau}</td>
                <td>${p.khong_dat === 1 ? '<i class="fa-solid fa-xmark ic-no"></i>' : '<i class="fa-solid fa-check-circle ic-ok"></i>'}</td>
                <td>${p.R.toFixed(4)}</td>
                <td>${p.nhom_uu_tien}</td>
              </tr>`
            )
            .join('');

          tableEl.innerHTML = `
            <thead class="table-dark">
              <tr><th colspan="4">Tham số chuẩn hóa min–max đã dùng (tái lập)</th></tr>
              <tr><th>Mã tiêu chí</th><th>min</th><th>max</th><th>N điểm có dữ liệu</th></tr>
            </thead>
            <tbody>${normRows || '<tr><td colspan="4" class="text-muted">Không có tiêu chí liên tục nào</td></tr>'}</tbody>
            <thead class="table-dark">
              <tr><th colspan="7">Top 100 điểm nguy cơ cao nhất (tổng ${ranked.filter((p) => p.R !== null).length} điểm có R)</th></tr>
              <tr><th>Hạng</th><th>Mã điểm</th><th>Khu vực</th><th>N mẫu</th><th>Không đạt?</th><th>R</th><th>Nhóm ưu tiên</th></tr>
            </thead>
            <tbody>${pointRows || '<tr><td colspan="7" class="text-muted">Chưa có điểm nào có R</td></tr>'}</tbody>
          `;
        }

        const RISK_GROUP_COLORS = {
          'Ưu tiên cao': '#c0392b',
          'Trung bình-cao': '#e67e22',
          'Trung bình': '#f1c40f',
          Thấp: '#27ae60',
        };

        /**
         * Mở modal bản đồ ưu tiên (Leaflet), tô màu điểm theo nhom_uu_tien.
         * Đọc trực tiếp từ monitoring_points (đã lưu ở Bước 2) để đảm bảo
         * hiển thị đúng kết quả run gần nhất, kể cả sau khi tải lại trang.
         */
        async function openRiskMapView() {
          const modal = document.getElementById('modal-risk-map');
          if (!modal) return;
          modal.style.display = 'block';

          const legend = document.getElementById('risk-map-legend');
          legend.innerHTML = Object.keys(RISK_GROUP_COLORS)
            .map(
              (g) =>
                `<span style="display:inline-block;margin-right:16px"><span style="display:inline-block;width:12px;height:12px;border-radius:50%;background:${RISK_GROUP_COLORS[g]};margin-right:5px"></span>${g}</span>`
            )
            .join('');

          try {
            // fetchAllRows() để tránh bị PostgREST giới hạn 1000 dòng
            // (monitoring_points có thể có >1000 điểm có diem_r).
            const points = await fetchAllRows(
              'monitoring_points',
              'point_code, lat, lng, khu_vuc, n_mau, khong_dat, diem_r, xep_hang, nhom_uu_tien',
              (q) => q.not('diem_r', 'is', null).order('point_code')
            );
            console.log(`📊 [Tab 3 - Bản đồ ưu tiên] Đã tải ${points.length} điểm có diem_r.`);

            if (!riskMapLeaflet) {
              riskMapLeaflet = L.map('risk-map-container').setView([10.78, 106.7], 11);
              L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, attribution: 'Tiles © Esri' }).addTo(riskMapLeaflet);
            }
            // Xóa layer điểm cũ (nếu mở lại modal nhiều lần)
            if (riskMapLeaflet._riskLayerGroup) {
              riskMapLeaflet.removeLayer(riskMapLeaflet._riskLayerGroup);
            }
            const layerGroup = L.layerGroup();

            (points || []).forEach((p) => {
              const color = RISK_GROUP_COLORS[p.nhom_uu_tien] || '#999';
              const marker = L.circleMarker([p.lat, p.lng], {
                radius: 6,
                color: color,
                fillColor: color,
                fillOpacity: 0.8,
                weight: 1,
              }).bindPopup(`
                <b>Mã điểm:</b> ${p.point_code}<br>
                <b>Khu vực:</b> ${p.khu_vuc || '—'}<br>
                <b>R:</b> ${p.diem_r !== null ? Number(p.diem_r).toFixed(4) : '—'}<br>
                <b>Xếp hạng:</b> ${p.xep_hang ?? '—'}<br>
                <b>Nhóm ưu tiên:</b> ${p.nhom_uu_tien || '—'}<br>
                <b>Không đạt:</b> ${p.khong_dat === 1 ? 'Có' : 'Không'}<br>
                <b>Số mẫu:</b> ${p.n_mau}
              `);
              marker.addTo(layerGroup);
            });

            layerGroup.addTo(riskMapLeaflet);
            riskMapLeaflet._riskLayerGroup = layerGroup;

            if (points && points.length > 0) {
              const bounds = L.latLngBounds(points.map((p) => [p.lat, p.lng]));
              riskMapLeaflet.fitBounds(bounds, { padding: [20, 20] });
            }

            setTimeout(() => riskMapLeaflet.invalidateSize(), 200);

            if (!points || points.length === 0) {
              showToast('warning', 'Chưa có điểm nào có điểm R để hiển thị trên bản đồ.');
            }
          } catch (err) {
            console.error('❌ Lỗi mở bản đồ ưu tiên:', err);
            showToast('error', 'Không thể tải bản đồ ưu tiên: ' + err.message);
          }
        }

        function closeRiskMapView() {
          const modal = document.getElementById('modal-risk-map');
          if (modal) modal.style.display = 'none';
        }

        // ================================================================
        // MODULE 4 — Tab 3 "Kiểm chứng" trong Modal "Kết quả nghiên cứu"
        // ----------------------------------------------------------------
        // Gọi Node route /api/validate (đã xác thực admin), route này
        // proxy sang stats_service (FastAPI, chỉ localhost:8000) — Node
        // KHÔNG tự tính bất kỳ công thức thống kê nào ở đây.
        // ================================================================
        let lastValidationResult = null; // cache JSON trả về từ /api/validate
        let rocChartInstance = null;

        // Map nhãn nhóm ưu tiên tiếng Việt (monitoring_points) -> mã ngắn
        // theo hợp đồng JSON của stats_service (cao|tb_cao|tb|thap).
        const RESEARCH_GROUP_LABEL_TO_CODE = {
          'Ưu tiên cao': 'cao',
          'Trung bình-cao': 'tb_cao',
          'Trung bình': 'tb',
          Thấp: 'thap',
        };

        // ================================================================
        // MODULE 5 — Tab 1 (Thực trạng, đơn vị=mẫu) & Tab 2 (Tiêu chí/trọng
        // số, đơn vị=tiêu chí) trong modal "Kết quả nghiên cứu".
        // NGUYÊN TẮC: chỉ đọc/hiển thị số liệu đã có trong DB (đếm, tỷ lệ %
        // mô tả trực tiếp trên water_reports; hoặc đọc nguyên trạng từ
        // delphi_criteria/criteria_weights/ahp_submissions/analysis_runs).
        // KHÔNG suy luận thống kê ở client (việc đó thuộc Module 4).
        // Ngoại lệ được phép: Wilson CI cho tỷ lệ mô tả (thống kê mô tả).
        // ================================================================
        const RESEARCH_GROUP_LABEL_FULL = {
          KN: 'Khả năng xảy ra',
          HQ: 'Hậu quả',
          DBP: 'Độ bao phủ giám sát',
        };
        let tab1Charts = {};
        let tab1Map = null;
        let tab2Chart = null;
        let validationRunTime = null; // run_time đã lưu của kết quả đang hiện ở Tab 3 (không phải lần chạy mới nhất trong DB)

        const wilsonCI = MoTaCore.wilson; // KTC 95% Wilson, dùng chung với bộ 2026

        function pct(v, digits = 1) {
          return v === null || v === undefined ? '—' : (v * 100).toFixed(digits) + '%';
        }

        /**
         * TAB 1 — Thực trạng ngoại kiểm 2025 (đơn vị = MẪU, n=2.515).
         * Chỉ đếm/tỷ lệ mô tả trên water_reports + monitoring_points.
         * ---------------------------------------------------------------
         * QUAN TRỌNG: PostgREST/Supabase mặc định giới hạn 1000 dòng/truy
         * vấn. water_reports có ~2.515 dòng và monitoring_points có ~1.219
         * dòng — cả 2 đều VƯỢT 1000 nên BẮT BUỘC phải dùng fetchAllRows()
         * (phân trang .range()) để lấy đủ toàn bộ dữ liệu trước khi group.
         * Đồng thời dùng countRows() (count:'exact', head:true) để lấy
         * tổng số/số không đạt CHÍNH XÁC phía server cho các thẻ tổng quan,
         * không suy ra từ .length của mảng đã tải (dễ sai nếu logic tải
         * thay đổi sau này). Luôn TẢI LẠI MỚI mỗi lần gọi (không cache).
         */
        // SPEC-027: Tab 1 có hai bộ. Bộ 2026 là của đề tài; phần có kết quả đạt/không đạt chỉ gọi khi kết quả đã được mở.
        let tab1Bo = '2026';
        function chonBoTab1(bo) {
          tab1Bo = bo;
          // nối vào lượt tải đang chạy để PDF chờ đúng nội dung của bộ vừa chọn
          researchTai = Promise.resolve(researchTai).then(async (r) => [r && r[0], await loadResearchTab1(), r && r[2]]);
        }
        async function loadMoTa2026(container) {
          try {
            const { data: a, error } = await supabaseClient.rpc('research_mo_ta_a', { p_dataset: NC_BO });
            if (error) throw error;
            let b = null, loiB = null; // phần B lỗi thì vẫn hiện phần A, nhưng không cho xuất PDF thiếu bảng
            if (a.da_mo) {
              try {
                const kq = await supabaseClient.rpc('research_mo_ta_b', { p_dataset: NC_BO });
                if (kq.error) throw kq.error;
                b = { ...MoTaCore.moTaB(a.mau, kq.data.ket_qua, kq.data.nguong, kq.data.nhom_a), bo_sung: kq.data.bo_sung };
              } catch (err) {
                loiB = (err && err.message) || 'Lỗi không xác định';
              }
            }
            const A = MoTaCore.moTaA(a.mau, a.xa);
            container.innerHTML = htmlMoTa(A, b, loiB);
            veBanDoMoTa(a.xa, A.theo_xa, b && b.khong_dat_theo_xa);
            return !loiB || undefined;
          } catch (err) {
            console.error('Lỗi tải mô tả 2026:', err);
            container.innerHTML = `<p class="text-danger p-3">Lỗi: ${escapeHtml(err.message)}</p>`;
          }
        }
        function htmlMoTa(A, B, loiB) {
          const so = (n) => n.toLocaleString('vi-VN'), tl = (k, n) => (n ? ((k / n) * 100).toFixed(1).replace('.', ',') : '—');
          const LH = [['tong', 'Tổng'], ['dinh_ky', 'Định kỳ'], ['dot_xuat', 'Đột xuất']];
          const bang = (ma, ten, donVi, dau, than) => `<h6 class="mt-3">${ten}</h6><p class="tab1-table-subtitle">Đơn vị: ${donVi}. <button class="btn-secondary mt-csv" onclick="exportTableCSV('mt-${ma}', '${ma}_2026')"><i class="fa-solid fa-file-csv"></i> CSV</button></p>
            <div class="mt-cuon"><table id="mt-${ma}" class="table table-sm table-bordered"><thead><tr>${dau.map((d) => `<th>${d}</th>`).join('')}</tr></thead><tbody>${than}</tbody></table></div>`;
          const dong = (o) => `<tr>${o.map((x) => `<td>${escapeHtml(x)}</td>`).join('')}</tr>`;
          const s = A.so_do, cb = A.canh_bao.concat(B ? B.canh_bao : []);
          const nPt = LH.flatMap(([, t]) => [`${t}: n`, `${t}: %`]);
          const oTyLe = (r) => [so(r.n) + (r.chua ? ` (${so(r.chua)} chưa xác định)` : ''), so(r.k), r.n ? `${tl(r.k, r.n)} (${tl(r.ci[0], 1)}–${tl(r.ci[1], 1)})` : '—'];
          const chua = B ? B.b32[0].dong[0].tong.chua : 0;
          return `${cb.length ? `<ul class="mt-canh-bao">${cb.map((c) => `<li>${escapeHtml(c)}</li>`).join('')}</ul>` : ''}
            <h6>Dòng mẫu đưa vào phân tích (Sơ đồ 3.1)</h6>
            <p>${so(s.tong)} mẫu → loại <b>${so(s.loai_muc3)}</b> mẫu định vị Mức 3 → <b>${so(s.hop_le)}</b> mẫu hợp lệ → <b>${so(s.diem)}</b> điểm giám sát. Các bảng dưới đây chỉ dùng mẫu hợp lệ.</p>
            ${bang('bang_3_1', 'Bảng 3.1. Phân bố điểm giám sát ngoại kiểm năm 2026', 'điểm', ['Đặc điểm', 'Phân nhóm', ...nPt], A.b31.map((g) => g.dong.map((d) => dong([g.ten, d.ten, ...LH.flatMap(([k]) => [so(d[k]), tl(d[k], A.so_diem[k])])])).join('')).join(''))}
            <h6 class="mt-3">Bảng 3.2. Tỷ lệ mẫu không đạt theo nhóm thông số và khu vực</h6>
            ${B ? `${B.bo_sung ? '<p><b>Phân tích bổ sung:</b> kết quả đã từng được mở ở một bản khóa trước.</p>' : ''}${bang('bang_3_2', '', `mẫu; KTC 95% Wilson; mẫu chưa có kết luận không vào mẫu số (${so(chua)} mẫu)`, ['Đặc điểm', 'Phân nhóm', ...LH.flatMap(([, t]) => [`${t}: N`, `${t}: không đạt`, `${t}: % (KTC 95%)`])], B.b32.map((g) => g.dong.map((d) => dong([g.ten, d.ten, ...LH.flatMap(([k]) => oTyLe(d[k]))])).join('')).join(''))}
            <p>Tỷ lệ <b>điểm</b> không đạt (có ít nhất 1 mẫu không đạt): ${LH.map(([k, t]) => { const r = B.diem[k]; return `${t.toLowerCase()} ${so(r.k)}/${so(r.n)}${r.n ? ` (${tl(r.k, r.n)}%, KTC 95% ${tl(r.ci[0], 1)}–${tl(r.ci[1], 1)})` : ''}`; }).join('; ')}.</p>` : loiB ? `<p class="text-danger">Không tải được phần kết quả: ${escapeHtml(loiB)}</p>` : '<p class="mt-chua-mo"><i class="fa-solid fa-lock"></i> Phần này có kết quả đạt/không đạt. Xem được sau khi khóa tiêu chí và mở kết quả ở <b>Chấm điểm nguy cơ</b>.</p>'}
            ${bang('bang_3_3', 'Bảng 3.3. Đặc điểm ba khu vực', 'mẫu, điểm; cơ cấu loại mẫu n (%)', ['Khu vực', 'Số mẫu', 'Định kỳ', 'Đột xuất', 'Số điểm', ...A.b33[0].loai.map((l) => l.ten)], A.b33.map((d) => dong([d.ten, so(d.so_mau), so(d.dinh_ky), so(d.dot_xuat), so(d.so_diem), ...d.loai.map((l) => `${so(l.n)} (${tl(l.n, d.so_mau)})`)])).join(''))}
            ${bang('bang_3_4', 'Bảng 3.4. Số lần lấy mẫu mỗi điểm giám sát', 'điểm', ['Số lần lấy mẫu/điểm', ...nPt], A.b34.map((d) => dong([d.ten, ...LH.flatMap(([k]) => [so(d[k]), tl(d[k], A.so_diem[k])])])).join(''))}
            ${bang('bang_3_5', 'Bảng 3.5. Độ bao phủ của điểm giám sát theo khu vực và loại hình', 'phường/xã', ['Đặc điểm', 'Phân nhóm', 'Số phường/xã', 'Số phường/xã có ≥ 1 điểm', 'Tỷ lệ bao phủ (%)'], A.b35.map((g) => g.dong.map((d) => dong([g.ten, d.ten, so(d.so_xa), so(d.co_diem), tl(d.co_diem, d.so_xa)])).join('')).join(''))}
            <h6 class="mt-3">Bản đồ phân bố theo phường/xã</h6><p class="tab1-table-subtitle">Vòng tròn đặt ở tâm phường/xã, càng lớn càng nhiều điểm giám sát; không phải vị trí lấy mẫu. ${B ? 'Vòng viền đậm màu cam: phường/xã có mẫu không đạt; bấm để xem số.' : 'Bấm để xem số điểm.'}</p>
            <div id="tab1-map-container" style="height: 450px; width: 100%; border-radius: 10px; overflow: hidden"></div><p id="mt-dac-khu"></p>`;
        }
        function veBanDoMoTa(xa, theoXa, khongDat) {
          if (tab1Map) tab1Map.remove();
          tab1Map = L.map('tab1-map-container', { preferCanvas: true, zoomAnimation: false }).setView([10.78, 106.7], 10);
          L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, attribution: 'Tiles © Esri' }).addTo(tab1Map);
          drawTab1BoundaryOverlay();
          // _clusterGroup: exportResearchFullPDF canh khung bản đồ theo lớp này
          tab1Map._clusterGroup = L.featureGroup(xa.filter((x) => theoXa[x.ma]).map((x) => {
            const n = theoXa[x.ma], k = (khongDat && khongDat[x.ma]) || 0;
            return L.circleMarker([x.lat, x.lng], { radius: 3 + 2 * Math.sqrt(n), color: k ? '#c94a14' : '#00656f', weight: k ? 4 : 1, fillColor: '#008b99', fillOpacity: 0.55 })
              .bindPopup(`<b>${escapeHtml(x.ten)}</b><br>${n} điểm giám sát${khongDat ? `<br>${k} mẫu không đạt` : ''}`);
          })).addTo(tab1Map);
          // đặc khu ngoài khơi (Côn Đảo) vẫn vẽ nhưng không dùng để canh khung, nếu không phần đất liền quá nhỏ
          const coDiem = xa.filter((x) => theoXa[x.ma]), dacKhu = coDiem.filter((x) => x.ten.startsWith('Đặc khu')), datLien = coDiem.filter((x) => !dacKhu.includes(x));
          document.getElementById('mt-dac-khu').textContent = dacKhu.length ? `Ngoài khơi: ${dacKhu.map((x) => `${x.ten} có ${theoXa[x.ma]} điểm giám sát${khongDat ? `, ${khongDat[x.ma] || 0} mẫu không đạt` : ''}`).join('; ')}.` : '';
          const m = tab1Map;
          setTimeout(() => { if (m !== tab1Map) return; m.invalidateSize(); const b = L.latLngBounds((datLien.length ? datLien : coDiem).map((x) => [x.lat, x.lng])); if (b.isValid()) m.fitBounds(b, { padding: [20, 20] }); }, 200);
        }

        async function loadResearchTab1() {
          const container = document.getElementById('tab1-content');
          if (!container) return;
          document.querySelectorAll('.tab1-bo').forEach((n) => { const c = n.dataset.bo === tab1Bo; n.classList.toggle('active', c); n.setAttribute('aria-pressed', String(c)); });
          document.getElementById('tab1-dau-2025').style.display = tab1Bo === '2025' ? '' : 'none';
          if (tab1Map) {
            tab1Map.remove(); // gỡ trước khi xóa khung; zoomAnimation tắt vì hiệu ứng dở dang báo lỗi sau khi gỡ
            tab1Map = null;
          }
          container.innerHTML = '<p class="text-muted p-3"><i class="fa-solid fa-spinner fa-spin"></i> Đang tải...</p>';

          try {
            if (tab1Bo === '2026') return await loadMoTa2026(container);
            const waterFilter = (q) =>
              q
                .gte('sampling_date', '2025-01-01')
                .lte('sampling_date', '2025-12-31')
                .eq('status', 'approved');

            // 1. Đếm CHÍNH XÁC phía server (không phụ thuộc số dòng đã tải)
            const [nMauCount, nMauKhongDatCount, nDiemCount, nDiemKhongDatCount] = await Promise.all([
              countRows('water_reports', waterFilter),
              countRows('water_reports', (q) => waterFilter(q).eq('hl_vs', 'K')),
              countRows('monitoring_points'),
              countRows('monitoring_points', (q) => q.eq('khong_dat', 1)),
            ]);
            console.log(
              `📊 [Tab 1] COUNT phía server — water_reports: ${nMauCount} (K=${nMauKhongDatCount}) · monitoring_points: ${nDiemCount} (không đạt=${nDiemKhongDatCount})`
            );

            // 2. Tải TOÀN BỘ hàng (phân trang, không giới hạn 1000) để group
            //    theo nhóm thông số/khu vực/loại mẫu và vẽ bản đồ.
            const samples = await fetchAllRows(
              'water_reports',
              'hl_vs, vs, hl_xn, hl_mt, maquan, loaimau_id, sampling_date',
              (q) => waterFilter(q).order('id')
            );
            const points = await fetchAllRows(
              'monitoring_points',
              'point_code, lat, lng, khong_dat, n_mau, ty_le_khong_dat',
              (q) => q.order('point_code')
            );
            console.log(
              `📊 [Tab 1] Đã tải đủ (phân trang) — samples.length=${samples.length} (kỳ vọng=${nMauCount}) · points.length=${points.length} (kỳ vọng=${nDiemCount})`
            );

            if (samples.length !== nMauCount) {
              console.warn(
                `⚠️ [Tab 1] Số mẫu tải về (${samples.length}) KHÔNG khớp COUNT server (${nMauCount}) — kiểm tra lại phân trang.`
              );
            }
            if (points.length !== nDiemCount) {
              console.warn(
                `⚠️ [Tab 1] Số điểm tải về (${points.length}) KHÔNG khớp COUNT server (${nDiemCount}) — kiểm tra lại phân trang.`
              );
            }

            if (nMauCount === 0) {
              container.innerHTML = '<p class="text-muted p-3">Chưa có dữ liệu mẫu nước 2025 đã duyệt.</p>';
              return true;
            }

            renderTab1(samples, points, {
              nMauCount,
              nMauKhongDatCount,
              nDiemCount,
              nDiemKhongDatCount,
            });
            return true; // exportResearchFullPDF chỉ xuất khi cả hai tab tải được
          } catch (err) {
            console.error('Lỗi tải Tab 1:', err);
            container.innerHTML = `<p class="text-danger p-3">Lỗi: ${err.message}</p>`;
          }
        }

        /**
         * Chuẩn hóa so sánh giá trị kết luận "Không đạt" ('K') — dùng chung
         * cho MỌI cột kết luận (vs/hl_xn/hl_mt/hl_vs), tránh lệch nhau do
         * khoảng trắng/chữ hoa-thường không nhất quán trong dữ liệu.
         */
        function isFailValue(val) {
          return String(val).trim().toUpperCase() === 'K';
        }

        /**
         * ĐỊNH NGHĨA DUY NHẤT "mẫu không đạt TỔNG HỢP" cho bảng theo khu
         * vực/loại mẫu + biểu đồ khu vực + bản đồ Tab 1 — LUÔN dựa trên cột
         * hl_vs (kết luận tổng hợp cuối cùng của mẫu), KHÔNG được so sánh
         * nhầm với giá trị của cột đang group (lỗi trước đây: countGroup so
         * sánh field đang group -vd maquan/loaimau_id- với 'K' thay vì so
         * sánh cột hl_vs thực sự chứa kết luận đạt/không đạt).
         * Bảng "theo nhóm thông số" (vs/hl_xn/hl_mt/hl_vs) là 4 CHỈ TIÊU
         * KẾT LUẬN ĐỘC LẬP khác nhau về nghiệp vụ nên KHÔNG dùng hàm này —
         * mỗi dòng của bảng đó tự kiểm tra đúng cột tương ứng bằng
         * isFailValue(row[code]).
         */
        function isSampleFail(row) {
          return isFailValue(row.hl_vs);
        }

        /**
         * Gộp nhóm theo 1 cột bất kỳ (vd maquan, loaimau_id) và đếm "không
         * đạt" LUÔN dựa trên isSampleFail(row) — tức cột hl_vs của chính
         * dòng đó — bất kể đang group theo cột nào.
         */
        function countGroup(samples, field) {
          const byKey = {};
          samples.forEach((s) => {
            let key = s[field] === null || s[field] === undefined ? '(trống)' : s[field];
            // SPEC-016: gộp biến thể mã loại mẫu ('NMN ', 'NCC,HD', 'TCN>1000') về mã chuẩn khi đọc, không sửa DB
            if (field === 'loaimau_id' && key !== '(trống)') key = WaterValueCore.normalizeLoaiMau(key, VALID_LOAI_MAU).code || '(trống)';
            if (!byKey[key]) byKey[key] = { n: 0, k: 0 };
            byKey[key].n++;
            if (isSampleFail(s)) byKey[key].k++;
          });
          return byKey;
        }

        /**
         * Xuất 1 bảng HTML (id) ra file CSV — dùng chung cho mọi bảng Tab 1/2.
         */
        function exportTableCSV(tableId, fileNamePrefix) {
          const table = document.getElementById(tableId);
          if (!table) return showToast('warning', 'Không tìm thấy bảng để xuất.');
          const rows = Array.from(table.querySelectorAll('tr'));
          const csv = rows
            .map((row) =>
              Array.from(row.querySelectorAll('th,td'))
                .map((cell) => `"${cell.innerText.trim().replace(/^[=+@]|^-(?!\d+([.,]\d+)?%?$)/, "'$&").replace(/"/g, '""')}"`) // không để Excel hiểu là công thức
                .join(',')
            )
            .join('\n');
          const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
          const link = document.createElement('a');
          link.href = URL.createObjectURL(blob);
          link.download = `${fileNamePrefix}_${new Date().toISOString().slice(0, 10)}.csv`;
          link.click();
          showToast('success', 'Đã xuất CSV: ' + fileNamePrefix);
        }

        function renderTab1(samples, points, serverCounts) {
          const container = document.getElementById('tab1-content');
          // Ưu tiên số đếm CHÍNH XÁC từ server (count:'exact', head:true,
          // không giới hạn 1000) cho các thẻ tổng quan; fallback về
          // samples.length/points.length chỉ khi gọi hàm này thiếu tham
          // số thứ 3 (phòng hờ tương thích ngược).
          const nMau = serverCounts ? serverCounts.nMauCount : samples.length;
          const nMauKhongDat = serverCounts
            ? serverCounts.nMauKhongDatCount
            : samples.filter(isSampleFail).length;
          const nDiem = serverCounts ? serverCounts.nDiemCount : points.length;
          const nDiemKhongDat = serverCounts
            ? serverCounts.nDiemKhongDatCount
            : points.filter((p) => p.khong_dat === 1).length;

          const ciMau = wilsonCI(nMauKhongDat, nMau);
          const ciDiem = wilsonCI(nDiemKhongDat, nDiem);

          // --- Bảng theo nhóm thông số (vs, hl_xn, hl_mt, hl_vs) ---
          const paramGroups = [
            { code: 'vs', label: 'Vi sinh (vs)' },
            { code: 'hl_xn', label: 'Hóa lý phòng XN (hl_xn)' },
            { code: 'hl_mt', label: 'Hóa lý hiện trường (hl_mt)' },
            { code: 'hl_vs', label: 'Tổng hợp (hl_vs)' },
          ];
          const paramRows = paramGroups
            .map((g) => {
              const n = samples.filter((s) => s[g.code] !== null && s[g.code] !== undefined).length;
              const k = samples.filter((s) => isFailValue(s[g.code])).length;
              const rate = n > 0 ? k / n : null;
              const ci = wilsonCI(k, n);
              return `<tr><td>${g.label}</td><td>${n}</td><td>${k}</td><td>${pct(rate)}</td><td>${
                ci[0] !== null ? `[${pct(ci[0])}, ${pct(ci[1])}]` : '—'
              }</td></tr>`;
            })
            .join('');

          // --- Bảng theo khu vực (maquan) ---
          const byKhuVuc = countGroup(samples, 'maquan');
          const khuVucRows = Object.keys(byKhuVuc)
            .sort()
            .map((kv) => {
              const { n, k } = byKhuVuc[kv];
              const ci = wilsonCI(k, n);
              return `<tr><td>${kv}</td><td>${n}</td><td>${k}</td><td>${pct(k / n)}</td><td>[${pct(ci[0])}, ${pct(
                ci[1]
              )}]</td></tr>`;
            })
            .join('');

          // --- Bảng theo loại mẫu (loaimau_id) ---
          const byLoaiMau = countGroup(samples, 'loaimau_id');
          const loaiMauRows = Object.keys(byLoaiMau)
            .sort((a, b) => byLoaiMau[b].n - byLoaiMau[a].n)
            .map((lm) => {
              const { n, k } = byLoaiMau[lm];
              const ci = wilsonCI(k, n);
              return `<tr><td>${lm}</td><td>${n}</td><td>${k}</td><td>${pct(k / n)}</td><td>[${pct(ci[0])}, ${pct(
                ci[1]
              )}]</td></tr>`;
            })
            .join('');

          container.innerHTML = `
            <div class="tab1-unit-group tab1-unit-mau">
              <div class="tab1-unit-title"><i class="fa-solid fa-vial"></i> CẤP MẪU (n = ${nMau.toLocaleString('vi-VN')})</div>
              <div class="kamet-summary-bar" style="margin:0">
                <span class="kamet-summary-chip" style="background:#eef;border:1px solid #99a;color:#334">Tổng mẫu: <b>${nMau.toLocaleString('vi-VN')}</b></span>
                <span class="kamet-summary-chip kamet-chip-loai">Mẫu không đạt: <b>${nMauKhongDat}</b> (${pct(nMauKhongDat / nMau)}, KTC95%: [${pct(ciMau[0])}, ${pct(ciMau[1])}])</span>
              </div>
            </div>
            <div class="tab1-unit-group tab1-unit-diem">
              <div class="tab1-unit-title"><i class="fa-solid fa-map-pin"></i> CẤP ĐIỂM (N = ${nDiem.toLocaleString('vi-VN')})</div>
              <div class="kamet-summary-bar" style="margin:0">
                <span class="kamet-summary-chip" style="background:#eef;border:1px solid #99a;color:#334">Tổng điểm: <b>${nDiem.toLocaleString('vi-VN')}</b></span>
                <span class="kamet-summary-chip kamet-chip-loai">Điểm không đạt: <b>${nDiemKhongDat}</b> (${nDiem > 0 ? pct(nDiemKhongDat / nDiem) : '—'}${nDiem > 0 ? `, KTC95%: [${pct(ciDiem[0])}, ${pct(ciDiem[1])}]` : ''})</span>
              </div>
            </div>
            <p style="font-size:11.5px;color:#888;margin-top:10px">
              <i class="fa-solid fa-circle-info"></i> Lưu ý: số <b>MẪU</b> không đạt (${nMauKhongDat}) khác số <b>ĐIỂM</b> không đạt (${nDiemKhongDat})
              vì một điểm có nhiều mẫu; một điểm tính "không đạt" nếu có ≥1 mẫu không đạt trong năm.
            </p>

            <h6 class="mt-3">Tỷ lệ không đạt theo nhóm thông số</h6>
            <p class="tab1-table-subtitle">Đơn vị: mẫu (n = ${nMau.toLocaleString('vi-VN')}); tổng số mẫu không đạt = ${nMauKhongDat}.</p>
            <table id="table-thuctrang-nhomts" class="table table-sm table-bordered">
              <thead><tr><th>Nhóm thông số</th><th>N mẫu</th><th>n không đạt</th><th>%</th><th>KTC 95% (Wilson)</th></tr></thead>
              <tbody>${paramRows}</tbody>
            </table>

            <div style="display:flex; gap:20px; flex-wrap:wrap; margin: 14px 0">
              <div style="flex:1;min-width:280px"><canvas id="chart-tab1-nhomts" height="200"></canvas></div>
              <div style="flex:1;min-width:280px"><canvas id="chart-tab1-khuvuc" height="200"></canvas></div>
            </div>

            <h6 class="mt-3">Tỷ lệ không đạt theo khu vực (quận/địa bàn)</h6>
            <p class="tab1-table-subtitle">Đơn vị: mẫu (n = ${nMau.toLocaleString('vi-VN')}); tổng số mẫu không đạt = ${nMauKhongDat}.</p>
            <table id="table-thuctrang-khuvuc" class="table table-sm table-bordered">
              <thead><tr><th>Khu vực (maquan)</th><th>N mẫu</th><th>n không đạt</th><th>%</th><th>KTC 95%</th></tr></thead>
              <tbody>${khuVucRows}</tbody>
            </table>

            <h6 class="mt-3">Tỷ lệ không đạt theo loại mẫu</h6>
            <p class="tab1-table-subtitle">Đơn vị: mẫu (n = ${nMau.toLocaleString('vi-VN')}); tổng số mẫu không đạt = ${nMauKhongDat}.</p>
            <table id="table-thuctrang-loaimau" class="table table-sm table-bordered">
              <thead><tr><th>Loại mẫu (loaimau_id)</th><th>N mẫu</th><th>n không đạt</th><th>%</th><th>KTC 95%</th></tr></thead>
              <tbody>${loaiMauRows}</tbody>
            </table>

            <h6 class="mt-3">Bản đồ phân bố ${nDiem.toLocaleString('vi-VN')} điểm giám sát (đạt/không đạt)</h6>
            <p class="tab1-table-subtitle">Đơn vị: điểm (N = ${nDiem.toLocaleString('vi-VN')}); bấm vào chú giải (legend) trên bản đồ để lọc theo Đạt/Không đạt.</p>
            <div id="tab1-map-container" style="height: 450px; width: 100%; border-radius: 10px; overflow: hidden"></div>
          `;

          drawTab1Charts(paramGroups, samples, byKhuVuc);
          drawTab1Map(points);
        }

        function drawTab1Charts(paramGroups, samples, byKhuVuc) {
          // Chart.js nạp lười: chưa có thì đợi tải xong rồi gọi lại đúng hàm này
          if (typeof Chart === 'undefined') {
            loadLib('chartjs').then(() => drawTab1Charts(paramGroups, samples, byKhuVuc)).catch((e) => showToast('error', e.message));
            return;
          }
          ['nhomts', 'khuvuc'].forEach((k) => {
            if (tab1Charts[k]) tab1Charts[k].destroy();
          });

          const paramLabels = paramGroups.map((g) => g.label);
          const paramRates = paramGroups.map((g) => {
            const n = samples.filter((s) => s[g.code] !== null && s[g.code] !== undefined).length;
            const k = samples.filter((s) => isFailValue(s[g.code])).length;
            return n > 0 ? +((k / n) * 100).toFixed(2) : 0;
          });

          const nhomtsCanvas = document.getElementById('chart-tab1-nhomts');
          if (nhomtsCanvas) {
            tab1Charts.nhomts = new Chart(nhomtsCanvas.getContext('2d'), {
              type: 'bar',
              data: {
                labels: paramLabels,
                datasets: [{ label: '% không đạt', data: paramRates, backgroundColor: '#f26522' }],
              },
              options: {
                responsive: true,
                plugins: { title: { display: true, text: 'Tỷ lệ không đạt theo nhóm thông số (%)' } },
                scales: { y: { beginAtZero: true } },
              },
            });
          }

          const khuVucLabels = Object.keys(byKhuVuc).sort();
          const khuVucRates = khuVucLabels.map((kv) => {
            const { n, k } = byKhuVuc[kv];
            return +((k / n) * 100).toFixed(2);
          });
          const khuVucCanvas = document.getElementById('chart-tab1-khuvuc');
          if (khuVucCanvas) {
            tab1Charts.khuvuc = new Chart(khuVucCanvas.getContext('2d'), {
              type: 'bar',
              data: {
                labels: khuVucLabels,
                datasets: [{ label: '% không đạt', data: khuVucRates, backgroundColor: '#008b99' }],
              },
              options: {
                responsive: true,
                plugins: { title: { display: true, text: 'Tỷ lệ không đạt theo khu vực (%)' } },
                scales: { y: { beginAtZero: true } },
              },
            });
          }
        }

        let tab1FilterState = 'all'; // 'all' | 'dat' | 'khongdat' — trạng thái lọc legend
        let tab1PointsCache = []; // cache validPoints để lọc lại khi bấm legend, không cần load lại DB

        function drawTab1Map(points) {
          const container = document.getElementById('tab1-map-container');
          // Chỉ lấy điểm có lat/lng hợp lệ (khác null/0) — phòng dữ liệu
          // lỗi, dù hiện tại cả 1.219 điểm monitoring_points đều hợp lệ.
          const validPoints = (points || []).filter(
            (p) => p.lat !== null && p.lat !== undefined && p.lat !== 0 && p.lng !== null && p.lng !== undefined && p.lng !== 0
          );
          if (!container || validPoints.length === 0) return;

          tab1PointsCache = validPoints;
          tab1FilterState = 'all';

          if (tab1Map) {
            tab1Map.remove();
            tab1Map = null;
          }
          tab1Map = L.map('tab1-map-container', { preferCanvas: true, zoomAnimation: false }).setView([10.78, 106.7], 10);
          // preferCanvas: html2canvas vẽ lệch lớp SVG của Leaflet khi xuất PDF
          L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, attribution: 'Tiles © Esri' }).addTo(tab1Map);

          drawTab1BoundaryOverlay();
          setupTab1MapLegend(validPoints);
          renderTab1MapMarkers('all');
          setTimeout(() => tab1Map && tab1Map.invalidateSize(), 200);
        }

        /**
         * (C) Ranh giới hành chính TP.HCM (sau sáp nhập) — TÁI SỬ DỤNG đúng
         * lớp GeoJSON app đã có sẵn (bảng settings, name='HCM_Boundaries',
         * nạp qua loadHCMBoundary() -> lưu ở window.hcmGeoJSON, dùng chung
         * với bản đồ chính). Thứ tự lớp: basemap -> ranh giới -> cluster.
         * Chỉ vẽ đường viền (fillOpacity rất thấp) để không che điểm.
         * Nếu app CHƯA có lớp này (window.hcmGeoJSON rỗng và không tải
         * được) -> KHÔNG tự bịa ranh giới, chỉ log cảnh báo rõ ràng.
         */
        function drawTab1BoundaryOverlay() {
          const draw = () => {
            if (!window.hcmGeoJSON || !tab1Map) return;
            try {
              L.geoJSON(window.hcmGeoJSON, {
                style: { color: '#34495e', weight: 1, opacity: 0.8, fillOpacity: 0.02 },
                interactive: false,
              }).addTo(tab1Map);
              console.log('🗺️ [Tab 1] Đã vẽ overlay ranh giới TP.HCM (window.hcmGeoJSON) lên bản đồ.');
            } catch (e) {
              console.warn('⚠️ [Tab 1] Không thể vẽ ranh giới TP.HCM:', e.message);
            }
          };

          if (window.hcmGeoJSON) {
            draw();
          } else if (typeof loadHCMBoundary === 'function') {
            loadHCMBoundary()
              .then(draw)
              .catch((e) => console.warn('⚠️ [Tab 1] loadHCMBoundary() lỗi:', e.message));
          } else {
            console.warn(
              '⚠️ [Tab 1] App chưa có lớp ranh giới TP.HCM khả dụng. Bỏ qua overlay, chỉ dùng basemap + fit bounds.'
            );
          }
        }

        /**
         * (B) Khởi tạo legend dạng NÚT BẤM (góc dưới phải bản đồ) để lọc
         * điểm theo Đạt/Không đạt. Số đếm hiển thị LUÔN là tổng thật (không
         * đổi theo bộ lọc) để người xem biết bối cảnh.
         */
        function setupTab1MapLegend(validPoints) {
          if (tab1Map._legendControl) return;

          const nDat = validPoints.filter((p) => p.khong_dat !== 1).length;
          const nKhongDat = validPoints.filter((p) => p.khong_dat === 1).length;

          const legendControl = L.control({ position: 'bottomright' });
          legendControl.onAdd = function () {
            const div = L.DomUtil.create('div', 'tab1-legend-box');
            div.innerHTML = `
              <span id="tab1-legend-all" class="tab1-legend-item active" title="Bấm để lọc">Tất cả</span>
              <span id="tab1-legend-dat" class="tab1-legend-item" title="Bấm để lọc"><span class="dot dot-pass"></span> Đạt (n=${nDat})</span>
              <span id="tab1-legend-khongdat" class="tab1-legend-item" title="Bấm để lọc"><span class="dot dot-fail"></span> Không đạt ≥1 mẫu (n=${nKhongDat})</span>
            `;
            L.DomEvent.disableClickPropagation(div);
            div.querySelector('#tab1-legend-all').addEventListener('click', () => setTab1MapFilter('all'));
            div.querySelector('#tab1-legend-dat').addEventListener('click', () => setTab1MapFilter('dat'));
            div.querySelector('#tab1-legend-khongdat').addEventListener('click', () => setTab1MapFilter('khongdat'));
            return div;
          };
          legendControl.addTo(tab1Map);
          tab1Map._legendControl = legendControl;
        }

        /**
         * Bấm lại vào mục đang active (hoặc "Tất cả") sẽ quay về hiển thị
         * cả hai; bấm "Đạt"/"Không đạt" sẽ chỉ hiển thị đúng nhóm đó.
         */
        function setTab1MapFilter(newState) {
          tab1FilterState = tab1FilterState === newState ? 'all' : newState;
          ['all', 'dat', 'khongdat'].forEach((key) => {
            const el = document.getElementById(`tab1-legend-${key}`);
            if (el) el.classList.toggle('active', tab1FilterState === key);
          });
          renderTab1MapMarkers(tab1FilterState);
        }

        /**
         * Vẽ marker cho tập điểm ĐÃ LỌC theo trạng thái legend vào 1
         * cluster group mới (thay thế cluster cũ). Cluster + fit bounds
         * cập nhật theo đúng tập điểm đang hiển thị. Popup luôn đầy đủ
         * (point_code, n_mau, số mẫu không đạt) ở mọi trạng thái lọc.
         */
        function renderTab1MapMarkers(filterState) {
          if (!tab1Map) return;

          const pointsToShow = tab1PointsCache.filter((p) => {
            if (filterState === 'dat') return p.khong_dat !== 1;
            if (filterState === 'khongdat') return p.khong_dat === 1;
            return true;
          });

          if (tab1Map._clusterGroup) {
            tab1Map.removeLayer(tab1Map._clusterGroup);
          }
          const clusterGroup =
            typeof L.markerClusterGroup === 'function' ? L.markerClusterGroup() : L.layerGroup();

          pointsToShow.forEach((p) => {
            const color = p.khong_dat === 1 ? '#c0392b' : '#27ae60';
            const soMauKhongDat = Math.round((p.n_mau || 0) * (p.ty_le_khong_dat || 0));
            L.circleMarker([p.lat, p.lng], {
              radius: 6,
              color,
              fillColor: color,
              fillOpacity: 0.85,
              weight: 1,
            })
              .bindPopup(
                `<b>Mã điểm:</b> ${p.point_code}<br><b>Số mẫu:</b> ${p.n_mau}<br><b>Số mẫu không đạt:</b> ${soMauKhongDat}<br><b>Kết luận điểm:</b> ${
                  p.khong_dat === 1 ? 'Không đạt' : 'Đạt'
                }<br><b>Tỷ lệ không đạt:</b> ${((p.ty_le_khong_dat || 0) * 100).toFixed(1)}%`
              )
              .addTo(clusterGroup);
          });
          clusterGroup.addTo(tab1Map);
          tab1Map._clusterGroup = clusterGroup;

          if (pointsToShow.length > 0) {
            const bounds = L.latLngBounds(pointsToShow.map((p) => [p.lat, p.lng]));
            tab1Map.fitBounds(bounds, { padding: [20, 20] });
          }
        }

        /**
         * TAB 2 — Bộ tiêu chí & trọng số (đơn vị = TIÊU CHÍ).
         * Chỉ đọc nguyên trạng từ delphi_criteria/criteria_weights/ahp_submissions.
         */
        async function loadResearchTab2() {
          const container = document.getElementById('tab2-content');
          if (!container) return;
          container.innerHTML = '<p class="text-muted p-3"><i class="fa-solid fa-spinner fa-spin"></i> Đang tải...</p>';

          try {
            const [{ data: criteria, error: cErr }, { data: weights, error: wErr }, { data: submissions, error: sErr }, phieu, { data: bo, error: bErr }] =
              await Promise.all([
                supabaseClient.from('delphi_criteria').select('*').order('thu_tu', { ascending: true }),
                supabaseClient.from('criteria_weights').select('*'),
                supabaseClient.from('ahp_submissions').select('ma_chuyen_gia, ma_tran_key, items, matrix, lan_nop'),
                fetchAllRows('delphi_responses', 'ma_chuyen_gia, vong', (q) => q.order('id')),
                supabaseClient.from('research_datasets').select('danh_sach_ahp').eq('id', NC_BO).maybeSingle(),
              ]);
            if (bErr) throw bErr;
            if (cErr) throw cErr;
            if (wErr) throw wErr;
            if (sErr) throw sErr;

            renderTab2(criteria || [], weights || [], submissions || [], AHPCore.hoiDongAhp(phieu), bo && bo.danh_sach_ahp);
            return true;
          } catch (err) {
            console.error('Lỗi tải Tab 2:', err);
            container.innerHTML = `<p class="text-danger p-3">Lỗi: ${err.message}</p>`;
          }
        }

        function renderTab2(criteria, weights, submissions, hoiDong, danhSachAhp) {
          const container = document.getElementById('tab2-content');
          const co = (v) => v !== null && v !== undefined, so = (v, k = 2) => (co(v) ? Number(v).toFixed(k).replace('.', ',') : '—');
          // cùng cách tính với Module 2: CR của ma trận gộp, chỉ gồm chuyên gia hợp lệ
          const giu = criteria.filter((c) => c.trang_thai === 'giu_lai');
          const ahp = giu.length ? AHPCore.tongHopAhp(AHPCore.buildAhpHierarchy(giu), submissions, hoiDong) : { matrixResults: {}, hop_le: [], so_bo: false };
          const crNhom = (n) => (ahp.matrixResults[n] ? `${so(ahp.matrixResults[n].cr, 3)}` : 'không có ma trận');

          // tiêu chí Delphi đã giữ nhưng bị loại khi chốt danh sách AHP: Bảng 3.6 vẫn phải ghi kết luận của Delphi. Danh sách chỉ có hiệu lực khi khớp các tiêu chí đang giữ.
          const ds = (danhSachAhp && danhSachAhp.tieu_chi) || [], khop = ds.filter((t) => t.giu).map((t) => t.ma).sort().join() === giu.map((c) => c.ma_tieu_chi).sort().join();
          const loaiAhp = new Map(khop ? ds.filter((t) => !t.giu).map((t) => [t.ma, t.ly_do]) : []), delphiGiu = (c) => c.trang_thai === 'giu_lai' || loaiAhp.has(c.ma_tieu_chi);
          const kametRows = criteria
            .map((c) => {
              return `<tr>
                <td><b>${ScoringCore.maHienThi(c.ma_tieu_chi)}</b> ${escapeHtml(c.ten_tieu_chi)}</td>
                <td>${so(c.mqi)}</td>
                <td>${so(c.qqi)}</td>
                <td>${so(c.vqi, 1)}; ${so(c.icvi)}; ${so(c.mqi_kha_thi)}; ${so(co(c.ty_le_chua_co_dl) ? 100 * c.ty_le_chua_co_dl : null, 1)}</td>
                <td>${loaiAhp.has(c.ma_tieu_chi) ? `Giữ; dự trữ khi chốt danh sách AHP (${escapeHtml(loaiAhp.get(c.ma_tieu_chi))})` : { giu_lai: 'Giữ', loai: 'Loại', khong_dong_thuan: 'Chưa đồng thuận', du_tru: 'Dự trữ', vong_sau: 'Chờ vòng sau' }[c.trang_thai] || 'Chưa có kết luận'}</td>
              </tr>`;
            })
            .concat(criteria.length ? `<tr class="table-secondary fw-bold"><td>S-CVI/Ave (các tiêu chí được giữ)</td><td></td><td></td><td>${so(AHPCore.scviAve(criteria.filter((c) => delphiGiu(c) && co(c.icvi)).map((c) => ({ de_xuat: 'giu_lai', icvi: Number(c.icvi) }))))}</td><td></td></tr>` : [])
            .join('');

          const sumW = weights.reduce((s, w) => s + Number(w.w_toan_cuc), 0);
          const sumOk = weights.length > 0 && Math.abs(sumW - 1) < 0.001;
          const weightRows = [...weights]
            .sort((a, b) => Number(b.w_toan_cuc) - Number(a.w_toan_cuc))
            .map(
              (w) => `<tr>
                <td><b>${ScoringCore.maHienThi(w.ma_tieu_chi)}</b></td>
                <td>${so(w.w_toan_cuc, 4)}</td>
                <td>${crNhom(w.nhom)} (${RESEARCH_GROUP_LABEL_FULL[w.nhom] || w.nhom})</td>
              </tr>`
            )
            .join('');

          const crRows = Object.entries(ahp.matrixResults)
            .map(([key, m]) => {
              const crOk = m.cr <= AHPCore.NGUONG.cr;
              return `<tr><td>${escapeHtml(key)}</td><td>${m.nExperts}</td><td class="${
                crOk ? '' : 'kamet-diff-flag'
              }">${m.cr.toFixed(4)} ${crOk ? '<i class="fa-solid fa-check-circle ic-ok"></i>' : '<i class="fa-solid fa-triangle-exclamation ic-warn"></i>'}</td></tr>`;
            })
            .join('');
          const nBoQua = new Set(submissions.map((s) => s.ma_chuyen_gia)).size - ahp.hop_le.length;
          const ahpText = `${ahp.hop_le.length} chuyên gia AHP hợp lệ${ahp.so_bo ? ' (sơ bộ)' : ''}${nBoQua ? ` · ${nBoQua} người nộp không được tính` : ''}${(ahp.phai_xem_lai || []).length ? ` · ${ahp.phai_xem_lai.length} người phải xem lại phiếu` : ''}`;

          const lyDoTam = weights.length ? AHPCore.lyDoTrongSoTam(giu.map((c) => c.ma_tieu_chi), weights.map((w) => w.ma_tieu_chi), ahp.hop_le.length, ahp.so_bo) : [];
          container.innerHTML = buildTab2Html(criteria, weights, kametRows, weightRows, crRows, sumW, sumOk, ahpText, lyDoTam, ahp.matrixResults.GROUP ? `${so(ahp.matrixResults.GROUP.cr, 3)} (giữa các nhóm)` : '—');
          drawTab2Chart(weights);
        }

        function buildTab2Html(criteria, weights, kametRows, weightRows, crRows, sumW, sumOk, ahpText, lyDoTam, crGiuaNhom) {
          const tam = lyDoTam.length > 0;
          return `
            <div class="kamet-summary-bar">
              <span class="kamet-summary-chip" style="background:#eef;border:1px solid #99a;color:#334">
                ${criteria.length} tiêu chí ứng viên · ${criteria.filter((c) => c.trang_thai === 'giu_lai').length} tiêu chí giữ lại
              </span>
              <span class="kamet-summary-chip" style="background:#eef;border:1px solid #99a;color:#334">
                ${ahpText}
              </span>
              <span class="kamet-summary-chip ${sumOk && !tam ? 'kamet-chip-giu' : 'kamet-chip-loai'}">
                Tổng trọng số toàn cục: ${sumW.toFixed(4)} ${
            tam && sumOk ? '(số tạm)' : sumOk ? '<i class="fa-solid fa-check-circle ic-ok"></i>' : weights.length === 0 ? '(chưa có dữ liệu)' : '<i class="fa-solid fa-xmark ic-no"></i> lệch ≥0.001'
          }
              </span>
            </div>

            <h6 class="mt-3">Bảng 3.6. Đồng thuận chuyên gia theo KAMET</h6>
            <table id="table-kamet-tab2" class="table table-sm table-bordered">
              <thead><tr><th>Tiêu chí</th><th>Mqi</th><th>Qqi</th><th>Vqi (%); I-CVI; khả thi (trung bình); % chưa có dữ liệu</th><th>Kết luận</th></tr></thead>
              <tbody>${kametRows || '<tr><td colspan="5" class="text-muted">Chưa có dữ liệu KAMET</td></tr>'}</tbody>
            </table>

            <h6 class="mt-3">Bảng 3.7. Trọng số AHP của các tiêu chí (${tam ? 'số tạm' : 'tiêu chí đã giữ lại'})</h6>
            ${tam ? `<p class="mt-canh-bao" style="padding-left:12px"><b>Số tạm, không dùng làm kết quả đề tài:</b> ${escapeHtml(lyDoTam.join('; '))}.</p>` : ''}
            ${
              weights.length > 0
                ? `<table id="table-ahp-weights-tab2" class="table table-sm table-bordered">
                    <thead><tr><th>Tiêu chí</th><th>Trọng số AHP</th><th>CR (nhóm)</th></tr></thead>
                    <tbody>${tam ? '<tr><td colspan="3"><b>SỐ TẠM, không dùng làm kết quả đề tài</b></td></tr>' : ''}${weightRows}<tr class="table-secondary fw-bold"><td>TỔNG</td><td>${sumW.toFixed(4).replace('.', ',')}</td><td>${crGiuaNhom}</td></tr></tbody>
                  </table>`
                : '<p class="text-muted">Chưa có trọng số AHP (chạy Module 2 "Tổng hợp trọng số AHP" trước).</p>'
            }

            <div style="display:flex; gap:20px; flex-wrap:wrap; margin: 14px 0">
              <div style="flex:1;min-width:280px"><canvas id="chart-tab2-weights" height="220"></canvas></div>
              <div style="flex:1;min-width:280px">
                <h6>CR tổng hợp theo ma trận AHP</h6>
                <table class="table table-sm table-bordered">
                  <thead><tr><th>Ma trận</th><th>N chuyên gia</th><th>CR</th></tr></thead>
                  <tbody>${crRows || '<tr><td colspan="3" class="text-muted">Chưa có phiếu AHP hợp lệ</td></tr>'}</tbody>
                </table>
              </div>
            </div>

            <h6 class="mt-3">Cây phân cấp AHP${tam ? ' (số tạm)' : ''}</h6>
            <div id="tab2-hierarchy">${renderAhpHierarchyTree(weights)}</div>
          `;
        }

        function renderAhpHierarchyTree(weights) {
          if (!weights || weights.length === 0)
            return '<p class="text-muted">Chưa có dữ liệu trọng số để dựng cây.</p>';
          const byGroup = {};
          weights.forEach((w) => {
            if (!byGroup[w.nhom]) byGroup[w.nhom] = [];
            byGroup[w.nhom].push(w);
          });
          return Object.keys(byGroup)
            .map((g) => {
              const items = byGroup[g]
                .sort((a, b) => Number(b.w_toan_cuc) - Number(a.w_toan_cuc))
                .map(
                  (w) =>
                    `<li>${w.ma_tieu_chi} — w_cục_bộ=${Number(w.w_cuc_bo).toFixed(3)}, w_toàn_cục=${Number(
                      w.w_toan_cuc
                    ).toFixed(3)}</li>`
                )
                .join('');
              const wNhom = byGroup[g][0] ? Number(byGroup[g][0].w_nhom).toFixed(3) : '—';
              return `<div style="margin-bottom:8px"><b>${
                RESEARCH_GROUP_LABEL_FULL[g] || g
              }</b> (w_nhóm=${wNhom})<ul>${items}</ul></div>`;
            })
            .join('');
        }

        function drawTab2Chart(weights) {
          // Chart.js nạp lười: chưa có thì đợi tải xong rồi gọi lại đúng hàm này
          if (typeof Chart === 'undefined') {
            loadLib('chartjs').then(() => drawTab2Chart(weights)).catch((e) => showToast('error', e.message));
            return;
          }
          if (tab2Chart) tab2Chart.destroy();
          const canvas = document.getElementById('chart-tab2-weights');
          if (!canvas || weights.length === 0) return;

          const sorted = [...weights].sort((a, b) => Number(b.w_toan_cuc) - Number(a.w_toan_cuc));
          tab2Chart = new Chart(canvas.getContext('2d'), {
            type: 'bar',
            data: {
              labels: sorted.map((w) => w.ma_tieu_chi),
              datasets: [
                {
                  label: 'Trọng số toàn cục',
                  data: sorted.map((w) => Number(w.w_toan_cuc)),
                  backgroundColor: '#008b99',
                },
              ],
            },
            options: {
              indexAxis: 'y',
              responsive: true,
              plugins: { title: { display: true, text: 'Xếp hạng trọng số toàn cục các tiêu chí' } },
            },
          });
        }

        /** Các vị trí cắt trang (px): cắt ở mép dưới của khối gần cuối trang nhất; không có mép nào thì cắt đúng cuối trang. */
        function pdfChiaTrang(cao, caoTrang, mep) {
          const cat = [0];
          while (cao - cat[cat.length - 1] > caoTrang) {
            const dau = cat[cat.length - 1], cuoi = dau + caoTrang;
            // mép nằm quá sớm (dưới nửa trang) thì bỏ, để không sinh trang gần như trống
            cat.push(Math.floor(Math.max(...mep.filter((m) => m > dau + caoTrang / 2 && m <= cuoi), 0)) || cuoi);
          }
          return cat.concat(cao);
        }

        /** Chụp một khối HTML vào PDF, chia nhiều trang nếu dài. Tiêu đề là HTML vì phông mặc định của jsPDF không có chữ Việt. */
        async function pdfThemKhoi(pdf, element, tieuDe, trangMoi) {
          const h = document.createElement('h4');
          h.textContent = tieuDe;
          element.prepend(h);
          try {
            const canvas = await html2canvas(element, { scale: 1.5, backgroundColor: '#ffffff', useCORS: true });
            const khung = element.getBoundingClientRect(), tl = canvas.width / khung.width;
            const mep = [...element.querySelectorAll('tr, p, li, h4, h5, h6, canvas, .leaflet-container')].map((e) => (e.getBoundingClientRect().bottom - khung.top) * tl);
            const rong = pdf.internal.pageSize.getWidth() - 20, mm = rong / canvas.width;
            const cat = pdfChiaTrang(canvas.height, Math.floor((pdf.internal.pageSize.getHeight() - 24) / mm), mep);
            for (let i = 0; i < cat.length - 1; i++) {
              const manh = document.createElement('canvas');
              manh.width = canvas.width;
              manh.height = cat[i + 1] - cat[i];
              manh.getContext('2d').drawImage(canvas, 0, -cat[i]);
              if (trangMoi || i) pdf.addPage();
              pdf.addImage(manh.toDataURL('image/png'), 'PNG', 10, 10, rong, manh.height * mm, undefined, 'FAST'); // FAST: có nén
            }
          } finally {
            h.remove();
          }
        }

        /** Kiểm chứng chạy xong giữa lúc chụp thì hình và thời điểm không còn cùng một lần chạy: không lưu tệp. */
        function pdfKiemLanChay(runTime) {
          if (validationRunTime !== runTime) throw new Error('Kết quả kiểm chứng vừa đổi trong lúc xuất. Hãy xuất lại.');
        }

        /** Chân trang: chỉ chữ không dấu (phông mặc định của jsPDF). */
        function pdfChanTrang(pdf, runTime) {
          const n = pdf.internal.getNumberOfPages();
          const run = runTime ? `Run: ${runTime}` : 'Chua chay kiem chung';
          for (let i = 1; i <= n; i++) {
            pdf.setPage(i);
            pdf.setFontSize(8);
            pdf.setTextColor(120);
            pdf.text(`${run} - Trang ${i}/${n}`, 10, pdf.internal.pageSize.getHeight() - 6);
          }
        }

        /**
         * Xuất báo cáo tổng PDF: gộp trang bìa + Tab 1 + Tab 2 + Tab 3.
         */
        async function exportResearchFullPDF() {
          showToast('info', 'Đang tạo báo cáo tổng PDF (có thể mất vài giây)...');
          const originalActiveTab =
            document.querySelector('#modal-research .tab-button.active')?.getAttribute('data-research-tab') ||
            'kiemchung';
          const bia = document.createElement('div');

          let khungTab1 = null;
          try {
            const luot = researchTai;
            const [[, ok1, ok2]] = await Promise.all([luot, loadLib('jspdf'), loadLib('html2canvas'), loadLib('chartjs')]); // không có thư viện biểu đồ thì không xuất hình trống
            const hong = [!ok1 && 'Tab 1', !ok2 && 'Tab 2'].filter(Boolean).join(', ');
            if (hong) throw new Error(`${hong} chưa tải được dữ liệu. Đóng rồi mở lại cửa sổ Kết quả nghiên cứu, sau đó xuất lại.`);
            const runTime = validationRunTime;
            const { jsPDF } = window.jspdf;
            const pdf = new jsPDF('p', 'mm', 'a4');

            const {
              data: { user },
            } = await supabaseClient.auth.getUser();
            bia.style.cssText = 'position:fixed;left:-10000px;top:0;width:794px;padding:120px 40px 40px;background:#fff;color:#000;text-align:center';
            bia.innerHTML = `<p>Bộ tiêu chí xác định vị trí điểm lấy mẫu giám sát ngoại kiểm</p>
              <p>Ngày xuất: ${new Date().toLocaleString('vi-VN')}<br>Người xuất: ${escapeHtml((user && user.email) || 'admin')}${
              runTime ? `<br>Lần chạy kiểm chứng: ${new Date(runTime).toLocaleString('vi-VN')}` : '<br>Chưa chạy kiểm chứng'
            }</p>`;
            document.body.appendChild(bia);
            await pdfThemKhoi(pdf, bia, 'BÁO CÁO KẾT QUẢ NGHIÊN CỨU', false);

            const tabsToCapture = [
              { id: 'research-tab-thuctrang', key: 'thuctrang', title: tab1Bo === '2026' ? 'TAB 1: THỰC TRẠNG NGOẠI KIỂM 2026' : 'TAB 1: THỰC TRẠNG NGOẠI KIỂM 2025 (BỘ NỀN)' },
              { id: 'research-tab-tieuchi', key: 'tieuchi', title: 'TAB 2: BỘ TIÊU CHÍ & TRỌNG SỐ' },
              { id: 'research-tab-kiemchung', key: 'kiemchung', title: 'TAB 3: KIỂM CHỨNG & BẢN ĐỒ ƯU TIÊN' },
            ];

            for (const tab of tabsToCapture) {
              switchResearchTab(tab.key);
              if (tab.key === 'thuctrang' && tab1Map && tab1Map._clusterGroup) {
                // bảng cuộn ngang: nới khung cho đủ cột, nếu không ảnh chụp bị cắt bên phải
                khungTab1 = document.getElementById(tab.id);
                khungTab1.style.minWidth = Math.max(0, ...[...khungTab1.querySelectorAll('.mt-cuon')].map((x) => x.scrollWidth)) + 'px';
                // bản đồ tạo lúc tab ẩn có kích thước 0: tính lại rồi canh khung theo các điểm
                tab1Map.invalidateSize({ animate: false });
                const b = tab1Map._clusterGroup.getBounds();
                if (b.isValid()) tab1Map.fitBounds(b, { animate: false });
              }
              await new Promise((r) => setTimeout(r, 1500)); // chờ biểu đồ vẽ xong và nền bản đồ tải
              await pdfThemKhoi(pdf, document.getElementById(tab.id), tab.title, true);
            }

            if (researchTai !== luot) throw new Error('Cửa sổ vừa được mở lại trong lúc xuất. Hãy xuất lại.');
            pdfKiemLanChay(runTime);
            pdfChanTrang(pdf, runTime);
            pdf.save(`Bao_cao_ket_qua_nghien_cuu_${new Date().toISOString().slice(0, 10)}.pdf`);
            showToast('success', 'Đã xuất báo cáo tổng PDF.');
          } catch (err) {
            console.error('Lỗi xuất báo cáo tổng:', err);
            showToast('error', 'Lỗi khi xuất báo cáo: ' + err.message);
          } finally {
            bia.remove();
            if (khungTab1) khungTab1.style.minWidth = '';
            switchResearchTab(originalActiveTab);
          }
        }

        let researchTai = null; // chờ các tab tải xong rồi mới chụp PDF
        function openResearchModal() {
          const modal = document.getElementById('modal-research');
          if (modal) modal.style.display = 'block';
          // chờ lượt tải trước xong rồi mới tải lại: lượt cũ không ghi đè nội dung của lượt mới
          researchTai = Promise.resolve(researchTai).then(() => Promise.all([loadLatestAnalysisRunBadge(), loadResearchTab1(), loadResearchTab2()]));
        }

        function closeResearchModal() {
          const modal = document.getElementById('modal-research');
          if (modal) modal.style.display = 'none';
        }

        /**
         * Đọc analysis_run MỚI NHẤT để mọi tab hiển thị nhất quán cùng 1 lần
         * chạy (đúng yêu cầu 5.3: "mọi số hiển thị truy được về run đã lưu").
         */
        async function loadLatestAnalysisRunBadge() {
          const badge = document.getElementById('research-run-badge');
          if (!badge) return;
          try {
            const { data, error } = await supabaseClient
              .from('analysis_runs')
              .select('run_time, nguoi_thuc_hien, n_diem, n_khong_dat, trong_so, ket_qua_kiem_dinh')
              .like('mo_ta', 'Module %') // bỏ qua các lần chạy phụ trợ (IDW/Kriging) để Tab Kết quả luôn bám Module 3/4
              .order('run_time', { ascending: false })
              .limit(1);
            if (error) throw error;

            if (!data || data.length === 0) {
              badge.innerHTML = `<div class="ahp-single-note">
                <i class="fa-solid fa-triangle-exclamation"></i>
                Chưa có <code>analysis_run</code> nào được lưu. Vui lòng chạy
                Module 3 ("CHẤM ĐIỂM NGUY CƠ") và Module 4 ("CHẠY KIỂM CHỨNG
                THỐNG KÊ") trước để có bằng chứng đầy đủ. Tab 1/2 vẫn hiển thị
                được số liệu mô tả trực tiếp từ DB bên dưới.
              </div>`;
              return;
            }

            const run = data[0];
            const weightsVersion = Array.isArray(run.trong_so) && run.trong_so[0]
              ? new Date(run.trong_so[0].updated_at).toLocaleString('vi-VN')
              : '—';
            badge.innerHTML = `<span class="kamet-summary-chip kamet-chip-giu">
              <i class="fa-solid fa-shield-halved"></i> Kết quả từ run:
              ${new Date(run.run_time).toLocaleString('vi-VN')} · người chạy: ${run.nguoi_thuc_hien || '—'}
              · N=${run.n_diem ?? '—'} điểm (${run.n_khong_dat ?? '—'} không đạt)
              · trọng số version: ${weightsVersion}
            </span>`;
          } catch (err) {
            console.error('Lỗi tải analysis_run:', err);
            badge.innerHTML = `<p class="text-muted">Không thể tải thông tin run gần nhất: ${err.message}</p>`;
          }
        }

        function switchResearchTab(tabName) {
          document
            .querySelectorAll('#modal-research .tab-button[data-research-tab]')
            .forEach((btn) => btn.classList.remove('active'));
          const activeBtn = document.querySelector(
            `#modal-research .tab-button[data-research-tab="${tabName}"]`
          );
          if (activeBtn) activeBtn.classList.add('active');

          document
            .querySelectorAll('#modal-research .tab-panel')
            .forEach((panel) => panel.classList.remove('active'));
          const panel = document.getElementById(`research-tab-${tabName}`);
          if (panel) panel.classList.add('active');
        }

        /**
         * Lấy monitoring_points (đã có R/nhóm/khong_dat) + features động
         * theo criteria_weights hiện có (JOIN point_attributes), gọi
         * /api/validate (Node xác thực admin -> proxy sang stats_service),
         * render kết quả và lưu 1 analysis_run bất biến.
         */
        async function runStatisticalValidation() {
          const btn = document.getElementById('btn-run-validation');
          const progressEl = document.getElementById('validation-progress');
          if (btn) {
            btn.disabled = true;
            btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> ĐANG CHẠY...';
          }
          progressEl.innerText = '⏳ Đang tải dữ liệu điểm...';

          try {
            // fetchAllRows() để tránh bị PostgREST giới hạn 1000 dòng —
            // monitoring_points có thể có N > 1000 điểm đã tính diem_r,
            // nếu bị cắt sẽ làm SAI N thực tế đưa vào kiểm định thống kê.
            const points = await fetchAllRows(
              'monitoring_points',
              'point_code, khong_dat, diem_r, nhom_uu_tien, n_mau',
              (q) => q.not('diem_r', 'is', null).order('point_code')
            );
            console.log(`📊 [Module 4] Đã tải ${points.length} điểm có diem_r để kiểm chứng thống kê.`);

            if (!points || points.length < 10) {
              progressEl.innerHTML =
                '<i class="fa-solid fa-triangle-exclamation ic-warn"></i> Cần tối thiểu 10 điểm đã có điểm R (chạy Module 3 trước).';
              return;
            }

            const { data: weightRows, error: wErr } = await supabaseClient
              .from('criteria_weights')
              .select('ma_tieu_chi');
            if (wErr) throw wErr; // lỗi mạng không phải là thiếu dữ liệu: dừng, không lưu bằng chứng
            const featureCodes = (weightRows || []).map((w) => w.ma_tieu_chi);

            let attrByCode = {};
            {
              const pointCodes = points.map((p) => p.point_code);
              let attrRows = [];
              const CHUNK = 300;
              for (let i = 0; i < pointCodes.length; i += CHUNK) {
                const { data, error } = await supabaseClient
                  .from('point_attributes')
                  .select('*')
                  .in('point_code', pointCodes.slice(i, i + CHUNK));
                if (error) throw error;
                attrRows = attrRows.concat(data || []);
              }
              attrRows.forEach((a) => (attrByCode[a.point_code] = a));
            }

            progressEl.innerText = '⏳ Đang chuẩn bị dữ liệu (đã ẩn danh) cho bộ kiểm định...';

            const payloadPoints = points.map((p) => {
              const features = {};
              if (attrByCode[p.point_code]) {
                featureCodes.forEach((code) => {
                  const config = ScoringCore.CRITERIA_MAP[code];
                  if (!config) return;
                  const val = ScoringCore.getFeatureValue(attrByCode[p.point_code], config);
                  if (val !== null) features[code] = val;
                });
              }
              return {
                khong_dat: p.khong_dat,
                R: Number(p.diem_r),
                nhom_uu_tien: RESEARCH_GROUP_LABEL_TO_CODE[p.nhom_uu_tien] || null,
                features,
                // phục vụ phân tích độ nhạy (ẩn danh: chỉ mã phường/xã, không tọa độ)
                coord_conf: attrByCode[p.point_code]?.do_tin_cay_toa_do || null,
                cluster: attrByCode[p.point_code]?.ma_xa || null,
                n_mau: p.n_mau ?? null,
              };
            });

            if (window.userRole !== 'admin') {
              throw new Error('Chỉ Admin mới được phép chạy kiểm định thống kê.');
            }

            const result = await runStatsInBrowser({
              points: payloadPoints,
              alpha: 0.05,
              bootstrap_n: 2000,
              random_state: 42,
            }, (t) => { progressEl.innerText = '⏳ ' + t; });
            progressEl.innerText = '⏳ Đang lưu bằng chứng vào analysis_runs...';
            validationRunTime = await saveValidationAnalysisRun(result, payloadPoints);
            lastValidationResult = result; // chỉ nhận khi đã lưu: PDF, CSV và màn hình cùng một lần chạy

            renderValidationResult(result);
            progressEl.innerHTML = `<i class="fa-solid fa-check-circle ic-ok"></i> Hoàn tất (N=${result.metadata.n_points}, ${result.metadata.elapsed_seconds}s).`;
            showToast('success', 'Đã chạy kiểm chứng thống kê thành công.');
            return true;
          } catch (err) {
            console.error('❌ Lỗi chạy kiểm chứng:', err);
            progressEl.innerHTML = `<i class="fa-solid fa-xmark ic-no"></i> Lỗi: ${err.message}`;
            showToast('error', 'Lỗi khi chạy kiểm chứng: ' + err.message);
            return false;
          } finally {
            if (btn) {
              btn.disabled = false;
              btn.innerHTML = '<i class="fa-solid fa-vial"></i> Chạy kiểm chứng thống kê';
            }
          }
        }

        // MODULE 4: chạy stats_core.py trong trình duyệt (Pyodide, Web Worker) — không cần server.
        let statsWorker = null;
        function runStatsInBrowser(params, onProgress) {
          if (params.points.length < 10) {
            return Promise.reject(new Error('Cần tối thiểu 10 điểm để chạy kiểm định thống kê ổn định (nhận được ' + params.points.length + ').'));
          }
          if (!statsWorker) statsWorker = new Worker('stats-worker.js?v=20261225a', { type: 'module' });
          return new Promise((resolve, reject) => {
            const id = `${Date.now()}-${Math.random()}`;
            // nghe riêng theo id: hai lượt chạy cùng lúc không ghi đè nhau
            const w = statsWorker, xong = (f, v) => { w.removeEventListener('message', nghe); w.removeEventListener('error', hong); f(v); };
            const nghe = (e) => {
              const m = e.data;
              if (m.type === 'progress') onProgress && onProgress(m.text);
              else if (m.type === 'result' && m.id === id) xong(resolve, m.result);
              else if (m.type === 'error' && m.id === id) xong(reject, new Error(m.error));
            };
            const hong = (e) => xong(reject, new Error(e.message || 'Worker lỗi'));
            w.addEventListener('message', nghe); w.addEventListener('error', hong);
            statsWorker.postMessage({ id, params });
          });
        }

        async function saveValidationAnalysisRun(result, payloadPoints) {
          const checksumInput = stableStringify(
            payloadPoints
              .map((p) => [p.khong_dat, p.R, p.nhom_uu_tien || null, p.features || null])
              .sort((a, b) => (stableStringify(a) > stableStringify(b) ? 1 : -1))
          );
          const dataChecksum = await sha256Hex(checksumInput);

          const {
            data: { user },
          } = await supabaseClient.auth.getUser();

          const runTime = new Date().toISOString();
          const { error } = await supabaseClient.from('analysis_runs').insert({
            run_time: runTime,
            nguoi_thuc_hien: (user && user.email) || 'admin',
            mo_ta: 'Module 4 - Kiểm chứng thống kê bộ tiêu chí (χ²/logistic/ROC-AUC)',
            data_checksum: dataChecksum,
            n_diem: result.metadata.n_points,
            n_khong_dat: result.metadata.n_khong_dat,
            ket_qua_kiem_dinh: result,
            phien_ban_thu_vien: result.metadata.library_versions,
          });
          if (error) throw new Error('Không lưu được bằng chứng vào analysis_runs: ' + error.message);
          await loadLatestAnalysisRunBadge(); // nhãn phải theo lần vừa chạy
          return runTime;
        }

        function fmtOR(v) {
          return v === null || v === undefined ? '—' : Number(v).toFixed(2);
        }
        function fmtP(display) {
          return display || '—';
        }

        function renderValidationResult(result) {
          const container = document.getElementById('validation-content');
          if (!container) return;

          if (result.error) {
            container.innerHTML = `<p class="text-danger p-3">${result.error}</p>`;
            return;
          }

          const gc = result.group_comparison || {};
          const uni = result.logistic_univariate || {};
          const multi = result.logistic_multivariate || {};
          const roc = result.roc_auc || {};

          let html = `<div style="font-size:13px">`;

          // --- Metadata ---
          html += `<div class="kamet-summary-bar">
            <span class="kamet-summary-chip" style="background:#eef;border:1px solid #99a;color:#334">
              N=${result.metadata.n_points} điểm · ${result.metadata.n_khong_dat} không đạt (${(result.metadata.ty_le_khong_dat * 100).toFixed(1)}%)
            </span>
            <span class="kamet-summary-chip" style="background:#eef;border:1px solid #99a;color:#334">
              Thư viện: scipy ${result.metadata.library_versions.scipy} · statsmodels ${result.metadata.library_versions.statsmodels} · sklearn ${result.metadata.library_versions.scikit_learn}
            </span>
          </div>`;

          // --- (a) Bảng χ²/Fisher ---
          html += `<h6 class="mt-3"><i class="fa-solid fa-table"></i> (a) So sánh tỷ lệ không đạt giữa các nhóm nguy cơ</h6>`;
          if (gc.crosstab) {
            const groupLabelVN = { thap: 'Thấp', tb: 'Trung bình', tb_cao: 'Trung bình-cao', cao: 'Ưu tiên cao' };
            let rows = gc.crosstab.groups
              .map((g, i) => {
                const [dat, khongDat] = gc.crosstab.observed[i];
                const total = dat + khongDat;
                const rate = total > 0 ? ((khongDat / total) * 100).toFixed(1) : '—';
                return `<tr><td>${groupLabelVN[g] || g}</td><td>${dat}</td><td>${khongDat}</td><td>${total}</td><td>${rate}%</td></tr>`;
              })
              .join('');
            html += `<table class="table table-sm table-bordered">
              <thead><tr><th>Nhóm</th><th>Đạt</th><th>Không đạt</th><th>Tổng</th><th>Tỷ lệ không đạt</th></tr></thead>
              <tbody>${rows}</tbody></table>`;
            if (gc.test) {
              html += `<p>Kiểm định: <b>${gc.test.method}</b> — thống kê=${fmtOR(gc.test.statistic)}, p=${fmtP(gc.test.p_display)}</p>`;
            }
            if (gc.trend_test && !gc.trend_test.error) {
              html += `<p>Cochran-Armitage trend test: thống kê=${fmtOR(gc.trend_test.statistic)}, p=${fmtP(gc.trend_test.p_display)}</p>`;
            }
            (gc.warnings || []).forEach((w) => {
              html += `<p class="kamet-diff-flag"><i class="fa-solid fa-triangle-exclamation"></i> ${w}</p>`;
            });
          } else {
            html += `<p class="text-muted">${(gc.warnings || []).join(' ')}</p>`;
          }

          html += renderValidationLogisticSection(uni, multi);
          html += renderValidationRocSection(roc);
          html += `</div>`;
          container.innerHTML = html;

          if (roc.roc) drawRocChart(roc.roc, roc.auc);
        }

        function renderValidationLogisticSection(uni, multi) {
          let html = `<h6 class="mt-3"><i class="fa-solid fa-chart-line"></i> (b) Hồi quy logistic</h6>`;

          html += `<p><b>Đơn biến (khong_dat ~ R):</b></p>`;
          if (uni.result) {
            html += `<table class="table table-sm table-bordered">
              <thead><tr><th>N (dùng/loại thiếu)</th><th>OR</th><th>KTC 95%</th><th>p</th><th>Pseudo-R²</th></tr></thead>
              <tbody><tr>
                <td>${uni.n_obs} / ${uni.n_dropped_missing}</td>
                <td>${fmtOR(uni.result.OR)}</td>
                <td>[${fmtOR(uni.result.OR_ci95[0])}, ${fmtOR(uni.result.OR_ci95[1])}]</td>
                <td>${fmtP(uni.result.p_display)}</td>
                <td>${fmtOR(uni.result.pseudo_r2_mcfadden)}</td>
              </tr></tbody></table>`;
          } else {
            html += `<p class="text-muted">${(uni.warnings || []).join(' ')}</p>`;
          }

          html += `<p><b>Đa biến (theo các tiêu chí đã chuẩn hóa có trọng số):</b></p>`;
          if (multi.result) {
            const rows = Object.keys(multi.result.variables)
              .map((code) => {
                const v = multi.result.variables[code];
                const vif =
                  multi.vif && multi.vif[code] !== undefined
                    ? Number(multi.vif[code]).toFixed(2)
                    : '—';
                return `<tr><td>${code}</td><td>${fmtOR(v.OR_adjusted)}</td><td>[${fmtOR(
                  v.OR_ci95[0]
                )}, ${fmtOR(v.OR_ci95[1])}]</td><td>${fmtP(v.p_display)}</td><td>${vif}</td></tr>`;
              })
              .join('');
            html += `<table class="table table-sm table-bordered">
              <thead><tr><th>Biến</th><th>OR hiệu chỉnh</th><th>KTC 95%</th><th>p</th><th>VIF</th></tr></thead>
              <tbody>${rows}</tbody></table>
              <p>N = ${multi.n_obs} (loại ${multi.n_dropped_missing} điểm thiếu biến) · Pseudo-R² = ${fmtOR(
              multi.result.pseudo_r2_mcfadden
            )}</p>`;
          } else {
            html += `<p class="text-muted">${(multi.warnings || []).join(' ')}</p>`;
          }
          (multi.warnings || []).forEach((w) => {
            html += `<p class="kamet-diff-flag"><i class="fa-solid fa-triangle-exclamation"></i> ${w}</p>`;
          });
          (uni.warnings || []).forEach((w) => {
            html += `<p class="kamet-diff-flag"><i class="fa-solid fa-triangle-exclamation"></i> ${w}</p>`;
          });

          return html;
        }

        function renderValidationRocSection(roc) {
          let html = `<h6 class="mt-3"><i class="fa-solid fa-chart-area"></i> (c) Khả năng phân biệt của thang điểm R</h6>`;

          if (!roc.auc) {
            html += `<p class="text-muted">${(roc.warnings || []).join(' ')}</p>`;
            return html;
          }

          html += `<div style="display:flex;gap:20px;flex-wrap:wrap">
            <div style="flex:1;min-width:280px">
              <canvas id="roc-chart-canvas" height="220"></canvas>
            </div>
            <div style="flex:1;min-width:280px">
              <p><b>AUC</b> = ${fmtOR(roc.auc.value)} (KTC 95% bootstrap: [${fmtOR(
            roc.auc.ci95[0]
          )}, ${fmtOR(roc.auc.ci95[1])}], n=${roc.auc.bootstrap_n_valid})</p>
              <p><b>Ngưỡng tối ưu (Youden's J)</b>: R = ${fmtOR(roc.youden.threshold)}</p>
              <table class="table table-sm table-bordered">
                <thead><tr><th></th><th>Giá trị</th><th>KTC 95%</th></tr></thead>
                <tbody>
                  <tr><td>Độ nhạy (Se)</td><td>${fmtOR(roc.youden.sensitivity)}</td><td>[${fmtOR(
            roc.youden.sensitivity_ci95[0]
          )}, ${fmtOR(roc.youden.sensitivity_ci95[1])}]</td></tr>
                  <tr><td>Độ đặc hiệu (Sp)</td><td>${fmtOR(roc.youden.specificity)}</td><td>[${fmtOR(
            roc.youden.specificity_ci95[0]
          )}, ${fmtOR(roc.youden.specificity_ci95[1])}]</td></tr>
                </tbody>
              </table>
              <p><b>Ma trận nhầm lẫn</b> (ngưỡng ${fmtOR(roc.confusion_matrix.threshold)}):</p>
              <table class="table table-sm table-bordered text-center">
                <thead><tr><th></th><th>Dự báo Không đạt</th><th>Dự báo Đạt</th></tr></thead>
                <tbody>
                  <tr><td>Thực tế Không đạt</td><td>TP=${roc.confusion_matrix.TP}</td><td>FN=${
            roc.confusion_matrix.FN
          }</td></tr>
                  <tr><td>Thực tế Đạt</td><td>FP=${roc.confusion_matrix.FP}</td><td>TN=${
            roc.confusion_matrix.TN
          }</td></tr>
                </tbody>
              </table>
              <p>Mann-Whitney U: R trung bình đạt=${fmtOR(
                roc.mann_whitney.R_mean_dat
              )} vs không đạt=${fmtOR(roc.mann_whitney.R_mean_khong_dat)}, p=${fmtP(
            roc.mann_whitney.p_display
          )}</p>
              <p style="font-size:11.5px;color:#888"><i class="fa-solid fa-circle-info"></i> Dữ liệu mất cân bằng lớp nhẹ — dùng AUC/Se/Sp làm chỉ số chính, không dùng accuracy.</p>
            </div>
          </div>`;
          (roc.warnings || []).forEach((w) => {
            html += `<p class="kamet-diff-flag"><i class="fa-solid fa-triangle-exclamation"></i> ${w}</p>`;
          });
          return html;
        }

        function drawRocChart(rocData, aucData) {
          // Chart.js nạp lười: chưa có thì đợi tải xong rồi gọi lại đúng hàm này
          if (typeof Chart === 'undefined') {
            loadLib('chartjs').then(() => drawRocChart(rocData, aucData)).catch((e) => showToast('error', e.message));
            return;
          }
          const canvas = document.getElementById('roc-chart-canvas');
          if (!canvas) return;
          if (rocChartInstance) rocChartInstance.destroy();

          const points = rocData.fpr.map((f, i) => ({ x: f, y: rocData.tpr[i] }));
          rocChartInstance = new Chart(canvas.getContext('2d'), {
            type: 'scatter',
            data: {
              datasets: [
                {
                  label: `ROC (AUC=${fmtOR(aucData.value)})`,
                  data: points,
                  showLine: true,
                  borderColor: '#008b99',
                  backgroundColor: 'rgba(0,139,153,0.1)',
                  pointRadius: 0,
                  borderWidth: 2,
                },
                {
                  label: 'Đường tham chiếu (ngẫu nhiên)',
                  data: [
                    { x: 0, y: 0 },
                    { x: 1, y: 1 },
                  ],
                  showLine: true,
                  borderColor: '#ccc',
                  borderDash: [5, 5],
                  pointRadius: 0,
                  borderWidth: 1,
                },
              ],
            },
            options: {
              responsive: true,
              scales: {
                x: { title: { display: true, text: '1 - Độ đặc hiệu (FPR)' }, min: 0, max: 1 },
                y: { title: { display: true, text: 'Độ nhạy (TPR)' }, min: 0, max: 1 },
              },
              plugins: { title: { display: true, text: 'Đường cong ROC' } },
            },
          });
        }

        function exportValidationCSV() {
          if (!lastValidationResult) {
            return showToast('warning', 'Chưa có kết quả kiểm chứng để xuất. Hãy chạy trước.');
          }
          const r = lastValidationResult;
          let csv = 'Chỉ số,Giá trị\n';
          csv += `N điểm,${r.metadata.n_points}\n`;
          csv += `N không đạt,${r.metadata.n_khong_dat}\n`;
          csv += `Chi-square,${r.group_comparison.test ? r.group_comparison.test.statistic : ''}\n`;
          csv += `Chi-square p,${r.group_comparison.test ? r.group_comparison.test.p_value : ''}\n`;
          csv += `OR don bien,${r.logistic_univariate.result ? r.logistic_univariate.result.OR : ''}\n`;
          csv += `OR don bien p,${r.logistic_univariate.result ? r.logistic_univariate.result.p_value : ''}\n`;
          csv += `AUC,${r.roc_auc.auc ? r.roc_auc.auc.value : ''}\n`;
          csv += `AUC CI lower,${r.roc_auc.auc ? r.roc_auc.auc.ci95[0] : ''}\n`;
          csv += `AUC CI upper,${r.roc_auc.auc ? r.roc_auc.auc.ci95[1] : ''}\n`;
          csv += `Youden threshold,${r.roc_auc.youden ? r.roc_auc.youden.threshold : ''}\n`;
          csv += `Sensitivity,${r.roc_auc.youden ? r.roc_auc.youden.sensitivity : ''}\n`;
          csv += `Specificity,${r.roc_auc.youden ? r.roc_auc.youden.specificity : ''}\n`;

          const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
          const link = document.createElement('a');
          link.href = URL.createObjectURL(blob);
          link.download = `Kiem_chung_thong_ke_${new Date().toISOString().slice(0, 10)}.csv`;
          link.click();
          showToast('success', 'Đã xuất file CSV.');
        }

        async function exportValidationPDF() {
          if (!lastValidationResult) {
            return showToast('warning', 'Chưa có kết quả kiểm chứng để xuất. Hãy chạy trước.');
          }
          showToast('info', 'Đang tạo file PDF...');
          try {
            await Promise.all([loadLib('jspdf'), loadLib('html2canvas')]);
            const { jsPDF } = window.jspdf;
            const pdf = new jsPDF('p', 'mm', 'a4');
            const runTime = validationRunTime;
            await pdfThemKhoi(pdf, document.getElementById('research-tab-kiemchung'), 'Kết quả kiểm chứng thống kê - Module 4', false);
            pdfKiemLanChay(runTime);
            pdfChanTrang(pdf, runTime);
            pdf.save(`Kiem_chung_thong_ke_${new Date().toISOString().slice(0, 10)}.pdf`);
            showToast('success', 'Đã xuất file PDF.');
          } catch (err) {
            console.error('Lỗi xuất PDF:', err);
            showToast('error', 'Lỗi khi xuất PDF: ' + err.message);
          }
        }

        window.onload = async () => {
          const {
            data: { session },
          } = await supabaseClient.auth.getSession();

          if (session) {
            // Nếu đã có session, nạp lại quyền hạn từ profiles
            const { data: profile } = await supabaseClient
              .from('profiles')
              .select('role')
              .eq('id', session.user.id)
              .single();

            if (profile) {
              window.userRole = profile.role;
              document.getElementById('login-overlay').style.display = 'none';
              applyPermissions(profile.role);
              init();
              return;
            }
          }
          // Nếu chưa đăng nhập hoặc có lỗi profile, hiện overlay login
          document.getElementById('login-overlay').style.display = 'flex';
        };
        async function handleLogout() {
          await supabaseClient.auth.signOut();
          location.reload(); // Tải lại trang để hiện lại màn hình Login
        }
        // Thêm vào cuối file JS (sau window.onload)
        // 1. Hàm ẩn/hiện mật khẩu
        function togglePassword(inputId) {
          const input = document.getElementById(inputId);
          const iconId =
            inputId === 'current-password'
              ? 'toggle-icon-current'
              : inputId === 'new-password'
              ? 'toggle-icon-new'
              : 'toggle-icon-confirm';
          const icon = document.getElementById(iconId);

          if (input.type === 'password') {
            input.type = 'text';
            icon.classList.replace('fa-eye', 'fa-eye-slash');
          } else {
            input.type = 'password';
            icon.classList.replace('fa-eye-slash', 'fa-eye');
          }
        }

        // 2. Hàm xử lý đổi mật khẩu chính
        async function processChange(e) {
          e.preventDefault();
          const newPw = document.getElementById('new-pw').value;
          const confirmPw = document.getElementById('confirm-pw').value;
          const msg = document.getElementById('pw-msg');
          const submitBtn = document.getElementById('submit-pw');

          // Kiểm tra khớp mật khẩu
          if (newPw !== confirmPw) {
            msg.style.color = '#ff4d4d';
            msg.innerText = 'Mật khẩu xác nhận không khớp.';
            return;
          }

          if (newPw.length < 6) {
            msg.style.color = '#ff4d4d';
            msg.innerText = 'Mật khẩu phải từ 6 ký tự.';
            return;
          }

          try {
            submitBtn.disabled = true;
            submitBtn.value = 'ĐANG LƯU...';

            const { error } = await supabaseClient.auth.updateUser({
              password: newPw,
            });
            if (error) throw error;

            // Thành công -> Đếm ngược 10s để Logout
            let timeLeft = 10;
            msg.style.color = '#00ff00';

            const timer = setInterval(() => {
              msg.innerHTML = `<i class="fa-solid fa-check-circle ic-ok"></i> Thành công. Đăng xuất sau <b>${timeLeft}s</b>`;
              timeLeft--;
              if (timeLeft < 0) {
                clearInterval(timer);
                handleLogout();
              }
            }, 1000);
          } catch (err) {
            msg.style.color = '#ff4d4d';
            msg.innerText = 'Lỗi: ' + err.message;
            submitBtn.disabled = false;
            submitBtn.value = 'Đổi mật khẩu';
          }
        }

        function openChangePasswordPage() {
          document.getElementById('change-password-overlay').style.display =
            'flex';
          document.getElementById('password-message').innerText = '';
        }
        // Hàm xử lý đổi mật khẩu (ĐÃ SỬA LỖI)
        async function handleChangePassword(event) {
          event.preventDefault();

          const currentPassword =
            document.getElementById('current-password').value;
          const newPassword = document.getElementById('new-password').value;
          const confirmPassword =
            document.getElementById('confirm-password').value;
          const messageElement = document.getElementById('password-message');

          // Kiểm tra mật khẩu mới
          if (newPassword !== confirmPassword) {
            messageElement.style.color = '#ff4d4d';
            messageElement.innerText = 'Mật khẩu xác nhận không khớp.';
            return;
          }

          if (newPassword.length < 6) {
            messageElement.style.color = '#ff4d4d';
            messageElement.innerText = 'Mật khẩu phải có ít nhất 6 ký tự.';
            return;
          }

          try {
            // Hiển thị trạng thái xử lý
            const submitBtn = document.querySelector(
              '.form input[type="submit"]'
            );
            submitBtn.value = 'Đang xử lý...';
            submitBtn.disabled = true;

            // 1. LẤY EMAIL HIỆN TẠI TỪ SESSION (SỬA LỖI TẠI ĐÂY)
            const {
              data: { user },
              error: userError,
            } = await supabaseClient.auth.getUser();
            if (userError || !user)
              throw new Error('Không thể lấy thông tin người dùng');

            const email = user.email;

            // 2. XÁC THỰC LẠI VỚI MẬT KHẨU HIỆN TẠI
            const { error: authError } =
              await supabaseClient.auth.signInWithPassword({
                email: email,
                password: currentPassword,
              });

            if (authError) throw new Error('Mật khẩu hiện tại không chính xác');

            // 3. CẬP NHẬT MẬT KHẨU MỚI
            const { error: updateError } = await supabaseClient.auth.updateUser(
              {
                password: newPassword,
              }
            );

            if (updateError) throw updateError;

            // 4. THÔNG BÁO THÀNH CÔNG VÀ ĐẾM NGƯỢC
            messageElement.style.color = '#f26522';
            messageElement.innerHTML =
              '<i class="fa-solid fa-check-circle ic-ok"></i> Đổi mật khẩu thành công. Tự động đăng xuất sau <span id="countdown">5</span> giây...';

            // Đếm ngược và đăng xuất
            let countdown = 5;
            const countdownElement = document.getElementById('countdown');

            const timer = setInterval(() => {
              countdown--;
              countdownElement.textContent = countdown;

              if (countdown <= 0) {
                clearInterval(timer);
                handleLogout();
              }
            }, 1000);
          } catch (error) {
            console.error('Lỗi đổi mật khẩu:', error);
            messageElement.style.color = '#f26522';
            messageElement.innerText = `Lỗi: ${
              error.message || 'Có lỗi xảy ra'
            }`;

            // Reset nút submit
            const submitBtn = document.querySelector(
              '.form input[type="submit"]'
            );
            submitBtn.value = 'Đổi mật khẩu';
            submitBtn.disabled = false;
          }
        }
        // Hàm toggle menu tài khoản
        function toggleAccountMenu() {
          const menu = document.getElementById('account-menu');
          const header = document.querySelector('.collapsible');

          // Thêm/loại bỏ class "show"
          menu.classList.toggle('show');
          header.classList.toggle('show');
        }

        // Đảm bảo menu ẩn khi load trang
        document.addEventListener('DOMContentLoaded', () => {
          const menu = document.getElementById('account-menu');
          menu.classList.remove('show');
          document.querySelector('.collapsible').classList.remove('show');
        });
        function parseAIAnalysis(text) {
          if (!text || typeof text !== 'string') return [];

          let cleanText = text.replace(/\r\n/g, '\n').trim();
          const sections = [];
          let actionSection = null; // Biến tạm để giữ phần Hành động

          // 1. TÌM PHẦN [HÀNH ĐỘNG] NHƯNG CHƯA ĐẨY VÀO MẢNG NGAY
          const actionMatch = cleanText.match(
            /\[HÀNH ĐỘNG\]:\s*(\{[\s\S]*?\})/
          );
          if (actionMatch) {
            try {
              let jsonStr = actionMatch[1]
                .replace(/'/g, '"')
                .replace(/(\w+)(?=\s*:)/g, '"$1"');

              const actionObj = escapeDeep(JSON.parse(jsonStr));
              actionSection = {
                title: 'HÀNH ĐỘNG KHUYẾN NGHỊ',
                type: 'action_timeline',
                data: actionObj,
              };

              // Xóa khỏi text chính để các bước sau không xử lý lại
              cleanText = cleanText.replace(actionMatch[0], '').trim();
            } catch (e) {
              console.warn('Lỗi parse JSON hành động:', e);
            }
          }

          // 2. XỬ LÝ CÁC PHẦN PHÂN TÍCH (ĐẨY VÀO MẢNG TRƯỚC)
          const rawSections = cleanText.split(
            /(?=\n\d+\.|\n\[.*?\]|^ \d+\.|^\d+\.|^\[.*?\])/g
          );

          for (let sec of rawSections) {
            const trimmedSec = sec.trim();
            if (!trimmedSec) continue;

            const lines = trimmedSec.split('\n');
            let rawTitle = lines[0].trim();
            let rawBody = lines.slice(1).join('\n').trim();

            let finalTitle = /^(\d+\.|\[.*?\])/.test(rawTitle) ? rawTitle : '';
            if (!finalTitle) rawBody = rawTitle + '\n' + rawBody;

            const currentSection = {
              title: escapeHtml(finalTitle.replace(/\*\*/g, '').trim()),
              type: 'standard',
              content: [],
            };

            const bodyLines = rawBody
              .split('\n')
              .filter((l) => l.trim().length > 0);
            for (let line of bodyLines) {
              let processedText = escapeHtml(line.trim());

              processedText = processedText
                .replace(/\[(.*?)\]/g, '<b>[$1]</b>')
                .replace(/\*\*(.*?)\*\*/g, '<b>$1</b>')
                .replace(
                  /(Tăng)/g,
                  '<span class="trend-highlight trend-increase">$1</span>'
                )
                .replace(
                  /(Giảm)/g,
                  '<span class="trend-highlight trend-decrease">$1</span>'
                )
                .replace(
                  /(\d+[\.,]?\d*\s?(mg\/L|NTU|%|mẫu|m|°C))/gi,
                  '<strong>$1</strong>'
                );

              currentSection.content.push({
                type: /^[•\-+*→]/.test(processedText) ? 'item' : 'paragraph',
                text: processedText.replace(/^[•\-+*→]\s*/, ''),
              });
            }
            if (currentSection.content.length > 0)
              sections.push(currentSection);
          }

          // 3. CUỐI CÙNG MỚI ĐẨY HÀNH ĐỘNG VÀO (ĐỂ NÓ NẰM DƯỚI CÙNG)
          if (actionSection) {
            sections.push(actionSection);
          }

          return sections;
        }
        async function loadAIInsights() {
          console.group('🚀 LOAD AI INSIGHTS');
          try {
            const { data, error } = await supabaseClient
              .from('ai_daily_insights')
              .select('*')
              .order('prediction_date', { ascending: false })
              .limit(1);

            const container = document.getElementById('ai-content');
            if (error || !data || data.length === 0) {
              if (container)
                container.innerHTML =
                  '<div style="text-align:center; color:#999; padding:20px;">Chưa có nhận định hôm nay</div>';
              return;
            }

            const item = data[0];
            const sections = parseAIAnalysis(item.analysis_text);

            // Header: Ngày & Mức độ rủi ro
            let html = `
      <div style="margin-bottom: 15px; padding-bottom: 10px; border-bottom: 1px dashed #ddd;">
        <div style="display:flex; justify-content:space-between; align-items:center;">
           <small style="color:#666; font-weight: 500;"><i class="fa-solid fa-calendar-alt"></i> ${
             escapeHtml(item.prediction_date)
           }</small>
           <span class="risk-badge ${
             item.risk_level === 'Cao' ? 'high' : 'low'
           }">${escapeHtml(item.risk_level)}</span>
        </div>
        <div style="font-size: 0.85rem; color: #555; margin-top: 5px;">
           <i class="fa-solid fa-cloud-sun"></i> ${
             escapeHtml(item.weather_info?.desc || 'N/A')
           } | ${escapeHtml(item.weather_info?.temp || 'N/A')}°C
        </div>
      </div>
    `;

            // Render từng Section
            sections.forEach((sec) => {
              if (sec.type === 'action_timeline') {
                // --- VẼ TIMELINE HÀNH ĐỘNG ---
                html += `<div style="margin: 20px 0 10px; border-left: 4px solid #00796b; padding-left: 12px;text-align:justify">
                    <b style="color: #00796b; font-size: 0.9rem;">${escapeHtml(sec.title)}</b>
                 </div>`;

                for (let [timeframe, tasks] of Object.entries(sec.data)) {
                  let color = '#555',
                    bgColor = '#f9f9f9';
                  if (timeframe.includes('NGAY LẬP TỨC')) {
                    color = '#d32f2f';
                    bgColor = '#fff5f5';
                  } else if (timeframe.includes('NGẮN HẠN')) {
                    color = '#ef6c00';
                    bgColor = '#fff8f1';
                  } else if (timeframe.includes('TRUNG HẠN')) {
                    color = '#1976d2';
                    bgColor = '#f0f7ff';
                  }

                  html += `
            <div style="margin-bottom: 12px; padding: 12px; background: ${bgColor}; border-radius: 8px; border: 1px solid ${color}33;">
              <div style="color: ${color}; font-weight: 500; font-size: 0.8rem; margin-bottom: 8px; display: flex; align-items: center; ">
                <i class="fa-solid fa-bolt-lightning" style="margin-right: 8px;"></i> ${timeframe}
              </div>
              <ul style="margin: 0; padding-left: 18px; color: #333; font-size: 0.85rem; line-height: 1.6;text-align: justify;">
                ${tasks
                  .map((task) => `<li style="margin-bottom: 4px;">${task}</li>`)
                  .join('')}
              </ul>
            </div>
          `;
                }
              } else {
                // --- VẼ NHẬN ĐỊNH TIÊU CHUẨN ---
                if (sec.title) {
                  const isBracket = /^\[.*?\]/.test(sec.title);
                  const titleStyle = isBracket
                    ? 'color:#00796b; font-weight: 500; margin-top:18px;'
                    : 'font-weight: 500; margin-top:15px; color:#333;';
                  html += `<div style="${titleStyle} margin-bottom:10px; font-size:0.95rem;">${sec.title}</div>`;
                }

                sec.content.forEach((line) => {
                  const isItem = line.type === 'item';
                  const style = `display: block; margin-bottom: 8px; line-height: 1.6; text-align: justify; font-size: 0.88rem; color:#444; ${
                    isItem ? 'padding-left: 18px; position: relative;' : ''
                  }`;
                  const bullet = isItem
                    ? `<span style="position:absolute; left:0; color:#00796b;">${
                        /^[→]/.test(line.text) ? '' : '•'
                      }</span>`
                    : '';
                  html += `<div style="${style}">${bullet}${line.text}</div>`;
                });
              }
            });

            container.innerHTML = html;

            // CẬP NHẬT ZONE TAGS (Phường bị ảnh hưởng)
            const zoneContainer = document.getElementById('zone-tags');
            if (zoneContainer && item.affected_wards) {
              const wards = Array.isArray(item.affected_wards)
                ? item.affected_wards
                : item.affected_wards.split(/[,\n]/).filter((w) => w.trim());
              zoneContainer.innerHTML = wards
                .map((w) => `<span class="zone-badge">${escapeHtml(w.trim())}</span>`)
                .join('');
            }
          } catch (err) {
            console.error('💥 Lỗi loadAIInsights:', err);
            if (document.getElementById('ai-content')) {
              document.getElementById('ai-content').innerHTML =
                '<div style="color:red; font-size:0.8rem; padding:10px;">Lỗi xử lý dữ liệu AI</div>';
            }
          } finally {
            console.groupEnd();
          }
        }

        // Hàm đóng mở Modal
        function toggleAIModal() {
          const modal = document.getElementById('ai-modal');

          if (modal.style.display === 'none' || modal.style.display === '') {
            modal.style.display = 'block';
            loadAIInsights(); // Tải dữ liệu khi mở
          } else {
            modal.style.display = 'none';
          }
        }

        let alertZoneLayer = null; // Chứa Polygons (Phường)
        let alertPointLayer = L.layerGroup(); // Chứa Markers (Cơ sở)
        let isAlertActive = false;

        async function toggleRiskLayer() {
          const btn = document.querySelector('.btn-activate-layer');
          if (!window.hcmGeoJSON)
            return showToast('error', 'Chưa tải xong bản đồ.');

          // --- TRƯỜNG HỢP TẮT CẢNH BÁO ---
          if (isAlertActive) {
            if (alertZoneLayer) map.removeLayer(alertZoneLayer);
            if (alertPointLayer) {
              alertPointLayer.clearLayers();
              map.removeLayer(alertPointLayer);
            }
            // Gỡ bỏ lớp Lưới lục giác khi tắt
            if (hexLayer) {
              map.removeLayer(hexLayer);
            }
            btn.innerHTML = '<i class="fa-solid fa-layer-group"></i> Cảnh báo';
            btn.classList.remove('active-alert');
            isAlertActive = false;
            return;
          }

          // --- TRƯỜNG HỢP BẬT CẢNH BÁO ---
          try {
            const { data: insight, error: insightError } = await supabaseClient
              .from('ai_daily_insights')
              .select('*')
              .order('prediction_date', { ascending: false })
              .limit(1)
              .single();

            if (insightError || !insight)
              return showToast('warning', 'Thiếu dữ liệu phân tích.');

            // Chuyển danh sách địa bàn thành chữ thường để so khớp chính xác
            const rawNames = insight.affected_wards || [];
            if (rawNames.length === 0) {
              // Không phải lỗi dữ liệu: nhận định AI của ngày này không có địa bàn nào bị cảnh báo
              // (thường do kỳ giám sát không có mẫu không đạt) nên không có gì để tô lên bản đồ.
              return showToast(
                'info',
                `Nhận định AI ngày ${insight.prediction_date} không ghi nhận địa bàn nguy cơ nào cần cảnh báo.`
              );
            }
            const cleanNames = rawNames.map((n) =>
              String(n).toLowerCase().trim()
            );

            // Lấy tọa độ các cơ sở/điểm rủi ro
            const { data: locations } = await supabaseClient
              .from('risk_locations')
              .select('*');

            let matchedWardNames = new Set();

            // Khởi tạo Layer Group cho Marker nếu chưa có
            if (!alertPointLayer) alertPointLayer = L.layerGroup();
            alertPointLayer.clearLayers();

            const aiAnalysis =
              insight.analysis_text || 'Chưa có nhận định chuyên sâu.';

            // --- TẦNG 1: VẼ POLYGON (PHƯỜNG) ---
            alertZoneLayer = L.geoJSON(window.hcmGeoJSON, {
              filter: function (feature) {
                if (!feature.properties?.tenXa) return false;
                const name = feature.properties.tenXa.trim().toLowerCase();
                const isMatched = cleanNames.includes(name);
                if (isMatched) matchedWardNames.add(name);
                return isMatched;
              },
              style: {
                fillColor: '#f26522',
                weight: 2,
                opacity: 1,
                color: '#ffffff',
                fillOpacity: 0.5,
              },
              onEachFeature: function (feature, layer) {
                const p = feature.properties;
                const density =
                  p.dienTich > 0 ? (p.danSo / p.dienTich).toFixed(0) : 0;

                // Giữ nguyên Popup Phường "Đẹp" của sếp
                const popupContent = `
            <div class="risk-popup-container">
                <div class="risk-popup-header">
                    <span class="risk-label">CAO</span>
                    <b>${escapeHtml(p.tenXa.toUpperCase())}</b>
                </div>
                <div class="risk-popup-body">
                    <table class="risk-info-table">
                        <tr><td><i class="fa-solid fa-users"></i> Dân số:</td><td><b>${p.danSo.toLocaleString()}</b> người</td></tr>
                        <tr><td><i class="fa-solid fa-vector-square"></i> Diện tích:</td><td><b>${
                          p.dienTich
                        }</b> km²</td></tr>
                        <tr><td><i class="fa-solid fa-chart-area"></i> Mật độ:</td><td><b>${density}</b> người/km²</td></tr>
                    </table>
                    <hr class="popup-divider">
                    <details class="ai-details-toggle">
                        <summary><b><i class="fa-solid fa-robot"></i> HCDC WebGIS</b> More...</summary>
                        <div class="ai-text-content">
                            ${aiAnalysis.replace(/\n/g, '<br>')}
                        </div>
                    </details>
                </div>
            </div>
        `;
                layer.bindPopup(popupContent, { maxWidth: 350 });
              },
            }).addTo(map);

            // --- TẦNG 2: VẼ MARKER (CƠ SỞ) ---
            // Hàm chuẩn hóa tên tại chỗ để đảm bảo khớp tuyệt đối
            const sanitize = (name) =>
              (name || '')
                .toString()
                .toLowerCase()
                .replace(/^(phường|phuong|quận|quan|p\.|q\.)\s+/g, '')
                .trim();

            const sanitizedAI = cleanNames.map((n) => sanitize(n));
            console.log('🤖 Lõi danh sách AI dự báo:', sanitizedAI);

            if (locations) {
              locations.forEach((loc) => {
                // So khớp dựa trên cả mã phường và tên cơ sở đã chuẩn hóa
                const locWard = sanitize(loc.maphuong);
                const locName = sanitize(loc.name);

                // Nếu cơ sở thuộc phường AI báo HOẶC tên cơ sở khớp trực tiếp với AI báo
                if (
                  (sanitizedAI.includes(locWard) ||
                    sanitizedAI.includes(locName)) &&
                  loc.lat &&
                  loc.lng
                ) {
                  console.log(
                    `✅ Khớp cơ sở rủi ro: ${escapeHtml(loc.name)} (${loc.lat}, ${loc.lng})`
                  );

                  const marker = L.marker([loc.lat, loc.lng], {
                    icon: L.divIcon({
                      className: 'risk-marker-pulse',
                      html: `<div class="pulse-red"><i class="fa-solid fa-triangle-exclamation"></i></div>`,
                      iconSize: [30, 30],
                    }),
                  }).bindPopup(`
                            <div style="text-align:justify;">
                                <b style="color:#e74c3c;"><i class="fa-solid fa-triangle-exclamation ic-warn"></i> Vị trí rủi ro</b><br>
                                <b>${escapeHtml(loc.name)}</b><br>
                                <small>Địa bàn: ${
                                  loc.maphuong || 'Đang cập nhật'
                                }</small><br>
                                <small>Loại hình: ${escapeHtml(loc.type)}</small>
                            </div>
                        `);
                  marker.addTo(alertPointLayer);
                }
              });
            }

            alertPointLayer.addTo(map);

            // --- CÁCH TÍNH BOUNDS AN TOÀN TUYỆT ĐỐI ---
            let bounds = L.latLngBounds();
            let hasValidData = false;

            // 1. KIỂM TRA LỚP PHƯỜNG (Tầng vùng)
            if (alertZoneLayer && alertZoneLayer.getLayers().length > 0) {
              bounds.extend(alertZoneLayer.getBounds());
              hasValidData = true;
            }

            // 2. KIỂM TRA LỚP MARKER (Tầng điểm)
            if (alertPointLayer && alertPointLayer.getLayers().length > 0) {
              alertPointLayer.eachLayer((layer) => {
                if (layer.getLatLng) bounds.extend(layer.getLatLng());
              });
              hasValidData = true;
            }

            // --- XỬ LÝ KẾT QUẢ CUỐI CÙNG ---
            if (hasValidData) {
              // Zoom bản đồ một cách mượt mà
              map.fitBounds(bounds, { padding: [50, 50], maxZoom: 16 });
              await loadRiskHexGrid();
              // Cập nhật giao diện nút bấm
              btn.innerHTML =
                '<i class="fa-solid fa-circle-stop"></i> Tắt cảnh báo';
              btn.classList.add('active-alert');
              isAlertActive = true;

              // Thông báo trạng thái thông minh cho người dùng
              const wardCount = matchedWardNames.size;
              const pointCount = alertPointLayer.getLayers().length;

              if (pointCount > 0) {
                showToast(
                  'warning',
                  `Xác định rủi ro tại ${wardCount} phường và ${pointCount} điểm cơ sở.`
                );
              } else {
                showToast(
                  'info',
                  `Phát hiện rủi ro tại ${wardCount} phường (Chưa có dữ liệu điểm cụ thể).`
                );
              }
            } else {
              // Chỉ báo lỗi khi AI báo tên hoàn toàn "lạ" không có trên bản đồ
              showToast(
                'error',
                'Tên địa bàn trong nhận định AI không khớp với ranh giới hành chính hiện tại: ' +
                  rawNames.slice(0, 5).join(', ')
              );
              console.warn('⚠️ Không tìm thấy khớp cho:', sanitizedAI);
            }
          } catch (err) {
            console.error('Lỗi khi bật lớp cảnh báo:', err);
            showToast('error', 'Có lỗi xảy ra khi xử lý dữ liệu bản đồ.');
          }
        }

        async function loadRiskHexGrid() {
          showToast(
            'info',
            'Đang dựng lưới phân tích rủi ro đa biến (Sentinel 2.0)...'
          );

          // 1. Truy vấn dữ liệu từ Materialized View
          const { data, error } = await supabaseClient
            .from('mv_risk_hexagons')
            .select('*');

          if (error) {
            console.error('Lỗi lấy lưới rủi ro:', error);
            showToast('error', 'Không thể tải lưới rủi ro.');
            return;
          }

          // 2. Dọn dẹp lớp cũ nếu đã tồn tại
          if (hexLayer) map.removeLayer(hexLayer);

          // 3. Khởi tạo lớp GeoJSON với Logic hiển thị thông minh
          hexLayer = L.geoJson(
            data.map((d) => ({
              type: 'Feature',
              geometry: d.geojson,
              properties: {
                score: d.risk_score,
                cases: d.case_count,
                water: d.water_fail_count,
                params: d.failed_params, // Nhận thông số lỗi từ SQL (Clo dư, pH, E.coli...)
              },
            })),
            {
              style: (feature) => {
                const p = feature.properties;
                // LOGIC VIỀN CẢNH BÁO: Ca bệnh > 0 nhưng mẫu nước lỗi = 0 (Cần tái kiểm tra)
                const isContradiction = p.cases > 0 && p.water === 0;

                return {
                  fillColor:
                    p.score > 5
                      ? '#d73027' // Rủi ro rất cao (Đỏ đậm)
                      : p.score > 2
                      ? '#f26522' // Rủi ro trung bình (Cam)
                      : '#fee08b', // Rủi ro thấp (Vàng)
                  fillOpacity: 0.6,
                  weight: isContradiction ? 3 : 0.8, // Viền dày 3px nếu có mâu thuẫn dữ liệu
                  color: isContradiction ? '#f26522' : '#fff', // Viền xanh Neon nếu mâu thuẫn, trắng nếu thường
                  dashArray: isContradiction ? '0' : '3', // Viền liền nếu mâu thuẫn để gây chú ý
                };
              },
              onEachFeature: (f, l) => {
                const p = f.properties;

                // Logic hiển thị nhãn cảnh báo mâu thuẫn trong Popup
                const alertBadge =
                  p.cases > 0 && p.water === 0
                    ? `<div style="background:#f26522; color:#eee; padding:2px 5px; font-size:10px; border-radius:3px; margin-bottom:5px; text-align:center;">
                      <i class="fa-solid fa-triangle-exclamation ic-warn"></i>Gợi ý khu vực giám sát lấy mẫu
                       </div>`
                    : '';

                // Xây dựng HTML cho danh sách thông số lỗi
                const paramHtml =
                  p.water > 0
                    ? `<div style="margin-top:8px; padding:8px; background:#fff3f3; border-radius:4px; border-left:4px solid #d73027;">
                        <small><b>Thông số không đạt:</b></small><br>
                        <span style="color:#d73027; font-size:12px;">${p.params}</span>
                       </div>`
                    : `<div style="margin-top:8px; padding:5px; background:#f0f9f0; border-radius:4px;">
                        <small style="color:#008b99;"><i class="fa-solid fa-check-circle ic-ok"></i> Thông số giám sát hiện đang đạt chuẩn</small>
                       </div>`;

                l.bindPopup(`
                    <div style="min-width:220px;">
                        ${alertBadge}
                        <div style="font-weight: 500; border-bottom:2px solid #eee; margin-bottom:10px; padding-bottom:5px; color:#2c3e50;">
                          <i class="fa-solid fa-draw-polygon"></i> Hexagonal Risk Grid
                        </div>
                        
                        <table style="width:100%; font-size:13px;">
                            <tr>
                                <td>Cas tiêu chảy (14 ngày):</td>
                                <td style="text-align:right;"><b style="color:#d73027; font-size:15px;">${
                                  p.cases
                                }</b></td>
                            </tr>
                            <tr>
                                <td>Mẫu nước không đạt:</td>
                                <td style="text-align:right;"><b style="color:#2980b9;">${
                                  p.water
                                }</b></td>
                            </tr>
                        </table>
                        ${paramHtml}
                        <div style="margin-top:12px; padding-top:8px; border-top:1px dashed #ccc; display:flex; justify-content:space-between; align-items:center;">
                          <span style="font-size:11px; color:#555; cursor:help; border-bottom: 1px dotted #999;" 
          title="Calculation weights: Water quality 0.7 - Diarrhea cases 0.3">
        Sentinel Score:
    </span>
    <b style="color:#2c3e50; font-size:15px; letter-spacing: 0.5px;">
        ${p.score.toFixed(1)}
    </b>
                        </div>
                        <div style="font-size:8px; color:#95a5a6; text-align:right; font-style:italic; margin-top:2px;">
    (Risk of water quality and diarrhea cases)
</div>
                    </div>
                `);
              },
            }
          ).addTo(map);

          showToast('success', 'Đã cập nhật lưới rủi ro Sentinel mới nhất.');
        }
        // ================================================================
        // 1. KHAI BÁO BIẾN TOÀN CỤC (Đặt ở đầu Script)
        // ================================================================
        var isOptimalActive = isOptimalActive || false;
        var optimalLayerGroup =
          optimalLayerGroup || L.featureGroup().addTo(map);

        // ================================================================
        // 2. KHỞI TẠO HỆ THỐNG (Gắn sự kiện khi load trang)
        // ================================================================
        document.addEventListener('DOMContentLoaded', function () {
          console.log('✅ Sentinel Optimization System Initialized');

          // === KHỞI TẠO SLIDER ===
          const quotaSlider = document.getElementById('opt-quota');
          const quotaLabel = document.getElementById('lbl-quota');
          if (quotaSlider && quotaLabel) {
            quotaSlider.oninput = function () {
              quotaLabel.textContent = this.value;
            };
          }

          const epiSlider = document.getElementById('opt-epi-weight');
          const epiLabel = document.getElementById('lbl-epi');
          if (epiSlider && epiLabel) {
            epiSlider.oninput = function () {
              epiLabel.textContent = this.value + '%';
            };
          }

          // === CHỌN TẤT CẢ PHƯỜNG ===
          const chkAll = document.getElementById('chk-all-wards');
          if (chkAll) {
            chkAll.addEventListener('change', function () {
              const isChecked = this.checked;
              document.querySelectorAll('.ward-chk').forEach((chk) => {
                chk.checked = isChecked;
              });
            });
          }

          // === GÁN SỰ KIỆN CHO NÚT THỰC THI ===
          const btnExecute = document.getElementById('btn-execute-opt');
          if (btnExecute) {
            btnExecute.onclick = executeOptimization;
          }

          console.log('🎛️ All modal controls initialized successfully');
        });

        // ================================================================
        // 3. ĐIỀU KHIỂN GIAO DIỆN (Modal & Toggle Layer)
        // ================================================================
        async function showOptimalPoints() {
          const btnOptimal = document.getElementById('btn-goiy');
          const modal = document.getElementById('modal-optimization');

          // NẾU ĐANG BẬT -> TẮT
          if (isOptimalActive) {
            optimalLayerGroup.clearLayers();
            if (map.hasLayer(optimalLayerGroup))
              map.removeLayer(optimalLayerGroup);

            btnOptimal.innerHTML =
              '<i class="fa-solid fa-wand-magic-sparkles"></i> GỢI Ý';
            btnOptimal.classList.remove('active-alert'); // Trở về màu xanh gốc
            isOptimalActive = false;
            showToast('info', 'Đã tắt Gợi ý các vị trí lấy mẫu');
            return;
          }

          // NẾU ĐANG TẮT -> MỞ MODAL CẤU HÌNH
          if (modal) {
            modal.style.display = 'block';
            const listContainer = document.getElementById('ward-list-items');
            if (listContainer && listContainer.children.length === 0) {
              await loadWardSelector();
            }
          }
        }

        // Hàm nạp danh mục phường
        async function loadWardSelector() {
          console.log('📦 Đang nạp danh mục hành chính...');
          const { data, error } = await supabaseClient
            .from('hcm_ward_stats')
            .select('maXa, tenXa')
            .order('tenXa');

          if (error) return console.error('Lỗi DB:', error.message);

          const container = document.getElementById('ward-list-items');
          if (container) {
            container.innerHTML = data
              .map(
                (w) => `
            <label class="check-item">
                <input type="checkbox" class="ward-chk" value="${w.maXa}"> ${escapeHtml(w.tenXa)}
            </label>
        `
              )
              .join('');
          }
        }

        // Bộ lọc tìm kiếm phường
        function filterWards() {
          let input = document
            .getElementById('ward-search')
            .value.toLowerCase();
          let items = document.querySelectorAll('#ward-list-items .check-item');
          items.forEach((item) => {
            item.style.display = item.innerText.toLowerCase().includes(input)
              ? 'block'
              : 'none';
          });
        }

        // ================================================================
        // 4. HÀM THỰC THI CHÍNH (Xử lý dữ liệu & Vẽ Marker)
        // ================================================================
        async function executeOptimization() {
          console.group('🚀 SENTINEL V5: ADVANCED OPTIMIZATION');

          const btnOptimal = document.getElementById('btn-goiy');
          const modal = document.getElementById('modal-optimization');

          try {
            // 1. THU THẬP THAM SỐ TỪ MODAL (Ép kiểu chặt chẽ)
            const quotaInput = document.getElementById('opt-quota');
            const quota = quotaInput ? parseInt(quotaInput.value) : 261;

            const epiWeightInput = document.getElementById('opt-epi-weight');
            const epiWeight = epiWeightInput
              ? parseFloat(epiWeightInput.value) / 100
              : 0.3;

            // Lấy danh sách phường đã chọn
            const selectedWards = Array.from(
              document.querySelectorAll('.ward-chk:checked')
            ).map((chk) => chk.value);

            // Lấy loại rủi ro (Bệnh viện, Trường học...)
            const riskTypes = Array.from(
              document.querySelectorAll('.risk-type-chk:checked')
            ).map((chk) => chk.value);

            // Tham số nâng cao (Boolean)
            const blindSpots =
              document.getElementById('opt-blind-spots')?.checked || false;
            const longTime =
              document.getElementById('opt-long-time')?.checked || false;

            // Kiểm tra đầu vào tối thiểu
            if (selectedWards.length === 0) {
              showToast(
                'warning',
                'Chọn ít nhất một phường/xã.'
              );
              console.groupEnd();
              return;
            }

            console.log('📤 Đang gửi tham số sang Sentinel V5:', {
              in_wards: selectedWards,
              in_quota: quota,
              in_risk_types: riskTypes,
            });

            // Đóng modal và thông báo bắt đầu xử lý
            if (modal) modal.style.display = 'none';
            showToast('info', 'Hệ thống đang tính toán vị trí tối ưu...');

            // 2. GỌI RPC (Sử dụng V5 để khớp tham số in_...)
            const { data, error } = await supabaseClient.rpc(
              'get_optimized_sampling_points_v5',
              {
                in_wards: selectedWards,
                in_quota: quota,
                in_epi_weight: epiWeight,
                in_risk_types: riskTypes,
                in_use_blind_spots: blindSpots,
                in_use_long_time: longTime,
              }
            );

            if (error) throw error;
            currentOptimalData = data; // LƯU DỮ LIỆU VÀO ĐÂY ĐỂ XUẤT EXCEL
            console.log(`✅ Đã lưu ${data.length} điểm để sẵn sàng xuất Excel`);

            if (!data || data.length === 0) {
              showToast(
                'warning',
                'Không tìm thấy điểm nào phù hợp. Kiểm tra lại ranh giới phường.'
              );
              console.groupEnd();
              return;
            }

            console.log(`✅ Thành công! Trả về ${data.length} điểm.`);

            // 3. LÀM SẠCH VÀ VẼ LÊN BẢN ĐỒ
            optimalLayerGroup.clearLayers();
            optimalLayerGroup.addTo(map);

            data.forEach((item) => {
              const lat = parseFloat(item.lat);
              const lng = parseFloat(item.lng);
              const score = parseFloat(item.final_score || 0);

              if (isNaN(lat) || isNaN(lng)) return;

              // Phân loại mức độ rủi ro & Màu sắc
              // THAY THẾ TOÀN BỘ KHỐI PHÂN LOẠI
              const reason = item.reason;
              let riskLabel, riskColor, riskDetail;

              if (reason === '🔥 TRỌNG ĐIỂM NGUY CƠ') {
                riskLabel = 'RẤT CAO';
                riskColor = '#c0392b';
                riskDetail = 'Trọng điểm rủi ro hoặc vùng mù giám sát.';
              } else {
                // "🛡️ GIÁM SÁT ĐỊNH KỲ"
                // Phân nhánh phụ dựa trên score để chi tiết hơn
                if (score > 100) {
                  riskLabel = 'TRUNG BÌNH';
                  riskColor = '#f1c40f';
                  riskDetail = 'Khu vực dân cư rủi ro trung bình.';
                } else {
                  riskLabel = 'THẤP';
                  riskColor = '#27ae60';
                  riskDetail = 'Giám sát định kỳ.';
                }
              }

              // Chọn Icon theo loại hình rủi ro
              const type = (item.location_type || '').toLowerCase();
              let iconClass = 'fa-droplet';
              if (type.includes('hospital') || type.includes('clinic'))
                iconClass = 'fa-hospital';
              else if (type.includes('school')) iconClass = 'fa-school';
              else if (type.includes('waste') || type.includes('landfill'))
                iconClass = 'fa-trash-can';

              // Tạo Marker với CSS Pulse Effect
              const marker = L.marker([lat, lng], {
                icon: L.divIcon({
                  className: 'custom-sampling-marker',
                  html: `
                        <div class="marker-outer" style="box-shadow: 0 0 0 4px ${riskColor}33;">
                            <div class="marker-inner" style="background-color: ${riskColor};">
                                <i class="fa-solid ${iconClass}" style="font-size: 11px;"></i>
                            </div>
                        </div>
                    `,
                  iconSize: [30, 30],
                  iconAnchor: [15, 15],
                  popupAnchor: [0, -15],
                }),
              }).bindPopup(`
                <div style="min-width: 240px;">
                    <div style="background:${riskColor}; color:white; padding:10px; text-align:center; font-weight: 500; border-radius:6px 6px 0 0;">
                        <i class="fa-solid fa-triangle-exclamation ic-warn"></i> Rủi ro: ${riskLabel}
                    </div>
                    <div style="padding:14px; background:#fff; border:1px solid #eee; border-top:none; border-radius:0 0 6px 6px;">
                        <p style="margin:0 0 8px;"><b>Đơn vị:</b> ${
                          item.ward_name
                        }</p>
                        <p style="margin:0 0 12px; font-size:12px; color:#666;">Chỉ số rủi ro: <b>${score.toFixed(
                          1
                        )}</b></p>
                        <p style="margin:0 0 8px;"><b>Lý do:</b> <i style="font-size:12px;">${
                          item.reason
                        }</i></p>
                                                
                        <a href="https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}" 
                           target="_blank" 
                           style="display:block; text-align:center; background:${riskColor}; color:white; padding:10px; border-radius:6px; text-decoration:none; font-weight:400; font-size:12px;">
                           <i class="fa-solid fa-location-arrow"></i> DẪN ĐƯỜNG GOOGLE MAPS
                        </a>
                    </div>
                </div>
            `);

              marker.addTo(optimalLayerGroup);
            });

            // 4. ZOOM VÀ CẬP NHẬT TRẠNG THÁI NÚT
            const bounds = optimalLayerGroup.getBounds();
            if (bounds.isValid()) {
              map.fitBounds(bounds, { padding: [60, 60], maxZoom: 16 });
            }

            if (btnOptimal) {
              btnOptimal.innerHTML =
                '<i class="fa-solid fa-circle-stop"></i> Tắt gợi ý';
              btnOptimal.classList.add('active-alert');
            }

            isOptimalActive = true;
            showToast('success', `Hệ thống đã phân bổ ${data.length} vị trí.`);
          } catch (err) {
            console.error('💥 Lỗi Sentinel:', err);
            showToast('error', 'Không thể thực thi tối ưu hóa: ' + err.message);
          } finally {
            console.groupEnd();
          }
        }
        function closeOptimalModal() {
          const modal = document.getElementById('modal-optimization');
          if (modal) modal.style.display = 'none';
        }
        async function handleAdminSync() {
          // Quyền được kiểm bằng vai trò đăng nhập (không dùng mật khẩu cố định trong mã nguồn);
          // việc ghi thật vào DB vẫn do RLS phía Supabase quyết định.
          if (window.userRole !== 'admin') {
            showToast('error', 'Chỉ Admin mới được đồng bộ địa chỉ.');
            return;
          }
          showToast('success', 'Bắt đầu quá trình bảo trì dữ liệu...');
          await syncWardsAddresses();
        }
        async function syncWardsAddresses() {
          showToast('info', 'Bắt đầu giải mã địa chỉ hàng loạt...');

          // 1. Lấy danh sách các phường chưa có địa chỉ
          const { data: wards, error } = await supabaseClient
            .from('hcm_ward_stats')
            .select('maXa, X, Y')
            .is('dia_chi_goi_y', null);

          if (error) return console.error(error);
          if (wards.length === 0)
            return showToast('success', 'Tất cả địa chỉ đã được cập nhật.');

          for (const ward of wards) {
            // Gọi API giải mã (Reverse Geocoding)
            try {
              const response = await fetch(
                `https://nominatim.openstreetmap.org/reverse?format=json&lat=${ward.Y}&lon=${ward.X}&zoom=18`,
                {
                  headers: { 'Accept-Language': 'vi' },
                }
              );
              const json = await response.json();
              const address = json.display_name;

              // 2. Cập nhật lại vào Database
              await supabaseClient
                .from('hcm_ward_stats')
                .update({ dia_chi_goi_y: address })
                .eq('maXa', ward.maXa);

              console.log(`Đã cập nhật: ${ward.maXa}`);

              // Chờ 1 giây để không bị API chặn (Rate limit)
              await new Promise((resolve) => setTimeout(resolve, 1000));
            } catch (e) {
              console.error(`Lỗi tại mã xã ${ward.maXa}:`, e);
            }
          }
          showToast('success', 'Đã hoàn tất nạp địa chỉ vào cơ sở dữ liệu.');
        }
        async function fastExportExcel() {
          if (!currentOptimalData || currentOptimalData.length === 0) {
            return showToast(
              'warning',
              'Cần chạy "Tối ưu hóa" trên bản đồ trước khi xuất file.'
            );
          }

          showToast('info', 'Đang đóng gói danh sách kiểm tra...');

          try {
            await loadLib('xlsx');
            const excelData = currentOptimalData.map((item, index) => ({
              STT: index + 1,
              'Đơn vị hành chính': item.ward_name,
              'Loại hình':
                item.location_type === 'random_point'
                  ? 'Giám sát định kỳ'
                  : 'Trọng điểm rủi ro',
              'Vĩ độ (Lat)': item.lat,
              'Kinh độ (Lng)': item.lng,
              'Tọa độ Maps': item.lat + ',' + item.lng,
              'Chỉ số rủi ro': item.final_score.toFixed(1),
              'Căn cứ phân loại': item.reason,
              'Ghi chú': 'Theo hướng dẫn tại TT 52/2024/TT-BYT',
            }));

            const worksheet = XLSX.utils.json_to_sheet(excelData);

            // Tối ưu độ rộng cột để file nhìn chuyên nghiệp
            const wscols = [
              { wch: 5 },
              { wch: 25 },
              { wch: 20 },
              { wch: 15 },
              { wch: 15 },
              { wch: 25 },
              { wch: 15 },
              { wch: 40 },
              { wch: 30 },
            ];
            worksheet['!cols'] = wscols;

            const workbook = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(
              workbook,
              worksheet,
              'KeHoachSentinel'
            );

            // Xuất file với ngày tháng hiện tại
            const dateStr = new Date()
              .toISOString()
              .slice(0, 10)
              .replace(/-/g, '');
            XLSX.writeFile(workbook, `HCDC_Sentinel_Plan_${dateStr}.xlsx`);

            showToast('success', 'Đã tải xuống danh sách vị trí lấy mẫu.');
          } catch (err) {
            showToast('error', 'Lỗi xuất file: ' + err.message);
          }
        }
        function toggleAIChat() {
          const chat = document.getElementById('ai-chat-window');
          chat.style.display =
            chat.style.display === 'none' || chat.style.display === ''
              ? 'flex'
              : 'none';
        }

        function handleChatKey(e) {
          if (e.key === 'Enter') sendChatToAI();
        }

        async function sendChatToAI(suggestedQuestion = null) {
          const input = document.getElementById('ai-chat-input');
          const body = document.getElementById('ai-chat-body');

          // 1. Lấy câu hỏi: Nếu bấm nút gợi ý thì lấy từ tham số, không thì lấy từ ô nhập
          const question = suggestedQuestion || input.value.trim();
          if (!question) return;

          // 2. Hiển thị câu hỏi của sếp lên khung chat
          body.innerHTML += `<div class="chat-msg user">${question}</div>`;
          if (!suggestedQuestion) input.value = ''; // Xóa ô nhập nếu gõ tay
          body.scrollTop = body.scrollHeight;

          // 3. Hiển thị trạng thái chờ
          const typingId = 'typing-' + Date.now();
          body.innerHTML += `<div class="chat-msg bot" id="${typingId}"><span class="spinner-border spinner-border-sm"></span> loading...</div>`;
          body.scrollTop = body.scrollHeight;

          try {
            // --- Lấy dữ liệu nhanh từ Front-end để AI có thêm ngữ cảnh ---
            let smartSummary = 'Dữ liệu Dashboard chưa sẵn sàng.';
            if (window.allData && allData.length > 0) {
              const total = allData.length;
              const fails = allData.filter(
                (d) => d.danh_gia_tu_dong === 'Không đạt'
              );
              smartSummary = `Dashboard đang hiển thị ${total} mẫu, có ${fails.length} mẫu lỗi.`;
            }

            // 4. Gọi Edge Function
            const { data, error } = await supabaseClient.functions.invoke(
              'hcdc-chatbot',
              { body: { prompt: question, dataSummary: smartSummary } }
            );

            const botArea = document.getElementById(typingId);
            if (error) {
              // SPEC-033: 401/403 kèm câu giải thích của máy chủ
              const tuChoi = [401, 403].includes(error.context?.status) ? await error.context.json().catch(() => null) : null;
              throw tuChoi?.answer ? new Error(tuChoi.answer) : error;
            }

            if (data) {
              // 5. Hiển thị câu trả lời (Answer)
              // Chuyển đổi Markdown cơ bản sang HTML
              botArea.innerHTML = escapeHtml(data.answer)
                .replace(/\n/g, '<br>')
                .replace(/\*\*(.*?)\*\*/g, '<b>$1</b>')
                .replace(/### (.*?)<br>/g, '<h5>$1</h5>');

              // 6. HIỂN THỊ CÁC CÂU HỎI GỢI Ý (Suggestions)
              if (data.suggestions && data.suggestions.length > 0) {
                const suggestionBox = document.createElement('div');
                suggestionBox.className =
                  'suggestion-box mt-2 d-flex flex-wrap gap-2';

                data.suggestions.forEach((text) => {
                  const btn = document.createElement('button');
                  btn.className =
                    'btn btn-outline-info btn-sm rounded-pill py-1 px-3';
                  btn.innerText = text;
                  // Khi bấm vào gợi ý, gọi lại chính hàm này
                  btn.onclick = () => sendChatToAI(text);
                  suggestionBox.appendChild(btn);
                });

                botArea.appendChild(suggestionBox);
              }
            }
          } catch (err) {
            document.getElementById(typingId).innerText =
              'Sự cố: ' + err.message;
          }
          body.scrollTop = body.scrollHeight;
        }

        // SPEC-022: báo cáo Mẫu số 03 (TT 67/2026/TT-BYT). Tính toán ở report-core.js; ở đây chỉ tải dữ liệu, hiển thị và gửi.
        let reportThresholds = null; // Map param_code -> ngưỡng
        let reportDanSo = null; // tổng dân số các phường, xã

        // Tài khoản thường chỉ thấy mẫu của đơn vị mình nên báo cáo toàn thành phố sẽ thiếu số liệu (SPEC-032)
        function chanBaoCao() {
          if (window.userRole === 'admin') return false;
          showToast('error', 'Chỉ Admin mới lập được báo cáo.');
          return true;
        }
        async function executeExport() {
          if (chanBaoCao()) return;
          const WEB_APP_URL =
            'https://script.google.com/macros/s/AKfycbz5FQkJ-0sTENDjCGDfgUbfyoPosUEVaqTSWN3lBaUAF28-PvXu2ERnYYH7Q5x0OoXo/exec';
          const btn = document.getElementById('btn-final-export');
          const sentTags = currentReportTags;
          btn.disabled = true;
          btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Đang tạo file...';
          try {
            // BẮT BUỘC: không dùng mode: 'no-cors' (cần đọc kết quả trả về)
            const response = await fetch(WEB_APP_URL, {
              method: 'POST',
              body: JSON.stringify({ type: '03', data: sentTags }),
            });
            if (!response.ok) throw new Error(`Server báo lỗi: ${response.status}`);
            const result = await response.json();
            if (!result.success) throw new Error(result.error || 'Lỗi không xác định từ Server');
            showToast('success', 'Xuất báo cáo thành công.');
            if (sentTags !== currentReportTags) return; // đã đổi năm/hệ số trong lúc chờ: nút thuộc về bản xem trước mới
            btn.disabled = false;
            btn.className = 'btn-success';
            btn.innerHTML = '<i class="fas fa-external-link-alt"></i> Mở báo cáo';
            btn.onclick = () => window.open(result.url, '_blank');
          } catch (error) {
            console.error('Lỗi xuất báo cáo:', error);
            showToast('error', 'Lỗi: ' + error.message);
            if (sentTags !== currentReportTags) return;
            btn.disabled = false;
            btn.innerHTML = '<i class="fas fa-file-word"></i> Thử lại';
          }
        }

        async function handleExport() {
          if (chanBaoCao()) return;
          const loading = document.getElementById('pv-loading');
          const content = document.getElementById('pv-content');
          const btn = document.getElementById('btn-final-export');
          document.getElementById('customModal').style.display = 'block';
          loading.style.display = 'block';
          loading.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Đang tổng hợp dữ liệu...';
          content.style.display = 'none';
          btn.disabled = true;
          try {
            if (!reportThresholds) {
              const { data, error } = await supabaseClient.from('threshold_configs').select('param_code, limit_min, limit_max');
              if (error) throw error;
              if (!data.length) throw new Error('Không đọc được bảng ngưỡng thông số.');
              reportThresholds = new Map(data.map((x) => [x.param_code, x]));
            }
            if (reportDanSo === null) {
              const { data, error } = await supabaseClient.from('hcm_ward_stats').select('danSo');
              if (error) console.warn('Không đọc được dân số phường/xã:', error.message); // báo cáo vẫn lập được, lưu ý A.3 nêu thiếu
              else reportDanSo = data.reduce((s, w) => s + (Number(w.danSo) || 0), 0);
            }
            const yearEl = document.getElementById('rp-year');
            if (!yearEl.value) yearEl.value = ReportCore.defaultYear(new Date());
            renderReportPreview();
            loading.style.display = 'none';
            content.style.display = 'block';
          } catch (e) {
            console.error('Lỗi lập báo cáo:', e);
            loading.innerHTML = `<div style="color:red; padding:20px;"><i class="fas fa-exclamation-triangle"></i> Lỗi tính toán: ${escapeHtml(e.message)}</div>`;
          }
        }

        // Tính lại và vẽ bản xem trước khi mở cửa sổ, đổi năm hoặc đổi số người/hộ
        function renderReportPreview() {
          const nam = Number(document.getElementById('rp-year').value);
          const box = document.getElementById('rp-preview');
          const btn = document.getElementById('btn-final-export');
          btn.className = 'btn-primary';
          btn.innerHTML = '<i class="fas fa-file-word"></i> Xuất Google Docs';
          btn.onclick = executeExport;
          const heSoEl = document.getElementById('rp-heso');
          if (!Number.isInteger(nam) || nam < 2020 || nam > 2100 || !heSoEl.checkValidity()) {
            currentReportTags = {};
            btn.disabled = true;
            box.innerHTML = '<p class="error-text">Kiểm tra lại năm báo cáo (2020–2100) và số người/hộ (1–10, tối đa 2 chữ số thập phân).</p>';
            return;
          }
          const rp = ReportCore.buildMau03({
            reports: allData.concat(pendingData), units: allUnits || [], thresholds: reportThresholds, params: WATER_PARAMS,
            danSoTinh: reportDanSo, nguoiMoiHo: heSoEl.value, nam, homNay: new Date(),
          });
          const g = (currentReportTags = rp.tags);
          const v = (k) => escapeHtml(g[k]) || '—';
          const item = (label, k, unit) => `<div class="pv-item"><span>${label}:</span> <span><b>${v(k)}</b>${unit || ''}</span></div>`;
          const bac = (pre) => `<div style="overflow-x:auto"><table class="table table-sm table-bordered" style="font-size:12px;margin:8px 0 0">
            <thead><tr><th>Công suất (m³/ngày đêm)</th>${ReportCore.BAC_TEN.map((x) => `<th>${escapeHtml(x)}</th>`).join('')}</tr></thead>
            <tbody>${[['Đơn vị', 'DV'], ['Mẫu', 'MAU'], ['Đạt', 'DAT'], ['Không đạt', 'KDAT']].map(([n, k]) => `<tr><td>${n}</td>${[1, 2, 3, 4].map((b) => `<td>${v(`${pre}_${k}_${b}`)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
          const card = (title, body) => `<div class="pv-card"><h4 class="pv-card-title">${title}</h4>${body}</div>`;
          const ketQua = (pre) => item('Tổng số mẫu', pre + '_MAU') + item('Mẫu đạt', pre + '_DAT') + item('Mẫu không đạt', pre + '_KDAT') + item('Thông số không đạt', pre + '_THONGSO') + bac(pre);
          box.innerHTML = `<p class="text-center"><b>Kỳ báo cáo: ${v('KY_TU')} đến ${v('KY_DEN')}</b> (${rp.tongMau.toLocaleString('vi-VN')} mẫu)</p><div class="pv-container">` +
            card('A. Tình hình chung', item('Đơn vị cấp nước phụ trách', 'PT_DV') + item('Tổng công suất thiết kế', 'CONG_SUAT_TK', ' m³/ngày đêm') + item('Số hộ được cấp nước', 'PT_HO') + item('Số dân được cấp nước', 'SO_DAN') + item('Tỷ lệ dân số', 'TYLE_DAN', ' %')) +
            card('B. Ngoại kiểm tại đơn vị cấp nước', ketQua('NGK')) +
            card('C. Nội kiểm của đơn vị cấp nước', ketQua('NOK')) +
            card('Đ. Nhận xét, kiến nghị (bản nháp)', [['Nhận xét', 'NHAN_XET'], ['Kiến nghị', 'KIEN_NGHI']].map(([n, k]) => `<p style="font-size:13px;margin:0 0 8px;white-space:pre-line"><b>${n}</b>\n${v(k)}</p>`).join('')) +
            card('Lưu ý cho người lập báo cáo', '<ul style="font-size:13px;margin:0;padding-left:18px">' + rp.luuY.map(([m, x]) => `<li><b>${escapeHtml(m)}:</b> ${escapeHtml(x)}</li>`).join('') + '</ul>') + '</div>';
          btn.disabled = rp.tongMau === 0;
        }

        function closeCustomModal() {
          document.getElementById('customModal').style.display = 'none';
        }
        // init() được gọi từ window.onload (khi đã có phiên) hoặc sau khi đăng nhập thành công.
        // Không gọi vô điều kiện ở đây nữa: trước đây làm toàn bộ dữ liệu bị tải 2 lần.
