"use client";
import { useLocale } from "@/features/account/AppProviders";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { AppError } from "@/lib/api/client";
export function ErpHeading({
  title,
  children,
}: {
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="erp-heading">
      <h1>{title}</h1>
      <div className="erp-actions">{children}</div>
    </div>
  );
}
export function ErpState({
  loading,
  error,
  retry,
}: {
  loading?: boolean;
  error?: Error | null;
  retry?: () => void;
}) {
  const { t: copy, errorText } = useLocale();
  if (loading)
    return (
      <p role="status" className="erp-panel">
        {copy("erp37")}</p>
    );
  if (!error) return null;
  return (
    <div role="alert" className="erp-panel ww-error">
      <p>{errorText(error)}</p>
      {error instanceof AppError && error.status === 403 && (
        <p>{copy("erp38")}</p>
      )}
      {retry && (
        <Button variant="secondary" onClick={retry}>
          {copy("erp39")}</Button>
      )}
    </div>
  );
}
export function Pager({
  page,
  total,
  limit = 24,
  onPage,
}: {
  page: number;
  total: number;
  limit?: number;
  onPage: (page: number) => void;
}) {
  const { t: copy } = useLocale();
  return (
    <div className="erp-actions">
      <Button
        variant="secondary"
        disabled={page <= 1}
        onClick={() => onPage(page - 1)}
      >
        {copy("erp40")}</Button>
      <span>
        {copy("erp41")}{" "}{page} · {total} {copy("erp42")}</span>
      <Button
        variant="secondary"
        disabled={page * limit >= total}
        onClick={() => onPage(page + 1)}
      >
        {copy("erp43")}</Button>
    </div>
  );
}
export function saveFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
