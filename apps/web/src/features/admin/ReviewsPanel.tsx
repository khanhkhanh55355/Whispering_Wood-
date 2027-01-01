"use client";
import { useState } from "react";
import { ExternalLink, Eye, EyeOff, Star, Trash2 } from "lucide-react";
import { useLocale } from "@/features/account/AppProviders";
import { adminApi } from "@/lib/api/admin.api";
import { useAdminResource } from "./useAdmin";
import { useAuthForm } from "@/features/staff/useErp";
import { ErpState, Pager, StatusBadge } from "@/components/admin/ErpUi";
import { Button } from "@/components/ui/Button";
import { BoneSkeleton } from "@/components/ui/BoneSkeleton";
import { ErpTableFixture } from "@/components/ui/SkeletonFixtures";
import { emitToast } from "@/lib/toast";
import { formatDate } from "@/lib/format";
import type { AdminReview } from "@/types/catalog.types";

export function ReviewsPanel() {
  const { t: copy, locale } = useLocale();
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [ratingFilter, setRatingFilter] = useState<string>("");
  const [visibilityFilter, setVisibilityFilter] = useState<string>("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const form = useAuthForm();

  const list = useAdminResource(
    () =>
      adminApi.reviews({
        page,
        limit: 20,
        q: q.trim() || undefined,
        rating: ratingFilter ? Number(ratingFilter) : undefined,
        isVisible:
          visibilityFilter === "visible"
            ? true
            : visibilityFilter === "hidden"
              ? false
              : undefined,
      }),
    `admin-reviews:${page}:${q.trim()}:${ratingFilter}:${visibilityFilter}`,
    true,
    { keepPreviousData: true },
  );

  const toggleVisibility = (review: AdminReview) => {
    setBusyId(review.id);
    void form
      .run(async () => {
        await adminApi.moderateReview(review.id, !review.isVisible);
        emitToast({ message: copy("erpReviewsUpdatedToast"), tone: "celestial" });
        list.retry();
      })
      .finally(() => setBusyId(null));
  };

  const removeReview = (review: AdminReview) => {
    setBusyId(review.id);
    void form
      .run(async () => {
        await adminApi.deleteReview(review.id);
        setConfirmDeleteId(null);
        emitToast({ message: copy("erpReviewsDeletedToast"), tone: "celestial" });
        list.retry();
      })
      .finally(() => setBusyId(null));
  };

  const rows = list.data?.data ?? [];
  const hasFilters = Boolean(q.trim() || ratingFilter || visibilityFilter);

  return (
    <section className="erp-form">
      <div className="erp-heading">
        <div>
          <h2 className="text-2xl">{copy("erpReviewsTitle")}</h2>
          <p className="ww-muted">{copy("erpReviewsHint")}</p>
        </div>
      </div>

      <div className="erp-actions erp-filter-bar">
        <label className="erp-filter-search">
          {copy("erp29")}
          <input
            type="search"
            className="ww-input"
            placeholder={copy("erpReviewsSearchPlaceholder")}
            maxLength={255}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
          />
        </label>
        <label>
          {copy("rating")}
          <select
            className="ww-input"
            value={ratingFilter}
            onChange={(e) => {
              setRatingFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">{copy("erpReviewsAllRatings")}</option>
            {[5, 4, 3, 2, 1].map((r) => (
              <option key={r} value={String(r)}>
                {r} ★
              </option>
            ))}
          </select>
        </label>
        <label>
          {copy("erp74")}
          <select
            className="ww-input"
            value={visibilityFilter}
            onChange={(e) => {
              setVisibilityFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">{copy("erpReviewsAllVisibility")}</option>
            <option value="visible">{copy("erpReviewsVisible")}</option>
            <option value="hidden">{copy("erpReviewsHidden")}</option>
          </select>
        </label>
        {hasFilters && (
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              setQ("");
              setRatingFilter("");
              setVisibilityFilter("");
              setPage(1);
            }}
          >
            {copy("erpInvClearFilters")}
          </Button>
        )}
      </div>

      <ErpState error={form.error || list.error} retry={list.retry} />
      <div className="ww-soft-refresh" data-fetching={list.fetching ? "true" : undefined}>
        {list.fetching && <span className="ww-refresh-bar" aria-hidden="true" />}
        <div className="ww-soft-refresh-body">
          <BoneSkeleton
            name="erp-reviews-table"
            surface="erp"
            loading={list.loading}
            fixture={<ErpTableFixture cols={5} rows={5} />}
          >
            {list.data && (
              <>
                <div className="erp-table-wrap">
                  <table className="erp-table">
                    <thead>
                      <tr>
                        <th>{copy("erp159")}</th>
                        <th>{copy("erp71")}</th>
                        <th>{copy("rating")}</th>
                        <th>{copy("erp74")}</th>
                        <th>{copy("erp75")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((r) => {
                        const productTitle = r.product
                          ? locale === "vi"
                            ? r.product.titleVi
                            : r.product.titleEn || r.product.titleVi
                          : r.productId.slice(0, 8);
                        return (
                          <tr key={r.id}>
                            <td>
                              <strong>{productTitle}</strong>
                              {r.product?.slug && (
                                <a
                                  className="ww-text-link"
                                  style={{ display: "inline-flex", alignItems: "center", gap: 4, marginLeft: 8 }}
                                  href={`/san-pham/${r.product.slug}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  aria-label={productTitle}
                                >
                                  <ExternalLink size={12} aria-hidden="true" />
                                </a>
                              )}
                              <small className="ww-muted tabular-nums" style={{ display: "block" }}>
                                {formatDate(r.createdAt, locale, true)}
                              </small>
                            </td>
                            <td>
                              <div className="erp-status-stack">
                                <strong>{r.authorName}</strong>
                                {r.isVerified && (
                                  <StatusBadge tone="celestial">
                                    {copy("erpReviewsVerified")}
                                  </StatusBadge>
                                )}
                              </div>
                            </td>
                            <td>
                              <div className="erp-status-stack">
                                <span className="erp-review-stars tabular-nums">
                                  <Star size={13} aria-hidden="true" /> {r.rating}/5
                                </span>
                                <p className="erp-review-comment">{r.comment}</p>
                                {Array.isArray(r.mediaUrls) && r.mediaUrls.length > 0 && (
                                  <div className="erp-actions">
                                    {r.mediaUrls.slice(0, 3).map((url, idx) => (
                                      <a key={idx} href={url} target="_blank" rel="noreferrer" className="erp-review-thumb" data-theme="dark">
                                        {/* eslint-disable-next-line @next/next/no-img-element */}
                                        <img src={url} alt="" loading="lazy" />
                                      </a>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </td>
                            <td>
                              <StatusBadge tone={r.isVisible ? "celestial" : "rose"}>
                                {r.isVisible ? copy("erpReviewsVisible") : copy("erpReviewsHidden")}
                              </StatusBadge>
                            </td>
                            <td>
                              <div className="erp-actions">
                                <Button
                                  type="button"
                                  variant="secondary"
                                  state={busyId === r.id ? "loading" : "default"}
                                  disabled={busyId !== null}
                                  onClick={() => toggleVisibility(r)}
                                >
                                  {r.isVisible ? <EyeOff size={13} aria-hidden="true" /> : <Eye size={13} aria-hidden="true" />}
                                  <span>{r.isVisible ? copy("erpReviewsHideBtn") : copy("erpReviewsShowBtn")}</span>
                                </Button>
                                {confirmDeleteId === r.id ? (
                                  <Button
                                    type="button"
                                    state={busyId === r.id ? "loading" : "default"}
                                    disabled={busyId !== null}
                                    onClick={() => removeReview(r)}
                                  >
                                    {copy("erpReviewsDeleteConfirm")}
                                  </Button>
                                ) : (
                                  <Button
                                    type="button"
                                    variant="secondary"
                                    disabled={busyId !== null}
                                    onClick={() => setConfirmDeleteId(r.id)}
                                  >
                                    <Trash2 size={13} aria-hidden="true" />
                                    <span>{copy("erpReviewsDeleteBtn")}</span>
                                  </Button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  {!rows.length && <p className="erp-panel">{copy("erpReviewsEmpty")}</p>}
                </div>
                <Pager page={page} onPage={setPage} total={list.data.meta?.total ?? 0} />
              </>
            )}
          </BoneSkeleton>
        </div>
      </div>
    </section>
  );
}
