// backend/src/controllers/khachhang/theoDoiShopController.js
const TheoDoiShopService = require('../../services/khachhang/theoDoiShopService');
const { thongBaoLoi } = require('../../utils/loiValidation');

const TheoDoiShopController = {
  toggleFollow: async (req, res) => {
    try {
      const { kh_ma, gh_ma } = req.body;
      const result = await TheoDoiShopService.toggleFollow(kh_ma, gh_ma);
      res.json(result);
    } catch (error) {
      console.error("Lỗi toggleFollow:", error); // Thêm log để dễ debug
      res.status(500).json({ message: thongBaoLoi(error, 'Không thực hiện được thao tác theo dõi.') });
    }
  },

  checkStatus: async (req, res) => {
    try {
      const { kh_ma, gh_ma } = req.query;
      const result = await TheoDoiShopService.checkStatus(kh_ma, gh_ma);
      res.json(result);
    } catch (error) {
      console.error("Lỗi checkStatus:", error); // Thêm log để dễ debug
      res.status(500).json({ message: thongBaoLoi(error, 'Không kiểm tra được trạng thái theo dõi.') });
    }
  },

  getFollowedShops: async (req, res) => {
    try {
      const data = await TheoDoiShopService.getFollowedShops(req.params.kh_ma);
      res.json(data);
    } catch (error) {
      console.error("Lỗi getFollowedShops:", error);
      res.status(500).json({ message: thongBaoLoi(error, 'Không tải được danh sách gian hàng đang theo dõi.') });
    }
  }
};

module.exports = TheoDoiShopController;
