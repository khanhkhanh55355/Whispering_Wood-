"use client";
import { useState } from "react";
import { adminApi } from "@/lib/api/admin.api";
import { useAdminResource } from "@/features/admin/useAdmin";
import { ErpState, Pager } from "./ErpUi";
export function AuditLogTable() {
  const [page, setPage] = useState(1);
  const resource = useAdminResource(
    () => adminApi.auditLogs({ page }),
    `audit:${page}`,
  );
  return (
    <section className="erp-form">
      <h2 className="text-2xl">Audit Log hệ thống</h2>
      <ErpState {...resource} />
      {resource.data && (
        <>
          <div className="erp-table-wrap">
            <table className="erp-table">
              <thead>
                <tr>
                  {[
                    "Thời gian",
                    "Người thao tác",
                    "Hành động",
                    "Đối tượng",
                    "Lý do & thay đổi",
                  ].map((s) => (
                    <th key={s}>{s}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {resource.data.data.map((log) => (
                  <tr key={log.id}>
                    <td>
                      {new Date(log.createdAt).toLocaleString("vi-VN", {
                        timeZone: "Asia/Ho_Chi_Minh",
                      })}
                    </td>
                    <td>
                      {log.actorRole}
                      <br />
                      {log.actorId}
                    </td>
                    <td>{log.action}</td>
                    <td>
                      {log.entityType}
                      <br />
                      {log.entityId}
                    </td>
                    <td>
                      {log.reason}
                      <details>
                        <summary>Trước / Sau</summary>
                        <pre className="erp-details">
                          {JSON.stringify(
                            { before: log.beforeJson, after: log.afterJson },
                            null,
                            2,
                          )}
                        </pre>
                      </details>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!resource.data.data.length && (
              <p className="erp-panel">Chưa có nhật ký.</p>
            )}
          </div>
          <Pager
            page={page}
            onPage={setPage}
            total={resource.data.meta?.total ?? 0}
          />
        </>
      )}
    </section>
  );
}
