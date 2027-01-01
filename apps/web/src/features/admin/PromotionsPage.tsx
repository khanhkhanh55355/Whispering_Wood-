"use client";
import { useLocale } from "@/features/account/AppProviders";
import { useEffect, useState } from "react";
import { Check, Copy, Files } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { adminApi } from "@/lib/api/admin.api";
import { useAdminResource } from "./useAdmin";
import { useAuthForm } from "@/features/staff/useErp";
import { ErpHeading, ErpState, ErpTabs, Pager, StatusBadge, type StatusTone } from "@/components/admin/ErpUi";
import { Button } from "@/components/ui/Button";
import { BoneSkeleton } from "@/components/ui/BoneSkeleton";
import { ErpTableFixture } from "@/components/ui/SkeletonFixtures";
import { copyToClipboard, emitToast } from "@/lib/toast";
import type { Voucher } from "@/types/catalog.types";
import { VoucherForm } from "./promotions/VoucherForm";
import { OfferSettings } from "./promotions/OfferSettingsPanel";

export type PromotionsTab = "vouchers" | "offers";

export const PROMO_TABS: PromotionsTab[] = ["vouchers", "offers"];

type VoucherStateKind = "ACTIVE" | "UPCOMING" | "EXPIRED" | "EXHAUSTED" | "OFF";

function resolveVoucherState(v: Voucher, nowMs = Date.now()): {
  kind: VoucherStateKind;
  tone: StatusTone;
  labelKey:
    | "erpVoucherStateActive"
    | "erpVoucherStateUpcoming"
    | "erpVoucherStateExpired"
    | "erpVoucherStateExhausted"
    | "erpVoucherStateOff";
} {
  if (!v.isActive) return { kind: "OFF", tone: "rose", labelKey: "erpVoucherStateOff" };
  if (v.usageLimit !== null && v.usedCount >= v.usageLimit) {
    return { kind: "EXHAUSTED", tone: "rose", labelKey: "erpVoucherStateExhausted" };
  }
  const startMs = Date.parse(v.startAt);
  const endMs = Date.parse(v.endAt);
  if (!Number.isNaN(startMs) && startMs > nowMs) {
    return { kind: "UPCOMING", tone: "gold", labelKey: "erpVoucherStateUpcoming" };
  }
  if (!Number.isNaN(endMs) && endMs <= nowMs) {
    return { kind: "EXPIRED", tone: "error", labelKey: "erpVoucherStateExpired" };
  }
  return { kind: "ACTIVE", tone: "celestial", labelKey: "erpVoucherStateActive" };
}

