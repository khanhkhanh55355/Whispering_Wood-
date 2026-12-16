"use client";
import { useLocale } from "@/features/account/AppProviders";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useContext } from "react";
import { useAccount } from "@/features/account/AppProviders";
import { ErpNotificationsContext } from "./useErp";
import { KpiCards } from "@/components/admin/KpiCards";
import {
  ErpHeading,
  ErpState,
  StatusBadge,
  orderStatusTone,
} from "@/components/admin/ErpUi";
import { BoneSkeleton } from "@/components/ui/BoneSkeleton";
import { ErpKpiFixture } from "@/components/ui/SkeletonFixtures";
import { formatDate } from "@/lib/format";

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
  const state = user?.role === "ADMIN" ? admin : staff;
  const adminData = admin.data?.data;
  const restockItems = adminData?.restockQueue ?? adminData?.lowStock ?? [];
  const lowStockTotal = adminData ? Math.max(adminData.lowStockCount ?? adminData.lowStock.length, restockItems.length) : 0;
  const lateOrdersTotal = adminData ? (adminData.lateOrdersCount ?? adminData.lateOrders.length) : 0;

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
      {user?.role === "ADMIN" && adminData && (
        <section className="erp-grid erp-alerts" aria-label={copy("erpAlertsRegion")}>
          <div className="erp-panel erp-alert-panel">
            <div className="erp-alert-head">
              <div className="erp-actions">
                <h2>{copy("erpRestockQueueTitle")}</h2>
                <StatusBadge tone={lowStockTotal > 0 ? "rose" : "neutral"}>
                  {lowStockTotal}
                </StatusBadge>
              </div>
              <Link className="ww-button" data-variant="secondary" href="/admin/san-pham">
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
                href="/admin/don-hang?status=WAITING_RESTOCK"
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
      {user?.role === "ADMIN" && <AnalyticsCharts />}
    </>
  );
}
