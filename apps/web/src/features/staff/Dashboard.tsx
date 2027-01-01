"use client";
import { useLocale } from "@/features/account/AppProviders";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useContext, useState } from "react";
import { useAccount } from "@/features/account/AppProviders";
import { adminApi } from "@/lib/api/admin.api";
import { staffApi } from "@/lib/api/staff.api";
import { emitToast } from "@/lib/toast";
import { requireTrimmed } from "@/lib/validation";
import { ErpNotificationsContext, useAuthForm, useResource } from "./useErp";
import { KpiCards } from "@/components/admin/KpiCards";
import {
  ErpHeading,
  ErpState,
  StatusBadge,
  orderStatusTone,
  ticketStatusTone,
} from "@/components/admin/ErpUi";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { BoneSkeleton } from "@/components/ui/BoneSkeleton";
import { ErpKpiFixture } from "@/components/ui/SkeletonFixtures";
import { formatDate } from "@/lib/format";
import { summarizeSupportPreview } from "@/features/support/messageLinks";
import type { RestockQueueItem } from "@/types/admin.types";

const AnalyticsCharts = dynamic(
  () => import("@/components/admin/AnalyticsCharts").then((m) => m.AnalyticsCharts),
  { ssr: false, loading: () => <ErpState loading /> },
);

