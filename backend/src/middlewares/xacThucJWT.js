// backend/src/middlewares/xacThucJWT.js
//
// Middleware xác thực JWT cho toàn bộ API.
//
// Mục tiêu (theo yêu cầu): mọi API trừ danh sách công khai bên dưới đều PHẢI
// gửi `Authorization: Bearer <token>` hợp lệ. Middleware này CHỈ kiểm tra đăng
// nhập (token hợp lệ), KHÔNG chặn theo vai trò — việc phân quyền chi tiết theo
// role có thể bật sau mà không phải sửa lại cấu trúc.
//
// Công tắc khẩn cấp: đặt `AUTH_ENFORCE=false` trong biến môi trường là tắt
// hoàn toàn việc bắt buộc đăng nhập mà không cần sửa/deploy lại code.
// Mặc định (không khai báo) là BẬT.

const jwt = require('jsonwebtoken');

// Đọc công tắc mỗi lần request để đổi .env + restart là có hiệu lực ngay.
const dangBatBuoc = () => {
  const co = String(process.env.AUTH_ENFORCE ?? 'true').trim().toLowerCase();
  return co !== 'false' && co !== '0' && co !== 'off';
};

// ---------------------------------------------------------------------------
// Các tiền tố API được phép truy cập KHÔNG cần token.
// Đối chiếu với toàn bộ service của frontend: đây là những API mà người dùng
// chưa đăng nhập vẫn phải gọi được (đăng nhập/đăng ký, xem sản phẩm, địa chỉ,
// giao diện, webhook thanh toán, health-check).
// ---------------------------------------------------------------------------
const TIEN_TO_CONG_KHAI = [
  // 1. Đăng nhập / đăng ký — CHỈ đúng các endpoint này, không mở cả cụm auth
  //    (trong cụm auth còn có profile và đổi mật khẩu, phải yêu cầu token).
  '/api/auth/admin/register',
  '/api/auth/admin/login',
  '/api/nguoi-ban/auth/register',
  '/api/nguoi-ban/auth/login',
  '/api/dvvc/auth/register',
  '/api/dvvc/auth/login',
  '/api/quan-ly-kho/auth/login',
  '/api/khach-hang/auth/login',
  '/api/khach-hang/auth/register',
  '/api/dvvc/shipper/auth/login',

  // 2. Webhook thanh toán (SePay gọi từ server, không có token người dùng)
  '/api/webhook',

  // 3. Giám sát hệ thống
  '/api/health/storage',
];

// API công khai nhưng CHỈ với một số method nhất định.
// Danh mục (tỉnh/xã/ngân hàng/thương hiệu...) cho phép ĐỌC công khai, nhưng
// thêm/sửa/xoá thì vẫn phải đăng nhập (và thực tế chỉ admin gọi).
const CONG_KHAI_THEO_METHOD = [
  // Xem sản phẩm, tìm kiếm, đánh giá, thông tin shop
  { tienTo: '/api/san-pham', methods: ['GET'] },
  // Ghi nhận lượt xem sau 30 giây (khách vãng lai cũng ghi nhận)
  { tienTo: '/api/san-pham/record-view', methods: ['POST'] },
  // Tính phí vận chuyển: chỉ tính toán, không đọc/ghi dữ liệu người dùng
  { tienTo: '/api/khach-hang/tinh-phi-ship', methods: ['POST'] },

  // Danh mục dùng cho storefront (chỉ đọc)
  { tienTo: '/api/giao-dien', methods: ['GET'] },
  { tienTo: '/api/tinh', methods: ['GET'] },
  { tienTo: '/api/xa', methods: ['GET'] },
  { tienTo: '/api/ngan-hang', methods: ['GET'] },
  { tienTo: '/api/loai-shipper', methods: ['GET'] },
  { tienTo: '/api/trang-thai-don-hang', methods: ['GET'] },
  { tienTo: '/api/thuong-hieu', methods: ['GET'] },
  { tienTo: '/api/nganh-hang', methods: ['GET'] },
  { tienTo: '/api/thuoc-tinh-san-pham', methods: ['GET'] },
];

