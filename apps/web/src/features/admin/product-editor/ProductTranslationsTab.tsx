"use client";
import { useState } from "react";
import { Columns2, Copy } from "lucide-react";
import { adminApi } from "@/lib/api/admin.api";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { ErpTabs, StatusBadge, type StatusTone } from "@/components/admin/ErpUi";
import type * as C from "@/types/catalog.types";
import { failValidation, optionalTrimmed } from "@/lib/validation";
import type { ProductEditorContext } from "./useProductEditor";
import { LOCALES } from "./productEditor.helpers";

export function ProductTranslationsTab({
  copy,
  label,
  form,
  current,
  locale,
  setLocale,
  translationDrafts,
  setTranslationDrafts,
  dirtyLocales,
  run,
  savedTranslationMap,
}: Pick<
  ProductEditorContext,
  | "id"
  | "copy"
  | "label"
  | "form"
  | "current"
  | "locale"
  | "setLocale"
  | "translationDrafts"
  | "setTranslationDrafts"
  | "variant"
  | "dirtyLocales"
  | "run"
  | "savedTranslationMap"
> & { current: C.Product }) {
  const [compareVi, setCompareVi] = useState(true);
  const viDraft = translationDrafts.vi;
  const hasViContent = Boolean(viDraft.shortSummary.trim() || viDraft.storyMarkdown.trim());
  const showSideBySide = locale !== "vi" && compareVi && hasViContent;

  return (
    <div className="erp-form">
      <div className="erp-alert-head">
        <h3 className="text-xl">{copy("erp189")}</h3>
        <div className="erp-actions">
          <StatusBadge tone={savedTranslationMap.has(locale) ? "celestial" : "neutral"}>
            {savedTranslationMap.has(locale) ? copy("erpTranslated") : copy("erpUntranslated")}
          </StatusBadge>
          {dirtyLocales.has(locale) && (
            <StatusBadge tone="gold">{copy("erpUnsavedBadge")}</StatusBadge>
          )}
        </div>
      </div>
      <div className="erp-alert-head">
        <ErpTabs
          label={copy("erp190")}
          active={locale}
          onSelect={setLocale}
          tabs={LOCALES.map((loc) => {
            const hasSaved = savedTranslationMap.has(loc);
            const hasUnsaved = dirtyLocales.has(loc);
            const dotTone: StatusTone = hasUnsaved ? "gold" : hasSaved ? "celestial" : "neutral";
            return {
              key: loc,
              label: label(loc),
              dotTone,
            };
          })}
        />
        {locale !== "vi" && hasViContent && (
          <div className="erp-actions">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setCompareVi((v) => !v)}
            >
              <Columns2 size={14} aria-hidden="true" />
              <span>{compareVi ? copy("erpTransHideVi") : copy("erpTransCompareVi")}</span>
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={form.busy}
              onClick={() =>
                setTranslationDrafts((prev) => ({
                  ...prev,
                  [locale]: {
                    ...prev[locale],
                    shortSummary: prev.vi.shortSummary,
                    storyMarkdown: prev.vi.storyMarkdown,
                  },
                }))
              }
            >
              <Copy size={14} aria-hidden="true" />
              <span>{copy("erpTransCopyFromVi")}</span>
            </Button>
          </div>
        )}
      </div>

      <div className={showSideBySide ? "erp-trans-split" : undefined}>
        {showSideBySide && (
          <aside className="erp-panel erp-trans-ref" aria-label={copy("erpTransViRefTitle")}>
            <h4 className="erp-section-title">{copy("erpTransViRefTitle")}</h4>
            {viDraft.shortSummary && (
              <div className="erp-trans-ref-block">
                <small className="ww-muted">{copy("erp192")}</small>
                <p>{viDraft.shortSummary}</p>
              </div>
            )}
            {viDraft.storyMarkdown && (
              <div className="erp-trans-ref-block">
                <small className="ww-muted">{copy("erp193")}</small>
                <pre className="erp-trans-ref-pre">{viDraft.storyMarkdown}</pre>
              </div>
            )}
          </aside>
        )}

        <form
          className="erp-form"
          onSubmit={(e) => {
            e.preventDefault();
            const draft = translationDrafts[locale];
            run(async () => {
              const title = (
                locale === "vi" ? current.titleVi : current.titleEn || current.titleVi
              ).trim();
              const shortSummary = optionalTrimmed(draft.shortSummary);
              if (shortSummary && shortSummary.length > 2000)
                failValidation("Tóm tắt ngắn tối đa 2000 ký tự.");
              const storyMarkdown = optionalTrimmed(draft.storyMarkdown);
              if (storyMarkdown && storyMarkdown.length > 100000)
                failValidation("Nội dung câu chuyện tối đa 100.000 ký tự.");
              if (!shortSummary && !storyMarkdown)
                failValidation("Vui lòng nhập tóm tắt hoặc nội dung mô tả.");
              await adminApi.translation(current.id, locale, {
                title,
                shortSummary,
                storyMarkdown,
              });
            });
          }}
        >
          <Input
            label={copy("erp192")}
            name="summary"
            maxLength={2000}
            value={translationDrafts[locale].shortSummary}
            onChange={(e) =>
              setTranslationDrafts((prev) => ({
                ...prev,
                [locale]: { ...prev[locale], shortSummary: e.target.value },
              }))
            }
          />
          <label>
            {copy("erp193")}
            <textarea
              className="ww-input"
              name="story"
              maxLength={100000}
              value={translationDrafts[locale].storyMarkdown}
              onChange={(e) =>
                setTranslationDrafts((prev) => ({
                  ...prev,
                  [locale]: { ...prev[locale], storyMarkdown: e.target.value },
                }))
              }
            />
          </label>
          <div className="erp-actions">
            <Button type="submit" disabled={form.busy}>
              {copy("erp194")} {locale}
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={form.busy || !savedTranslationMap.has(locale)}
              onClick={() => run(() => adminApi.deleteTranslation(current.id, locale))}
            >
              {copy("erp195")} {locale}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
