"use client";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { ErpState, ErpTabs, StatusBadge } from "@/components/admin/ErpUi";
import { useProductEditor, type ProductEditorProps } from "./product-editor/useProductEditor";
import { getPublishReadiness } from "./product-editor/productEditor.helpers";
import { ProductGeneralTab } from "./product-editor/ProductGeneralTab";
import { ProductVariantsTab } from "./product-editor/ProductVariantsTab";
import { ProductTranslationsTab } from "./product-editor/ProductTranslationsTab";
import { ProductMediaTab } from "./product-editor/ProductMediaTab";
import { ProductTagsTab } from "./product-editor/ProductTagsTab";
export function ProductEditor(props: ProductEditorProps) {
  const {
    id,
    close,
    saved,
    copy,
    label,
    uiLocale,
    detail,
    categories,
    form,
    product,
    setProduct,
    current,
    tab,
    setTab,
    pendingAction,
    setPendingAction,
    generalDirty,
    setGeneralDirty,
    variantDirty,
    setVariantDirty,
    locale,
    setLocale,
    translationDrafts,
    setTranslationDrafts,
    variant,
    setVariant,
    deleting,
    setDeleting,
    dirtyLocales,
    requestTabChange,
    requestClose,
    confirmDiscard,
    refresh,
    run,
    newProduct,
    sortedMedia,
    updateMedia,
    savedTranslationMap,
  } = useProductEditor(props);
  const readiness = getPublishReadiness(current);
  return (
    <Modal
      size="xl"
      open
      title={newProduct ? copy("erp173") : (current?.titleVi ?? copy("erp159"))}
      onClose={requestClose}
    >
      <div className="erp-form erp-editor">
        <div className="erp-editor-top">
          <ErpTabs
            label={copy("erpTabAria")}
            active={tab}
            onSelect={requestTabChange}
            tabs={[
              {
                key: "general",
                label: copy("erpProdTabGeneral"),
                dotTone: generalDirty ? "gold" : undefined,
              },
              {
                key: "variants",
                label: `${copy("erpProdTabVariants")}${current ? ` (${current.variants.length})` : ""}`,
                disabled: newProduct,
                dotTone: variantDirty ? "gold" : undefined,
              },
              {
                key: "media",
                label: `${copy("erpProdTabMedia")}${current ? ` (${current.media.length})` : ""}`,
                disabled: newProduct,
              },
              {
                key: "translations",
                label: `${copy("erpProdTabTranslations")}${current ? ` (${current.translations.length}/4)` : ""}`,
                disabled: newProduct,
                dotTone: dirtyLocales.size > 0 ? "gold" : undefined,
              },
              {
                key: "tags",
                label: `${copy("erpProdTabTags")}${current ? ` (${current.tags.length})` : ""}`,
                disabled: newProduct,
              },
            ]}
          />

          <div className="erp-readiness-bar">
            <div className="erp-readiness-steps">
              <button
                type="button"
                className="erp-step-pill"
                data-done={!newProduct ? "true" : undefined}
                onClick={() => requestTabChange("general")}
              >
                {!newProduct ? "✓" : "○"} {copy("erpProdStepBasic")}
              </button>
              <button
                type="button"
                className="erp-step-pill"
                data-done={readiness.hasVariant ? "true" : undefined}
                disabled={newProduct}
                onClick={() => requestTabChange("variants")}
              >
                {readiness.hasVariant ? "✓" : "○"} {copy("erpProdStepVariants")} ({readiness.activeVariants})
              </button>
              <button
                type="button"
                className="erp-step-pill"
                data-done={readiness.hasMedia ? "true" : undefined}
                disabled={newProduct}
                onClick={() => requestTabChange("media")}
              >
                {readiness.hasMedia ? "✓" : "○"} {copy("erpProdStepMedia")} ({readiness.mediaCount}/3+)
              </button>
            </div>
            <StatusBadge tone={current?.isPublished ? "celestial" : "gold"}>
              {current?.isPublished ? copy("erp161") : copy("erp162")}
            </StatusBadge>
          </div>
          {newProduct ? (
            <small className="ww-muted">{copy("erpProdTabsHint")}</small>
          ) : (
            !current?.isPublished && (
              <small className="ww-muted">{copy("erpProdPublishOutsideHint")}</small>
            )
          )}
        </div>

        {pendingAction && (
          <div role="alert" className="erp-panel erp-unsaved-bar">
            <p>{copy("erpUnsavedWarning")}</p>
            <div className="erp-actions">
              <Button type="button" onClick={confirmDiscard}>
                {copy("erpUnsavedDiscard")}
              </Button>
              <Button type="button" variant="secondary" onClick={() => setPendingAction(null)}>
                {copy("erpUnsavedStay")}
              </Button>
            </div>
          </div>
        )}

        <ErpState
          loading={!newProduct && detail.loading && !current}
          error={id === "new" ? undefined : detail.error}
          retry={detail.retry}
        />
        <ErpState error={form.error} />
        {form.success && <p role="status">{form.success}</p>}

        {(newProduct || current) && tab === "general" && (
          <ProductGeneralTab
            id={id}
            close={close}
            saved={saved}
            copy={copy}
            label={label}
            categories={categories}
            form={form}
            product={product}
            setProduct={setProduct}
            current={current}
            setTab={setTab}
            setPendingAction={setPendingAction}
            setGeneralDirty={setGeneralDirty}
            variant={variant}
            deleting={deleting}
            setDeleting={setDeleting}
            run={run}
          />
        )}

        {current && tab === "variants" && (
          <ProductVariantsTab
            id={id}
            saved={saved}
            copy={copy}
            label={label}
            uiLocale={uiLocale}
            form={form}
            current={current}
            setVariantDirty={setVariantDirty}
            variant={variant}
            setVariant={setVariant}
            refresh={refresh}
          />
        )}

        {current && tab === "translations" && (
          <ProductTranslationsTab
            id={id}
            copy={copy}
            label={label}
            form={form}
            current={current}
            locale={locale}
            setLocale={setLocale}
            translationDrafts={translationDrafts}
            setTranslationDrafts={setTranslationDrafts}
            variant={variant}
            dirtyLocales={dirtyLocales}
            run={run}
            savedTranslationMap={savedTranslationMap}
          />
        )}

        {current && tab === "tags" && <ProductTagsTab key={current.id} product={current} saved={refresh} />}
        {current && tab === "media" && (
          <ProductMediaTab
            id={id}
            copy={copy}
            label={label}
            form={form}
            current={current}
            variant={variant}
            run={run}
            sortedMedia={sortedMedia}
            updateMedia={updateMedia}
          />
        )}
      </div>
    </Modal>
  );
}
