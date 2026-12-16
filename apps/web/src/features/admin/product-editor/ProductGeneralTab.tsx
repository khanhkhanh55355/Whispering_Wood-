"use client";
import { adminApi } from "@/lib/api/admin.api";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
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
export function ProductGeneralTab({ close, saved, copy, label, categories, form, setProduct, current, setPendingAction, setGeneralDirty, deleting, setDeleting }: Pick<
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
  | "setPendingAction"
  | "setGeneralDirty"
  | "variant"
  | "deleting"
  | "setDeleting"
  | "run"
>) {
  return (
    <>
      <form
        key={`product:${current?.id ?? "new"}:${current?.updatedAt ?? "0"}`}
        className="erp-form"
        onChange={() => setGeneralDirty(true)}
        onSubmit={(e) => {
          e.preventDefault();
          const d = new FormData(e.currentTarget);
          void form.run(async () => {
            const categoryId = requireTrimmed(d.get("categoryId"), "Vui lòng chọn danh mục.");
            const slug = requireTrimmed(d.get("slug"), "Vui lòng nhập đường dẫn (slug).", 200);
            if (!isValidSlug(slug))
              failValidation("Slug chỉ gồm chữ thường a-z, số 0-9 và dấu gạch ngang.");
            const titleVi = requireTrimmed(d.get("titleVi"), "Vui lòng nhập tên tiếng Việt.", 255);
            const titleEn = requireTrimmed(d.get("titleEn"), "Vui lòng nhập tên tiếng Anh.", 255);
            const publisher = optionalTrimmed(d.get("publisher"));
            const author = optionalTrimmed(d.get("author"));
            const illustrator = optionalTrimmed(d.get("illustrator"));
            if (
              (publisher && publisher.length > 255) ||
              (author && author.length > 255) ||
              (illustrator && illustrator.length > 255)
            ) {
              failValidation("Nhà xuất bản, tác giả, họa sĩ tối đa 255 ký tự.");
            }
            const freeGuidebookUrl = optionalTrimmed(d.get("freeGuidebookUrl"));
            if (freeGuidebookUrl && !isValidHttpsUrl(freeGuidebookUrl)) {
              failValidation("Đường dẫn sách hướng dẫn phải là URL HTTPS hợp lệ.");
            }
            const isPublished = d.has("isPublished");
            if (
              isPublished &&
              (!current ||
                current.media.length < 3 ||
                current.media.length > 100 ||
                !current.variants.some((item) => item.isActive))
            ) {
              failValidation(
                "Sản phẩm mở bán cần 3–100 media và ít nhất một biến thể đang hoạt động.",
              );
            }
            const body: C.ProductInput = {
              categoryId,
              slug,
              titleVi,
              titleEn,
              originCountry: d.get("originCountry") as C.OriginCountry,
              tarotSystem: d.get("tarotSystem") as C.TarotSystem,
              skillLevel: d.get("skillLevel") as C.SkillLevel,
              publisher,
              author,
              illustrator,
              freeGuidebookUrl,
              isOwnBrand: d.has("isOwnBrand"),
              isPublished,
            };
            const result = current
              ? await adminApi.updateProduct(current.id, body)
              : await adminApi.createProduct(body);
            setProduct(result.data);
            setGeneralDirty(false);
            setPendingAction(null);
            saved(result.data.id);
            form.setSuccess(copy("erp174"));
            emitToast({ message: copy("erp174"), tone: "celestial" });
          });
        }}
      >
        <div className="erp-grid">
          <label>
            {copy("erp175")}
            <select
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
          <Input
            name="slug"
            label={copy("urlName")}
            defaultValue={current?.slug ?? ""}
            pattern={SLUG_PATTERN}
            maxLength={200}
            required
          />
        </div>

        <div className="erp-grid">
          <Input
            name="titleVi"
            label={copy("erp119")}
            defaultValue={current?.titleVi ?? ""}
            maxLength={255}
            required
          />
          <Input
            name="titleEn"
            label={copy("erp120")}
            defaultValue={current?.titleEn ?? ""}
            maxLength={255}
            required
          />
        </div>

        <div className="erp-grid">
          <label>
            {copy("erp180")}
            <select
              className="ww-input"
              name="originCountry"
              defaultValue={current?.originCountry ?? "OTHER"}
            >
              {["CN", "VN", "US", "EU", "JP", "KR", "OTHER"].map((x) => (
                <option key={x} value={x}>
                  {label(x)}
                </option>
              ))}
            </select>
          </label>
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
        </div>

        <div className="erp-grid">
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
          <Input
            name="publisher"
            label={copy("erp177")}
            maxLength={255}
            defaultValue={current?.publisher ?? ""}
          />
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
          maxLength={2000}
          defaultValue={current?.freeGuidebookUrl ?? ""}
        />

        <div className="erp-actions">
          <label>
            <span>
              <input type="checkbox" name="isOwnBrand" defaultChecked={current?.isOwnBrand} />{" "}
              {copy("erp183")}
            </span>
          </label>
          <label>
            <span>
              <input type="checkbox" name="isPublished" defaultChecked={current?.isPublished} />{" "}
              {copy("erp184")}
            </span>
          </label>
        </div>

        <div className="erp-actions">
          <Button type="submit" state={form.busy ? "loading" : "default"}>
            {copy("erp185")}
          </Button>
          {current && !deleting && (
            <Button type="button" variant="secondary" onClick={() => setDeleting(true)}>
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
