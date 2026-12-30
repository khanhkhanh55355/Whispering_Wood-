"use client";
import { useEffect, useState } from "react";
import { useLocale } from "@/features/account/AppProviders";
import { adminApi } from "@/lib/api/admin.api";
import { invalidateStoreConfig } from "@/features/catalog/useStoreConfig";
import { useAdminResource } from "../useAdmin";
import { useAuthForm } from "@/features/staff/useErp";
import { ErpState, StatusBadge, type StatusTone } from "@/components/admin/ErpUi";
import { Button } from "@/components/ui/Button";
import { emitToast } from "@/lib/toast";
import { bannerScheduleState } from "@/features/catalog/heroBanner";
import { formatNewsDateTime } from "@/features/news/newsHelpers";
import type { Banner } from "@/types/catalog.types";
import { HeroSlideForm } from "./HeroSlideForm";

export function HeroSlidesEditor({
  initialPostId,
  onClearInitialPost,
}: {
  initialPostId?: string | null;
  onClearInitialPost?: () => void;
} = {}) {
  const { t: copy, locale } = useLocale();
  const banners = useAdminResource(() => adminApi.list("banners", { limit: 100 }), "banners");
  const [selected, setSelected] = useState<Banner | "new" | null>(() =>
    initialPostId ? "new" : null,
  );
  const quickForm = useAuthForm();

  useEffect(() => {
    if (initialPostId) setSelected("new");
  }, [initialPostId]);

  const list = banners.data?.data ?? [];

  const renderScheduleBadge = (banner: Banner) => {
    const state = bannerScheduleState(banner);
    const map: Record<typeof state, { label: string; tone: StatusTone }> = {
      ACTIVE: { label: copy("erpHeroScheduleActive"), tone: "celestial" },
      SCHEDULED: { label: copy("erpHeroScheduleScheduled"), tone: "gold" },
      EXPIRED: { label: copy("erpHeroScheduleExpired"), tone: "rose" },
      INACTIVE: { label: copy("erp239"), tone: "rose" },
    };
    return <StatusBadge tone={map[state].tone}>{map[state].label}</StatusBadge>;
  };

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
                        {banner.postSlug && (
                          <small className="ww-muted">
                            {copy("erpHeroLinkedPostBadge")}: {banner.postTitle || `/tin-tuc/${banner.postSlug}`}
                          </small>
                        )}
                      </div>
                    </div>
                  </td>
                  <td>
                    <div className="erp-status-stack">
                      {renderScheduleBadge(banner)}
                      {banner.endsAt && (
                        <small className="ww-muted tabular-nums">
                          → {formatNewsDateTime(banner.endsAt, locale)}
                        </small>
                      )}
                    </div>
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
                            invalidateStoreConfig();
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
          key={selected === "new" ? `new:${initialPostId ?? ""}` : selected.id}
          banner={selected}
          initialPostId={selected === "new" ? initialPostId : null}
          defaultSortOrder={
            selected === "new"
              ? list.length
                ? Math.max(...list.map((b) => b.sortOrder)) + 1
                : 0
              : selected.sortOrder
          }
          close={() => {
            setSelected(null);
            onClearInitialPost?.();
          }}
          saved={(message) => {
            setSelected(null);
            onClearInitialPost?.();
            banners.retry();
            quickForm.setSuccess(message);
            emitToast({ message, tone: "celestial" });
          }}
        />
      )}
    </div>
  );
}
