"use client";
import { useEffect, useMemo, useState } from "react";
import { ExternalLink } from "lucide-react";
import { useLocale } from "@/features/account/AppProviders";
import { adminApi } from "@/lib/api/admin.api";
import { useAdminResource } from "./useAdmin";
import { useAuthForm } from "@/features/staff/useErp";
import { ErpState, Pager, StatusBadge } from "@/components/admin/ErpUi";
import { BoneSkeleton } from "@/components/ui/BoneSkeleton";
import { ErpTableFixture } from "@/components/ui/SkeletonFixtures";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { emitToast } from "@/lib/toast";
import {
  MAX_INT,
  failValidation,
  isValidCloudinaryUrl,
  isValidSlug,
  optionalTrimmed,
  requireTrimmed,
  toSlug,
} from "@/lib/validation";
import { uploadScopedImage } from "./media/uploadScopedImage";
import type { Combo } from "@/types/catalog.types";

export function ComboEditor() {
  const { t: copy, locale } = useLocale();
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const list = useAdminResource(
    () => adminApi.list("combos", { page }),
    `combos:${page}`,
  );
  const [selected, setSelected] = useState<Combo | "new" | null>(null);
  const rows = (list.data?.data ?? []).filter((c) => {
    const term = q.trim().toLowerCase();
    if (!term) return true;
    return [c.titleVi, c.titleEn ?? "", c.slug, ...c.items.map((i) => i.variant.sku)]
      .join(" ")
      .toLowerCase()
      .includes(term);
  });
  return (
    <section className="erp-form">
      <div className="erp-heading">
        <h2 className="text-2xl">{copy("erp111")}</h2>
        <Button onClick={() => setSelected("new")}>{copy("erp112")}</Button>
      </div>
      <div className="erp-actions erp-filter-bar">
        <label className="erp-filter-search">
          {copy("erp29")}
          <input
            type="search"
            className="ww-input"
            placeholder={copy("erpComboSearch")}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </label>
      </div>
      <ErpState error={list.error} retry={list.retry} />
      <BoneSkeleton
        name="erp-combos-table"
        surface="erp"
        loading={list.loading}
        fixture={<ErpTableFixture cols={5} rows={4} />}
      >
        {list.data && (
          <>
            <div className="erp-table-wrap">
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>{copy("erp111")}</th>
                    <th>{copy("erpComboStatusCol")}</th>
                    <th>{copy("erp113")}</th>
                    <th>{copy("erpComboRetailCol")}</th>
                    <th>{copy("erp114")}</th>
                    <th>{copy("erp75")}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((c) => {
                    const retail = c.items.reduce(
                      (sum, i) => sum + i.variant.price * i.quantity,
                      0,
                    );
                    const diff = retail - c.comboPrice;
                    const pct = retail > 0 ? Math.round((Math.abs(diff) / retail) * 100) : 0;
                    return (
                      <tr key={c.id}>
                        <td>
                          <div className="erp-prod-cell">
                            <div className="erp-prod-thumb" data-theme="dark">
                              {c.coverUrl ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img src={c.coverUrl} alt="" loading="lazy" />
                              ) : (
                                <span className="erp-prod-thumb-fallback" aria-hidden="true">✦</span>
                              )}
                            </div>
                            <div className="erp-prod-meta">
                              <strong>{c.titleVi}</strong>
                              {c.titleEn && <small className="ww-muted">{c.titleEn}</small>}
                            </div>
                          </div>
                        </td>
                        <td>
                          <StatusBadge tone={c.isPublished ? "celestial" : "gold"}>
                            {c.isPublished ? copy("erp161") : copy("erp162")}
                          </StatusBadge>
                        </td>
                        <td className="erp-money tabular-nums">
                          {c.comboPrice.toLocaleString(locale)}đ
                        </td>
                        <td className="tabular-nums">
                          {retail > 0 ? (
                            <div className="erp-status-stack">
                              <span className="ww-muted">{retail.toLocaleString(locale)}đ</span>
                              {diff > 0 && (
                                <StatusBadge tone="celestial">
                                  -{pct}% (-{diff.toLocaleString(locale)}đ)
                                </StatusBadge>
                              )}
                              {diff < 0 && (
                                <StatusBadge tone="error">+{pct}%</StatusBadge>
                              )}
                            </div>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td>
                          {c.items.map((i) => (
                            <p key={i.id} className="tabular-nums">
                              {i.variant.sku} × {i.quantity}
                            </p>
                          ))}
                        </td>
                        <td>
                          <div className="erp-actions">
                            <Button variant="secondary" onClick={() => setSelected(c)}>
                              {copy("erp116")}
                            </Button>
                            {c.isPublished && (
                              <a
                                className="ww-button erp-icon-link"
                                data-variant="secondary"
                                href={`/combo/${c.slug}`}
                                target="_blank"
                                rel="noreferrer"
                                title={copy("erpInvViewShop")}
                              >
                                <ExternalLink size={13} aria-hidden="true" />
                              </a>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {!rows.length && <p className="erp-panel">{copy("erp117")}</p>}
            </div>
            <Pager page={page} onPage={setPage} total={list.data.meta?.total ?? 0} />
          </>
        )}
      </BoneSkeleton>
      {selected && (
        <ComboForm
          key={selected === "new" ? "new" : selected.id}
          combo={selected}
          close={() => setSelected(null)}
          saved={() => {
            setSelected(null);
            list.retry();
          }}
        />
      )}
    </section>
  );
}

type CachedVariant = {
  sku: string;
  productTitle: string;
  nameVi: string;
  price: number;
};

function ComboForm({
  combo,
  close,
  saved,
}: {
  combo: Combo | "new";
  close: () => void;
  saved: () => void;
}) {
  const { t: copy, locale } = useLocale();
  const c = combo === "new" ? undefined : combo;
  const form = useAuthForm();
  const [items, setItems] = useState(
    c?.items.map((i) => ({ variantId: i.variantId, quantity: i.quantity })) ?? [
      { variantId: "", quantity: 1 },
    ],
  );
  const [comboPrice, setComboPrice] = useState(
    c?.comboPrice !== undefined ? String(c.comboPrice) : "",
  );
  const [coverUrl, setCoverUrl] = useState(c?.coverUrl ?? "");
  const [uploadingCover, setUploadingCover] = useState(false);
  const [variantCache, setVariantCache] = useState<Record<string, CachedVariant>>(() => {
    const initial: Record<string, CachedVariant> = {};
    for (const item of c?.items ?? []) {
      initial[item.variantId] = {
        sku: item.variant.sku,
        productTitle: item.variant.product?.titleVi ?? item.variant.nameVi,
        nameVi: item.variant.nameVi,
        price: item.variant.price,
      };
    }
    return initial;
  });
  const [remove, setRemove] = useState(false);
  const [productPage, setProductPage] = useState(1);
  const [variantSearch, setVariantSearch] = useState("");
  const products = useAdminResource(
    () =>
      adminApi.products({
        page: productPage,
        q: variantSearch.trim() || undefined,
      }),
    `combo-products:${productPage}:${variantSearch.trim()}`,
    true,
    { keepPreviousData: true },
  );

  useEffect(() => {
    if (!products.data) return;
    setVariantCache((prev) => {
      const next = { ...prev };
      for (const p of products.data!.data) {
        for (const v of p.variants) {
          next[v.id] = {
            sku: v.sku,
            productTitle: p.titleVi,
            nameVi: v.nameVi,
            price: v.price,
          };
        }
      }
      return next;
    });
  }, [products.data]);

  const retailTotal = useMemo(
    () =>
      items.reduce((sum, item) => {
        const info = item.variantId ? variantCache[item.variantId] : undefined;
        return sum + (info ? info.price * Math.max(0, item.quantity || 0) : 0);
      }, 0),
    [items, variantCache],
  );

  const numericPrice = Number(comboPrice);
  const hasValidPrice = comboPrice !== "" && Number.isFinite(numericPrice) && numericPrice > 0;
  const savingsDiff = retailTotal - numericPrice;
  const savingsPercent =
    retailTotal > 0 && hasValidPrice
      ? Math.round((Math.abs(savingsDiff) / retailTotal) * 100)
      : 0;

  return (
    <Modal
      variant="drawer"
      size="lg"
      open
      title={c ? copy("erp116") : copy("erp118")}
      onClose={() => {
        if (!form.busy) close();
      }}
    >
      <form
        className="erp-form"
        onSubmit={(e) => {
          e.preventDefault();
          const d = new FormData(e.currentTarget);
          void form.run(async () => {
            const titleVi = requireTrimmed(d.get("titleVi"), "Vui lòng nhập tên tiếng Việt.", 255);
            const titleEn = optionalTrimmed(d.get("titleEn"));
            if (titleEn && titleEn.length > 255) failValidation("Tên tiếng Anh tối đa 255 ký tự.");
            const slug = c?.slug ?? (toSlug(titleVi) || toSlug(titleEn ?? ""));
            if (!isValidSlug(slug))
              failValidation("Tên combo cần có chữ cái hoặc số để tạo đường dẫn hợp lệ.");
            const description = optionalTrimmed(d.get("description"));
            if (description && description.length > 10000)
              failValidation("Mô tả tối đa 10.000 ký tự.");
            const cleanCoverUrl = optionalTrimmed(coverUrl);
            if (cleanCoverUrl && !isValidCloudinaryUrl(cleanCoverUrl))
              failValidation("Ảnh bìa phải là URL HTTPS từ res.cloudinary.com.");
            const price = Number(comboPrice);
            if (!Number.isInteger(price) || price < 1 || price > MAX_INT)
              failValidation(`Giá combo phải là số nguyên từ 1 đến ${MAX_INT}.`);
            if (
              !items.length ||
              items.some(
                (it) =>
                  !it.variantId ||
                  !Number.isInteger(it.quantity) ||
                  it.quantity < 1 ||
                  it.quantity > MAX_INT,
              )
            ) {
              failValidation(
                "Mỗi thành phần combo phải chọn biến thể và có số lượng nguyên dương hợp lệ.",
              );
            }
            if (new Set(items.map((it) => it.variantId)).size !== items.length) {
              failValidation("Không được chọn trùng biến thể trong cùng một combo.");
            }
            const body = {
              slug,
              titleVi,
              titleEn,
              description,
              comboPrice: price,
              coverUrl: cleanCoverUrl,
              isPublished: d.has("published"),
              items,
            };
            if (c) await adminApi.updateCombo(c.id, body);
            else await adminApi.createCombo(body);
            saved();
          });
        }}
      >
        <ErpState error={form.error} />
        <div className="erp-grid">
          <Input
            label={copy("erp119")}
            name="titleVi"
            defaultValue={c?.titleVi ?? ""}
            maxLength={255}
            required
          />
          <Input
            label={copy("erp120")}
            name="titleEn"
            defaultValue={c?.titleEn ?? ""}
            maxLength={255}
          />
        </div>
        <div className="erp-section-group">
          <div className="erp-alert-head">
            <div>
              <h4 className="erp-section-title">{copy("erp123")}</h4>
              <small className="ww-muted">{copy("erpComboCoverHint")}</small>
            </div>
            <label className="erp-media-upload">
              <input
                type="file"
                className="ww-input"
                accept="image/jpeg,image/png,image/webp"
                disabled={form.busy || uploadingCover}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (!file) return;
                  setUploadingCover(true);
                  void form
                    .run(async () => {
                      const uploaded = await uploadScopedImage(
                        file,
                        "product",
                        copy("imageFileOnly"),
                      );
                      setCoverUrl(uploaded);
                      emitToast({ message: copy("erpToastSaved"), tone: "celestial" });
                    })
                    .finally(() => setUploadingCover(false));
                }}
              />
            </label>
          </div>
          {coverUrl && (
            <div className="erp-media-card erp-panel">
              <div data-theme="dark" className="ww-media-frame erp-media-thumb">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={coverUrl} alt={c?.titleVi ?? copy("erp118")} />
              </div>
              <div className="erp-actions">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={form.busy || uploadingCover}
                  onClick={() => setCoverUrl("")}
                >
                  {copy("erp200")}
                </Button>
              </div>
            </div>
          )}
        </div>
        <Input
          label={copy("erp121")}
          name="description"
          maxLength={10000}
          defaultValue={c?.description ?? ""}
        />
        <div className="erp-grid erp-combo-price-row">
          <Input
            label={copy("erp122")}
            name="price"
            type="number"
            min={1}
            max={MAX_INT}
            step={1}
            value={comboPrice}
            onChange={(e) => setComboPrice(e.target.value)}
            required
          />
          <div className="erp-panel erp-combo-compare" aria-live="polite">
            <small className="ww-muted">{copy("erpComboRetailEstimate")}</small>
            <strong className="erp-money">
              {retailTotal > 0 ? `${retailTotal.toLocaleString(locale)}đ` : "—"}
            </strong>
            {retailTotal > 0 && hasValidPrice && (
              <StatusBadge
                tone={savingsDiff > 0 ? "celestial" : savingsDiff === 0 ? "gold" : "error"}
              >
                {savingsDiff > 0
                  ? `${copy("erpComboSavings")} ${savingsPercent}% (-${savingsDiff.toLocaleString(locale)}đ)`
                  : savingsDiff === 0
                    ? copy("erpComboEqualPrice")
                    : `${copy("erpComboOverpriced")} ${savingsPercent}% (+${Math.abs(savingsDiff).toLocaleString(locale)}đ)`}
              </StatusBadge>
            )}
          </div>
        </div>
        <label>
          <span>
            <input type="checkbox" name="published" defaultChecked={c?.isPublished} />{" "}
            {copy("erp124")}
          </span>
        </label>
        <div className="erp-alert-head">
          <h3>{copy("erp125")}</h3>
          <input
            type="search"
            className="ww-input"
            style={{ maxWidth: 280 }}
            placeholder={copy("erpComboSearchPlaceholder")}
            aria-label={copy("erpComboSearchPlaceholder")}
            value={variantSearch}
            onChange={(e) => {
              setVariantSearch(e.target.value);
              setProductPage(1);
            }}
          />
        </div>
        <ErpState {...products} />
        {items.map((item, index) => {
          const cached = item.variantId ? variantCache[item.variantId] : undefined;
          const inCurrentPage =
            !!item.variantId &&
            !!products.data?.data.some((p) => p.variants.some((v) => v.id === item.variantId));
          return (
            <div key={index} className="erp-panel erp-form">
              <div className="erp-grid">
                <label>
                  {copy("erp126")} {index + 1}
                  <select
                    className="ww-input"
                    value={item.variantId}
                    required
                    onChange={(e) =>
                      setItems(
                        items.map((v, i) =>
                          i === index ? { ...v, variantId: e.target.value } : v,
                        ),
                      )
                    }
                  >
                    <option value="">{copy("erp127")}</option>
                    {item.variantId && !inCurrentPage && (
                      <option value={item.variantId}>
                        {cached
                          ? `${cached.productTitle} · ${cached.sku} · ${cached.nameVi} (${cached.price.toLocaleString(locale)}đ)`
                          : item.variantId}
                      </option>
                    )}
                    {products.data?.data.flatMap((p) =>
                      p.variants.map((v) => (
                        <option key={v.id} value={v.id}>
                          {p.titleVi} · {v.sku} · {v.nameVi} ({v.price.toLocaleString(locale)}đ)
                        </option>
                      )),
                    )}
                  </select>
                </label>
                <Input
                  label={copy("erp128")}
                  type="number"
                  min={1}
                  max={MAX_INT}
                  step={1}
                  required
                  value={item.quantity}
                  onChange={(e) =>
                    setItems(
                      items.map((v, i) =>
                        i === index ? { ...v, quantity: Number(e.target.value) } : v,
                      ),
                    )
                  }
                />
              </div>
              <div className="erp-actions">
                {cached && (
                  <small className="ww-muted">
                    {cached.sku} · {(cached.price * Math.max(0, item.quantity || 0)).toLocaleString(locale)}đ
                  </small>
                )}
                <Button
                  type="button"
                  variant="secondary"
                  disabled={items.length <= 1}
                  onClick={() => setItems(items.filter((_, i) => i !== index))}
                >
                  {copy("erp129")}
                </Button>
              </div>
            </div>
          );
        })}
        <Pager
          page={productPage}
          onPage={setProductPage}
          total={products.data?.meta?.total ?? 0}
        />
        <div className="erp-actions">
          <Button
            type="button"
            variant="secondary"
            onClick={() => setItems([...items, { variantId: "", quantity: 1 }])}
          >
            {copy("erp130")}
          </Button>
          <Button type="submit" state={form.busy ? "loading" : "default"}>
            {copy("erp131")}
          </Button>
        </div>
        {c && (
          <div className="erp-actions">
            <Button type="button" variant="secondary" onClick={() => setRemove(true)}>
              {copy("erp132")}
            </Button>
            {remove && (
              <Button
                type="button"
                disabled={form.busy}
                onClick={() => {
                  void form.run(async () => {
                    await adminApi.deleteCombo(c.id);
                    saved();
                  });
                }}
              >
                {copy("erp133")}
              </Button>
            )}
          </div>
        )}
      </form>
    </Modal>
  );
}
