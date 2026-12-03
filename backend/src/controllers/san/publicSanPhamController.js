// backend/src/controllers/san/publicSanPhamController.js
const PublicSanPhamModel = require('../../models/san/publicSanPhamModel');
const AISearchService = require('../../services/san/aiSearchService');
const { thongBaoLoi } = require('../../utils/loiValidation');

const PublicSanPhamController = {
  // Hàm này giờ đảm nhận cả việc Lấy danh sách và Tìm kiếm (Deep Search)
  getAll: async (req, res) => {
    try {
      const { page, limit, search, brand, sort } = req.query;
      const data = await PublicSanPhamModel.getAllActive({ 
        page: parseInt(page) || 1, 
        limit: parseInt(limit) || 50, 
        search: search || "", 
        brand: brand || "", 
        sort: sort || "newest" 
      });
      res.status(200).json(data);
    } catch (error) {
      res.status(500).json({ message: thongBaoLoi(error, 'Không tải được danh sách sản phẩm.') });
    }
  },

  // 🟢 ĐÃ XÓA HÀM getAISuggestions
  // 🟢 ĐÃ XÓA HÀM searchWithAI

  /**
   * Tìm kiếm bằng AI (chỉ dùng cho trang /san-pham).
   *
   * Luồng:
   *   câu khách gõ
   *     -> DeepSeek sinh bộ lọc { keywords, gia_min, gia_max, dmsp_ma }
   *     -> build SQL theo bộ lọc
   *     -> 0 kết quả hoặc AI lỗi => fallback tìm kiếm SQL theo câu gốc
   *
   * Luôn trả 200 (trừ khi DB lỗi) và kèm khối `ai` để frontend giải thích cho
   * khách AI đã hiểu gì. AI là lớp tăng cường, không được làm trắng trang.
   */
  aiSearch: async (req, res) => {
    const q = String(req.query.q || '').trim();
    const page = parseInt(req.query.page, 10) || 1;
    const limit = Math.min(parseInt(req.query.limit, 10) || 20, 100);
    const sort = req.query.sort || 'newest';
    const brand = String(req.query.brand || '').trim();

    // Câu rỗng -> trả danh sách bình thường
    if (!q) {
      try {
        const data = await PublicSanPhamModel.getAllActive({ page, limit, brand, sort });
        return res.status(200).json({ ...data, ai: null });
      } catch (error) {
        return res.status(500).json({ message: thongBaoLoi(error, 'Không tìm kiếm được sản phẩm.') });
      }
    }

    let boLoc = null;
    let aiLoi = false;
    // Chưa cấu hình key -> không phải lỗi, chỉ là chưa bật AI
    const aiDaBat = AISearchService.daCauHinh();

    try {
      const danhMuc = await PublicSanPhamModel.getDanhMucDangBan();
      boLoc = await AISearchService.sinhBoLoc(q, danhMuc);
      aiLoi = boLoc === null;
    } catch (error) {
      console.warn('[AI SEARCH] Không lấy được danh mục:', error?.message || error);
      aiLoi = true;
    }

    // ---------- AI hiểu được -> tìm theo bộ lọc ----------
    if (boLoc) {
      try {
        const ketQua = await PublicSanPhamModel.searchWithFilters({
          keywords: boLoc.keywords,
          gia_min: boLoc.gia_min,
          gia_max: boLoc.gia_max,
          dmsp_ma: boLoc.dmsp_ma || '',
          brand,
          sort,
          page,
          limit,
        });

        if (ketQua.total > 0) {
          return res.status(200).json({
            ...ketQua,
            ai: { ...boLoc, fallback: false },
          });
        }
        // AI hiểu nhưng không có sản phẩm nào khớp -> rơi xuống fallback
      } catch (error) {
        console.warn('[AI SEARCH] Lỗi truy vấn theo bộ lọc:', error?.message || error);
      }
    }

    // ---------- Fallback: tìm SQL theo đúng câu khách gõ ----------
    try {
      const data = await PublicSanPhamModel.getAllActive({
        page,
        limit,
        search: q,
        brand,
        sort,
      });

      return res.status(200).json({
        ...data,
        // Chưa cấu hình key -> coi như không có AI, frontend không báo lỗi
        ai: aiDaBat
          ? {
              keywords: [q],
              gia_min: null,
              gia_max: null,
              dmsp_ma: null,
              fallback: true,
              loi: aiLoi,
            }
          : null,
      });
    } catch (error) {
      return res.status(500).json({ message: thongBaoLoi(error, 'Không tìm kiếm được sản phẩm.') });
    }
  },

  getDetail: async (req, res) => {
    try {
      const data = await PublicSanPhamModel.getProductDetail(req.params.sp_ma);
      if (!data) return res.status(404).json({ message: "Sản phẩm không tồn tại." });
      res.status(200).json(data);
    } catch (error) {
      res.status(500).json({ message: thongBaoLoi(error, 'Không tải được chi tiết sản phẩm.') });
    }
  },

  toggleLike: async (req, res) => {
    try {
      const { isLiked } = req.body;
      const ctsp_ma = req.params.id;
      const result = await PublicSanPhamModel.toggleLike(ctsp_ma, isLiked);
      res.status(200).json(result);
    } catch (error) {
      console.error("Lỗi Like sản phẩm:", error);
      res.status(500).json({ message: thongBaoLoi(error, 'Không lưu được lượt thích sản phẩm.') });
    }
  },

  recordView: async (req, res) => {
    try {
      const { ctsp_ma, kh_ma } = req.body;
      if (!ctsp_ma) {
        return res.status(400).json({ message: "Thiếu mã chi tiết sản phẩm." });
      }
      await PublicSanPhamModel.recordView(ctsp_ma, kh_ma);
      res.status(200).json({ message: "Đã ghi nhận lượt xem." });
    } catch (error) {
      console.error("Lỗi ghi nhận view:", error);
      res.status(500).json({ message: thongBaoLoi(error, 'Không ghi nhận được lượt xem.') });
    }
  },

  getViewHistory: async (req, res) => {
    try {
      const data = await PublicSanPhamModel.getViewHistory(req.params.kh_ma);
      res.status(200).json(data);
    } catch (error) {
      console.error("Lỗi lấy lịch sử xem:", error);
      res.status(500).json({ message: thongBaoLoi(error, 'Không tải được lịch sử xem sản phẩm.') });
    }
  },

  // Sản phẩm theo shop: hỗ trợ dmsp_ma, search, brand, sort, page, limit
  getByShop: async (req, res) => {
    try {
      const { gh_ma } = req.params;
      const { dmsp_ma, page, limit, search, brand, sort } = req.query;

      const data = await PublicSanPhamModel.getByShop(gh_ma, {
        dmsp_ma: dmsp_ma || "",
        page: parseInt(page) || 1,
        limit: Math.min(parseInt(limit) || 20, 100),
        search: search || "",
        brand: brand || "",
        sort: sort || "newest",
      });

      res.status(200).json(data);
    } catch (error) {
      res.status(500).json({ message: thongBaoLoi(error, 'Không tải được sản phẩm của gian hàng.') });
    }
  },

  // Đánh giá của 1 sản phẩm: page, limit, sao, ctsp_ma
  getDanhGia: async (req, res) => {
    try {
      const { sp_ma } = req.params;
      const { page, limit, sao, ctsp_ma } = req.query;

      const data = await PublicSanPhamModel.getDanhGiaSanPham(sp_ma, {
        page: parseInt(page, 10) || 1,
        limit: Math.min(parseInt(limit, 10) || 5, 50),
        sao: sao || "",
        ctsp_ma: ctsp_ma || "",
      });

      res.status(200).json(data);
    } catch (error) {
      console.error("Lỗi lấy đánh giá sản phẩm:", error);
      res.status(500).json({ message: thongBaoLoi(error, 'Không tải được đánh giá sản phẩm.') });
    }
  },
};

module.exports = PublicSanPhamController;