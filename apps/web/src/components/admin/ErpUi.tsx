"use client";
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
  if (loading)
    return (
      <p role="status" className="erp-panel">
        Đang tải dữ liệu…
      </p>
    );
  if (!error) return null;
  return (
    <div role="alert" className="erp-panel ww-error">
      <p>{error.message}</p>
      {error instanceof AppError && error.status === 403 && (
        <p>Vui lòng dùng đúng tài khoản được phân quyền.</p>
      )}
      {retry && (
        <Button variant="secondary" onClick={retry}>
          Thử lại
        </Button>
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
  return (
    <div className="erp-actions">
      <Button
        variant="secondary"
        disabled={page <= 1}
        onClick={() => onPage(page - 1)}
      >
        Trước
      </Button>
      <span>
        Trang {page} · {total} bản ghi
      </span>
      <Button
        variant="secondary"
        disabled={page * limit >= total}
        onClick={() => onPage(page + 1)}
      >
        Sau
      </Button>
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
