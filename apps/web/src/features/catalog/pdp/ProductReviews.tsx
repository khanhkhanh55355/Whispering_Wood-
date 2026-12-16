"use client";
import { useState } from "react";
import { Star } from "lucide-react";
import { useLocale } from "@/features/account/AppProviders";
import type { PublicReview } from "@/types/catalog.types";
import { ProgressiveImage } from "@/components/ui/ProgressiveImage";

export function Reviews({ reviews }: { reviews: PublicReview[] }) {
  const { t } = useLocale();
  const [onlyMedia, setOnlyMedia] = useState(false);

  const mediaCount = reviews.filter((r) => r.mediaUrls && r.mediaUrls.length > 0).length;
  const visible = onlyMedia
    ? reviews.filter((r) => r.mediaUrls && r.mediaUrls.length > 0)
    : reviews;
  const avg = reviews.length ? reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length : 0;
  const dist = [5, 4, 3, 2, 1].map((star) => ({
    star,
    count: reviews.filter((r) => r.rating === star).length,
  }));

  return (
    <section className="ww-stack ww-reviews ww-panel">
      <div className="ww-section-head">
        <h2>{t("reviews")}</h2>
        {reviews.length > 0 && (
          <div className="ww-review-filters" role="group" aria-label={t("reviewsSummary")}>
            <button
              type="button"
              className="ww-preset-btn"
              aria-pressed={!onlyMedia}
              onClick={() => setOnlyMedia(false)}
            >
              {t("reviewsAll")} ({reviews.length})
            </button>
            <button
              type="button"
              className="ww-preset-btn"
              aria-pressed={onlyMedia}
              onClick={() => setOnlyMedia(true)}
            >
              {t("reviewsWithMedia")} ({mediaCount})
            </button>
          </div>
        )}
      </div>

      {reviews.length > 0 && (
        <div className="ww-review-summary">
          <div className="ww-review-score">
            <strong className="ww-price ww-price-large tabular-nums">{avg.toFixed(1)}/5</strong>
            <span className="ww-review-stars" aria-hidden="true">
              {[1, 2, 3, 4, 5].map((n) => (
                <Star key={n} size={15} fill={n <= Math.round(avg) ? "currentColor" : "none"} />
              ))}
            </span>
            <span className="ww-muted tabular-nums">
              {reviews.length} {t("reviewsCount")}
            </span>
          </div>
          <div className="ww-review-bars">
            {dist.map((row) => {
              const pct = reviews.length ? (row.count / reviews.length) * 100 : 0;
              return (
                <div key={row.star} className="ww-review-bar-row tabular-nums">
                  <span>{row.star}★</span>
                  <div className="ww-review-bar-track">
                    <span className="ww-review-bar-fill" style={{ width: `${pct}%` }} />
                  </div>
                  <span className="ww-muted">{row.count}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {visible.length === 0 && <p className="ww-muted">{t("reviewsEmpty")}</p>}
      {visible.length > 0 && (
        <div className="ww-product-grid">
          {visible.map((review) => (
            <article className="ww-review-card" key={review.id}>
              <p className="ww-price tabular-nums">
                {review.rating}/5 · {review.authorName}
              </p>
              <p>{review.comment}</p>
              {review.mediaUrls?.map((url) =>
                /\.(mp4|webm)(?:\?|$)/i.test(url) ? (
                  <video key={url} src={url} controls preload="metadata" />
                ) : (
                  <a key={url} href={url} target="_blank" rel="noreferrer">
                    <ProgressiveImage
                      src={url}
                      cloudinaryWidth={640}
                      width={320}
                      height={320}
                      alt={t("reviewMedia")}
                      loading="lazy"
                    />
                  </a>
                ),
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