// Danh sách LUÔN yêu cầu token, kể cả khi khớp điều kiện công khai ở trên.
// Ví dụ: /api/san-pham/lich-su-xem/:kh_ma là GET nằm dưới prefix công khai
// nhưng lại là dữ liệu riêng tư của một khách hàng.
const LUON_YEU_CAU_TOKEN = ['/api/san-pham/lich-su-xem'];

const khopTienTo = (duongDan, tienTo) =>
  duongDan === tienTo || duongDan.startsWith(tienTo + '/');

const muckhop = (muc, duongDan, method) =>
  muc.methods.includes(method) && khopTienTo(duongDan, muc.tienTo);

const laCongKhai = (req) => {
  // Dùng originalUrl để lấy đường dẫn đầy đủ (middleware có thể được mount ở
  // '/api' nên req.path sẽ bị cắt mất tiền tố).
  const duongDan = String(req.originalUrl || req.url || '').split('?')[0];
  const method = String(req.method || 'GET').toUpperCase();

  if (LUON_YEU_CAU_TOKEN.some((tienTo) => khopTienTo(duongDan, tienTo))) {
    return false;
  }

  if (TIEN_TO_CONG_KHAI.some((tienTo) => khopTienTo(duongDan, tienTo))) {
    return true;
  }

  return CONG_KHAI_THEO_METHOD.some((muc) => muckhop(muc, duongDan, method));
};

// Lấy token từ header Authorization hoặc query `?token=` (dùng cho link tải file).
const layToken = (req) => {
  const header = req.headers.authorization || req.headers.Authorization;
  if (header && /^Bearer\s+/i.test(String(header))) {
    return String(header).replace(/^Bearer\s+/i, '').trim();
  }
  if (req.query && typeof req.query.token === 'string' && req.query.token) {
    return req.query.token;
  }
  return null;
};

// Gắn req.user nếu request có token hợp lệ; không báo lỗi khi thiếu/sai token.
// Dùng cho các API công khai vẫn muốn biết người gọi là ai (ví dụ /health/storage).
const ganUserNeuCoToken = (req) => {
  const token = layToken(req);
  if (!token) return;
  try {
    const duLieu = jwt.verify(token, process.env.JWT_SECRET);
    if (duLieu && duLieu.id) req.user = duLieu;
  } catch {
    // Token hỏng/hết hạn: với API công khai coi như khách vãng lai.
  }
};

const xacThucJWT = (req, res, next) => {
  // Trình duyệt gửi preflight OPTIONS — luôn cho qua để CORS xử lý.
  if (req.method === 'OPTIONS') return next();

  if (laCongKhai(req)) {
    ganUserNeuCoToken(req);
    return next();
  }

  // Công tắc khẩn cấp đang tắt -> không bắt buộc đăng nhập.
  if (!dangBatBuoc()) {
    ganUserNeuCoToken(req);
    return next();
  }

  const token = layToken(req);
  if (!token) {
    return res.status(401).json({
      message: 'Vui lòng đăng nhập để tiếp tục.',
      code: 'UNAUTHENTICATED',
    });
  }

  try {
    const duLieu = jwt.verify(token, process.env.JWT_SECRET);
    if (!duLieu || !duLieu.id) {
      return res.status(401).json({
        message: 'Phiên đăng nhập không hợp lệ. Vui lòng đăng nhập lại.',
        code: 'INVALID_TOKEN',
      });
    }
    // Gắn thông tin người dùng để controller dùng khi cần.
    req.user = duLieu;
    return next();
  } catch (error) {
    const hetHan = error && error.name === 'TokenExpiredError';
    return res.status(401).json({
      message: hetHan
        ? 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'
        : 'Phiên đăng nhập không hợp lệ. Vui lòng đăng nhập lại.',
      code: hetHan ? 'TOKEN_EXPIRED' : 'INVALID_TOKEN',
    });
  }
};

// Cho phép xem nhanh trạng thái công tắc từ nơi khác nếu cần.
xacThucJWT.dangBatBuoc = dangBatBuoc;
xacThucJWT.laCongKhai = laCongKhai;

module.exports = xacThucJWT;
