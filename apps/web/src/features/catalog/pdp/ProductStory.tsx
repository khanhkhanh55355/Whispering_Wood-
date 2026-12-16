"use client";
import { useLocale } from "@/features/account/AppProviders";
import { renderPolicyMarkdown } from "../PolicyContent";
import type { ProductDetail } from "@/types/catalog.types";
export function ProductStory({ product }: { product: ProductDetail }) {
  const { t, label } = useLocale();
  return (
    <section id="pdp-story" className="ww-story-panel">
      <div className="ww-story-aside">
        <h2>{t("story")}</h2>
        <dl className="ww-story-colophon">
          {product.author && (
            <div>
              <dt>{t("author")}</dt>
              <dd>{product.author}</dd>
            </div>
          )}
          {product.illustrator && (
            <div>
              <dt>{t("illustrator")}</dt>
              <dd>{product.illustrator}</dd>
            </div>
          )}
          {product.publisher && (
            <div>
              <dt>{t("publisher")}</dt>
              <dd>{product.publisher}</dd>
            </div>
          )}
          <div>
            <dt>{t("system")}</dt>
            <dd>{label(product.tarotSystem)}</dd>
          </div>
          <div>
            <dt>{t("originCountry")}</dt>
            <dd>{label(product.originCountry)}</dd>
          </div>
        </dl>
        {product.freeGuidebookUrl && (
          <a
            className="ww-text-link"
            href={product.freeGuidebookUrl}
            target="_blank"
            rel="noreferrer"
          >
            {t("freeGuidebook")} ↗
          </a>
        )}
      </div>
      <div className="ww-story-body ww-policy-body">
        {product.storyMarkdown ? (
          renderPolicyMarkdown(product.storyMarkdown)
        ) : (
          <p className="ww-muted">{product.shortSummary}</p>
        )}
      </div>
    </section>
  );
}
