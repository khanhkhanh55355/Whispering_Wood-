"use client";
import { useLocale } from "@/features/account/AppProviders";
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
  const { t: copy, locale } = useLocale();
  const cells = admin
    ? [
        [
          copy("erp60"),
          `${admin.netRevenue.toLocaleString(locale)}đ`,
        ],
        [copy("erp61"), awaitingConfirmation],
        [copy("erp62"), admin.unmatchedPayments],
        [copy("erp63"), admin.lowStock.length],
        [copy("erp64"), admin.lateOrders.length],
      ]
    : [
        [copy("erp61"), staff?.awaitingConfirmation],
        [copy("erp65"), staff?.openLiveChats],
        [copy("erp66"), staff?.openTickets],
        [copy("erp67"), staff?.lateOrders],
        [copy("erp68"), copy("erp102")],
      ];
  return (
    <dl className="erp-kpis" aria-label={copy("erp69")}>
      {cells.map(([label, value]) => (
        <div key={String(label)}>
          <dt>{label}</dt>
          <dd>{value ?? "—"}</dd>
        </div>
      ))}
    </dl>
  );
}
