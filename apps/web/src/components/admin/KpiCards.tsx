import type { StaffDashboard, AdminDashboard } from "@/types/support.types";
export function KpiCards({
  admin,
  staff,
  awaitingConfirmation,
}: {
  admin?: AdminDashboard;
  staff?: StaffDashboard;
  awaitingConfirmation?: number;
}) {
  const cells = admin
    ? [
        [
          "Doanh thu thuần · toàn kỳ",
          `${admin.netRevenue.toLocaleString("vi-VN")}đ`,
        ],
        ["Chờ xác nhận", awaitingConfirmation],
        ["SEPay chưa khớp", admin.unmatchedPayments],
        ["Tồn thấp · tối đa 20 SKU", admin.lowStock.length],
        ["Quá ETA · tối đa 20 đơn", admin.lateOrders.length],
      ]
    : [
        ["Chờ xác nhận", staff?.awaitingConfirmation],
        ["Live Chat mở", staff?.openLiveChats],
        ["Ticket mở", staff?.openTickets],
        ["Quá ETA", staff?.lateOrders],
        ["Quyền vận hành", "STAFF"],
      ];
  return (
    <dl className="erp-kpis" aria-label="Chỉ số vận hành">
      {cells.map(([label, value]) => (
        <div key={String(label)}>
          <dt>{label}</dt>
          <dd>{value ?? "—"}</dd>
        </div>
      ))}
    </dl>
  );
}
