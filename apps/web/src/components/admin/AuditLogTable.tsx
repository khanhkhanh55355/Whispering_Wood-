"use client";
import { useLocale } from "@/features/account/AppProviders";
import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { adminApi } from "@/lib/api/admin.api";
import { useAdminResource } from "@/features/admin/useAdmin";
import { useAuthForm } from "@/features/staff/useErp";
import { csvCell } from "@/features/admin/FinancialJournal";
import { copyToClipboard, emitToast } from "@/lib/toast";
import { Button } from "@/components/ui/Button";
import { DatePickerInput } from "@/components/ui/DatePickerInput";
import { BoneSkeleton } from "@/components/ui/BoneSkeleton";
import { ErpTableFixture } from "@/components/ui/SkeletonFixtures";
import { ErpState, Pager, StatusBadge, saveFile } from "./ErpUi";
import type { JsonValue } from "@/types/catalog.types";

const ENTITY_TYPES = [
  "Order",
  "Product",
  "ProductVariant",
  "User",
  "Voucher",
  "StoreSetting",
  "PolicyPage",
  "ShopPost",
  "Review",
  "Studio",
  "Banner",
  "StudioCertificate",
] as const;

function shortId(value?: string | null): string {
  if (!value) return "—";
  return value.length > 12 ? `${value.slice(0, 8)}…` : value;
}

function diffEntries(before: JsonValue | null, after: JsonValue | null) {
  const b = before && typeof before === "object" && !Array.isArray(before) ? before : null;
  const a = after && typeof after === "object" && !Array.isArray(after) ? after : null;
  if (!b && !a) return [];
  const keys = new Set([...Object.keys(b ?? {}), ...Object.keys(a ?? {})]);
  const changed: { field: string; before: JsonValue | undefined; after: JsonValue | undefined }[] = [];
  for (const field of keys) {
    const bv = b?.[field];
    const av = a?.[field];
    if (JSON.stringify(bv) !== JSON.stringify(av)) {
      changed.push({ field, before: bv, after: av });
    }
  }
  return changed;
}

