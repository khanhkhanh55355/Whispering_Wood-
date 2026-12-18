"use client";
import { staffApi } from "@/lib/api/staff.api";
import { adminApi } from "@/lib/api/admin.api";
import { ErpState } from "@/components/admin/ErpUi";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import {
  PHONE_PATTERN,
  failValidation,
  isHcmProvince,
  isValidPhone,
  requireTrimmed,
  todayVn,
} from "@/lib/validation";
import type { OrderActionsContext } from "./useOrderActions";
export function OrderActionForm({
  order,
  copy,
  locale,
  form,
  action,
  setAction,
  finance,
  refundAmount,
  setRefundAmount,
  pointsPreview,
  execute,
}: Pick<
  OrderActionsContext,
  | "order"
  | "copy"
  | "label"
  | "locale"
  | "form"
  | "action"
  | "setAction"
  | "finance"
  | "refundAmount"
  | "setRefundAmount"
  | "pointsPreview"
  | "execute"
>) {
  return (
    <form
      key={action}
      className="erp-form erp-panel"
      onSubmit={(e) => {
        e.preventDefault();
        const d = new FormData(e.currentTarget);
        if (action === "shipping")
          execute(async () => {
            const reason = requireTrimmed(d.get("reason"), "Vui lòng nhập lý do chỉnh sửa.", 1000);
            const customerName = requireTrimmed(
              d.get("customerName"),
              "Vui lòng nhập tên người nhận.",
              255,
            );
            const customerPhone = requireTrimmed(
              d.get("customerPhone"),
              "Vui lòng nhập số điện thoại nhận hàng.",
              10,
            );
            if (!isValidPhone(customerPhone))
              failValidation("Số điện thoại VN phải gồm 10 số (03/05/07/08/09).");
            const province = requireTrimmed(
              d.get("province"),
              "Vui lòng nhập tỉnh/thành phố.",
              255,
            );
            if (order.shippingMethod === "EXPRESS_HCM" && !isHcmProvince(province))
              failValidation("Hỏa tốc chỉ áp dụng tại TP. Hồ Chí Minh.");
            const district = requireTrimmed(d.get("district"), "Vui lòng nhập quận/huyện.", 255);
            const ward = requireTrimmed(d.get("ward"), "Vui lòng nhập phường/xã.", 255);
            const street = requireTrimmed(d.get("street"), "Vui lòng nhập địa chỉ đường.", 255);
            await staffApi.shippingInfo(order.id, {
              reason,
              customerName,
              customerPhone,
              province,
              district,
              ward,
              street,
            });
          });
        if (action === "eta")
          execute(async () => {
            const reason = requireTrimmed(d.get("reason"), "Vui lòng nhập lý do trễ hàng.", 1000);
            const expectedEtaDate = requireTrimmed(
              d.get("date"),
              "Vui lòng chọn ngày giao dự kiến mới.",
            );
            if (expectedEtaDate < todayVn())
              failValidation("Ngày giao dự kiến mới không được ở quá khứ.");
            const expectedEtaText = requireTrimmed(
              d.get("eta"),
              "Vui lòng nhập mô tả thời gian giao dự kiến.",
              255,
            );
            await staffApi.delayEta(order.id, {
              reason,
              expectedEtaDate,
              expectedEtaText,
            });
          });
        if (action === "cancel")
          execute(async () => {
            const reason = requireTrimmed(d.get("reason"), "Vui lòng nhập lý do hủy đơn.", 1000);
            await adminApi.cancel(order.id, { reason });
          });
        if (action === "refund")
          execute(async () => {
            const reason = requireTrimmed(d.get("reason"), "Vui lòng nhập lý do hoàn tiền.", 1000);
            const amount = Number(d.get("amount"));
            const maxRefund = finance.data?.data.refundableAmount ?? 0;
            if (!Number.isInteger(amount) || amount < 1 || amount > maxRefund)
              failValidation(
                `Số tiền hoàn phải là số nguyên từ 1 đến ${maxRefund.toLocaleString(locale)}đ.`,
              );
            const refundReferenceId = requireTrimmed(
              d.get("reference"),
              "Vui lòng nhập mã tham chiếu hoàn tiền.",
              255,
            );
            await adminApi.refund(order.id, {
              reason,
              amount,
              refundReferenceId,
              restoreVoucher: d.has("restoreVoucher") && order.status === "CANCELLED_BY_ADMIN" && !order.shippedAt && Number(refundAmount) === finance.data?.data.refundableAmount && (finance.data?.data.totalRefunded ?? 0) + Number(refundAmount) >= order.finalAmount,
            });
          });
      }}
    >
      {action === "shipping" && (
        <>
          {(
            ["customerName", "customerPhone", "province", "district", "ward", "street"] as const
          ).map((name, i) => (
            <Input
              key={name}
              label={
                [
                  copy("erp348"),
                  copy("erp97"),
                  copy("erp349"),
                  copy("erp350"),
                  copy("erp351"),
                  copy("erp352"),
                ][i]
              }
              name={name}
              defaultValue={order[name]}
              maxLength={name === "customerPhone" ? 10 : 255}
              {...(name === "customerPhone" ? { type: "tel", pattern: PHONE_PATTERN } : {})}
              required
            />
          ))}
        </>
      )}
      {action === "eta" && (
        <>
          <Input label={copy("erp353")} name="date" type="date" min={todayVn()} required />
          <Input label={copy("erp354")} name="eta" maxLength={255} required />
        </>
      )}
      {action === "refund" && (
        <>
          <p>{copy("erp355")}</p>
          <ErpState {...finance} />
          {finance.data && (
            <>
              <p>
                {copy("erp356")} {finance.data.data.actualPaid.toLocaleString(locale)}
                {copy("erp357")} {finance.data.data.totalRefunded.toLocaleString(locale)}đ
              </p>
              <Button
                variant="secondary"
                onClick={() => setRefundAmount(String(finance.data!.data.refundableAmount))}
              >
                {copy("erp358")}
              </Button>
            </>
          )}
          <Input
            label={copy("erp359")}
            name="amount"
            type="number"
            min={1}
            max={finance.data?.data.refundableAmount}
            step={1}
            value={refundAmount}
            onChange={(e) => setRefundAmount(e.target.value)}
            required
          />
          {pointsPreview !== null && (
            <p role="status">
              {copy("erp360")} {pointsPreview} {copy("erp361")}
            </p>
          )}
          {order.status === "CANCELLED_BY_ADMIN" && !!order.voucherId && !order.shippedAt && Number(refundAmount) === finance.data?.data.refundableAmount && (finance.data?.data.totalRefunded ?? 0) + Number(refundAmount) >= order.finalAmount && (
            <>
              <label className="ww-check"><input name="restoreVoucher" type="checkbox" />{copy("restoreVoucher")}</label>
              <p className="ww-muted">{copy("restoreVoucherHint")}</p>
            </>
          )}
          <Input label={copy("erp362")} name="reference" maxLength={255} required />
          <p className="ww-muted">{copy("erp363")}</p>
        </>
      )}
      <Input label={copy("erp364")} name="reason" required maxLength={1000} />
      <Button
        type="submit"
        state={form.busy ? "loading" : "default"}
        disabled={action === "refund" && (!finance.data || pointsPreview === null)}
      >
        {copy("erp365")}
      </Button>
      <Button variant="secondary" disabled={form.busy} onClick={() => setAction("")}>
        {copy("erp366")}
      </Button>
    </form>
  );
}
