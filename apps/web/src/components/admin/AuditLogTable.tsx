"use client";
import { useLocale } from "@/features/account/AppProviders";
import { useState } from "react";
import { adminApi } from "@/lib/api/admin.api";
import { useAdminResource } from "@/features/admin/useAdmin";
import { ErpState, Pager } from "./ErpUi";
export function AuditLogTable() {
  const { t: copy, label, locale } = useLocale();
  const [page, setPage] = useState(1);
  const resource = useAdminResource(
    () => adminApi.auditLogs({ page }),
    `audit:${page}`,
  );
  return (
    <section className="erp-form">
      <h2 className="text-2xl">{copy("erp0")}</h2>
      <ErpState {...resource} />
      {resource.data && (
        <>
          <div className="erp-table-wrap">
            <table className="erp-table">
              <thead>
                <tr>
                  {[
                    copy("erp1"),
                    copy("erp2"),
                    copy("erp3"),
                    copy("erp4"),
                    copy("erp5"),
                  ].map((s) => (
                    <th key={s}>{s}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {resource.data.data.map((log) => (
                  <tr key={log.id}>
                    <td>
                      {new Date(log.createdAt).toLocaleString(locale, {
                        timeZone: "Asia/Ho_Chi_Minh",
                      })}
                    </td>
                    <td>
                      {log.actorRole ? label(log.actorRole) : '—'}
                      <br />
                      {log.actorId}
                    </td>
                    <td>{label(log.action, 'erp3')}</td>
                    <td>
                      {label(log.entityType, 'erp4')}
                      <br />
                      {log.entityId}
                    </td>
                    <td>
                      {log.reason === 'EXCEL_SYNC' ? label(log.reason) : log.reason}
                      <details>
                        <summary>{copy("erp6")}</summary>
                        <div className="erp-details"><ChangeDetails value={log.beforeJson} /><span>→</span><ChangeDetails value={log.afterJson} /></div>
                      </details>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!resource.data.data.length && (
              <p className="erp-panel">{copy("erp7")}</p>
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

function ChangeDetails({ value }: { value: unknown }) {
  const { t, label } = useLocale();
  if (value === null || value === undefined) return <span>—</span>;
  if (Array.isArray(value)) return <ol>{value.map((item, index) => <li key={index}><ChangeDetails value={item} /></li>)}</ol>;
  if (typeof value === 'object') return <dl>{Object.entries(value).map(([field, item]) => <div key={field}><dt>{label(field, 'erp138')}</dt><dd><ChangeDetails value={item} /></dd></div>)}</dl>;
  if (typeof value === 'boolean') return <span>{t(value ? 'yes' : 'no')}</span>;
  return <span>{typeof value === 'string' && /^[A-Z][A-Z_]+$/.test(value) ? label(value, 'erp138') : String(value)}</span>;
}
