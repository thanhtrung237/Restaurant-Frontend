export const BRANCH_COMPARE_METRICS = {
  revenue: {
    label: "Theo doanh thu",
    title: "Doanh thu theo chi nhánh",
    valueLabel: "Doanh thu",
    suffix: "đ",
    emptyMessage: "Chưa có doanh thu trong khoảng này",
  },
  orders: {
    label: "Theo số hóa đơn",
    title: "Số hóa đơn theo chi nhánh",
    valueLabel: "Số hóa đơn",
    suffix: " hóa đơn",
    emptyMessage: "Chưa có hóa đơn trong khoảng này",
  },
  cancelRate: {
    label: "Theo tỷ lệ hủy",
    title: "Tỷ lệ hủy theo chi nhánh",
    valueLabel: "Tỷ lệ hủy",
    suffix: "%",
    emptyMessage: "Tỷ lệ hủy bằng 0 trong khoảng này",
  },
} as const

export type BranchCompareMetric = keyof typeof BRANCH_COMPARE_METRICS
