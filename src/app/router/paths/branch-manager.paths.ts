const BRANCH_MANAGER_BASE = "/branch-manager"

/**
 * URI cho Quản lý chi nhánh (mục 4.1: phạm vi Chi nhánh).
 * Nhóm "vận hành sàn/bếp" (TABLE_MAP..TRANSFER_MERGE_TABLE) dùng chung component với
 * Phục vụ / Quản trị NH ở @/features/shared/floor-ops — QL chi nhánh có quyền X
 * đầy đủ cho cả nhóm này (mục 4.2), không cần duyệt như Phục vụ.
 *
 * QL chi nhánh có đủ 8 phân hệ chính như Quản trị NH (Thực đơn, Khuyến mãi, Báo cáo,
 * Chi nhánh, Nhân viên, Cấu hình), nhưng mỗi trang chỉ ở PHẠM VI CHI NHÁNH của mình và
 * hẹp hơn Quản trị NH — xem chú thích trong config/permissions.ts:
 *  - "Chi nhánh" đi thẳng vào chi tiết chi nhánh mình (không có danh sách nhiều chi nhánh)
 *  - "Cấu hình" chỉ có cấu hình CHI NHÁNH (không có cấu hình nhà hàng/VAT/phí DV)
 *  - "Nhật ký hoạt động" có tab tra cứu "Vai trò & phân quyền"
 *  - "Báo cáo" không có tab "So sánh chi nhánh"
 */
export const BRANCH_MANAGER_PATHS = {
  // Vận hành sàn/bếp (dùng chung — xem @/features/shared/floor-ops)
  /**
   * Man Thanh toan cua phien ban.
   *
   * Bang 4.2: "Thu tien, dong ban" - Thu ngan X, QL chi nhanh X, Quan tri NH X.
   * Truoc day route nay CHI nam duoi /cashier (RequireRole chi cho CASHIER), nen
   * nut "Dong ban" o man Don mon cua QLCN/QTNH khong co cho de di toi.
   */
  CHECKOUT: `${BRANCH_MANAGER_BASE}/checkout/:tableSessionId`,
  QR_TRANSFER_PAYMENT: `${BRANCH_MANAGER_BASE}/checkout/:tableSessionId/qr-transfer`,
  TABLE_MAP: `${BRANCH_MANAGER_BASE}/table-map`, // Sơ đồ bàn — trang chủ của QL chi nhánh
  ORDER_AND_PREP: `${BRANCH_MANAGER_BASE}/orders-and-prep`,
  // ORDER_CONFIRM removed: kitchen staff now confirms items directly in KDS (PENDING → PREPARING)
  ORDER_DETAIL: `${BRANCH_MANAGER_BASE}/order/:orderId`,
  ADD_DISH: `${BRANCH_MANAGER_BASE}/order/:orderId/add-items`, // Thêm món vào bàn
  KITCHEN_DISPLAY: `${BRANCH_MANAGER_BASE}/kitchen`,
  TRANSFER_MERGE_TABLE: `${BRANCH_MANAGER_BASE}/transfer-merge-tables`,

  // 8 phân hệ chính — phạm vi chi nhánh của mình
  MENU: `${BRANCH_MANAGER_BASE}/menu`, // Thực đơn (đè giá/ẩn món/món riêng — dùng chung MenuManagementPage)
  PROMOTIONS: `${BRANCH_MANAGER_BASE}/promotions`, // Khuyến mãi
  AI_ASSISTANT: `${BRANCH_MANAGER_BASE}/ai-assistant`,
  PROMOTION_CREATE: `${BRANCH_MANAGER_BASE}/promotions/new`, // Tạo khuyến mãi
  PROMOTION_EDIT: `${BRANCH_MANAGER_BASE}/promotions/:id/edit`, // Chỉnh sửa khuyến mãi
  REPORT: `${BRANCH_MANAGER_BASE}/reports`, // Báo cáo chi nhánh mình (không có tab So sánh chi nhánh)
  REVENUE_BY_HOUR: `${BRANCH_MANAGER_BASE}/reports/hourly-revenue`, // tab "Theo khung giờ"
  BRANCH: `${BRANCH_MANAGER_BASE}/branches`, // Chi nhánh — đi thẳng vào chi tiết (3 tab) của chi nhánh mình
  CONFIG: `${BRANCH_MANAGER_BASE}/settings`, // Cấu hình chi nhánh (giờ mở/đóng, TK ngân hàng, tự hủy phiên — FR-BRN-02)

  // Màn hình con / tương thích ngược
  BRANCH_CONFIG: `${BRANCH_MANAGER_BASE}/settings`, // Alias của CONFIG
  MANUAL_DISCOUNT: `${BRANCH_MANAGER_BASE}/manual-discount`, // Chiết khấu tay
  AUDIT_LOG: `${BRANCH_MANAGER_BASE}/audit-log`, // Nhật ký hoạt động chi nhánh mình — chỉ đọc (R, FR-LOG-01), tab trong Nhân viên
  ROLES_PERMISSIONS: `${BRANCH_MANAGER_BASE}/roles-permissions`,
  STAFF: `${BRANCH_MANAGER_BASE}/staff`,
  INVOICES: `${BRANCH_MANAGER_BASE}/invoices`, // Danh sách hóa đơn
  E_INVOICE: `${BRANCH_MANAGER_BASE}/invoices/:invoiceId`, // Chi tiết hóa đơn điện tử (đọc lại từ danh sách)
} as const
