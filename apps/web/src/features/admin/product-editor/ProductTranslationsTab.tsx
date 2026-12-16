"use client";
import { adminApi } from "@/lib/api/admin.api";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { ErpTabs, StatusBadge, type StatusTone } from "@/components/admin/ErpUi";
import type * as C from "@/types/catalog.types";
import { failValidation, optionalTrimmed, requireTrimmed } from "@/lib/validation";
import type { ProductEditorContext } from "./useProductEditor";
import { LOCALES } from "./productEditor.helpers";
export function ProductTranslationsTab({ copy, label, form, current, locale, setLocale, translationDrafts, setTranslationDrafts, dirtyLocales, run, savedTranslationMap }: Pick<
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
      <form
        className="erp-form"
        onSubmit={(e) => {
          e.preventDefault();
          const draft = translationDrafts[locale];
          run(async () => {
            const title = requireTrimmed(draft.title, "Vui lòng nhập tiêu đề bản dịch.", 255);
            const shortSummary = optionalTrimmed(draft.shortSummary);
            if (shortSummary && shortSummary.length > 2000)
              failValidation("Tóm tắt ngắn tối đa 2000 ký tự.");
            const storyMarkdown = optionalTrimmed(draft.storyMarkdown);
            if (storyMarkdown && storyMarkdown.length > 100000)
              failValidation("Nội dung câu chuyện tối đa 100.000 ký tự.");
            await adminApi.translation(current.id, locale, {
              title,
              shortSummary,
              storyMarkdown,
            });
          });
        }}
      >
        <div className="erp-grid">
          <Input
            label={copy("erp191")}
            name="title"
            maxLength={255}
            value={translationDrafts[locale].title}
            onChange={(e) =>
              setTranslationDrafts((prev) => ({
                ...prev,
                [locale]: { ...prev[locale], title: e.target.value },
              }))
            }
            required
          />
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
        </div>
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
  );
}
