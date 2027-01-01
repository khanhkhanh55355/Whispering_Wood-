"use client";
import { Copy, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { ErpState, ErpTabs } from "@/components/admin/ErpUi";
import { adminApi } from "@/lib/api/admin.api";
import { emitToast } from "@/lib/toast";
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

  const isCreateFlow = id === "new";
  const readiness = getPublishReadiness(current);

  const publishAndClose = () => {
    if (!current) return;
    void form.run(async () => {
      await adminApi.updateProduct(current.id, { isPublished: true });
      emitToast({ message: copy("erpProdPublishedToast"), tone: "celestial" });
      saved(current.id);
      close();
    });
  };

  const togglePublishInHeader = () => {
    if (!current) return;
    const nextPublished = !current.isPublished;
    void form.run(async () => {
      const updated = (await adminApi.updateProduct(current.id, { isPublished: nextPublished })).data;
      setProduct(updated);
      emitToast({
        message: copy(nextPublished ? "erpProdPublishedToast" : "erpProdUnpublishedToast"),
        tone: "celestial",
      });
      saved(current.id);
    });
  };

  const duplicateFromHeader = () => {
    if (!current) return;
    void form.run(async () => {
      const cloned = (await adminApi.duplicateProduct(current.id)).data;
      emitToast({ message: copy("erpInvDuplicatedToast"), tone: "celestial" });
      saved(cloned.id);
      if (props.onSwitchProduct) {
        props.onSwitchProduct(cloned.id);
      } else {
        setProduct(cloned);
      }
    });
  };

  const headerActions =
    !isCreateFlow && current ? (
      <div className="erp-drawer-header-tools">
        <Button
          type="button"
          variant={current.isPublished ? "secondary" : "primary"}
          state={form.busy ? "loading" : "default"}
          disabled={form.busy || (!current.isPublished && !readiness.ready)}
          onClick={togglePublishInHeader}
        >
          {current.isPublished ? copy("erpProdUnpublish") : copy("erpProdPublish")}
        </Button>
        <Button
          type="button"
          variant="secondary"
          disabled={form.busy}
          title={copy("erpInvDuplicate")}
          aria-label={copy("erpInvDuplicate")}
          onClick={duplicateFromHeader}
        >
          <Copy size={14} aria-hidden="true" />
        </Button>
        {current.isPublished && (
          <a
            className="ww-button erp-icon-link"
            data-variant="secondary"
            href={`/san-pham/${current.slug}`}
            target="_blank"
            rel="noreferrer"
            title={copy("erpInvViewShop")}
            aria-label={copy("erpInvViewShop")}
          >
            <ExternalLink size={14} aria-hidden="true" />
          </a>
        )}
      </div>
    ) : undefined;

  return (
    <Modal
      variant="drawer"
      size="xl"
      open
      title={newProduct ? copy("erp173") : (current?.titleVi ?? copy("erp159"))}
      headerActions={headerActions}
      onClose={requestClose}
    >
      <div className="erp-form erp-editor">
        <div className="erp-editor-top">
          {isCreateFlow ? (
            <nav className="erp-wizard-bar" aria-label={copy("erpTabAria")}>
              <button
                type="button"
                className="erp-wizard-step"
                aria-current={tab === "general" ? "step" : undefined}
                data-completed={!newProduct ? "true" : undefined}
                onClick={() => requestTabChange("general")}
              >
                <span className="erp-wizard-step-num">1</span>
                <span>{copy("erpProdStepBasic")}</span>
              </button>
              <button
                type="button"
                className="erp-wizard-step"
                aria-current={tab === "variants" ? "step" : undefined}
                data-completed={readiness.hasVariant ? "true" : undefined}
                disabled={newProduct}
                onClick={() => requestTabChange("variants")}
              >
                <span className="erp-wizard-step-num">2</span>
                <span>
                  {copy("erpProdStepVariants")}
                  {current ? ` (${current.variants.length})` : ""}
                </span>
              </button>
              <button
                type="button"
                className="erp-wizard-step"
                aria-current={tab === "media" ? "step" : undefined}
                data-completed={readiness.hasMedia ? "true" : undefined}
                disabled={newProduct}
                onClick={() => requestTabChange("media")}
              >
                <span className="erp-wizard-step-num">3</span>
                <span>
                  {copy("erpProdStepMedia")}
                  {current ? ` (${readiness.mediaCount}/3+)` : ""}
                </span>
              </button>
            </nav>
          ) : (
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
                  dotTone: variantDirty ? "gold" : undefined,
                },
                {
                  key: "media",
                  label: `${copy("erpProdTabMedia")}${current ? ` (${current.media.length})` : ""}`,
                },
                {
                  key: "translations",
                  label: `${copy("erpProdTabTranslations")}${current ? ` (${current.translations.length}/4)` : ""}`,
                  dotTone: dirtyLocales.size > 0 ? "gold" : undefined,
                },
                {
                  key: "tags",
                  label: `${copy("erpProdTabTags")}${current ? ` (${current.tags.length})` : ""}`,
                },
              ]}
            />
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
            createMode={isCreateFlow}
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
            setVariant={setVariant}
            setPendingAction={setPendingAction}
            setGeneralDirty={setGeneralDirty}
            variant={variant}
            deleting={deleting}
            setDeleting={setDeleting}
            run={run}
          />
        )}

        {current && tab === "variants" && (
          <>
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
            {isCreateFlow && (
              <div className="erp-wizard-footer">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={form.busy}
                  onClick={() => requestTabChange("general")}
                >
                  {copy("erpWizardBack")}
                </Button>
                <Button
                  type="button"
                  variant={readiness.hasVariant ? "primary" : "secondary"}
                  disabled={form.busy}
                  onClick={() => requestTabChange("media")}
                >
                  {copy("erpWizardNextMedia")}
                </Button>
              </div>
            )}
          </>
        )}

        {!isCreateFlow && current && tab === "translations" && (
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

        {!isCreateFlow && current && tab === "tags" && (
          <ProductTagsTab key={current.id} product={current} saved={refresh} />
        )}
        {current && tab === "media" && (
          <>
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
            {isCreateFlow && (
              <>
                <small className="ww-muted">{copy("erpWizardEditLaterHint")}</small>
                <div className="erp-wizard-footer">
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={form.busy}
                    onClick={() => requestTabChange("variants")}
                  >
                    {copy("erpWizardBack")}
                  </Button>
                  <div className="erp-actions">
                    {readiness.ready ? (
                      <>
                        <Button
                          type="button"
                          variant="secondary"
                          disabled={form.busy}
                          onClick={requestClose}
                        >
                          {copy("erpWizardFinishDraft")}
                        </Button>
                        <Button
                          type="button"
                          state={form.busy ? "loading" : "default"}
                          onClick={publishAndClose}
                        >
                          {copy("erpWizardFinishPublish")}
                        </Button>
                      </>
                    ) : (
                      <Button
                        type="button"
                        disabled={form.busy}
                        onClick={requestClose}
                      >
                        {copy("erpWizardFinishClose")}
                      </Button>
                    )}
                  </div>
                </div>
              </>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