export function AuditLogTable() {
  const { t: copy, label, locale } = useLocale();
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [actorRole, setActorRole] = useState<"" | "ADMIN" | "STAFF" | "MEMBER">("");
  const [entityType, setEntityType] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const exportForm = useAuthForm();

  const resource = useAdminResource(
    () =>
      adminApi.auditLogs({
        page,
        q: q.trim() || undefined,
        actorRole: actorRole || undefined,
        entityType: entityType || undefined,
        from: from || undefined,
        to: to || undefined,
      }),
    `audit:${page}:${q.trim()}:${actorRole}:${entityType}:${from}:${to}`,
    true,
    { keepPreviousData: true },
  );

  const hasFilters = Boolean(q.trim() || actorRole || entityType || from || to);

  const handleCopy = (key: string, val: string) => {
    void copyToClipboard(val).then(() => {
      setCopiedId(key);
      emitToast({ message: `${copy("erpCopied")}: ${val}`, tone: "celestial", durationMs: 1800 });
      window.setTimeout(() => setCopiedId((prev) => (prev === key ? null : prev)), 1500);
    });
  };

  const handleExportCsv = () => {
    void exportForm.run(async () => {
      const rows: unknown[][] = [
        [copy("erp1"), copy("erp2"), copy("erpAuditIpCol"), copy("erp3"), copy("erp4"), "Entity ID", copy("erp5")],
      ];
      for (let p = 1; p <= 20; p++) {
        const res = await adminApi.auditLogs({
          page: p,
          limit: 100,
          q: q.trim() || undefined,
          actorRole: actorRole || undefined,
          entityType: entityType || undefined,
          from: from || undefined,
          to: to || undefined,
        });
        rows.push(
          ...res.data.map((log) => [
            log.createdAt,
            `${log.actorRole ?? ""} ${log.actorId ?? ""}`.trim(),
            log.ipAddress ?? "",
            log.action,
            log.entityType,
            log.entityId,
            log.reason ?? "",
          ]),
        );
        if (p * 100 >= (res.meta?.total ?? 0)) break;
      }
      saveFile(
        new Blob(["\uFEFF" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n")], {
          type: "text/csv;charset=utf-8",
        }),
        "audit-logs.csv",
      );
      emitToast({ message: copy("erpToastExported"), tone: "celestial" });
    });
  };

  return (
    <section className="erp-form">
      <div className="erp-heading">
        <h2 className="text-2xl">{copy("erp0")}</h2>
        <Button
          variant="secondary"
          state={exportForm.busy ? "loading" : "default"}
          onClick={handleExportCsv}
        >
          {copy("erpAuditExportCsv")}
        </Button>
      </div>

      <div className="erp-actions erp-filter-bar">
        <label className="erp-filter-search">
          {copy("erp29")}
          <input
            type="search"
            className="ww-input"
            placeholder={copy("erpAuditSearchPlaceholder")}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
          />
        </label>
        <label>
          {copy("erp101")}
          <select
            className="ww-input"
            value={actorRole}
            onChange={(e) => {
              setActorRole(e.target.value as "" | "ADMIN" | "STAFF" | "MEMBER");
              setPage(1);
            }}
          >
            <option value="">{copy("erpAuditAllRoles")}</option>
            <option value="ADMIN">{label("ADMIN")}</option>
            <option value="STAFF">{label("STAFF")}</option>
            <option value="MEMBER">{label("MEMBER")}</option>
          </select>
        </label>
        <label>
          {copy("erp4")}
          <select
            className="ww-input"
            value={entityType}
            onChange={(e) => {
              setEntityType(e.target.value);
              setPage(1);
            }}
          >
            <option value="">{copy("erpAuditAllEntities")}</option>
            {ENTITY_TYPES.map((type) => (
              <option key={type} value={type}>
                {type}
              </option>
            ))}
          </select>
        </label>
        <div className="ww-field">
          <label>{copy("erpDateFrom")}</label>
          <DatePickerInput
            mode="date"
            value={from}
            max={to || undefined}
            onValueChange={(next) => {
              setFrom(next);
              setPage(1);
            }}
          />
        </div>
        <div className="ww-field">
          <label>{copy("erpDateTo")}</label>
          <DatePickerInput
            mode="date"
            value={to}
            min={from || undefined}
            onValueChange={(next) => {
              setTo(next);
              setPage(1);
            }}
          />
        </div>
        {hasFilters && (
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              setQ("");
              setActorRole("");
              setEntityType("");
              setFrom("");
              setTo("");
              setPage(1);
            }}
          >
            {copy("erpInvClearFilters")}
          </Button>
        )}
      </div>

      <ErpState error={exportForm.error || resource.error} retry={resource.retry} />
      <BoneSkeleton
        name="erp-audit-table"
        surface="erp"
        loading={resource.loading}
        fixture={<ErpTableFixture cols={6} rows={6} />}
      >
        {resource.data && (
          <>
            <div className="erp-table-wrap">
              <table className="erp-table">
                <thead>
                  <tr>
                    {[
                      copy("erp1"),
                      copy("erp2"),
                      copy("erpAuditIpCol"),
                      copy("erp3"),
                      copy("erp4"),
                      copy("erp5"),
                    ].map((s) => (
                      <th key={s}>{s}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {resource.data.data.map((log) => {
                    const diffs = diffEntries(log.beforeJson, log.afterJson);
                    return (
                      <tr key={log.id}>
                        <td className="tabular-nums">
                          {new Date(log.createdAt).toLocaleString(locale, {
                            timeZone: "Asia/Ho_Chi_Minh",
                          })}
                        </td>
                        <td>
                          <div className="erp-status-stack">
                            <span>{log.actorRole ? label(log.actorRole) : "—"}</span>
                            {log.actorId && (
                              <button
                                type="button"
                                className="erp-inline-link tabular-nums"
                                title={log.actorId}
                                onClick={() => handleCopy(`actor:${log.id}`, log.actorId!)}
                              >
                                {copiedId === `actor:${log.id}` ? <Check size={11} aria-hidden="true" /> : <Copy size={11} aria-hidden="true" />}{" "}
                                {shortId(log.actorId)}
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="tabular-nums ww-muted">{log.ipAddress ?? "—"}</td>
                        <td>
                          <StatusBadge tone="neutral">{label(log.action, "erp3")}</StatusBadge>
                        </td>
                        <td>
                          <div className="erp-status-stack">
                            <span>{label(log.entityType, "erp4")}</span>
                            <button
                              type="button"
                              className="erp-inline-link tabular-nums"
                              title={log.entityId}
                              onClick={() => handleCopy(`ent:${log.id}`, log.entityId)}
                            >
                              {copiedId === `ent:${log.id}` ? <Check size={11} aria-hidden="true" /> : <Copy size={11} aria-hidden="true" />}{" "}
                              {shortId(log.entityId)}
                            </button>
                          </div>
                        </td>
                        <td>
                          {log.reason === "EXCEL_SYNC" ? label(log.reason) : log.reason}
                          <details>
                            <summary>
                              {copy("erp6")}
                              {diffs.length > 0 ? ` (${diffs.length})` : ""}
                            </summary>
                            {diffs.length > 0 ? (
                              <dl className="erp-audit-diff">
                                {diffs.map((item) => (
                                  <div key={item.field} className="erp-audit-diff-row">
                                    <dt>{label(item.field, "erp138")}</dt>
                                    <dd>
                                      <span className="erp-diff-before">
                                        <ChangeDetails value={item.before} />
                                      </span>
                                      <span aria-hidden="true"> → </span>
                                      <span className="erp-diff-after">
                                        <ChangeDetails value={item.after} />
                                      </span>
                                    </dd>
                                  </div>
                                ))}
                              </dl>
                            ) : (
                              <p className="ww-muted">{copy("erpAuditNoDiff")}</p>
                            )}
                          </details>
                        </td>
                      </tr>
                    );
                  })}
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
      </BoneSkeleton>
    </section>
  );
}

function ChangeDetails({ value }: { value: unknown }) {
  const { t, label } = useLocale();
  if (value === null || value === undefined) return <span>—</span>;
  if (Array.isArray(value)) return <ol>{value.map((item, index) => <li key={index}><ChangeDetails value={item} /></li>)}</ol>;
  if (typeof value === "object") return <dl>{Object.entries(value).map(([field, item]) => <div key={field}><dt>{label(field, "erp138")}</dt><dd><ChangeDetails value={item} /></dd></div>)}</dl>;
  if (typeof value === "boolean") return <span>{t(value ? "yes" : "no")}</span>;
  return <span>{typeof value === "string" && /^[A-Z][A-Z_]+$/.test(value) ? label(value, "erp138") : String(value)}</span>;
}
