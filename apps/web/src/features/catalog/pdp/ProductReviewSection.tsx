"use client";
import { useState } from "react";
import { useAccount, useLocale } from "@/features/account/AppProviders";
import { useResource } from "../useResource";
import { authApi } from "@/lib/api/auth.api";
import { catalogApi } from "@/lib/api/catalog.api";
import { AppError } from "@/lib/api/client";
import { Button } from "@/components/ui/Button";
import { Reviews } from "./ProductReviews";
import type { ProductDetail, PublicReview } from "@/types/catalog.types";

export function ProductReviewSection({ product }: { product: ProductDetail }) {
  const { user } = useAccount();
  const { locale, t, errorText } = useLocale();
  const [extra, setExtra] = useState<PublicReview[]>([]);
  const [page, setPage] = useState(product.reviewsMeta?.page ?? 1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [blocked, setBlocked] = useState(false);
  const [sent, setSent] = useState(false);
  const owned = useResource(
    async () => {
      for (let page = 1; ; page++) {
        const result = await authApi.orders({
          status: "COMPLETED",
          page,
          limit: 100,
        });
        if (
          result.data.some((o) =>
            o.items.some((i) =>
              product.variants.some((v) => v.id === i.variantId),
            ),
          )
        )
          return true;
        if (page * 100 >= (result.meta?.total ?? result.data.length))
          return false;
      }
    },
    `review-owned:${user?.id}:${product.id}`,
    user?.role === "MEMBER",
  );
  const reviews = [
    ...new Map([...product.reviews, ...extra].map((r) => [r.id, r])).values(),
  ];
  return (
    <>
      <Reviews reviews={reviews} />
      {reviews.length < (product.reviewsMeta?.total ?? reviews.length) && (
        <Button
          variant="secondary"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            setError(null);
            void catalogApi
              .product(product.slug, locale, undefined, {
                reviewPage: page + 1,
                reviewLimit: product.reviewsMeta.limit,
              })
              .then((r) => {
                setExtra((previous) => [...previous, ...r.data.reviews]);
                setPage(page + 1);
              })
              .catch(setError)
              .finally(() => setBusy(false));
          }}
        >
          {t("loadMoreReviews")}
        </Button>
      )}
      {owned.data && !blocked && !sent && (
        <form
          className="ww-panel ww-stack"
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            setBusy(true);
            setError(null);
            void catalogApi
              .review(product.id, {
                rating: Number(data.get("rating")),
                comment: String(data.get("comment") ?? "").trim(),
              })
              .then(() => setSent(true))
              .catch((cause) => {
                setError(cause);
                if (
                  cause instanceof AppError &&
                  [
                    "REVIEW_ALREADY_EXISTS",
                    "REVIEW_PURCHASE_REQUIRED",
                  ].includes(cause.code)
                )
                  setBlocked(true);
              })
              .finally(() => setBusy(false));
          }}
        >
          <h3>{t("writeReview")}</h3>
          <label className="ww-field">
            {t("rating")}
            <select name="rating" className="ww-input">
              {[5, 4, 3, 2, 1].map((n) => (
                <option key={n} value={n}>
                  {n}/5
                </option>
              ))}
            </select>
          </label>
          <label className="ww-field">
            {t("reviewComment")}
            <textarea
              className="ww-input"
              name="comment"
              required
              minLength={1}
              maxLength={5000}
            />
          </label>
          <Button type="submit" disabled={busy}>
            {t("sendReview")}
          </Button>
        </form>
      )}
      {user?.role === "MEMBER" && owned.data === false && (
        <p className="ww-muted">{t("reviewPurchaseRequired")}</p>
      )}
      {sent && <p role="status">{t("reviewSent")}</p>}
      {error && (
        <p className="ww-error" role="alert">
          {errorText(error)}
        </p>
      )}
    </>
  );
}
