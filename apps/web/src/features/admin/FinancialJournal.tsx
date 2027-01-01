"use client";
import Link from "next/link";
import { useLocale } from "@/features/account/AppProviders";
import { useState } from "react";
import { adminApi } from "@/lib/api/admin.api";
import { useAdminResource } from "./useAdmin";
import { useAuthForm } from "@/features/staff/useErp";
import { Button } from "@/components/ui/Button";
import { DatePickerInput } from "@/components/ui/DatePickerInput";
import { BoneSkeleton } from "@/components/ui/BoneSkeleton";
import { ErpTableFixture } from "@/components/ui/SkeletonFixtures";
import { ErpState, Pager, saveFile } from "@/components/admin/ErpUi";
export function csvCell(value: unknown) {
  const text = String(value ?? "");
  return (
    '"' +
    (/^(?:\s*[=+\-@]|[\t\r\n])/.test(text) ? "'" : "") +
    text.replaceAll('"', '""') +
    '"'
  );
}
export function FinancialJournal({
  fixedKind,
}: {
  fixedKind?: "payments" | "refunds";
} = {}) {
  const { t: copy, locale } = useLocale();
  const [internalKind, setInternalKind] = useState<"payments" | "refunds">("payments");
  const kind = fixedKind ?? internalKind;
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const query = {
    page,
    q: q.trim() || undefined,
    from: from || undefined,
    to: to || undefined,
  };
  const payments = useAdminResource(
    () => adminApi.paymentJournal(query),
    `payments:${page}:${q.trim()}:${from}:${to}`,
    kind === "payments",
    { keepPreviousData: true },
  );
  const refunds = useAdminResource(
    () => adminApi.refundJournal(query),
    `refunds:${page}:${q.trim()}:${from}:${to}`,
    kind === "refunds",
    { keepPreviousData: true },
  );
  const form = useAuthForm();
  const hasFilters = Boolean(q.trim() || from || to);
  return (
    <section className="erp-form">
      <div className="erp-heading">
        <h2 className="text-2xl">
          {fixedKind === "payments"
            ? copy("erp135")
            : fixedKind === "refunds"
              ? copy("erp136")
              : copy("erp134")}
        </h2>
        <div className="erp-actions">
          {!fixedKind && (
            <>
              <Button
                variant="secondary"
                className={kind === "payments" ? "erp-selected" : undefined}
                aria-pressed={kind === "payments"}
                onClick={() => {
                  setInternalKind("payments");
                  setPage(1);
                }}
              >
                {copy("erp135")}
              </Button>
              <Button
                variant="secondary"
                className={kind === "refunds" ? "erp-selected" : undefined}
                aria-pressed={kind === "refunds"}
                onClick={() => {
                  setInternalKind("refunds");
                  setPage(1);
                }}
              >
                {copy("erp136")}
              </Button>
            </>
          )}
          <Button
            state={form.busy ? "loading" : "default"}
            onClick={() => {
              void form.run(async () => {
                const rows: unknown[][] = [
                  kind === "payments"
                    ? [copy("erp70"), copy("erp147"), copy("erp137"), copy("erp138"), copy("erp1")]
                    : [
                        copy("erp70"),
                        copy("erp139"),
                        copy("erp137"),
                        copy("erp140"),
                        copy("erp141"),
                        copy("erp1"),
                      ],
                ];
                for (let p = 1; ; p++) {
                  if (kind === "payments") {
                    const result = await adminApi.paymentJournal({
                      page: p,
                      limit: 100,
                      q: q.trim() || undefined,
                      from: from || undefined,
                      to: to || undefined,
                    });
                    rows.push(
                      ...result.data.map((r) => [
                        r.order.orderCode,
                        r.sepayTxId,
                        r.amount,
                        r.content,
                        r.paidAt,
                      ]),
                    );
                    if (p * 100 >= (result.meta?.total ?? 0)) break;
                  } else {
                    const result = await adminApi.refundJournal({
                      page: p,
                      limit: 100,
                      q: q.trim() || undefined,
                      from: from || undefined,
                      to: to || undefined,
                    });
                    rows.push(
                      ...result.data.map((r) => [
                        r.order.orderCode,
                        r.refundReferenceId,
                        r.amount,
                        r.reason,
                        r.pointsRevoked,
                        r.createdAt,
                      ]),
                    );
                    if (p * 100 >= (result.meta?.total ?? 0)) break;
                  }
                }
                saveFile(
                  new Blob(
                    [
                      "\uFEFF" +
                        rows.map((r) => r.map(csvCell).join(",")).join("\r\n"),
                    ],
                    { type: "text/csv;charset=utf-8" },
                  ),
                  `${kind}-toan-ky.csv`,
                );
              });
            }}
          >
            {copy("erp143")}{" "}{kind === "payments" ? copy("erp144") : copy("erp145")} CSV
          </Button>
        </div>
      </div>
      <div className="erp-actions erp-filter-bar">
        <label className="erp-filter-search">
          {copy("erp29")}
          <input
            type="search"
            className="ww-input"
            placeholder={copy("erpJournalSearchPlaceholder")}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
          />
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
              setFrom("");
              setTo("");
              setPage(1);
            }}
          >
            {copy("erpInvClearFilters")}
          </Button>
        )}
      </div>
      <ErpState error={form.error} />
      {kind === "payments" ? (
        <>
          <ErpState error={payments.error} retry={payments.retry} />
          <BoneSkeleton
            name="erp-payments-journal"
            surface="erp"
            loading={payments.loading}
            fixture={<ErpTableFixture cols={5} rows={5} />}
          >
            {payments.data && (
              <>
                <div className="erp-table-wrap">
                  <table className="erp-table">
                    <thead>
                      <tr>
                        <th>{copy("erp70")}</th>
                        <th>{copy("erp147")}</th>
                        <th>{copy("erp137")}</th>
                        <th>{copy("erp1")}</th>
                        <th>{copy("erp148")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {payments.data.data.map((p) => (
                        <tr key={p.id}>
                          <td>
                            <Link
                              className="ww-text-link tabular-nums"
                              href={`/admin/don-hang?q=${encodeURIComponent(p.order.orderCode)}`}
                            >
                              {p.order.orderCode}
                            </Link>
                          </td>
                          <td className="tabular-nums">{p.sepayTxId}</td>
                          <td className="erp-money tabular-nums">
                            {p.amount.toLocaleString(locale)}đ
                          </td>
                          <td className="tabular-nums">
                            {new Date(p.paidAt).toLocaleString(locale, {
                              timeZone: "Asia/Ho_Chi_Minh",
                            })}
                          </td>
                          <td>{p.content}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {!payments.data.data.length && (
                    <p className="erp-panel">{copy("erp150")}</p>
                  )}
                </div>
                <Pager
                  page={page}
                  onPage={setPage}
                  total={payments.data.meta?.total ?? 0}
                />
              </>
            )}
          </BoneSkeleton>
        </>
      ) : (
        <>
          <ErpState error={refunds.error} retry={refunds.retry} />
          <BoneSkeleton
            name="erp-refunds-journal"
            surface="erp"
            loading={refunds.loading}
            fixture={<ErpTableFixture cols={6} rows={5} />}
          >
            {refunds.data && (
              <>
                <div className="erp-table-wrap">
                  <table className="erp-table">
                    <thead>
                      <tr>
                        <th>{copy("erp70")}</th>
                        <th>{copy("erp151")}</th>
                        <th>{copy("erp152")}</th>
                        <th>{copy("erp141")}</th>
                        <th>{copy("erp140")}</th>
                        <th>{copy("erp1")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {refunds.data.data.map((r) => (
                        <tr key={r.id}>
                          <td>
                            <Link
                              className="ww-text-link tabular-nums"
                              href={`/admin/don-hang?q=${encodeURIComponent(r.order.orderCode)}`}
                            >
                              {r.order.orderCode}
                            </Link>
                          </td>
                          <td className="tabular-nums">{r.refundReferenceId}</td>
                          <td className="erp-money tabular-nums">
                            {r.amount.toLocaleString(locale)}đ
                          </td>
                          <td className="tabular-nums">{r.pointsRevoked}</td>
                          <td>{r.reason}</td>
                          <td className="tabular-nums">
                            {new Date(r.createdAt).toLocaleString(locale, {
                              timeZone: "Asia/Ho_Chi_Minh",
                            })}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {!refunds.data.data.length && (
                    <p className="erp-panel">{copy("erp153")}</p>
                  )}
                </div>
                <Pager
                  page={page}
                  onPage={setPage}
                  total={refunds.data.meta?.total ?? 0}
                />
              </>
            )}
          </BoneSkeleton>
        </>
      )}
    </section>
  );
}
