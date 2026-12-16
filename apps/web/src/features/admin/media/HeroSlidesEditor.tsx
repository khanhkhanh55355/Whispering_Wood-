"use client";
import { useState } from "react";
import { useLocale } from "@/features/account/AppProviders";
import { adminApi } from "@/lib/api/admin.api";
import { useAdminResource } from "../useAdmin";
import { useAuthForm } from "@/features/staff/useErp";
import { ErpState, StatusBadge } from "@/components/admin/ErpUi";
import { Button } from "@/components/ui/Button";
import { emitToast } from "@/lib/toast";
import type { Banner } from "@/types/catalog.types";
import { HeroSlideForm } from "./HeroSlideForm";

export function HeroSlidesEditor() {
  const { t: copy } = useLocale();
  const banners = useAdminResource(() => adminApi.list("banners", { limit: 100 }), "banners");
  const [selected, setSelected] = useState<Banner | "new" | null>(null);
  const quickForm = useAuthForm();

  const list = banners.data?.data ?? [];

  return (
    <div className="erp-panel erp-form">
      <div className="erp-heading">
        <div>
          <h3>{copy("heroSlidesTitle")}</h3>
          <p className="ww-muted">{copy("heroSlidesHint")}</p>
        </div>
        <Button onClick={() => setSelected("new")}>{copy("addHeroSlide")}</Button>
      </div>
      <ErpState {...banners} />
      <ErpState error={quickForm.error} />
      {quickForm.success && <p role="status">{quickForm.success}</p>}
      {banners.data && (
        <div className="erp-table-wrap">
          <table className="erp-table">
            <thead>
              <tr>
                <th>{copy("heroSortOrder")}</th>
                <th>{copy("heroSlideTitle")}</th>
                <th>{copy("erp74")}</th>
                <th>{copy("erp75")}</th>
              </tr>
            </thead>
            <tbody>
              {list.map((banner) => (
                <tr key={banner.id}>
                  <td>{banner.sortOrder}</td>
                  <td>
                    <div className="erp-banner-cell">
                      <div data-theme="dark" className="ww-media-frame erp-banner-thumb">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={banner.imageUrl} alt={banner.title} />
                      </div>
                      <div>
                        <strong>{banner.title}</strong>
                        {banner.description && <p className="ww-muted">{banner.description}</p>}
                      </div>
                    </div>
                  </td>
                  <td>
                    <StatusBadge tone={banner.isActive ? "celestial" : "rose"}>
                      {banner.isActive ? copy("erp238") : copy("erp239")}
                    </StatusBadge>
                  </td>
                  <td>
                    <div className="erp-actions">
                      <Button variant="secondary" onClick={() => setSelected(banner)}>
                        {copy("erp187")}
                      </Button>
                      <Button
                        variant="secondary"
                        disabled={quickForm.busy}
                        onClick={() => {
                          void quickForm.run(async () => {
                            await adminApi.updateBanner(banner.id, {
                              isActive: !banner.isActive,
                            });
                            banners.retry();
                            quickForm.setSuccess(copy("heroSlideSaved"));
                            emitToast({ message: copy("heroSlideSaved"), tone: "celestial" });
                          });
                        }}
                      >
                        {banner.isActive ? copy("erp239") : copy("erp238")}
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!list.length && <p className="erp-panel">{copy("noHeroSlides")}</p>}
        </div>
      )}
      {selected && (
        <HeroSlideForm
          key={selected === "new" ? "new" : selected.id}
          banner={selected}
          defaultSortOrder={
            selected === "new"
              ? list.length
                ? Math.max(...list.map((b) => b.sortOrder)) + 1
                : 0
              : selected.sortOrder
          }
          close={() => setSelected(null)}
          saved={(message) => {
            setSelected(null);
            banners.retry();
            quickForm.setSuccess(message);
            emitToast({ message, tone: "celestial" });
          }}
        />
      )}
    </div>
  );
}
