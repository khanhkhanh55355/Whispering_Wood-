"use client";
import { useLocale } from "@/features/account/AppProviders";
import { Button } from "@/components/ui/Button";
import type { StaffOrder } from "@/types/support.types";
export function OrderTable({
  orders,
  onSelect,
}: {
  orders: StaffOrder[];
  onSelect: (order: StaffOrder) => void;
}) {
  const { t: copy, label, locale } = useLocale();
  return (
    <div className="erp-table-wrap">
      <table className="erp-table">
        <thead>
          <tr>
            {[
              copy("erp70"),
              copy("erp71"),
              copy("erp72"),
              copy("erp73"),
              copy("erp74"),
              copy("erp75"),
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
                  : copy("erp76")}
                {order.isFreeShipApplied && (
                  <p className="erp-money">{copy("erp77")}</p>
                )}
                <p>{order.expectedEtaText}</p>
                <p>{order.trackingCode}</p>
              </td>
              <td className="erp-money">
                {order.finalAmount.toLocaleString(locale)}đ
              </td>
              <td>
                {label(order.status)}
                <br />
                <small>{label(order.paymentStatus)}</small>
              </td>
              <td>
                <Button variant="secondary" onClick={() => onSelect(order)}>
                  {copy("erp79")}</Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!orders.length && <p className="erp-panel">{copy("erp80")}</p>}
    </div>
  );
}