export function PromotionsPage() {
  const { t: copy, locale, label } = useLocale();
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const tabParam = params.get("tab");
  const newParam = params.get("new");
  const activeTab: PromotionsTab =
    tabParam && PROMO_TABS.includes(tabParam as PromotionsTab)
      ? (tabParam as PromotionsTab)
      : "vouchers";
  const selectTab = (nextTab: PromotionsTab) => {
    const next = new URLSearchParams(params.toString());
    if (nextTab === "vouchers") next.delete("tab");
    else next.set("tab", nextTab);
    next.delete("new");
    const qs = next.toString();
    router.replace(qs ? `${path}?${qs}` : path, { scroll: false });
  };
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [stateFilter, setStateFilter] = useState<VoucherStateKind | "ALL">("ALL");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const quickForm = useAuthForm();

  const list = useAdminResource(
    () => adminApi.list("vouchers", { page }),
    `vouchers:${page}`,
    activeTab === "vouchers",
  );
  const settings = useAdminResource(adminApi.settings, "offers", activeTab === "offers");
  const [selected, setSelected] = useState<{ mode: "edit" | "new" | "duplicate"; voucher?: Voucher } | null>(null);

  useEffect(() => {
    if (newParam === "1") {
      setSelected({ mode: "new" });
      const next = new URLSearchParams(params.toString());
      next.delete("new");
      const qs = next.toString();
      router.replace(qs ? `${path}?${qs}` : path, { scroll: false });
    }
  }, [newParam, params, path, router]);

  const rows = (list.data?.data ?? []).filter((v) => {
    const term = q.trim().toLowerCase();
    if (term && !v.code.toLowerCase().includes(term)) return false;
    if (stateFilter !== "ALL" && resolveVoucherState(v).kind !== stateFilter) return false;
    return true;
  });

  const handleCopyCode = (v: Voucher) => {
    void copyToClipboard(v.code).then(() => {
      setCopiedId(v.id);
      emitToast({ message: `${copy("erpCopied")}: ${v.code}`, tone: "celestial", durationMs: 2000 });
      window.setTimeout(() => setCopiedId((prev) => (prev === v.id ? null : prev)), 1600);
    });
  };

  const handleToggleActive = (v: Voucher) => {
    setTogglingId(v.id);
    void quickForm
      .run(async () => {
        await adminApi.updateVoucher(v.id, { isActive: !v.isActive });
        emitToast({ message: copy("erpToastSaved"), tone: "celestial" });
        list.retry();
      })
      .finally(() => setTogglingId(null));
  };

  return (
    <>
      <ErpHeading title={copy("erp231")}>
        {activeTab === "vouchers" && (
          <Button onClick={() => setSelected({ mode: "new" })}>{copy("erp232")}</Button>
        )}
      </ErpHeading>
      <ErpTabs
        label={copy("erpTabAria")}
        active={activeTab}
        onSelect={selectTab}
        tabs={[
          { key: "vouchers", label: copy("erpPromoTabVouchers") },
          { key: "offers", label: copy("erpPromoTabOffers") },
        ]}
      />
      {activeTab === "vouchers" && (
        <>
          <p className="erp-panel">{copy("erp233")}</p>
          <div className="erp-saved-views" role="group" aria-label={copy("erp74")}>
            {(
              [
                ["ALL", copy("erpInvFilterAll")],
                ["ACTIVE", copy("erpVoucherStateActive")],
                ["UPCOMING", copy("erpVoucherStateUpcoming")],
                ["EXPIRED", copy("erpVoucherStateExpired")],
                ["OFF", copy("erpVoucherStateOff")],
              ] as const
            ).map(([key, text]) => (
              <button
                key={key}
                type="button"
                className="erp-tab"
                aria-pressed={stateFilter === key}
                onClick={() => setStateFilter(key)}
              >
                {text}
              </button>
            ))}
          </div>
          <div className="erp-actions erp-filter-bar">
            <label className="erp-filter-search">
              {copy("erp29")}
              <input
                type="search"
                className="ww-input"
                placeholder={copy("erpVoucherSearchPlaceholder")}
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            </label>
          </div>
          <ErpState error={quickForm.error || list.error} retry={list.retry} />
          <BoneSkeleton
            name="erp-vouchers-table"
            surface="erp"
            loading={list.loading}
            fixture={<ErpTableFixture cols={6} rows={5} />}
          >
            {list.data && (
              <>
                <div className="erp-table-wrap">
                  <table className="erp-table">
                    <thead>
                      <tr>
                        <th>{copy("erp234")}</th>
                        <th>{copy("erp235")}</th>
                        <th>{copy("erpVoucherScopeCol")}</th>
                        <th>{copy("erp236")}</th>
                        <th>{copy("erp237")}</th>
                        <th>{copy("erp1")}</th>
                        <th>{copy("erp75")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((v) => {
                        const state = resolveVoucherState(v);
                        const ratio =
                          v.usageLimit && v.usageLimit > 0
                            ? Math.min(100, Math.round((v.usedCount / v.usageLimit) * 100))
                            : null;
                        return (
                          <tr key={v.id}>
                            <td>
                              <div className="erp-status-stack">
                                <strong className="whitespace-nowrap tabular-nums">{v.code}</strong>
                                <StatusBadge tone={state.tone}>
                                  {copy(state.labelKey)}
                                </StatusBadge>
                              </div>
                            </td>
                            <td className="tabular-nums">
                              {v.discountType === "PERCENT"
                                ? `${v.discountValue}%`
                                : `${v.discountValue.toLocaleString(locale)}đ`}
                              <br />
                              <small className="ww-muted">
                                {copy("erp240")}{" "}
                                {v.maxDiscount != null ? `${v.maxDiscount.toLocaleString(locale)}đ` : "—"}
                              </small>
                            </td>
                            <td>
                              <span className="erp-meta-pill">
                                {label(v.scope)}
                                {v.scope !== "ALL" && v.scopeTargetIds?.length
                                  ? ` (${v.scopeTargetIds.length})`
                                  : ""}
                              </span>
                            </td>
                            <td className="tabular-nums">{v.minOrderValue.toLocaleString(locale)}đ</td>
                            <td className="tabular-nums">
                              <span>
                                {v.usedCount}/{v.usageLimit ?? copy("erp241")}
                              </span>
                              {ratio !== null && (
                                <div className="erp-usage-bar" aria-hidden="true">
                                  <span style={{ width: `${ratio}%` }} />
                                </div>
                              )}
                            </td>
                            <td className="tabular-nums">
                              {new Date(v.startAt).toLocaleString(locale)} →{" "}
                              {new Date(v.endAt).toLocaleString(locale)}
                            </td>
                            <td>
                              <div className="erp-actions">
                                <Button
                                  variant="secondary"
                                  onClick={() => setSelected({ mode: "edit", voucher: v })}
                                >
                                  {copy("erp242")}
                                </Button>
                                <Button
                                  type="button"
                                  variant="secondary"
                                  state={togglingId === v.id ? "loading" : "default"}
                                  disabled={togglingId !== null}
                                  onClick={() => handleToggleActive(v)}
                                >
                                  {v.isActive ? copy("erpVoucherToggleOff") : copy("erpVoucherToggleOn")}
                                </Button>
                                <Button
                                  type="button"
                                  variant="secondary"
                                  title={copy("erpVoucherCopyCode")}
                                  aria-label={`${copy("erpVoucherCopyCode")}: ${v.code}`}
                                  data-copied={copiedId === v.id ? "true" : undefined}
                                  onClick={() => handleCopyCode(v)}
                                >
                                  {copiedId === v.id ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
                                </Button>
                                <Button
                                  type="button"
                                  variant="secondary"
                                  title={copy("erpVoucherDuplicate")}
                                  aria-label={`${copy("erpVoucherDuplicate")}: ${v.code}`}
                                  onClick={() => setSelected({ mode: "duplicate", voucher: v })}
                                >
                                  <Files size={13} aria-hidden="true" />
                                </Button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  {!rows.length && <p className="erp-panel">{copy("erp243")}</p>}
                </div>
                <Pager page={page} onPage={setPage} total={list.data.meta?.total ?? 0} />
              </>
            )}
          </BoneSkeleton>
        </>
      )}
      {activeTab === "offers" && (
        <>
          <ErpState {...settings} />
          {settings.data && (
            <OfferSettings
              settings={settings.data.data}
              saved={settings.retry}
            />
          )}
        </>
      )}
      {selected && (
        <VoucherForm
          voucher={selected.mode === "edit" && selected.voucher ? selected.voucher : "new"}
          duplicateFrom={selected.mode === "duplicate" ? selected.voucher : undefined}
          close={() => setSelected(null)}
          saved={() => {
            setSelected(null);
            list.retry();
          }}
        />
      )}
    </>
  );
}