export function Dashboard() {
  const { t: copy, label, locale } = useLocale();
  const { user } = useAccount();
  const {
    staff,
    admin: awaiting,
    adminDashboard: admin,
  } = useContext(ErpNotificationsContext)!;
  const isAdmin = user?.role === "ADMIN";
  const isStaff = user?.role === "STAFF";
  const state = isAdmin ? admin : staff;
  const adminData = admin.data?.data;
  const restockItems = adminData?.restockQueue ?? adminData?.lowStock ?? [];
  const lowStockTotal = adminData ? Math.max(adminData.lowStockCount ?? adminData.lowStock.length, restockItems.length) : 0;
  const lateOrdersTotal = adminData ? (adminData.lateOrdersCount ?? adminData.lateOrders.length) : 0;

  const [restockTarget, setRestockTarget] = useState<RestockQueueItem | null>(null);
  const [restockDelta, setRestockDelta] = useState("10");
  const [restockReason, setRestockReason] = useState("");
  const restockForm = useAuthForm();

  const staffPaidOrders = useResource(
    () => staffApi.orders({ status: "PAID", limit: 6 }),
    `staff-dash-paid:${user?.id}`,
    isStaff,
  );
  const staffOverdueOrders = useResource(
    () => staffApi.orders({ overdueEta: true, limit: 6 }),
    `staff-dash-overdue:${user?.id}`,
    isStaff,
  );
  const staffOpenSupport = useResource(
    () => staffApi.conversations({ status: "OPEN", limit: 6 }),
    `staff-dash-support:${user?.id}`,
    isStaff,
  );

  const staffUrgentOrders = (() => {
    const map = new Map<string, { order: NonNullable<typeof staffPaidOrders.data>["data"][number]; overdue: boolean }>();
    for (const o of staffOverdueOrders.data?.data ?? []) map.set(o.id, { order: o, overdue: true });
    for (const o of staffPaidOrders.data?.data ?? []) {
      if (!map.has(o.id)) map.set(o.id, { order: o, overdue: false });
    }
    return [...map.values()].slice(0, 8);
  })();
  const staffSupportQueue = staffOpenSupport.data?.data ?? [];

  return (
    <>
      <ErpHeading title={copy("erp316")} />
      <ErpState error={state.error} retry={state.retry} />
      <BoneSkeleton
        name="erp-dashboard-kpis"
        surface="erp"
        loading={state.loading}
        fixture={<ErpKpiFixture />}
      >
        {(adminData || staff.data) && (
          <KpiCards
            admin={adminData}
            staff={staff.data?.data}
            awaitingConfirmation={awaiting.data?.meta?.total}
          />
        )}
      </BoneSkeleton>

      {isStaff && (
        <section className="erp-grid erp-alerts" aria-label={copy("erpAlertsRegion")}>
          <div className="erp-panel erp-alert-panel">
            <div className="erp-alert-head">
              <div className="erp-actions">
                <h2>{copy("erpStaffQueueOrdersTitle")}</h2>
                <StatusBadge tone={staffUrgentOrders.length > 0 ? "gold" : "neutral"}>
                  {staffUrgentOrders.length}
                </StatusBadge>
              </div>
              <Link className="ww-button" data-variant="secondary" href="/admin/don-hang?status=PAID">
                {copy("erpStaffQueueOpenOrders")}
              </Link>
            </div>
            <ErpState error={staffPaidOrders.error || staffOverdueOrders.error} />
            {staffUrgentOrders.length ? (
              <ul className="erp-alert-list">
                {staffUrgentOrders.map(({ order, overdue }) => (
                  <li key={order.id}>
                    <div className="erp-alert-item-main">
                      <div className="erp-actions">
                        <strong className="tabular-nums">{order.orderCode}</strong>
                        <StatusBadge tone={orderStatusTone(order.status)}>
                          {label(order.status)}
                        </StatusBadge>
                        {overdue && (
                          <StatusBadge tone="error">{copy("erpOrderOverdueBadge")}</StatusBadge>
                        )}
                      </div>
                      <small className="ww-muted tabular-nums">
                        {order.customerName} · {order.finalAmount.toLocaleString(locale)}đ
                      </small>
                    </div>
                    <Link
                      className="ww-button"
                      data-variant="secondary"
                      href={`/admin/don-hang?q=${encodeURIComponent(order.orderCode)}`}
                    >
                      {copy("erpAlertOpenOrder")}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="ww-muted">{copy("erpStaffQueueOrdersEmpty")}</p>
            )}
          </div>

          <div className="erp-panel erp-alert-panel">
            <div className="erp-alert-head">
              <div className="erp-actions">
                <h2>{copy("erpStaffQueueSupportTitle")}</h2>
                <StatusBadge tone={staffSupportQueue.length > 0 ? "celestial" : "neutral"}>
                  {staffSupportQueue.length}
                </StatusBadge>
              </div>
              <Link className="ww-button" data-variant="secondary" href="/admin/ho-tro?status=OPEN">
                {copy("erpStaffQueueOpenInbox")}
              </Link>
            </div>
            <ErpState error={staffOpenSupport.error} />
            {staffSupportQueue.length ? (
              <ul className="erp-alert-list">
                {staffSupportQueue.map((conv) => (
                  <li key={conv.id}>
                    <div className="erp-alert-item-main">
                      <div className="erp-actions">
                        <strong>{conv.ticketCode ?? copy("erp371")}</strong>
                        <StatusBadge tone={ticketStatusTone(conv.status)}>
                          {label(conv.status)}
                        </StatusBadge>
                      </div>
                      <small className="ww-muted">
                        {conv.displayName}
                        {conv.lastMessage?.body
                          ? ` · ${summarizeSupportPreview(conv.lastMessage.body)}`
                          : ""}
                      </small>
                    </div>
                    <Link
                      className="ww-button"
                      data-variant="secondary"
                      href={`/admin/ho-tro?id=${encodeURIComponent(conv.id)}`}
                    >
                      {copy("erp79")}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="ww-muted">{copy("erpStaffQueueSupportEmpty")}</p>
            )}
          </div>
        </section>
      )}

      {isAdmin && adminData && (
        <section className="erp-grid erp-alerts" aria-label={copy("erpAlertsRegion")}>
          <div className="erp-panel erp-alert-panel">
            <div className="erp-alert-head">
              <div className="erp-actions">
                <h2>{copy("erpRestockQueueTitle")}</h2>
                <StatusBadge tone={lowStockTotal > 0 ? "rose" : "neutral"}>
                  {lowStockTotal}
                </StatusBadge>
              </div>
              <Link className="ww-button" data-variant="secondary" href="/admin/san-pham?stockFilter=LOW_STOCK">
                {copy("erpAlertLowStockAction")}
              </Link>
            </div>
            {restockItems.length ? (
              <ul className="erp-alert-list">
                {restockItems.map((item) => (
                  <li key={item.id}>
                    <div className="erp-alert-item-main">
                      <strong>{item.sku}</strong>
                      <span>
                        {item.productTitleVi
                          ? `${locale === "vi" ? item.productTitleVi : item.productTitleEn || item.productTitleVi} · ${item.nameVi}`
                          : item.nameVi}
                      </span>
                      {(typeof item.soldLast30Days === "number" || typeof item.daysOfCover === "number") && (
                        <small className="ww-muted tabular-nums">
                          {typeof item.soldLast30Days === "number" ? copy("erpSold30d").replace("{n}", String(item.soldLast30Days)) : ""}
                          {typeof item.daysOfCover === "number" ? ` · ${copy("erpDaysOfCover").replace("{n}", String(item.daysOfCover))}` : ""}
                        </small>
                      )}
                    </div>
                    <div className="erp-actions">
                      <div className="erp-status-stack">
                        <StatusBadge tone={item.stockQuantity <= 0 ? "error" : "rose"}>
                          {copy("erp169")} {item.stockQuantity} (≤ {item.lowStockThreshold})
                        </StatusBadge>
                        {typeof item.backInStockWaitlistCount === "number" && item.backInStockWaitlistCount > 0 && (
                          <StatusBadge tone="gold">
                            {copy("erpWaitlistBadge").replace("{n}", String(item.backInStockWaitlistCount))}
                          </StatusBadge>
                        )}
                      </div>
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => {
                          setRestockTarget(item);
                          setRestockDelta("10");
                          setRestockReason(copy("erpInvReasonRestock"));
                        }}
                      >
                        {copy("erpQuickRestockAction")}
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="ww-muted">{copy("erpAlertLowStockEmpty")}</p>
            )}
          </div>

          <div className="erp-panel erp-alert-panel">
            <div className="erp-alert-head">
              <div className="erp-actions">
                <h2>{copy("erpAlertLateOrdersTitle")}</h2>
                <StatusBadge tone={lateOrdersTotal > 0 ? "error" : "neutral"}>
                  {lateOrdersTotal}
                </StatusBadge>
              </div>
              <Link
                className="ww-button"
                data-variant="secondary"
                href="/admin/don-hang?overdueEta=true"
              >
                {copy("erpAlertLateOrdersAction")}
              </Link>
            </div>
            {adminData.lateOrders.length ? (
              <ul className="erp-alert-list">
                {adminData.lateOrders.map((order) => {
                  const etaDisplay = [
                    order.expectedEtaText,
                    order.expectedEtaDate
                      ? formatDate(order.expectedEtaDate, locale)
                      : null,
                  ]
                    .filter(Boolean)
                    .join(" · ");
                  return (
                    <li key={order.id}>
                      <div className="erp-alert-item-main">
                        <div className="erp-actions">
                          <strong>{order.orderCode}</strong>
                          <StatusBadge tone={orderStatusTone(order.status)}>
                            {label(order.status)}
                          </StatusBadge>
                        </div>
                        {etaDisplay && <small className="ww-muted">{etaDisplay}</small>}
                      </div>
                      <Link
                        className="ww-button"
                        data-variant="secondary"
                        href={`/admin/don-hang?q=${encodeURIComponent(order.orderCode)}`}
                      >
                        {copy("erpAlertOpenOrder")}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="ww-muted">{copy("erpAlertLateOrdersEmpty")}</p>
            )}
          </div>
        </section>
      )}
      {isAdmin && <AnalyticsCharts />}

      {restockTarget && (
        <Modal
          open
          title={`${copy("erpQuickRestockAction")}: ${restockTarget.sku}`}
          onClose={() => {
            if (!restockForm.busy) setRestockTarget(null);
          }}
        >
          <form
            className="erp-form"
            onSubmit={(e) => {
              e.preventDefault();
              void restockForm.run(async () => {
                const delta = Number(restockDelta);
                if (!Number.isInteger(delta) || delta === 0) {
                  throw new Error("Số lượng điều chỉnh phải là số nguyên khác 0.");
                }
                const reason = requireTrimmed(restockReason, "Vui lòng nhập lý do điều chỉnh.", 1000);
                await adminApi.adjustInventory({
                  variantId: restockTarget.id,
                  delta,
                  reason,
                });
                emitToast({ message: copy("erpToastSaved"), tone: "celestial" });
                setRestockTarget(null);
                admin.retry();
              });
            }}
          >
            <p className="ww-muted tabular-nums">
              {restockTarget.productTitleVi ?? restockTarget.nameVi} · {copy("erp169")}:{" "}
              <strong>{restockTarget.stockQuantity}</strong> →{" "}
              <strong>{restockTarget.stockQuantity + (Number(restockDelta) || 0)}</strong>
            </p>
            <div className="erp-actions">
              {[5, 10, 20, 50].map((n) => (
                <Button
                  key={n}
                  type="button"
                  variant="secondary"
                  onClick={() => setRestockDelta(String(n))}
                >
                  +{n}
                </Button>
              ))}
            </div>
            <Input
              label={copy("erpInvMatrixColStock")}
              type="number"
              step={1}
              value={restockDelta}
              onChange={(e) => setRestockDelta(e.target.value)}
              required
            />
            <Input
              label={copy("erp106")}
              value={restockReason}
              onChange={(e) => setRestockReason(e.target.value)}
              maxLength={1000}
              required
            />
            <ErpState error={restockForm.error} />
            <div className="erp-actions">
              <Button type="submit" state={restockForm.busy ? "loading" : "default"}>
                {copy("save")}
              </Button>
              {restockTarget.productId && (
                <Link
                  className="ww-button"
                  data-variant="secondary"
                  href={`/admin/san-pham?edit=${encodeURIComponent(restockTarget.productId)}`}
                >
                  {copy("erpInvMatrixOpenProduct")}
                </Link>
              )}
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
