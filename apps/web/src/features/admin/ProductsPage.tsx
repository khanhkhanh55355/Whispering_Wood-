"use client";
import { useLocale } from "@/features/account/AppProviders";
import { useState } from "react";
import { useAccount } from "@/features/account/AppProviders";
import { useResource, useAuthForm } from "@/features/staff/useErp";
import { adminApi } from "@/lib/api/admin.api";
import { staffApi } from "@/lib/api/staff.api";
import { uploadSignedMedia } from "@/lib/api/client";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { InventoryExcelModal } from "@/components/admin/InventoryExcelModal";
import {
  ErpHeading,
  ErpState,
  Pager,
  saveFile,
} from "@/components/admin/ErpUi";
import { useAdminResource } from "./useAdmin";
import type * as C from "@/types/catalog.types";
import type { Locale } from "@/types/common.types";
import type { AdminMediaSignRequest } from "@/types/support.types";
import { ComboEditor } from "./ComboEditor";
export function ProductsPage() {
  const { t: copy, locale, label } = useLocale();
  const { user } = useAccount();
  const admin = user?.role === "ADMIN";
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [excel, setExcel] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const form = useAuthForm();
  const products = useAdminResource(
    () => adminApi.list("products", { page }),
    `products:${page}`,
  );
  const inventory = useResource(
    () => staffApi.inventory({ page, q }),
    `inventory:${user?.id}:${page}:${q}`,
    user?.role === "STAFF",
  );
  const reload = () => {
    products.retry();
    inventory.retry();
  };
  return (
    <>
      <ErpHeading
        title={admin ? copy("erp154") : copy("erp155")}
      >
        {admin && (
          <>
            <Button onClick={() => setSelected("new")}>{copy("erp156")}</Button>
            <Button variant="secondary" onClick={() => setExcel(true)}>
              {copy("erp157")}</Button>
            {(["xlsx", "csv"] as const).map((format) => (
              <Button
                key={format}
                variant="secondary"
                state={form.busy ? "loading" : "default"}
                onClick={() => {
                  void form.run(async () => {
                    saveFile(
                      await adminApi.exportInventory(format),
                      `inventory.${format}`,
                    );
                  });
                }}
              >
                {copy("erp158")}{" "}{format.toUpperCase()}
              </Button>
            ))}
          </>
        )}
      </ErpHeading>
      <ErpState error={form.error} />
      {admin ? (
        <>
          <ErpState {...products} />
          {products.data && (
            <>
              <div className="erp-table-wrap">
                <table className="erp-table">
                  <thead>
                    <tr>
                      <th>{copy("erp159")}</th>
                      <th>{copy("erp74")}</th>
                      <th>{copy("erp160")}</th>
                      <th>{copy("erp75")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {products.data.data.map((p) => (
                      <tr key={p.id}>
                        <td>
                          {p.titleVi}
                          <br />
                          {p.titleEn}
                        </td>
                        <td>{p.isPublished ? copy("erp161") : copy("erp162")}</td>
                        <td>
                          {p.variants.map((v) => (
                            <p key={v.id}>
                              {v.sku} · {v.stockQuantity} ·{" "}
                              {v.price.toLocaleString(locale)}{copy("erp163")}{" "}{" "}
                              {v.etaText ?? copy("erp164")}
                            </p>
                          ))}
                        </td>
                        <td>
                          <Button
                            variant="secondary"
                            onClick={() => setSelected(p.id)}
                          >
                            {copy("erp165")}</Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!products.data.data.length && (
                  <p className="erp-panel">{copy("erp166")}</p>
                )}
              </div>
              <Pager
                page={page}
                onPage={setPage}
                total={products.data.meta?.total ?? 0}
              />
            </>
          )}
          <ComboEditor />
        </>
      ) : (
        <>
          <label>
            {copy("erp167")}<input
              className="ww-input"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
            />
          </label>
          <ErpState {...inventory} />
          {inventory.data && (
            <>
              <div className="erp-table-wrap">
                <table className="erp-table">
                  <thead>
                    <tr>
                      <th>{copy("erp54")}</th>
                      <th>{copy("erp168")}</th>
                      <th>{copy("erp169")}</th>
                      <th>{copy("erp74")}</th>
                      <th>{copy("erp170")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {inventory.data.data.map((v) => (
                      <tr key={v.id}>
                        <td>{v.sku}</td>
                        <td>
                          {v.product.titleVi} / {v.nameVi}
                        </td>
                        <td>{v.stockQuantity}</td>
                        <td>{label(v.stockMode)}</td>
                        <td>{v.etaText ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!inventory.data.data.length && (
                  <p className="erp-panel">{copy("erp171")}</p>
                )}
              </div>
              <Pager
                page={page}
                onPage={setPage}
                total={inventory.data.meta?.total ?? 0}
              />
            </>
          )}
        </>
      )}
      {excel && (
        <InventoryExcelModal close={() => setExcel(false)} saved={reload} />
      )}
      {selected && (
        <ProductEditor
          id={selected}
          close={() => setSelected(null)}
          saved={reload}
        />
      )}
    </>
  );
}
function ProductEditor({
  id,
  close,
  saved,
}: {
  id: string;
  close: () => void;
  saved: () => void;
}) {
  const { t: copy, label, locale: uiLocale } = useLocale();
  const detail = useAdminResource(
    () => adminApi.detail("products", id),
    `product:${id}`,
    id !== "new",
  );
  const categories = useAdminResource(
    () => adminApi.list("categories", { limit: 100 }),
    "categories",
  );
  const form = useAuthForm();
  const [product, setProduct] = useState<C.Product>();
  const current = product ?? detail.data?.data;
  const [locale, setLocale] = useState<Locale>("vi");
  const [variant, setVariant] = useState<C.ProductVariant | "new" | null>(null);
  const [deleting, setDeleting] = useState(false);
  const refresh = async () => {
    setProduct((await adminApi.detail("products", current?.id ?? id)).data);
    saved();
  };
  const run = (action: () => Promise<unknown>) => {
    void form.run(async () => {
      await action();
      await refresh();
      form.setSuccess(copy("erp172"));
    });
  };
  const newProduct = id === "new" && !current;
  return (
    <Modal
      open
      title={
        newProduct
          ? copy("erp173")
          : (current?.titleVi ?? copy("erp159"))
      }
      onClose={() => {
        if (!form.busy) close();
      }}
    >
      <div className="erp-form">
        <ErpState
          loading={!newProduct && detail.loading && !current}
          error={id === "new" ? undefined : detail.error}
          retry={detail.retry}
        />
        <ErpState error={form.error} />
        {form.success && <p role="status">{form.success}</p>}
        {(newProduct || current) && (
          <>
            <form
              key={`product:${current?.id ?? "new"}`}
              className="erp-form"
              onSubmit={(e) => {
                e.preventDefault();
                const d = new FormData(e.currentTarget);
                const body: C.ProductInput = {
                  categoryId: String(d.get("categoryId")),
                  slug: String(d.get("slug")),
                  titleVi: String(d.get("titleVi")),
                  titleEn: String(d.get("titleEn")),
                  originCountry: d.get("originCountry") as C.OriginCountry,
                  tarotSystem: d.get("tarotSystem") as C.TarotSystem,
                  skillLevel: d.get("skillLevel") as C.SkillLevel,
                  publisher: String(d.get("publisher")) || null,
                  author: String(d.get("author")) || null,
                  illustrator: String(d.get("illustrator")) || null,
                  freeGuidebookUrl: String(d.get("freeGuidebookUrl")) || null,
                  isOwnBrand: d.has("isOwnBrand"),
                  isPublished: d.has("isPublished"),
                };
                void form.run(async () => {
                  const result = current
                    ? await adminApi.updateProduct(current.id, body)
                    : await adminApi.createProduct(body);
                  setProduct(result.data);
                  saved();
                  form.setSuccess(copy("erp174"));
                });
              }}
            >
              <label>
                {copy("erp175")}<select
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
              {(
                [
                  "titleVi",
                  "titleEn",
                  "slug",
                  "publisher",
                  "author",
                  "illustrator",
                  "freeGuidebookUrl",
                ] as const
              ).map((name, i) => (
                <Input
                  key={name}
                  name={name}
                  label={
                    [
                      copy("erp119"),
                      copy("erp120"),
                      copy("urlName"),
                      copy("erp177"),
                      copy("erp178"),
                      copy("erp179"),
                      copy("guidebookLink"),
                    ][i]
                  }
                  defaultValue={current?.[name] ?? ""}
                  required={i < 3}
                />
              ))}
              <label>
                {copy("erp180")}<select
                  className="ww-input"
                  name="originCountry"
                  defaultValue={current?.originCountry ?? "OTHER"}
                >
                  {["CN", "VN", "US", "EU", "JP", "KR", "OTHER"].map((x) => (
                    <option key={x} value={x}>{label(x)}</option>
                  ))}
                </select>
              </label>
              <label>
                {copy("erp181")}<select
                  className="ww-input"
                  name="tarotSystem"
                  defaultValue={current?.tarotSystem ?? "OTHER"}
                >
                  {["RWS", "THOTH", "MARSEILLE", "OTHER"].map((x) => (
                    <option key={x} value={x}>{label(x)}</option>
                  ))}
                </select>
              </label>
              <label>
                {copy("erp182")}<select
                  className="ww-input"
                  name="skillLevel"
                  defaultValue={current?.skillLevel ?? "BEGINNER"}
                >
                  {["BEGINNER", "INTERMEDIATE", "COLLECTOR"].map((x) => (
                    <option key={x} value={x}>{label(x)}</option>
                  ))}
                </select>
              </label>
              <label>
                <span>
                  <input
                    type="checkbox"
                    name="isOwnBrand"
                    defaultChecked={current?.isOwnBrand}
                  />{" "}
                  {copy("erp183")}</span>
              </label>
              <label>
                <span>
                  <input
                    type="checkbox"
                    name="isPublished"
                    defaultChecked={current?.isPublished}
                  />{" "}
                  {copy("erp184")}</span>
              </label>
              <Button type="submit" state={form.busy ? "loading" : "default"}>
                {copy("erp185")}</Button>
            </form>
            {current && (
              <>
                <h3 className="text-xl">{copy("erp186")}</h3>
                {current.variants.map((v) => (
                  <div className="erp-actions" key={v.id}>
                    <span>
                      {v.sku} · {v.stockQuantity} ·{" "}
                      {v.price.toLocaleString(uiLocale)}đ
                    </span>
                    <Button variant="secondary" onClick={() => setVariant(v)}>
                      {copy("erp187")}{" "}{v.nameVi}
                    </Button>
                  </div>
                ))}
                <Button variant="secondary" onClick={() => setVariant("new")}>
                  {copy("erp188")}</Button>
                {variant && (
                  <VariantForm
                    key={typeof variant === "string" ? "new" : variant.id}
                    productId={current.id}
                    variant={variant}
                    saved={() => {
                      setVariant(null);
                      void refresh();
                    }}
                  />
                )}
                <h3 className="text-xl">{copy("erp189")}</h3>
                <label>
                  {copy("erp190")}<select
                    className="ww-input"
                    value={locale}
                    onChange={(e) => setLocale(e.target.value as Locale)}
                  >
                    {["vi", "en", "zh", "ko"].map((x) => (
                      <option key={x} value={x}>{label(x)}</option>
                    ))}
                  </select>
                </label>
                <form
                  key={`${locale}:${current.updatedAt}`}
                  className="erp-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const d = new FormData(e.currentTarget);
                    run(() =>
                      adminApi.translation(current.id, locale, {
                        title: String(d.get("title")),
                        shortSummary: String(d.get("summary")) || null,
                        storyMarkdown: String(d.get("story")) || null,
                      }),
                    );
                  }}
                >
                  <Input
                    label={copy("erp191")}
                    name="title"
                    defaultValue={
                      current.translations.find((t) => t.locale === locale)
                        ?.title ?? ""
                    }
                    required
                  />
                  <Input
                    label={copy("erp192")}
                    name="summary"
                    defaultValue={
                      current.translations.find((t) => t.locale === locale)
                        ?.shortSummary ?? ""
                    }
                  />
                  <label>
                    {copy("erp193")}<textarea
                      className="ww-input"
                      name="story"
                      defaultValue={
                        current.translations.find((t) => t.locale === locale)
                          ?.storyMarkdown ?? ""
                      }
                    />
                  </label>
                  <Button type="submit" disabled={form.busy}>
                    {copy("erp194")}{" "}{locale}
                  </Button>
                  <Button
                    variant="secondary"
                    disabled={form.busy}
                    onClick={() =>
                      run(() => adminApi.deleteTranslation(current.id, locale))
                    }
                  >
                    {copy("erp195")}{" "}{locale}
                  </Button>
                </form>
                <h3 className="text-xl">{copy("erp196")}</h3>
                <p>
                  {current.media.length}{copy("erp197")}</p>
                <label>
                  {copy("erp198")}<input
                    type="file"
                    className="ww-input"
                    accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"
                    disabled={form.busy || current.media.length >= 100}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      run(async () => {
                        const signature = (
                          await adminApi.signMedia({
                            mimeType:
                              file.type as AdminMediaSignRequest["mimeType"],
                            sizeBytes: file.size,
                            productId: current.id,
                          })
                        ).data;
                        const url = await uploadSignedMedia(signature, file);
                        await adminApi.media(current.id, [
                          ...current.media.map(
                            ({
                              mediaType,
                              url,
                              publicId,
                              role,
                              sortOrder,
                              variantId,
                            }) => ({
                              mediaType,
                              url,
                              publicId,
                              role,
                              sortOrder,
                              variantId,
                            }),
                          ),
                          {
                            mediaType:
                              signature.resourceType === "video"
                                ? "VIDEO"
                                : "IMAGE",
                            url,
                            publicId: `${signature.params.folder}/${signature.params.public_id}`,
                            role: current.media.length ? "GALLERY" : "COVER",
                            sortOrder: current.media.length,
                          },
                        ]);
                      });
                      e.target.value = "";
                    }}
                  />
                </label>
                {current.media.map((m) => (
                  <div className="erp-actions" key={m.id}>
                    <a href={m.url} target="_blank" rel="noreferrer">
                      {label(m.role)} · {label(m.mediaType)} ↗
                    </a>
                    <Button
                      variant="secondary"
                      disabled={form.busy}
                      onClick={() =>
                        run(() =>
                          adminApi.media(
                            current.id,
                            current.media
                              .filter((x) => x.id !== m.id)
                              .map(
                                ({
                                  mediaType,
                                  url,
                                  publicId,
                                  role,
                                  sortOrder,
                                  variantId,
                                }) => ({
                                  mediaType,
                                  url,
                                  publicId,
                                  role,
                                  sortOrder,
                                  variantId,
                                }),
                              ),
                          ),
                        )
                      }
                    >
                      {copy("erp200")}</Button>
                  </div>
                ))}
                <Button variant="secondary" onClick={() => setDeleting(true)}>
                  {copy("erp201")}</Button>
                {deleting && (
                  <div role="alert" className="erp-panel">
                    <p>
                      {copy("erp202")}{" "}{current.titleVi}{copy("erp203")}</p>
                    <Button
                      disabled={form.busy}
                      onClick={() => {
                        void form.run(async () => {
                          await adminApi.deleteProduct(current.id);
                          saved();
                          close();
                        });
                      }}
                    >
                      {copy("erp202")}</Button>
                    <Button
                      variant="secondary"
                      onClick={() => setDeleting(false)}
                    >
                      {copy("erp204")}</Button>
                  </div>
                )}
              </>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
function VariantForm({
  productId,
  variant,
  saved,
}: {
  productId: string;
  variant: C.ProductVariant | "new";
  saved: () => void;
}) {
  const { t: copy, label } = useLocale();
  const v = variant === "new" ? undefined : variant;
  const form = useAuthForm();
  const [remove, setRemove] = useState(false);
  return (
    <div className="erp-panel erp-form">
      <h3>{v ? copy("erp205") : copy("erp206")}</h3>
      <ErpState error={form.error} />
      <form
        className="erp-form"
        onSubmit={(e) => {
          e.preventDefault();
          const d = new FormData(e.currentTarget);
          void form.run(async () => {
            const body: C.VariantCreateInput = {
              sku: String(d.get("sku")),
              slug: String(d.get("slug")),
              nameVi: String(d.get("nameVi")),
              nameEn: String(d.get("nameEn")) || null,
              price: Number(d.get("price")),
              salePrice: d.get("salePrice") ? Number(d.get("salePrice")) : null,
              saleStartAt: d.get("saleStartAt")
                ? new Date(String(d.get("saleStartAt"))).toISOString()
                : null,
              saleEndAt: d.get("saleEndAt")
                ? new Date(String(d.get("saleEndAt"))).toISOString()
                : null,
              allowOrder: d.has("allowOrder"),
              isPreOrder: d.has("isPreOrder"),
              isActive: d.has("isActive"),
              etaText: String(d.get("etaText")) || null,
              etaDate: d.get("etaDate") ? String(d.get("etaDate")) : null,
              lowStockThreshold: Number(d.get("lowStockThreshold")),
              isLimited: d.has("isLimited"),
              cardCount: d.get("cardCount") ? Number(d.get("cardCount")) : null,
              cardSizeMm: String(d.get("cardSizeMm")) || null,
              paperGsm: String(d.get("paperGsm")) || null,
              cardFinish: String(d.get("cardFinish")) || null,
              edgeFinish: String(d.get("edgeFinish")) || null,
              boxType: String(d.get("boxType")) || null,
              guidebookType: d.get("guidebookType") as C.GuidebookType,
              guidebookLang: String(d.get("guidebookLang")) || null,
            };
            if (v) await adminApi.updateVariant(productId, v.id, body);
            else
              await adminApi.createVariant(productId, {
                ...body,
                stockQuantity: Number(d.get("stockQuantity")),
              });
            saved();
          });
        }}
      >
        {(
          [
            "sku",
            "slug",
            "nameVi",
            "nameEn",
            "etaText",
            "cardSizeMm",
            "paperGsm",
            "cardFinish",
            "edgeFinish",
            "boxType",
            "guidebookLang",
          ] as const
        ).map((name, i) => (
          <Input
            key={name}
            name={name}
            label={
              [
                copy("erp54"),
                copy("erp207"),
                copy("erp119"),
                copy("erp120"),
                copy("erp170"),
                copy("erp208"),
                copy("erp209"),
                copy("erp210"),
                copy("erp211"),
                copy("erp212"),
                copy("erp213"),
              ][i]
            }
            defaultValue={v?.[name] ?? ""}
            required={i < 3}
          />
        ))}
        <Input
          label={copy("erp214")}
          name="price"
          type="number"
          min={1}
          step={1}
          defaultValue={v?.price}
          required
        />
        <Input
          label={copy("erp215")}
          name="salePrice"
          type="number"
          min={1}
          step={1}
          defaultValue={v?.salePrice ?? ""}
        />
        {(["saleStartAt", "saleEndAt"] as const).map((name, i) => (
          <Input
            key={name}
            label={i ? copy("erp216") : copy("erp217")}
            name={name}
            type="datetime-local"
            defaultValue={
              v?.[name]
                ? new Date(
                    new Date(v[name]!).getTime() -
                      new Date(v[name]!).getTimezoneOffset() * 60000,
                  )
                    .toISOString()
                    .slice(0, 16)
                : ""
            }
          />
        ))}
        <Input
          label={copy("erp218")}
          name="etaDate"
          type="date"
          defaultValue={v?.etaDate?.slice(0, 10) ?? ""}
        />
        <Input
          label={copy("erp219")}
          name="lowStockThreshold"
          type="number"
          min={0}
          step={1}
          defaultValue={v?.lowStockThreshold ?? 0}
          required
        />
        <Input
          label={copy("erp220")}
          name="cardCount"
          type="number"
          min={1}
          step={1}
          defaultValue={v?.cardCount ?? ""}
        />
        <label>
          {copy("erp221")}<select
            className="ww-input"
            name="guidebookType"
            defaultValue={v?.guidebookType ?? "NONE"}
          >
            {["PRINTED", "QR_PDF", "NONE"].map((x) => (
              <option key={x} value={x}>{label(x)}</option>
            ))}
          </select>
        </label>
        {(["allowOrder", "isPreOrder", "isActive", "isLimited"] as const).map(
          (name, i) => (
            <label key={name}>
              <span>
                <input
                  name={name}
                  type="checkbox"
                  defaultChecked={v?.[name] ?? name === "isActive"}
                />{" "}
                {[copy("allowIncoming"), copy("PRE_ORDER"), copy("erp89"), copy("erp222")][i]}
              </span>
            </label>
          ),
        )}
        {!v && (
          <Input
            label={copy("erp223")}
            name="stockQuantity"
            type="number"
            min={0}
            step={1}
            defaultValue={0}
            required
          />
        )}
        <Button type="submit" state={form.busy ? "loading" : "default"}>
          {copy("erp224")}</Button>
      </form>
      {v && (
        <>
          <form
            className="erp-form"
            onSubmit={(e) => {
              e.preventDefault();
              const d = new FormData(e.currentTarget);
              void form.run(async () => {
                await adminApi.adjustInventory({
                  variantId: v.id,
                  delta: Number(d.get("delta")),
                  reason: String(d.get("reason")),
                });
                saved();
              });
            }}
          >
            <p>
              {copy("erp225")}{" "}{v.stockQuantity}{copy("erp226")}</p>
            <Input
              label={copy("erp227")}
              name="delta"
              type="number"
              step={1}
              required
            />
            <Input label={copy("erp228")} name="reason" required />
            <Button type="submit" disabled={form.busy}>
              {copy("erp229")}</Button>
          </form>
          <Button variant="secondary" onClick={() => setRemove(true)}>
            {copy("erp230")}</Button>
          {remove && (
            <Button
              disabled={form.busy}
              onClick={() => {
                void form.run(async () => {
                  await adminApi.deleteVariant(productId, v.id);
                  saved();
                });
              }}
            >
              {copy("erp202")}{" "}{v.sku}
            </Button>
          )}
        </>
      )}
    </div>
  );
}
