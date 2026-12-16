"use client";
import { useLocale } from "@/features/account/AppProviders";
import { useEffect, useRef, useState } from "react";
import { copyToClipboard, emitToast } from "@/lib/toast";
import { useAuthForm } from "../useErp";
import { adminApi } from "@/lib/api/admin.api";
import { useAdminResource } from "@/features/admin/useAdmin";
import { refundPointsPreview } from "@/features/admin/refundPreview";
import type { StaffOrder } from "@/types/support.types";
export function useOrderActions({
  order,
  admin,
  initialAction = "",
  close,
  saved,
}: {
  order: StaffOrder;
  admin: boolean;
  initialAction?: "" | "refund" | "tracking";
  close: () => void;
  saved: () => void;
}) {
  const { t: copy, label, locale } = useLocale();
  const form = useAuthForm();
  const [tracking, setTracking] = useState(order.trackingCode ?? "");
  const [action, setAction] = useState(initialAction === "refund" ? "refund" : "");
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const trackingFormRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (initialAction === "tracking") {
      trackingFormRef.current?.querySelector("input")?.focus();
    }
  }, [initialAction]);
  const copyText = (field: string, value: string) => {
    const finish = () => {
      setCopiedField(field);
      emitToast({ message: `${copy("erpCopied")}: ${value}`, tone: "celestial", durationMs: 2200 });
      setTimeout(() => setCopiedField((prev) => (prev === field ? null : prev)), 2000);
    };
    void copyToClipboard(value).then(finish, finish);
  };
  const fullAddress = [order.street, order.ward, order.district, order.province]
    .filter(Boolean)
    .join(", ");
  const existingTrackingUrl =
    order.trackingUrl ??
    (order.trackingCode
      ? `https://spx.vn/track?trackingNumber=${encodeURIComponent(order.trackingCode)}`
      : null);
  const finance = useAdminResource(
    () => adminApi.orderFinance(order.id),
    `finance:${order.id}`,
    admin,
  );
  const [refundAmount, setRefundAmount] = useState("");
  const pointsPreview = finance.data
    ? refundPointsPreview(
        order.finalAmount,
        order.pointsUsed,
        finance.data.data,
        Number(refundAmount),
      )
    : null;
  const editable = [
    "PENDING_PAYMENT",
    "PENDING_RECONCILE",
    "PAID",
    "CONFIRMED",
    "WAITING_RESTOCK",
    "PACKING",
  ].includes(order.status);
  const execute = (work: () => Promise<unknown>) => {
    void form.run(async () => {
      await work();
      saved();
    });
  };
  return {
    order,
    admin,
    initialAction,
    close,
    saved,
    copy,
    label,
    locale,
    form,
    tracking,
    setTracking,
    action,
    setAction,
    copiedField,
    setCopiedField,
    trackingFormRef,
    copyText,
    fullAddress,
    existingTrackingUrl,
    finance,
    refundAmount,
    setRefundAmount,
    pointsPreview,
    editable,
    execute,
  };
}
export type OrderActionsContext = ReturnType<typeof useOrderActions>;
