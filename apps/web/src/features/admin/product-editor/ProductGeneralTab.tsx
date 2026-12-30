"use client";
import { useResource } from "@/features/catalog/useResource";
import { useAutoSlug } from "../useAdmin";
import { allStudios } from "../StudiosPanel";
import { adminApi } from "@/lib/api/admin.api";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { ErpState } from "@/components/admin/ErpUi";
import type * as C from "@/types/catalog.types";
import { emitToast } from "@/lib/toast";
import {
  HTTPS_URL_PATTERN,
  SLUG_PATTERN,
  failValidation,
  isValidHttpsUrl,
  isValidSlug,
  optionalTrimmed,
  requireTrimmed,
} from "@/lib/validation";
import type { ProductEditorContext } from "./useProductEditor";
export function ProductGeneralTab({
  createMode,
  close,
  saved,
  copy,
  label,
  categories,
  form,
  setProduct,
  current,
  setTab,
  setVariant,
  setPendingAction,
  setGeneralDirty,
  deleting,
  setDeleting,
}: Pick<
  ProductEditorContext,
  | "id"
  | "close"
  | "saved"
  | "copy"
  | "label"
  | "categories"
  | "form"
  | "product"
  | "setProduct"
  | "current"
  | "setTab"
  | "setVariant"
  | "setPendingAction"
  | "setGeneralDirty"
  | "variant"
  | "deleting"
  | "setDeleting"
  | "run"
> & { createMode: boolean }) {
  const studios = useResource(allStudios, "editor-studios");
  const autoSlug = useAutoSlug(current?.slug ?? "", current?.id ?? "new");
  const canCollect = Boolean(
    current?.isPublished &&
      current.variants.some((v) => v.isActive && !v.isPreOrder && v.stockQuantity > 0),
  );
  return (
    <>
      <ErpState
        loading={studios.loading}
        error={studios.error}
        retry={studios.retry}
      />
      <form
        key={`product:${current?.id ?? "new"}:${current?.updatedAt ?? "0"}`}
        className="erp-form"
        onChange={() => setGeneralDirty(true)}
        onSubmit={(e) => {
          e.preventDefault();
          const d = new FormData(e.currentTarget);
          void form.run(async () => {
            const categoryId = requireTrimmed(
              d.get("categoryId"),
              "Vui lòng chọn danh mục.",
            );
            const slug = requireTrimmed(
              d.get("slug"),
              "Vui lòng nhập đường dẫn (slug).",
              200,
            );
            if (!isValidSlug(slug))
              failValidation(
                "Slug chỉ gồm chữ thường a-z, số 0-9 và dấu gạch ngang.",
              );
            const titleVi = requireTrimmed(
              d.get("titleVi"),
              "Vui lòng nhập tên tiếng Việt.",
              255,
            );
            const titleEn = requireTrimmed(
              d.get("titleEn"),
              "Vui lòng nhập tên tiếng Anh.",
              255,
            );
            const studioId = optionalTrimmed(d.get("studioId"));
            const author = optionalTrimmed(d.get("author"));
            const illustrator = optionalTrimmed(d.get("illustrator"));
            if (
              (author && author.length > 255) ||
              (illustrator && illustrator.length > 255)
            ) {
              failValidation("Tác giả và họa sĩ tối đa 255 ký tự.");
            }
            const freeGuidebookUrl = optionalTrimmed(d.get("freeGuidebookUrl"));
            if (freeGuidebookUrl && !isValidHttpsUrl(freeGuidebookUrl)) {
              failValidation(
                "Đường dẫn sách hướng dẫn phải là URL HTTPS hợp lệ.",
              );
            }
            const isPublished = current?.isPublished ?? false;
            const isCollectorHighlight = createMode
              ? (current?.isCollectorHighlight ?? false)
              : Boolean(current && d.has("isCollectorHighlight"));
            if (!createMode && isCollectorHighlight && !canCollect) {
              failValidation(copy("collectorStockHint"));
            }
            const body: C.ProductInput = {
              categoryId,
              slug,
              titleVi,
              titleEn,
              tarotSystem: d.get("tarotSystem") as C.TarotSystem,
              skillLevel: d.get("skillLevel") as C.SkillLevel,
              studioId,
              isCollectorHighlight,
              collectorBadge: isCollectorHighlight
                ? ((optionalTrimmed(d.get("collectorBadge")) ?? current?.collectorBadge ?? "LIMITED") as C.CollectorBadge)
                : null,
              collectorSortOrder: Number(d.get("collectorSortOrder") ?? current?.collectorSortOrder ?? 0),
              author,
              illustrator,
              freeGuidebookUrl,
              isOwnBrand: createMode ? (current?.isOwnBrand ?? false) : d.has("isOwnBrand"),
              isPublished,
            };
            const wasNew = !current;
            const result = current
              ? await adminApi.updateProduct(current.id, body)
              : await adminApi.createProduct(body);
            setProduct(result.data);
            setGeneralDirty(false);
            setPendingAction(null);
            saved(result.data.id);
            form.setSuccess(copy("erp174"));
            emitToast({ message: copy("erp174"), tone: "celestial" });
            if (wasNew) {
              setVariant("new");
              setTab("variants");
            }
          });
        }}
      >
        <section className="erp-section-group">
          <h3 className="erp-section-title">{copy("erpProdSectionIdentity")}</h3>
          <div className="erp-grid">
            <Input
              name="titleVi"
              label={copy("erp119")}
              defaultValue={current?.titleVi ?? ""}
              onChange={(e) => {
                const titleEn =
                  (e.currentTarget.form?.elements.namedItem("titleEn") as HTMLInputElement | null)
                    ?.value ?? "";
                autoSlug.syncFromSource(e.target.value, titleEn);
              }}
              maxLength={255}
              required
            />
            <Input
              name="titleEn"
              label={copy("erp120")}
              defaultValue={current?.titleEn ?? ""}
              onChange={(e) => {
                const titleVi =
                  (e.currentTarget.form?.elements.namedItem("titleVi") as HTMLInputElement | null)
                    ?.value ?? "";
                autoSlug.syncFromSource(titleVi, e.target.value);
              }}
              maxLength={255}
              required
            />
          </div>
          <div className="erp-grid">
            <Input
              name="slug"
              label={copy("urlName")}
              value={autoSlug.slug}
              onChange={(e) => autoSlug.onSlugChange(e.target.value)}
              placeholder="monsoon-tarot"
              hint={copy("urlNameHint")}
              pattern={SLUG_PATTERN}
              maxLength={200}
              required
            />
            <label>
              {copy("erp175")}
              <select
                key={categories.data ? "categories-ready" : "categories-loading"}
                className="ww-input"
                name="categoryId"
                defaultValue={current?.categoryId}
                required
              >
                <option value="">{copy("erp176")}</option>
                {categories.data?.data.map((c) => (
                  <option key={c.id} value={c.id}>
                    {label(c.code)}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </section>

        <section className="erp-section-group">
          <h3 className="erp-section-title">{copy("erpProdSectionDetails")}</h3>
          <div className="erp-grid">
            <label>
              {copy("erp181")}
              <select
                className="ww-input"
                name="tarotSystem"
                defaultValue={current?.tarotSystem ?? "OTHER"}
              >
                {["RWS", "THOTH", "MARSEILLE", "OTHER"].map((x) => (
                  <option key={x} value={x}>
                    {label(x)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {copy("erp182")}
              <select
                className="ww-input"
                name="skillLevel"
                defaultValue={current?.skillLevel ?? "BEGINNER"}
              >
                {["BEGINNER", "INTERMEDIATE", "COLLECTOR"].map((x) => (
                  <option key={x} value={x}>
                    {label(x)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {createMode ? (
            <>
              <div className="erp-grid">
                <label>
                  {copy("studio")}
                  <select
                    key={studios.data ? "studios-ready" : "studios-loading"}
                    className="ww-input"
                    name="studioId"
                    disabled={!studios.data}
                    defaultValue={
                      current?.studioId ??
                      studios.data?.find((studio) => studio.slug === "other")?.id ??
                      ""
                    }
                  >
                    {!studios.data?.some((studio) => studio.slug === "other") && (
                      <option value="">{copy("studioOther")}</option>
                    )}
                    {studios.data?.map((studio) => (
                      <option
                        key={studio.id}
                        value={studio.id}
                        disabled={!studio.isActive && current?.studioId !== studio.id}
                      >
                        {studio.slug === "other" ? copy("studioOther") : studio.name}
                      </option>
                    ))}
                  </select>
                </label>
                <Input
                  name="author"
                  label={copy("erp178")}
                  maxLength={255}
                  defaultValue={current?.author ?? ""}
                />
              </div>
              <div className="erp-grid">
                <Input
                  name="illustrator"
                  label={copy("erp179")}
                  maxLength={255}
                  defaultValue={current?.illustrator ?? ""}
                />
                <Input
                  name="freeGuidebookUrl"
                  label={copy("guidebookLink")}
                  type="url"
                  pattern={HTTPS_URL_PATTERN}
                  placeholder="https://..."
                  hint={copy("guidebookLinkHint")}
                  maxLength={2000}
                  defaultValue={current?.freeGuidebookUrl ?? ""}
                />
              </div>
            </>
          ) : (
            <>
              <div className="erp-grid">
                <label>
                  {copy("studio")}
                  <select
                    key={studios.data ? "studios-ready" : "studios-loading"}
                    className="ww-input"
                    name="studioId"
                    disabled={!studios.data}
                    defaultValue={
                      current?.studioId ??
                      studios.data?.find((studio) => studio.slug === "other")?.id ??
                      ""
                    }
                  >
                    {!studios.data?.some((studio) => studio.slug === "other") && (
                      <option value="">{copy("studioOther")}</option>
                    )}
                    {studios.data?.map((studio) => (
                      <option
                        key={studio.id}
                        value={studio.id}
                        disabled={!studio.isActive && current?.studioId !== studio.id}
                      >
                        {studio.slug === "other" ? copy("studioOther") : studio.name}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="erp-check-slot">
                  <label>
                    <input
                      type="checkbox"
                      name="isOwnBrand"
                      defaultChecked={current?.isOwnBrand}
                    />
                    <span>{copy("erp183")}</span>
                  </label>
                </div>
              </div>
              <div className="erp-grid">
                <Input
                  name="author"
                  label={copy("erp178")}
                  maxLength={255}
                  defaultValue={current?.author ?? ""}
                />
                <Input
                  name="illustrator"
                  label={copy("erp179")}
                  maxLength={255}
                  defaultValue={current?.illustrator ?? ""}
                />
              </div>
              <Input
                name="freeGuidebookUrl"
                label={copy("guidebookLink")}
                type="url"
                pattern={HTTPS_URL_PATTERN}
                placeholder="https://..."
                hint={copy("guidebookLinkHint")}
                maxLength={2000}
                defaultValue={current?.freeGuidebookUrl ?? ""}
              />
            </>
          )}
        </section>

        {!createMode && current && (
          <fieldset className="erp-panel erp-form">
            <legend>{copy("collectorShowcase")}</legend>
            <p className="ww-muted">{copy("collectorStockHint")}</p>
            <label className="ww-check">
              <input
                name="isCollectorHighlight"
                type="checkbox"
                disabled={!canCollect}
                defaultChecked={current.isCollectorHighlight}
              />
              {copy("collectorEnable")}
            </label>
            <div className="erp-grid">
              <label>
                {copy("collectorBadgeLabel")}
                <select
                  name="collectorBadge"
                  className="ww-input"
                  defaultValue={current.collectorBadge ?? "LIMITED"}
                >
                  <option value="LIMITED">{copy("collectorLimited")}</option>
                  <option value="OUT_OF_PRINT">
                    {copy("collectorOutOfPrint")}
                  </option>
                </select>
              </label>
              <Input
                name="collectorSortOrder"
                label={copy("displayOrder")}
                type="number"
                min={0}
                max={2147483647}
                step={1}
                defaultValue={current.collectorSortOrder ?? 0}
              />
            </div>
          </fieldset>
        )}

        <div className="erp-actions">
          <Button
            type="submit"
            disabled={!studios.data || !categories.data}
            state={form.busy ? "loading" : "default"}
          >
            {copy("erp185")}
          </Button>
          {!createMode && current && !deleting && (
            <Button
              type="button"
              variant="secondary"
              onClick={() => setDeleting(true)}
            >
              {copy("erp201")}
            </Button>
          )}
        </div>
      </form>

      {current && deleting && (
        <div role="alert" className="erp-panel erp-form">
          <p>
            {copy("erp202")} {current.titleVi}
            {copy("erp203")}
          </p>
          <div className="erp-actions">
            <Button
              disabled={form.busy}
              onClick={() => {
                void form.run(async () => {
                  await adminApi.deleteProduct(current.id);
                  setGeneralDirty(false);
                  saved();
                  close();
                });
              }}
            >
              {copy("erp202")}
            </Button>
            <Button variant="secondary" onClick={() => setDeleting(false)}>
              {copy("erp204")}
            </Button>
          </div>
        </div>
      )}
    </>
  );
}
