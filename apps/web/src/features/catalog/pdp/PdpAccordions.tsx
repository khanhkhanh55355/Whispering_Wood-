"use client";
import Link from "next/link";
import { useState } from "react";
import { Minus, Plus } from "lucide-react";
import { useLocale } from "@/features/account/AppProviders";
import type { CatalogVariant } from "@/types/catalog.types";

export function PdpAccordions({
  variant,
  hasStory,
}: {
  variant: CatalogVariant;
  hasStory: boolean;
}) {
  const { t } = useLocale();
  const [openKey, setOpenKey] = useState<"specs" | "eta" | "auth" | null>(null);
  const toggle = (key: "specs" | "eta" | "auth") =>
    setOpenKey((prev) => (prev === key ? null : key));

  const sizeSummary =
    [variant.cardCount ? `${variant.cardCount}` : null, variant.cardSizeMm]
      .filter(Boolean)
      .join(" · ") || "—";
  const finishSummary =
    [variant.cardFinish, variant.edgeFinish, variant.boxType].filter(Boolean).join(" · ") || "—";
  const etaSummary =
    variant.stockMode === "IN_STOCK"
      ? t("pdpAccEtaInStock")
      : variant.etaText
        ? t("pdpAccEtaOrder").replace("{eta}", variant.etaText)
        : t("pdpAccEtaOrderFallback");

  return (
    <div className="ww-accordions" role="region" aria-label={t("specs")}>
      <div className="ww-accordion-item">
        <button
          type="button"
          className="ww-accordion-trigger"
          aria-expanded={openKey === "specs"}
          aria-controls="pdp-acc-specs"
          onClick={() => toggle("specs")}
        >
          <span>{t("pdpAccSpecsTitle")}</span>
          {openKey === "specs" ? (
            <Minus size={15} aria-hidden="true" />
          ) : (
            <Plus size={15} aria-hidden="true" />
          )}
        </button>
        {openKey === "specs" && (
          <div id="pdp-acc-specs" className="ww-accordion-panel">
            <dl className="ww-accordion-specs">
              <div>
                <dt>
                  {t("cardCount")} / {t("cardSize")}
                </dt>
                <dd className="tabular-nums">{sizeSummary}</dd>
              </div>
              <div>
                <dt>{t("paper")}</dt>
                <dd>{variant.paperGsm || "—"}</dd>
              </div>
              <div>
                <dt>{t("finish")}</dt>
                <dd>{finishSummary}</dd>
              </div>
            </dl>
            <div className="ww-accordion-links">
              <a className="ww-text-link" href="#pdp-compare">
                {t("pdpAccSpecsCompareLink")} ↓
              </a>
              {hasStory && (
                <a className="ww-text-link" href="#pdp-story">
                  {t("pdpAccSpecsStoryLink")} ↓
                </a>
              )}
            </div>
          </div>
        )}
      </div>

      <div className="ww-accordion-item">
        <button
          type="button"
          className="ww-accordion-trigger"
          aria-expanded={openKey === "eta"}
          aria-controls="pdp-acc-eta"
          onClick={() => toggle("eta")}
        >
          <span>{t("pdpAccEtaTitle")}</span>
          {openKey === "eta" ? (
            <Minus size={15} aria-hidden="true" />
          ) : (
            <Plus size={15} aria-hidden="true" />
          )}
        </button>
        {openKey === "eta" && (
          <div id="pdp-acc-eta" className="ww-accordion-panel">
            <p>{etaSummary}</p>
            <p className="ww-muted">{t("pdpAccEtaMixedRule")}</p>
          </div>
        )}
      </div>

      <div className="ww-accordion-item">
        <button
          type="button"
          className="ww-accordion-trigger"
          aria-expanded={openKey === "auth"}
          aria-controls="pdp-acc-auth"
          onClick={() => toggle("auth")}
        >
          <span>{t("pdpAccAuthTitle")}</span>
          {openKey === "auth" ? (
            <Minus size={15} aria-hidden="true" />
          ) : (
            <Plus size={15} aria-hidden="true" />
          )}
        </button>
        {openKey === "auth" && (
          <div id="pdp-acc-auth" className="ww-accordion-panel">
            <p>{t("pdpAccAuthBody")}</p>
            <Link className="ww-text-link" href="/chinh-sach/return-policy">
              {t("pdpAccPolicyLink")} ↗
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
