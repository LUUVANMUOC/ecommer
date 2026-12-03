// backend/src/services/san/aiSearchService.js
//
// Chuyển câu tìm kiếm tự nhiên của khách thành bộ lọc có cấu trúc để backend
// build SQL. Ví dụ:
//   "laptop chơi game dưới 20 triệu" ->
//   { keywords: ["laptop", "gaming"], gia_max: 20000000, dmsp_ma: "DMSP001" }
//
// Nguyên tắc an toàn:
// - Mọi trường AI trả về đều được KIỂM TRA lại rồi mới dùng. AI không được
//   phép tự quyết định mã danh mục nằm ngoài danh sách thật của DB.
// - Bất kỳ lỗi/timeout nào cũng trả về `null` để nơi gọi chạy tìm kiếm SQL
//   thường. AI là lớp tăng cường, KHÔNG phải điểm chết của trang.
// - Kết quả được cache trong bộ nhớ vài phút để giảm chi phí gọi API.

const dai = (name, fallback) => {
  const v = process.env[name];
  return v && String(v).trim() ? String(v).trim() : fallback;
};

const CAU_HINH = () => ({
  baseURL: dai('DEEPSEEK_BASE_URL', 'https://api.deepseek.com/v1').replace(/\/+$/, ''),
  apiKey: dai('DEEPSEEK_API_KEY', ''),
  model: dai('DEEPSEEK_MODEL', 'deepseek-chat'),
});

const TIMEOUT_MS = Number(dai('DEEPSEEK_TIMEOUT_MS', '8000')) || 8000;
const CACHE_TTL_MS = Number(dai('DEEPSEEK_CACHE_TTL_MS', '300000')) || 300000;
const CACHE_MAX = 200;

// cache: query chuẩn hoá -> { luc, ketQua }
const cache = new Map();

const docCache = (key) => {
  const item = cache.get(key);
  if (!item) return undefined;
  if (Date.now() - item.luc > CACHE_TTL_MS) {
    cache.delete(key);
    return undefined;
  }
  // Làm mới vị trí LRU
  cache.delete(key);
  cache.set(key, item);
  return item.ketQua;
};

const ghiCache = (key, ketQua) => {
  if (cache.size >= CACHE_MAX) {
    // Xoá phần tử cũ nhất (Map giữ thứ tự chèn)
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, { luc: Date.now(), ketQua });
};

// Chuẩn hoá chuỗi để làm khoá cache: bỏ khoảng trắng thừa, chữ thường.
const chuanHoaQuery = (q) =>
  String(q || '')
    .toLowerCase()
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    .trim();

