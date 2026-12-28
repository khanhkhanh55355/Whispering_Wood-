"use client";
import { useLocale } from "@/features/account/AppProviders";
import { useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { adminApi } from "@/lib/api/admin.api";
import { useAdminResource } from "./useAdmin";
import { ErpHeading, ErpState, ErpTabs, Pager, StatusBadge } from "@/components/admin/ErpUi";
import { Button } from "@/components/ui/Button";
import type { Voucher } from "@/types/catalog.types";
import { VoucherForm } from "./promotions/VoucherForm";
import { OfferSettings } from "./promotions/OfferSettingsPanel";

export type PromotionsTab = "vouchers" | "offers";

export const PROMO_TABS: PromotionsTab[] = ["vouchers", "offers"];

export function PromotionsPage() {
  const { t: copy, locale } = useLocale();
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const tabParam = params.get("tab");
  const activeTab: PromotionsTab =
    tabParam && PROMO_TABS.includes(tabParam as PromotionsTab)
      ? (tabParam as PromotionsTab)
      : "vouchers";
  const selectTab = (nextTab: PromotionsTab) => {
    const next = new URLSearchParams(params.toString());
    if (nextTab === "vouchers") next.delete("tab");
    else next.set("tab", nextTab);
    const qs = next.toString();
    router.replace(qs ? `${path}?${qs}` : path, { scroll: false });
  };
  const [page, setPage] = useState(1);
  const list = useAdminResource(
    () => adminApi.list("vouchers", { page }),
    `vouchers:${page}`,
    activeTab === "vouchers",
  );
  const settings = useAdminResource(adminApi.settings, "offers", activeTab === "offers");
  const [selected, setSelected] = useState<Voucher | "new" | null>(null);
  return (
    <>
      <ErpHeading title={copy("erp231")}>
        {activeTab === "vouchers" && (
          <Button onClick={() => setSelected("new")}>{copy("erp232")}</Button>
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
          <ErpState {...list} />
          {list.data && (
            <>
              <div className="erp-table-wrap">
                <table className="erp-table">
                  <thead>
                    <tr>
                      <th>{copy("erp234")}</th>
                      <th>{copy("erp235")}</th>
                      <th>{copy("erp236")}</th>
                      <th>{copy("erp237")}</th>
                      <th>{copy("erp1")}</th>
                      <th>{copy("erp75")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {list.data.data.map((v) => (
                      <tr key={v.id}>
                        <td>
                          <div className="erp-status-stack">
                            <strong className="whitespace-nowrap">{v.code}</strong>
                            <StatusBadge tone={v.isActive ? "celestial" : "rose"}>
                              {v.isActive ? copy("erp238") : copy("erp239")}
                            </StatusBadge>
                          </div>
                        </td>
                        <td className="tabular-nums">
                          {v.discountType === "PERCENT"
                            ? `${v.discountValue}%`
                            : `${v.discountValue.toLocaleString(locale)}đ`}
                          <br />
                          {copy("erp240")}{" "}
                          {v.maxDiscount != null ? `${v.maxDiscount.toLocaleString(locale)}đ` : "—"}
                        </td>
                        <td>{v.minOrderValue.toLocaleString(locale)}đ</td>
                        <td>
                          {v.usedCount}/{v.usageLimit ?? copy("erp241")}
                        </td>
                        <td>
                          {new Date(v.startAt).toLocaleString(locale)} →{" "}
                          {new Date(v.endAt).toLocaleString(locale)}
                        </td>
                        <td>
                          <Button variant="secondary" onClick={() => setSelected(v)}>
                            {copy("erp242")}
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!list.data.data.length && <p className="erp-panel">{copy("erp243")}</p>}
              </div>
              <Pager page={page} onPage={setPage} total={list.data.meta?.total ?? 0} />
            </>
          )}
        </>
      )}
      {activeTab === "offers" && (
        <>
          <ErpState {...settings} />
          {settings.data && (
            <OfferSettings
              key={settings.data.data.updatedAt}
              settings={settings.data.data}
              saved={settings.retry}
            />
          )}
        </>
      )}
      {selected && (
        <VoucherForm
          voucher={selected}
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
