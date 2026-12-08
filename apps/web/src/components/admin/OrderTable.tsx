"use client";
import { Button } from "@/components/ui/Button";
import type { StaffOrder } from "@/types/support.types";
export function OrderTable({
  orders,
  onSelect,
}: {
  orders: StaffOrder[];
  onSelect: (order: StaffOrder) => void;
}) {
  return (
    <div className="erp-table-wrap">
      <table className="erp-table">
        <thead>
          <tr>
            {[
              "Mã đơn",
              "Khách hàng",
              "Giao vận & lưu ý",
              "Tổng QR",
              "Trạng thái",
              "Thao tác",
            ].map((label) => (
              <th key={label}>{label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {orders.map((order) => (
            <tr key={order.id}>
              <td>{order.orderCode}</td>
              <td>
                {order.customerName}
                <br />
                {order.customerPhone}
              </td>
              <td>
                {order.shippingMethod === "SPX_STANDARD"
                  ? "SPX"
                  : "Hỏa tốc TP.HCM"}
                {order.isFreeShipApplied && (
                  <p className="erp-money">Auto Freeship · Ứng ship</p>
                )}
                <p>{order.expectedEtaText}</p>
                <p>{order.trackingCode}</p>
              </td>
              <td className="erp-money">
                {order.finalAmount.toLocaleString("vi-VN")}đ
              </td>
              <td>
                {order.status}
                <br />
                <small>{order.paymentStatus}</small>
              </td>
              <td>
                <Button variant="secondary" onClick={() => onSelect(order)}>
                  Chi tiết & thao tác ↗
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!orders.length && <p className="erp-panel">Không có đơn phù hợp.</p>}
    </div>
  );
}
