"use client";
import { useLocale } from "@/features/account/AppProviders";
import { useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useAccount } from "@/features/account/AppProviders";
import { emitToast } from "@/lib/toast";
import { useErpOrders, useAuthForm } from "../useErp";
import { staffApi } from "@/lib/api/staff.api";
import { adminApi } from "@/lib/api/admin.api";
import { type OrderQuickActionKind } from "@/components/admin/OrderTable";
import { saveFile } from "@/components/admin/ErpUi";
import type { StaffOrder } from "@/types/support.types";
import type { OrderStatus } from "@/types/orders.types";
import { statuses } from "./orderFilters";
export function useOrdersPage() {
  const { t: copy, label } = useLocale();
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const statusParam = params.get("status");
  const status =
    statusParam && statuses.includes(statusParam as OrderStatus)
      ? (statusParam as OrderStatus)
      : undefined;
  const q = params.get("q") ?? "";
  const overdueEta = params.get("overdueEta") === "true";
  const from = params.get("from") ?? "";
  const to = params.get("to") ?? "";
  const [selected, setSelected] = useState<{
    order: StaffOrder;
    initialAction?: "" | "refund" | "tracking";
  } | null>(null);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [highlightedOrderId, setHighlightedOrderId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [exporting, setExporting] = useState(false);
  const flashRow = (orderId: string) => {
    setHighlightedOrderId(orderId);
    window.setTimeout(
      () => setHighlightedOrderId((prev) => (prev === orderId ? null : prev)),
      1500,
    );
  };
  const quickForm = useAuthForm();
  const { user } = useAccount();
  const admin = user?.role === "ADMIN";
  const resource = useErpOrders(status, q, { overdueEta, from, to });
  const rows = resource.data?.data ?? [];
  const counts = resource.data?.counts;
  const updateParams = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    const qs = next.toString();
    router.replace(qs ? `${path}?${qs}` : path, { scroll: false });
    resource.setPage(1);
    setSelectedIds(new Set());
  };
  const paidRows = rows.filter((o) => o.status === "PAID");
  const toggleSelect = (orderId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(orderId)) next.delete(orderId);
      else next.add(orderId);
      return next;
    });
  };
  const toggleSelectAll = () => {
    const allSelected = paidRows.length > 0 && paidRows.every((o) => selectedIds.has(o.id));
    setSelectedIds(allSelected ? new Set() : new Set(paidRows.map((o) => o.id)));
  };
  const handleBulkConfirm = () => {
    const ids = [...selectedIds];
    if (!ids.length) return;
    void quickForm.run(async () => {
      const res = (await staffApi.bulkConfirm(ids)).data;
      setSelectedIds(new Set());
      resource.retry();
      const skipPart = res.skipped.length
        ? copy("erpBulkConfirmSkipped").replace("{n}", String(res.skipped.length))
        : "";
      emitToast({
        message: copy("erpBulkConfirmDone")
          .replace("{ok}", String(res.confirmedIds.length))
          .replace("{skip}", skipPart),
        tone: "celestial",
      });
    });
  };
  const handleExportCsv = () => {
    setExporting(true);
    const query = {
      status,
      q: q || undefined,
      overdueEta: overdueEta || undefined,
      from: from || undefined,
      to: to || undefined,
    };
    void (admin ? adminApi.exportOrders(query) : staffApi.exportOrders(query))
      .then((blob) => {
        saveFile(blob, "whispering-orders.csv");
        emitToast({ message: copy("erpToastExported"), tone: "celestial" });
      })
      .catch((err) => {
        void quickForm.run(async () => {
          throw err;
        });
      })
      .finally(() => setExporting(false));
  };
  const savedViews = [
    {
      key: "all",
      label: copy("erpSavedAll"),
      count: counts?.all,
      active: !status && !overdueEta,
      onClick: () => updateParams({ status: null, overdueEta: null }),
    },
    {
      key: "PAID",
      label: copy("erpSavedPaid"),
      count: counts?.PAID,
      active: status === "PAID" && !overdueEta,
      onClick: () => updateParams({ status: "PAID", overdueEta: null }),
    },
    {
      key: "WAITING_RESTOCK",
      label: copy("erpSavedRestock"),
      count: counts?.WAITING_RESTOCK,
      active: status === "WAITING_RESTOCK" && !overdueEta,
      onClick: () => updateParams({ status: "WAITING_RESTOCK", overdueEta: null }),
    },
    {
      key: "PACKING",
      label: copy("erpSavedPacking"),
      count: counts?.PACKING,
      active: status === "PACKING" && !overdueEta,
      onClick: () => updateParams({ status: "PACKING", overdueEta: null }),
    },
    {
      key: "overdue",
      label: copy("erpSavedOverdue"),
      count: counts?.overdueEta,
      active: overdueEta,
      onClick: () => updateParams({ status: null, overdueEta: "true" }),
    },
    {
      key: "PENDING_RECONCILE",
      label: copy("erpSavedReconcile"),
      count: counts?.PENDING_RECONCILE,
      active: status === "PENDING_RECONCILE" && !overdueEta,
      onClick: () => updateParams({ status: "PENDING_RECONCILE", overdueEta: null }),
    },
  ];
  const handleQuickAction = (order: StaffOrder, kind: OrderQuickActionKind) => {
    if (kind === "refund") {
      setSelected({ order, initialAction: "refund" });
      return;
    }
    if (kind === "tracking") {
      setSelected({ order, initialAction: "tracking" });
      return;
    }
    setBusyOrderId(order.id);
    void quickForm
      .run(async () => {
        if (kind === "confirm") await staffApi.confirm(order.id);
        else if (kind === "pack") await staffApi.pack(order.id);
        else if (kind === "dispatch") await staffApi.dispatch(order.id);
        else if (kind === "complete") await staffApi.complete(order.id);
        resource.retry();
        flashRow(order.id);
        emitToast({
          message: `${copy("erpToastOrderUpdated")} (${order.orderCode})`,
          tone: "celestial",
        });
      })
      .finally(() => setBusyOrderId(null));
  };
  return {
    copy,
    label,
    params,
    router,
    path,
    statusParam,
    status,
    q,
    overdueEta,
    from,
    to,
    selected,
    setSelected,
    busyOrderId,
    setBusyOrderId,
    highlightedOrderId,
    setHighlightedOrderId,
    selectedIds,
    setSelectedIds,
    exporting,
    setExporting,
    flashRow,
    quickForm,
    user,
    admin,
    resource,
    rows,
    counts,
    updateParams,
    paidRows,
    toggleSelect,
    toggleSelectAll,
    handleBulkConfirm,
    handleExportCsv,
    savedViews,
    handleQuickAction,
  };
}
export type OrdersPageContext = ReturnType<typeof useOrdersPage>;
