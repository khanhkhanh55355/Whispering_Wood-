"use client";
import Link from "next/link";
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
          {product.studio && <div><dt>{t('studio')}</dt><dd><Link className="ww-text-link" href={`/san-pham?studio=${encodeURIComponent(product.studio.slug)}`}>{product.studio.slug === 'other' ? t('studioOther') : product.studio.name}</Link></dd></div>}
          <div>
            <dt>{t("system")}</dt>
            <dd>{label(product.tarotSystem)}</dd>
          </div>
          {!product.tags?.length && <div>
            <dt>{t("originCountry")}</dt>
            <dd>{label(product.originCountry)}</dd>
          </div>}
        </dl>
        <div className="ww-actions">{product.tags?.map(tag => <span className="ww-active-chip" key={tag.id}>{tag.name}</span>)}</div>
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
