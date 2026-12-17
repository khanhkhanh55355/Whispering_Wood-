"use client";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { ErpState, ErpTabs } from "@/components/admin/ErpUi";
import { useProductEditor, type ProductEditorProps } from "./product-editor/useProductEditor";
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
  return (
    <Modal
      size="xl"
      open
      title={newProduct ? copy("erp173") : (current?.titleVi ?? copy("erp159"))}
      onClose={requestClose}
    >
      <div className="erp-form erp-editor">
        <ErpTabs
          label={copy("erpTabAria")}
          active={tab}
          onSelect={requestTabChange}
          tabs={[
            { key: "tags", label: copy("tags"), disabled: newProduct },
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
              key: "translations",
              label: `${copy("erpProdTabTranslations")}${current ? ` (${current.translations.length}/4)` : ""}`,
              disabled: newProduct,
              dotTone: dirtyLocales.size > 0 ? "gold" : undefined,
            },
            {
              key: "media",
              label: `${copy("erpProdTabMedia")}${current ? ` (${current.media.length})` : ""}`,
              disabled: newProduct,
            },
          ]}
        />

        {newProduct && <p className="ww-muted">{copy("erpProdTabsHint")}</p>}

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
