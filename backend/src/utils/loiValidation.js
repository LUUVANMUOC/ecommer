// backend/src/utils/loiValidation.js
//
// Chuyển lỗi PostgreSQL thô (23502 not-null, 23505 trùng khoá, 23514 check,
// 23503 khoá ngoại, 22P02 sai kiểu dữ liệu...) thành thông báo tiếng Việt
// dễ hiểu cho người dùng cuối.
//
// Vì sao cần: các controller hiện trả `error.message` nguyên văn, làm lộ chi
// tiết kỹ thuật kiểu:
//   `null value in column "sp_hinhanh" of relation "sanpham" violates not-null constraint`
// hoặc `duplicate key value violates unique constraint "gianhang_gh_email_key"`.
// Vừa khó hiểu với người dùng, vừa lộ cấu trúc database.

// Tên cột (snake_case) -> nhãn tiếng Việt để ghép vào câu thông báo.
const NHAN_COT = {
  sp_hinhanh: 'ảnh sản phẩm',
  sp_ten: 'tên sản phẩm',
  gh_ten: 'tên gian hàng',
  gh_email: 'email gian hàng',
  gh_hashpass: 'mật khẩu gian hàng',
  kh_ten: 'tên khách hàng',
  kh_sdt: 'số điện thoại',
  kh_email: 'email',
  kh_hashpass: 'mật khẩu',
  nhg_ten: 'tên ngân hàng',
  nhg_ma: 'mã ngân hàng',
  nh_ma: 'mã ngân hàng',
  nh_ten: 'tên ngân hàng',
  stmdt_ten: 'tên sàn',
  stmdt_email: 'email sàn',
  stmdt_hashpass: 'mật khẩu sàn',
  dvvc_ten: 'tên đơn vị vận chuyển',
  dvvc_email: 'email đơn vị vận chuyển',
  dvvc_hashpass: 'mật khẩu đơn vị vận chuyển',
  kho_ten: 'tên kho',
  kho_hashpass: 'mật khẩu kho',
  shipper_ten: 'tên shipper',
  shipper_sdt: 'số điện thoại shipper',
  shipper_hashpass: 'mật khẩu shipper',
  th_ten: 'tên thương hiệu',
  th_logo: 'logo thương hiệu',
  ct_ten: 'tên ngành hàng',
  lsp_ma: 'loại shipper',
  dc_mota: 'địa chỉ',
  xa_ma: 'xã/phường',
  mgg_shop_ma: 'mã giảm giá',
  mgg_shop_ten: 'tên mã giảm giá',
};

const layTenCot = (cot) => NHAN_COT[cot] || null;

/**
 * Trả về thông báo tiếng Việt phù hợp với lỗi.
 * @param {Error & {code?: string, constraint?: string, column?: string, detail?: string}} error
 * @param {string} macDinh Câu thông báo dự phòng khi không nhận diện được lỗi.
 * @returns {string}
 */
function thongBaoLoi(error, macDinh = 'Có lỗi xảy ra, vui lòng thử lại.') {
  if (!error) return macDinh;

  const code = String(error.code || '');

  // 23502: vi phạm NOT NULL
  if (code === '23502') {
    const nhan = layTenCot(error.column);
    if (nhan) return `Vui lòng nhập ${nhan}.`;
    return 'Thiếu thông tin bắt buộc, vui lòng kiểm tra lại.';
  }

  // 23505: trùng khoá duy nhất
  if (code === '23505') {
    const rang = String(error.constraint || '').toLowerCase();
    if (rang.includes('email')) return 'Email này đã được sử dụng.';
    if (rang.includes('sdt') || rang.includes('phone'))
      return 'Số điện thoại này đã được sử dụng.';
    if (rang.includes('ten')) return 'Tên này đã tồn tại, vui lòng chọn tên khác.';
    return 'Dữ liệu này đã tồn tại, vui lòng kiểm tra lại.';
  }

  // 23514: vi phạm CHECK constraint (regex email, độ dài, miền giá trị...)
  if (code === '23514') {
    return 'Dữ liệu không hợp lệ (kiểm tra lại định dạng email, số điện thoại hoặc giá trị nhập).';
  }

  // 23503: vi phạm khoá ngoại
  if (code === '23503') {
    return 'Dữ liệu liên quan không tồn tại hoặc đang được sử dụng ở nơi khác.';
  }

  // 22P02: sai kiểu dữ liệu (ví dụ gửi chữ vào cột số/boolean)
  if (code === '22P02' || code === '22007' || code === '22008') {
    return 'Dữ liệu nhập sai định dạng, vui lòng kiểm tra lại.';
  }

  // 22001: chuỗi quá dài so với cột
  if (code === '22001') {
    return 'Nội dung nhập quá dài, vui lòng rút ngắn lại.';
  }

  // Lỗi upload của multer (LIMIT_FILE_SIZE, LIMIT_FILE_COUNT,
  // LIMIT_UNEXPECTED_FILE...) — thông báo gốc là tiếng Anh nên đổi sang tiếng Việt.
  if (code.startsWith('LIMIT_')) {
    if (code === 'LIMIT_FILE_SIZE') return 'Tệp tải lên quá lớn, vui lòng chọn tệp nhỏ hơn.';
    if (code === 'LIMIT_FILE_COUNT') return 'Bạn đã gửi quá nhiều tệp, vui lòng giảm bớt.';
    return 'Tệp tải lên không hợp lệ, vui lòng kiểm tra lại.';
  }

  // Lỗi lập trình (TypeError, ReferenceError...) hoặc mã lỗi hệ thống của Node
  // (ERR_...) luôn là tiếng Anh và lộ chi tiết nội bộ -> không trả ra client.
  const tenLoi = String(error.name || '');
  if (
    ['TypeError', 'ReferenceError', 'RangeError', 'SyntaxError'].includes(tenLoi) ||
    code.startsWith('ERR_')
  ) {
    return macDinh;
  }

  const message = String(error.message || '').trim();

  // Lỗi hạ tầng (mất mạng, DB không phản hồi...) cũng là tiếng Anh và lộ chi
  // tiết hệ thống -> trả câu mặc định tiếng Việt.
  const LA_LOI_HA_TANG =
    /\b(ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|EHOSTUNREACH|ENETUNREACH|EPIPE)\b|socket hang up|fetch failed|network error|timeout exceeded|connection terminated|does not support SSL|password authentication failed|getaddrinfo|Client network socket disconnected/i;

  // Không bao giờ trả nguyên văn thông báo SQL thô / lỗi hạ tầng.
  if (
    !message ||
    LA_LOI_HA_TANG.test(message) ||
    /violates|constraint|relation|column|syntax error|duplicate key|invalid input syntax|out of range|permission denied/i.test(
      message,
    )
  ) {
    return macDinh;
  }

  // Lỗi nghiệp vụ do service tự ném luôn được viết bằng tiếng Việt CÓ DẤU.
  // Câu tiếng Anh còn sót (thư viện, driver, OS...) không có dấu tiếng Việt nên
  // bị chặn ở đây để không lộ chi tiết kỹ thuật ra người dùng.
  const CO_DAU_TIENG_VIET =
    /[àáảãạăắằẳẵặâấầẩẫậđèéẻẽẹêếềểễệìíỉĩịòóỏõọôốồổỗộơớờởỡợùúủũụưứừửữựỳýỷỹỵ]/i;
  if (!CO_DAU_TIENG_VIET.test(message)) {
    return macDinh;
  }

  // Lỗi nghiệp vụ tiếng Việt -> giữ nguyên.
  return message;
}

module.exports = { thongBaoLoi };
