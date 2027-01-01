"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useLocale } from "@/features/account/AppProviders";
import type { StatusTone } from "./ErpUi";
import type { StaffDashboard } from '@/types/support.types';
import type { AdminDashboard } from '@/types/admin.types';

type KpiCell = {
  key: string;
  label: string;
  value: string | number | undefined;
  href: string;
  tone: StatusTone;
};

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
  const totalPendingTasks = staff
    ? staff.awaitingConfirmation +
      staff.openLiveChats +
      staff.openTickets +
      staff.lateOrders
    : undefined;
  const lowStockTotal = admin ? (admin.lowStockCount ?? admin.lowStock.length) : 0;
  const lateOrdersTotal = admin ? (admin.lateOrdersCount ?? admin.lateOrders.length) : 0;
  const cells: KpiCell[] = admin
    ? [
        {
          key: "revenue",
          label: copy("erp60"),
          value: `${admin.netRevenue.toLocaleString(locale)}đ`,
          href: "/admin/doi-soat",
          tone: "gold",
        },
        {
          key: "awaiting",
          label: copy("erp61"),
          value: awaitingConfirmation,
          href: "/admin/don-hang?status=PAID",
          tone: "gold",
        },
        {
          key: "unmatched",
          label: copy("erp62"),
          value: admin.unmatchedPayments,
          href: "/admin/doi-soat",
          tone: admin.unmatchedPayments > 0 ? "error" : "neutral",
        },
        {
          key: "lowStock",
          label: copy("erp63"),
          value: lowStockTotal,
          href: "/admin/san-pham?stockFilter=LOW_STOCK",
          tone: lowStockTotal > 0 ? "rose" : "neutral",
        },
        {
          key: "lateOrders",
          label: copy("erp64"),
          value: lateOrdersTotal,
          href: "/admin/don-hang?overdueEta=true",
          tone: lateOrdersTotal > 0 ? "error" : "neutral",
        },
      ]
    : [
        {
          key: "awaiting",
          label: copy("erp61"),
          value: staff?.awaitingConfirmation,
          href: "/admin/don-hang?status=PAID",
          tone: "gold",
        },
        {
          key: "liveChats",
          label: copy("erp65"),
          value: staff?.openLiveChats,
          href: "/admin/ho-tro?type=LIVE_CHAT",
          tone: "celestial",
        },
        {
          key: "tickets",
          label: copy("erp66"),
          value: staff?.openTickets,
          href: "/admin/ho-tro?type=ORDER_TICKET",
          tone: "celestial",
        },
        {
          key: "lateOrders",
          label: copy("erp67"),
          value: staff?.lateOrders,
          href: "/admin/don-hang?overdueEta=true",
          tone: (staff?.lateOrders ?? 0) > 0 ? "error" : "neutral",
        },
        {
          key: "totalPending",
          label: copy("erpTotalPending"),
          value: totalPendingTasks,
          href:
            staff &&
            staff.awaitingConfirmation === 0 &&
            staff.lateOrders === 0 &&
            staff.openLiveChats + staff.openTickets > 0
              ? "/admin/ho-tro"
              : "/admin/don-hang",
          tone: (totalPendingTasks ?? 0) > 0 ? "celestial" : "neutral",
        },
      ];
  const prevValues = useRef<Record<string, string>>({});
  const [changedKeys, setChangedKeys] = useState<Record<string, boolean>>({});
  const valuesSignature = cells.map((cell) => `${cell.key}=${cell.value ?? ""}`).join("|");
  useEffect(() => {
    const next: Record<string, string> = {};
    const changed: Record<string, boolean> = {};
    for (const cell of cells) {
      const str = String(cell.value ?? "");
      next[cell.key] = str;
      if (cell.key in prevValues.current && prevValues.current[cell.key] !== str) {
        changed[cell.key] = true;
      }
    }
    prevValues.current = next;
    if (Object.keys(changed).length) {
      setChangedKeys(changed);
      const timer = window.setTimeout(() => setChangedKeys({}), 600);
      return () => window.clearTimeout(timer);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valuesSignature]);
  return (
    <section className="erp-kpis" aria-label={copy("erp69")}>
      {cells.map((cell) => (
        <Link
          key={cell.key}
          href={cell.href}
          className="erp-kpi-card"
          data-tone={cell.tone}
        >
          <span className="erp-kpi-head">
            <span className="erp-kpi-label">{cell.label}</span>
            <span className="erp-kpi-arrow" aria-hidden="true">
              ↗
            </span>
          </span>
          <strong
            className="erp-kpi-value"
            data-changed={changedKeys[cell.key] ? "true" : undefined}
          >
            {cell.value ?? "—"}
          </strong>
        </Link>
      ))}
    </section>
  );
}
