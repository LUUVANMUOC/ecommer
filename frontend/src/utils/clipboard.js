// frontend/src/utils/clipboard.js
//
// Sao chép văn bản vào clipboard một cách "chắc chắn chạy".
//
// Vì sao cần file này?
//   navigator.clipboard.writeText() chỉ hoạt động khi:
//     - trang chạy trên HTTPS (hoặc localhost), VÀ
//     - document đang được focus (tab đang active).
//   Khi người dùng mở trang qua iframe, chuyển tab, hoặc trình duyệt chặn
//   quyền clipboard, hàm trên sẽ ném NotAllowedError và thao tác "bấm để sao
//   chép mã voucher" thất bại dù mã vẫn hiển thị bình thường.
//
//   Hàm dưới đây thử Clipboard API trước, nếu thất bại thì quay về cách cũ
//   (textarea ẩn + document.execCommand('copy')) — cách này vẫn chạy được
//   trong đa số trình duyệt hiện nay.

/**
 * Chép `text` vào clipboard.
 * @param {string|number} text Nội dung cần chép.
 * @returns {Promise<boolean>} true nếu chép thành công.
 */
export async function copyText(text) {
  const value = String(text ?? "");
  if (!value) return false;

  // 1) Cách hiện đại: Clipboard API (bất đồng bộ).
  try {
    if (
      typeof navigator !== "undefined" &&
      navigator.clipboard &&
      typeof navigator.clipboard.writeText === "function" &&
      // isSecureContext = false thì Clipboard API chắc chắn bị chặn.
      (typeof window === "undefined" || window.isSecureContext !== false)
    ) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    // Rơi xuống fallback bên dưới.
  }

  // 2) Fallback: tạo textarea ẩn, chọn nội dung rồi execCommand('copy').
  try {
    if (typeof document === "undefined") return false;

    const textarea = document.createElement("textarea");
    textarea.value = value;
    // Đưa ra ngoài khung nhìn nhưng vẫn render được (display:none sẽ không copy được).
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.top = "0";
    textarea.style.left = "-9999px";
    textarea.style.opacity = "0";

    document.body.appendChild(textarea);

    // Giữ lại vùng chọn hiện tại của người dùng để không làm mất bôi đen.
    const selection = document.getSelection();
    const previousRange =
      selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null;

    textarea.select();
    textarea.setSelectionRange(0, value.length);

    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {
      ok = false;
    }

    document.body.removeChild(textarea);

    // Khôi phục vùng chọn cũ.
    if (previousRange && selection) {
      selection.removeAllRanges();
      selection.addRange(previousRange);
    }

    return ok;
  } catch {
    return false;
  }
}

export default copyText;
