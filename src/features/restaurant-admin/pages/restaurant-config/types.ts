/**
 * Kiểu dữ liệu cho màn hình Cấu hình (restaurant-admin)
 * CHỈ cấp NHÀ HÀNG — cấu hình riêng của 1 chi nhánh (giờ giấc/TK ngân hàng/tự huỷ phiên,
 * và VAT/phí dịch vụ/ngưỡng chiết khấu/MST riêng) nằm ở trang "Cấu hình chi nhánh".
 * Căn cứ: FR-ADM-03, QĐ-20 (câu #20).
 */

/** Đúng 5 trường `PUT /restaurants/{id}` nhận và in lên hoá đơn (FR-ADM-03). */
export interface RestaurantInfoConfig {
  restaurantName: string
  taxCode: string
  address: string
  phone: string
  /** URL Cloudinary sau khi upload; rỗng = chưa có logo, hiện chữ cái đầu thay thế. */
  logoUrl: string
}
