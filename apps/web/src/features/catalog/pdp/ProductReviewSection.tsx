"use client";
import { useState } from "react";
import { useAccount, useLocale } from "@/features/account/AppProviders";
import { useResource } from "../useResource";
import { useAttachments } from "@/features/support/useAttachments";
import { authApi } from "@/lib/api/auth.api";
import { catalogApi } from "@/lib/api/catalog.api";
import { AppError } from "@/lib/api/client";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Reviews } from "./ProductReviews";
import type { ProductDetail, PublicReview } from "@/types/catalog.types";

export function ProductReviewSection({ product }: { product: ProductDetail }) {
  const { user } = useAccount();
  const { locale, t, errorText } = useLocale();
  const attachments = useAttachments();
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
          result.data.some(
            (o) =>
              o.paymentStatus !== "REFUNDED" &&
              o.items.some(
                (i) =>
                  product.variants.some((v) => v.id === i.variantId) ||
                  i.productTitle === product.titleVi ||
                  i.productTitle === product.titleEn,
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
                mediaUrls: attachments.files.map((file) => file.url),
              })
              .then(() => {
                attachments.clear();
                setSent(true);
              })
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
          <Input
            label={t("attachment")}
            type="file"
            accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"
            multiple
            disabled={busy || attachments.uploading || attachments.files.length >= 5}
            hint={t("attachmentHint")}
            onChange={(event) => {
              const input = event.currentTarget;
              void attachments
                .upload(input.files, { purpose: "review", productId: product.id }, undefined, 5)
                .catch(setError)
                .finally(() => {
                  input.value = "";
                });
            }}
          />
          {attachments.files.map((file) => (
            <Button
              key={file.url}
              variant="secondary"
              onClick={() => attachments.remove(file.url)}
            >
              {t("removeFile")} · {file.name.slice(0, 12)}
            </Button>
          ))}
          <Button type="submit" disabled={busy || attachments.uploading}>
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
