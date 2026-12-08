"use client";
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
        title={admin ? "Sản phẩm, Combo & Kho" : "Tồn kho & ETA · chỉ xem"}
      >
        {admin && (
          <>
            <Button onClick={() => setSelected("new")}>Thêm sản phẩm</Button>
            <Button variant="secondary" onClick={() => setExcel(true)}>
              Import Excel
            </Button>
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
                Xuất {format.toUpperCase()}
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
                      <th>Sản phẩm</th>
                      <th>Trạng thái</th>
                      <th>Biến thể / Tồn / Giá / ETA</th>
                      <th>Thao tác</th>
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
                        <td>{p.isPublished ? "Đang bán" : "Bản nháp"}</td>
                        <td>
                          {p.variants.map((v) => (
                            <p key={v.id}>
                              {v.sku} · {v.stockQuantity} ·{" "}
                              {v.price.toLocaleString("vi-VN")}đ ·{" "}
                              {v.etaText ?? "Có sẵn"}
                            </p>
                          ))}
                        </td>
                        <td>
                          <Button
                            variant="secondary"
                            onClick={() => setSelected(p.id)}
                          >
                            Chỉnh sửa ↗
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!products.data.data.length && (
                  <p className="erp-panel">Chưa có sản phẩm.</p>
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
            Tìm SKU / sản phẩm
            <input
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
                      <th>SKU</th>
                      <th>Sản phẩm / Phiên bản</th>
                      <th>Tồn</th>
                      <th>Trạng thái</th>
                      <th>ETA</th>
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
                        <td>{v.stockMode}</td>
                        <td>{v.etaText ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!inventory.data.data.length && (
                  <p className="erp-panel">Không có SKU phù hợp.</p>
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
      form.setSuccess("Đã lưu.");
    });
  };
  const newProduct = id === "new" && !current;
  return (
    <Modal
      open
      title={
        newProduct
          ? "Thêm sản phẩm · bản nháp"
          : (current?.titleVi ?? "Sản phẩm")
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
                  form.setSuccess("Đã lưu sản phẩm.");
                });
              }}
            >
              <label>
                Danh mục
                <select
                  className="ww-input"
                  name="categoryId"
                  defaultValue={current?.categoryId}
                  required
                >
                  <option value="">Chọn danh mục</option>
                  {categories.data?.data.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code}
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
                      "Tên Việt",
                      "Tên Anh",
                      "Slug",
                      "Nhà xuất bản",
                      "Tác giả",
                      "Họa sĩ",
                      "Guidebook URL",
                    ][i]
                  }
                  defaultValue={current?.[name] ?? ""}
                  required={i < 3}
                />
              ))}
              <label>
                Xuất xứ
                <select
                  className="ww-input"
                  name="originCountry"
                  defaultValue={current?.originCountry ?? "OTHER"}
                >
                  {["CN", "VN", "US", "EU", "JP", "KR", "OTHER"].map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </label>
              <label>
                Hệ bài
                <select
                  className="ww-input"
                  name="tarotSystem"
                  defaultValue={current?.tarotSystem ?? "OTHER"}
                >
                  {["RWS", "THOTH", "MARSEILLE", "OTHER"].map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </label>
              <label>
                Trình độ
                <select
                  className="ww-input"
                  name="skillLevel"
                  defaultValue={current?.skillLevel ?? "BEGINNER"}
                >
                  {["BEGINNER", "INTERMEDIATE", "COLLECTOR"].map((x) => (
                    <option key={x}>{x}</option>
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
                  Thương hiệu riêng
                </span>
              </label>
              <label>
                <span>
                  <input
                    type="checkbox"
                    name="isPublished"
                    defaultChecked={current?.isPublished}
                  />{" "}
                  Mở bán (cần 3–100 media và biến thể hoạt động)
                </span>
              </label>
              <Button type="submit" state={form.busy ? "loading" : "default"}>
                Lưu sản phẩm
              </Button>
            </form>
            {current && (
              <>
                <h3 className="text-xl">Biến thể & tồn kho</h3>
                {current.variants.map((v) => (
                  <div className="erp-actions" key={v.id}>
                    <span>
                      {v.sku} · {v.stockQuantity} ·{" "}
                      {v.price.toLocaleString("vi-VN")}đ
                    </span>
                    <Button variant="secondary" onClick={() => setVariant(v)}>
                      Sửa {v.nameVi}
                    </Button>
                  </div>
                ))}
                <Button variant="secondary" onClick={() => setVariant("new")}>
                  Thêm biến thể
                </Button>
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
                <h3 className="text-xl">Bản dịch</h3>
                <label>
                  Ngôn ngữ
                  <select
                    className="ww-input"
                    value={locale}
                    onChange={(e) => setLocale(e.target.value as Locale)}
                  >
                    {["vi", "en", "zh", "ko"].map((x) => (
                      <option key={x}>{x}</option>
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
                    label="Tên bản dịch"
                    name="title"
                    defaultValue={
                      current.translations.find((t) => t.locale === locale)
                        ?.title ?? ""
                    }
                    required
                  />
                  <Input
                    label="Tóm tắt"
                    name="summary"
                    defaultValue={
                      current.translations.find((t) => t.locale === locale)
                        ?.shortSummary ?? ""
                    }
                  />
                  <label>
                    Nội dung Markdown
                    <textarea
                      className="ww-input"
                      name="story"
                      defaultValue={
                        current.translations.find((t) => t.locale === locale)
                          ?.storyMarkdown ?? ""
                      }
                    />
                  </label>
                  <Button type="submit" disabled={form.busy}>
                    Lưu bản dịch {locale}
                  </Button>
                  <Button
                    variant="secondary"
                    disabled={form.busy}
                    onClick={() =>
                      run(() => adminApi.deleteTranslation(current.id, locale))
                    }
                  >
                    Xóa bản dịch {locale}
                  </Button>
                </form>
                <h3 className="text-xl">Media · Cloudinary</h3>
                <p>
                  {current.media.length}/100 tệp. Upload trực tiếp theo chữ ký;
                  cần tối thiểu 3 tệp trước mở bán.
                </p>
                <label>
                  Ảnh / Video
                  <input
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
                      {m.role} · {m.mediaType} ↗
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
                      Gỡ tệp
                    </Button>
                  </div>
                ))}
                <Button variant="secondary" onClick={() => setDeleting(true)}>
                  Xóa sản phẩm…
                </Button>
                {deleting && (
                  <div role="alert" className="erp-panel">
                    <p>
                      Xác nhận xóa {current.titleVi}? Sản phẩm đã phát sinh giao
                      dịch có thể được Backend từ chối.
                    </p>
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
                      Xác nhận xóa
                    </Button>
                    <Button
                      variant="secondary"
                      onClick={() => setDeleting(false)}
                    >
                      Giữ lại
                    </Button>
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
  const v = variant === "new" ? undefined : variant;
  const form = useAuthForm();
  const [remove, setRemove] = useState(false);
  return (
    <div className="erp-panel erp-form">
      <h3>{v ? "Sửa biến thể" : "Biến thể mới"}</h3>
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
                "SKU",
                "Slug biến thể",
                "Tên Việt",
                "Tên Anh",
                "ETA",
                "Kích thước (mm)",
                "Định lượng GSM",
                "Bề mặt",
                "Mạ cạnh",
                "Hộp",
                "Ngôn ngữ sách",
              ][i]
            }
            defaultValue={v?.[name] ?? ""}
            required={i < 3}
          />
        ))}
        <Input
          label="Giá VNĐ"
          name="price"
          type="number"
          min={1}
          step={1}
          defaultValue={v?.price}
          required
        />
        <Input
          label="Giá sale (để trống để tắt)"
          name="salePrice"
          type="number"
          min={1}
          step={1}
          defaultValue={v?.salePrice ?? ""}
        />
        {(["saleStartAt", "saleEndAt"] as const).map((name, i) => (
          <Input
            key={name}
            label={i ? "Kết thúc sale" : "Bắt đầu sale"}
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
          label="Ngày ETA"
          name="etaDate"
          type="date"
          defaultValue={v?.etaDate?.slice(0, 10) ?? ""}
        />
        <Input
          label="Ngưỡng tồn thấp"
          name="lowStockThreshold"
          type="number"
          min={0}
          step={1}
          defaultValue={v?.lowStockThreshold ?? 0}
          required
        />
        <Input
          label="Số lá"
          name="cardCount"
          type="number"
          min={1}
          step={1}
          defaultValue={v?.cardCount ?? ""}
        />
        <label>
          Sách hướng dẫn
          <select
            className="ww-input"
            name="guidebookType"
            defaultValue={v?.guidebookType ?? "NONE"}
          >
            {["PRINTED", "QR_PDF", "NONE"].map((x) => (
              <option key={x}>{x}</option>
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
                {["Cho Order", "Pre-order", "Hoạt động", "Giới hạn"][i]}
              </span>
            </label>
          ),
        )}
        {!v && (
          <Input
            label="Tồn ban đầu"
            name="stockQuantity"
            type="number"
            min={0}
            step={1}
            defaultValue={0}
            required
          />
        )}
        <Button type="submit" state={form.busy ? "loading" : "default"}>
          Lưu biến thể
        </Button>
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
              Tồn hiện tại: {v.stockQuantity}. Mọi điều chỉnh ghi InventoryLog.
            </p>
            <Input
              label="Tăng / giảm tồn (số nguyên có dấu)"
              name="delta"
              type="number"
              step={1}
              required
            />
            <Input label="Lý do điều chỉnh" name="reason" required />
            <Button type="submit" disabled={form.busy}>
              Điều chỉnh tồn
            </Button>
          </form>
          <Button variant="secondary" onClick={() => setRemove(true)}>
            Xóa biến thể…
          </Button>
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
              Xác nhận xóa {v.sku}
            </Button>
          )}
        </>
      )}
    </div>
  );
}