// Loại bỏ ký tự đặc biệt dùng cho LIKE/ILIKE để tránh sai pattern.
const lamSachTuKhoa = (tu) =>
  String(tu || '')
    .replace(/[%_\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

// Chỉ nhận số tiền hợp lý. Trả null nếu không dùng được.
const soTien = (v, min, max) => {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return null;
  if (n < min || n > max) return null;
  return Math.round(n);
};

const AI_SEARCH_SERVICE = {
  /** Đã cấu hình key chưa? Dùng để phân biệt "chưa bật" với "AI lỗi". */
  daCauHinh: () => Boolean(CAU_HINH().apiKey),

  /**
   * Sinh bộ lọc từ câu tìm kiếm.
   * @param {string} cauHoi  Câu khách gõ ở thanh tìm kiếm
   * @param {Array<{dmsp_ma: string, dmsp_ten: string}>} danhMuc  Danh mục thật trong DB
   * @returns {Promise<null | {keywords: string[], gia_min: number|null, gia_max: number|null, dmsp_ma: string|null}>}
   */
  sinhBoLoc: async (cauHoi, danhMuc = []) => {
    const query = String(cauHoi || '').trim();
    if (!query) return null;

    const { baseURL, apiKey, model } = CAU_HINH();
    if (!apiKey) {
      // Chưa cấu hình key -> để nơi gọi dùng SQL thường, không log ồn ào.
      return null;
    }

    const cacheKey = chuanHoaQuery(query) + '|' + danhMuc.length;
    const daCo = docCache(cacheKey);
    if (daCo !== undefined) return daCo;

    const dsDanhMuc = danhMuc
      .filter((d) => d && d.dmsp_ma && d.dmsp_ten)
      .map((d) => `${d.dmsp_ma} = ${d.dmsp_ten}`)
      .join('\n');

    const prompt = `Bạn chuyển câu tìm kiếm sản phẩm của khách thành bộ lọc để tìm trong cơ sở dữ liệu.

Câu khách gõ: "${query}"

Danh mục sản phẩm có thật trong hệ thống (định dạng "MÃ = Tên"):
${dsDanhMuc || '(chưa có danh mục)'}

Quy tắc BẮT BUỘC:
- "keywords": mảng 1-5 từ khoá ngắn để tìm gần đúng theo tên/mô tả sản phẩm. Dùng tiếng Việt không dấu hoặc có dấu đều được, viết thường. Không đưa từ chỉ giá cả vào đây.
- "gia_min", "gia_max": số nguyên VNĐ. Chỉ điền khi khách nói rõ ngân sách. Không rõ thì để null.
- "dmsp_ma": CHỈ được chọn đúng một mã trong danh sách trên nếu khách nói rõ loại sản phẩm. Không chắc thì để null. TUYỆT ĐỐI không tự bịa mã.
- Nếu câu khách gõ chỉ là một tên sản phẩm cụ thể, keywords nên giữ nguyên các từ đó.

Chỉ trả về một JSON object, không giải thích, đúng dạng:
{"keywords": ["..."], "gia_min": null, "gia_max": null, "dmsp_ma": null}`;

    const controller = new AbortController();
    const henGio = setTimeout(() => controller.abort(), TIMEOUT_MS);

    try {
      const res = await fetch(`${baseURL}/chat/completions`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages: [
            {
              role: 'system',
              content:
                'Bạn là bộ phân tích truy vấn tìm kiếm. Chỉ trả về JSON object hợp lệ, không thêm chữ nào khác.',
            },
            { role: 'user', content: prompt },
          ],
          response_format: { type: 'json_object' },
          temperature: 0.1,
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        const loi = await res.text().catch(() => '');
        console.warn(
          `[AI SEARCH] DeepSeek trả về ${res.status}: ${loi.slice(0, 200)}`,
        );
        ghiCache(cacheKey, null);
        return null;
      }

      const json = await res.json();
      const raw = json?.choices?.[0]?.message?.content;
      if (!raw) {
        ghiCache(cacheKey, null);
        return null;
      }

      let parsed;
      try {
        parsed = JSON.parse(raw);
      } catch {
        console.warn('[AI SEARCH] Không parse được JSON:', String(raw).slice(0, 200));
        ghiCache(cacheKey, null);
        return null;
      }

      // ---------- KIỂM TRA LẠI TỪNG TRƯỜNG ----------
      const keywords = Array.isArray(parsed.keywords)
        ? parsed.keywords
            .map(lamSachTuKhoa)
            .filter((t) => t.length >= 1 && t.length <= 60)
            .slice(0, 5)
        : [];

      // Khử trùng, giữ thứ tự
      const keywordsDuyNhat = [...new Set(keywords.map((k) => k.toLowerCase()))].map(
        (k) => keywords.find((g) => g.toLowerCase() === k),
      );

      let giaMin = soTien(parsed.gia_min, 0, 1_000_000_000_000);
      let giaMax = soTien(parsed.gia_max, 0, 1_000_000_000_000);

      // AI đôi khi điền 0 cho "không rõ" -> coi như không lọc
      if (giaMin !== null && giaMin <= 0) giaMin = null;
      if (giaMax !== null && giaMax <= 0) giaMax = null;
      if (giaMin !== null && giaMax !== null && giaMin > giaMax) {
        const tam = giaMin;
        giaMin = giaMax;
        giaMax = tam;
      }

      // Mã danh mục phải nằm trong danh sách thật
      const maHopLe = new Set(
        danhMuc.filter((d) => d && d.dmsp_ma).map((d) => String(d.dmsp_ma)),
      );
      const dmsp_ma =
        parsed.dmsp_ma && maHopLe.has(String(parsed.dmsp_ma))
          ? String(parsed.dmsp_ma)
          : null;

      // Không có keywords mà cũng không có bộ lọc nào -> coi như AI bó tay
      if (
        keywordsDuyNhat.length === 0 &&
        giaMin === null &&
        giaMax === null &&
        dmsp_ma === null
      ) {
        ghiCache(cacheKey, null);
        return null;
      }

      const ketQua = {
        keywords: keywordsDuyNhat,
        gia_min: giaMin,
        gia_max: giaMax,
        dmsp_ma,
      };

      ghiCache(cacheKey, ketQua);
      return ketQua;
    } catch (err) {
      if (err?.name === 'AbortError') {
        console.warn(`[AI SEARCH] DeepSeek quá ${TIMEOUT_MS}ms, dùng SQL thường.`);
      } else {
        console.warn('[AI SEARCH] Lỗi gọi DeepSeek:', err?.message || err);
      }
      // Không cache lỗi mạng để lần sau còn thử lại
      return null;
    } finally {
      clearTimeout(henGio);
    }
  },
};

module.exports = AI_SEARCH_SERVICE;
