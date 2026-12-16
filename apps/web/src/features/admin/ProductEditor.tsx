"use client";
import { useEffect, useMemo, useState } from "react";
import { useLocale } from "@/features/account/AppProviders";
import { useAuthForm } from "@/features/staff/useErp";
import { adminApi } from "@/lib/api/admin.api";
import { uploadSignedMedia } from "@/lib/api/client";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import {
  ErpState,
  ErpTabs,
  StatusBadge,
  stockModeTone,
  type StatusTone,
} from "@/components/admin/ErpUi";
import { useAdminResource } from "./useAdmin";
import type * as C from "@/types/catalog.types";
import type { Locale } from "@/types/common.types";
import type { AdminMediaSignRequest } from "@/types/support.types";
import { emitToast } from "@/lib/toast";
import { HTTPS_URL_PATTERN, MAX_INT, SLUG_PATTERN, failValidation, isValidHttpsUrl, isValidSlug, optionalTrimmed, requireTrimmed } from "@/lib/validation";

type EditorTab = "general" | "variants" | "translations" | "media";
type TranslationDraft = { title: string; shortSummary: string; storyMarkdown: string };

const LOCALES: Locale[] = ["vi", "en", "zh", "ko"];

function toMediaInput(items: C.ProductMedia[]): C.MediaInput[] {
  return items.map(({ mediaType, url, publicId, role, variantId }, index) => ({
    mediaType,
    url,
    publicId,
    role,
    sortOrder: index,
    variantId: variantId ?? null,
  }));
}

function buildTranslationDrafts(
  translations?: C.ProductTranslation[],
): Record<Locale, TranslationDraft> {
  const byLocale = new Map(translations?.map((item) => [item.locale, item]));
  return {
    vi: {
      title: byLocale.get("vi")?.title ?? "",
      shortSummary: byLocale.get("vi")?.shortSummary ?? "",
      storyMarkdown: byLocale.get("vi")?.storyMarkdown ?? "",
    },
    en: {
      title: byLocale.get("en")?.title ?? "",
      shortSummary: byLocale.get("en")?.shortSummary ?? "",
      storyMarkdown: byLocale.get("en")?.storyMarkdown ?? "",
    },
    zh: {
      title: byLocale.get("zh")?.title ?? "",
      shortSummary: byLocale.get("zh")?.shortSummary ?? "",
      storyMarkdown: byLocale.get("zh")?.storyMarkdown ?? "",
    },
    ko: {
      title: byLocale.get("ko")?.title ?? "",
      shortSummary: byLocale.get("ko")?.shortSummary ?? "",
      storyMarkdown: byLocale.get("ko")?.storyMarkdown ?? "",
    },
  };
}

export function ProductEditor({
  id,
  close,
  saved,
}: {
  id: string;
  close: () => void;
  saved: (savedId?: string) => void;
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
  const [tab, setTab] = useState<EditorTab>("general");
  const [pendingAction, setPendingAction] = useState<EditorTab | "close" | null>(
    null,
  );
  const [generalDirty, setGeneralDirty] = useState(false);
  const [variantDirty, setVariantDirty] = useState(false);
  const [locale, setLocale] = useState<Locale>("vi");
  const [translationDrafts, setTranslationDrafts] = useState<
    Record<Locale, TranslationDraft>
  >(() => buildTranslationDrafts());
  const [variant, setVariant] = useState<C.ProductVariant | "new" | null>(null);
  const [deleting, setDeleting] = useState(false);

  const savedDrafts = useMemo(
    () => buildTranslationDrafts(current?.translations),
    [current?.translations],
  );

  useEffect(() => {
    setTranslationDrafts(savedDrafts);
  }, [savedDrafts]);

  const dirtyLocales = useMemo(
    () =>
      new Set(
        LOCALES.filter((loc) => {
          const d = translationDrafts[loc];
          const s = savedDrafts[loc];
          return (
            d.title !== s.title ||
            d.shortSummary !== s.shortSummary ||
            d.storyMarkdown !== s.storyMarkdown
          );
        }),
      ),
    [translationDrafts, savedDrafts],
  );

  const activeDirty =
    (tab === "general" && generalDirty) ||
    (tab === "variants" && variantDirty) ||
    (tab === "translations" && dirtyLocales.size > 0);

  const requestTabChange = (nextTab: EditorTab) => {
    if (nextTab === tab) return;
    if (activeDirty) {
      setPendingAction(nextTab);
      return;
    }
    setPendingAction(null);
    setTab(nextTab);
  };

  const requestClose = () => {
    if (form.busy) return;
    if (activeDirty) {
      setPendingAction("close");
      return;
    }
    close();
  };

  const confirmDiscard = () => {
    const action = pendingAction;
    setPendingAction(null);
    setGeneralDirty(false);
    setVariantDirty(false);
    setTranslationDrafts(savedDrafts);
    if (action === "close") {
      close();
      return;
    }
    if (action) {
      if (action !== "variants") setVariant(null);
      setTab(action);
    }
  };

  const refresh = async () => {
    const next = (await adminApi.detail("products", current?.id ?? id)).data;
    setProduct(next);
    saved(next.id);
  };

  const run = (action: () => Promise<unknown>) => {
    void form.run(async () => {
      await action();
      await refresh();
      form.setSuccess(copy("erp172"));
      emitToast({ message: copy("erp172"), tone: "celestial" });
    });
  };

  const newProduct = id === "new" && !current;
  const sortedMedia = useMemo(
    () => [...(current?.media ?? [])].sort((a, b) => a.sortOrder - b.sortOrder),
    [current?.media],
  );

  const updateMedia = (nextItems: C.ProductMedia[]) => {
    if (!current) return;
    run(() => adminApi.media(current.id, toMediaInput(nextItems)));
  };

  const savedTranslationMap = new Map(
    current?.translations.map((item) => [item.locale, item]),
  );

  return (
    <Modal
      size="xl"
      open
      title={
        newProduct ? copy("erp173") : (current?.titleVi ?? copy("erp159"))
      }
      onClose={requestClose}
    >
      <div className="erp-form erp-editor">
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
              <Button
                type="button"
                variant="secondary"
                onClick={() => setPendingAction(null)}
              >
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
                  if (!isValidSlug(slug)) failValidation("Slug chỉ gồm chữ thường a-z, số 0-9 và dấu gạch ngang.");
                  const titleVi = requireTrimmed(d.get("titleVi"), "Vui lòng nhập tên tiếng Việt.", 255);
                  const titleEn = requireTrimmed(d.get("titleEn"), "Vui lòng nhập tên tiếng Anh.", 255);
                  const publisher = optionalTrimmed(d.get("publisher"));
                  const author = optionalTrimmed(d.get("author"));
                  const illustrator = optionalTrimmed(d.get("illustrator"));
                  if ((publisher && publisher.length > 255) || (author && author.length > 255) || (illustrator && illustrator.length > 255)) {
                    failValidation("Nhà xuất bản, tác giả, họa sĩ tối đa 255 ký tự.");
                  }
                  const freeGuidebookUrl = optionalTrimmed(d.get("freeGuidebookUrl"));
                  if (freeGuidebookUrl && !isValidHttpsUrl(freeGuidebookUrl)) {
                    failValidation("Đường dẫn sách hướng dẫn phải là URL HTTPS hợp lệ.");
                  }
                  const isPublished = d.has("isPublished");
                  if (isPublished && (!current || current.media.length < 3 || current.media.length > 100 || !current.variants.some((item) => item.isActive))) {
                    failValidation("Sản phẩm mở bán cần 3–100 media và ít nhất một biến thể đang hoạt động.");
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
                    <input
                      type="checkbox"
                      name="isOwnBrand"
                      defaultChecked={current?.isOwnBrand}
                    />{" "}
                    {copy("erp183")}
                  </span>
                </label>
                <label>
                  <span>
                    <input
                      type="checkbox"
                      name="isPublished"
                      defaultChecked={current?.isPublished}
                    />{" "}
                    {copy("erp184")}
                  </span>
                </label>
              </div>

              <div className="erp-actions">
                <Button type="submit" state={form.busy ? "loading" : "default"}>
                  {copy("erp185")}
                </Button>
                {current && !deleting && (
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
                  <Button
                    variant="secondary"
                    onClick={() => setDeleting(false)}
                  >
                    {copy("erp204")}
                  </Button>
                </div>
              </div>
            )}
          </>
        )}

        {current && tab === "variants" && (
          <div className="erp-form">
            <div className="erp-alert-head">
              <h3 className="text-xl">{copy("erp186")}</h3>
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  setVariant("new");
                  setVariantDirty(false);
                }}
              >
                {copy("erp188")}
              </Button>
            </div>
            <div className="erp-table-wrap">
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>{copy("erp54")}</th>
                    <th>{copy("erp126")}</th>
                    <th>{copy("erp169")}</th>
                    <th>{copy("erp214")}</th>
                    <th>{copy("erp74")}</th>
                    <th>{copy("erp75")}</th>
                  </tr>
                </thead>
                <tbody>
                  {current.variants.map((v) => (
                    <tr key={v.id}>
                      <td>{v.sku}</td>
                      <td>
                        {v.nameVi}
                        {v.nameEn && (
                          <>
                            <br />
                            <small className="ww-muted">{v.nameEn}</small>
                          </>
                        )}
                      </td>
                      <td>
                        <StatusBadge
                          tone={
                            v.stockQuantity <= 0
                              ? "error"
                              : v.stockQuantity <= v.lowStockThreshold
                                ? "rose"
                                : "celestial"
                          }
                        >
                          {v.stockQuantity} (≤ {v.lowStockThreshold})
                        </StatusBadge>
                      </td>
                      <td className="erp-money">
                        {v.price.toLocaleString(uiLocale)}đ
                        {v.salePrice !== null && (
                          <>
                            <br />
                            <small className="ww-muted">
                              {v.salePrice.toLocaleString(uiLocale)}đ
                            </small>
                          </>
                        )}
                      </td>
                      <td>
                        <div className="erp-status-stack">
                          <StatusBadge tone={v.isActive ? "celestial" : "rose"}>
                            {v.isActive ? copy("erp89") : copy("erp239")}
                          </StatusBadge>
                          <StatusBadge tone={stockModeTone(v.stockMode)}>
                            {label(v.stockMode)}
                          </StatusBadge>
                        </div>
                      </td>
                      <td>
                        <Button
                          type="button"
                          variant="secondary"
                          onClick={() => {
                            setVariant(v);
                            setVariantDirty(false);
                          }}
                        >
                          {copy("erp187")}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!current.variants.length && (
                <p className="erp-panel">{copy("erp171")}</p>
              )}
            </div>
            {variant && (
              <VariantForm
                key={typeof variant === "string" ? "new" : variant.id}
                productId={current.id}
                variant={variant}
                onDirtyChange={setVariantDirty}
                onCancel={() => {
                  setVariant(null);
                  setVariantDirty(false);
                }}
                saved={() => {
                  setVariant(null);
                  setVariantDirty(false);
                  void refresh();
                }}
              />
            )}
          </div>
        )}

        {current && tab === "translations" && (
          <div className="erp-form">
            <div className="erp-alert-head">
              <h3 className="text-xl">{copy("erp189")}</h3>
              <div className="erp-actions">
                <StatusBadge
                  tone={savedTranslationMap.has(locale) ? "celestial" : "neutral"}
                >
                  {savedTranslationMap.has(locale)
                    ? copy("erpTranslated")
                    : copy("erpUntranslated")}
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
                const dotTone: StatusTone = hasUnsaved
                  ? "gold"
                  : hasSaved
                    ? "celestial"
                    : "neutral";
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
                  if (shortSummary && shortSummary.length > 2000) failValidation("Tóm tắt ngắn tối đa 2000 ký tự.");
                  const storyMarkdown = optionalTrimmed(draft.storyMarkdown);
                  if (storyMarkdown && storyMarkdown.length > 100000) failValidation("Nội dung câu chuyện tối đa 100.000 ký tự.");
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
                  onClick={() =>
                    run(() => adminApi.deleteTranslation(current.id, locale))
                  }
                >
                  {copy("erp195")} {locale}
                </Button>
              </div>
            </form>
          </div>
        )}

        {current && tab === "media" && (
          <div className="erp-form">
            <div className="erp-alert-head">
              <div>
                <h3 className="text-xl">{copy("erp196")}</h3>
                <p className="ww-muted">
                  {current.media.length}
                  {copy("erp197")}
                </p>
              </div>
              <label className="erp-media-upload">
                {copy("erp198")}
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
                      const nextMedia: C.MediaInput[] = [
                        ...toMediaInput(sortedMedia),
                        {
                          mediaType:
                            signature.resourceType === "video"
                              ? "VIDEO"
                              : "IMAGE",
                          url,
                          publicId: `${signature.params.folder}/${signature.params.public_id}`,
                          role: sortedMedia.length ? "GALLERY" : "COVER",
                          sortOrder: sortedMedia.length,
                          variantId: null,
                        },
                      ];
                      await adminApi.media(current.id, nextMedia);
                    });
                    e.target.value = "";
                  }}
                />
              </label>
            </div>

            {sortedMedia.length ? (
              <div className="erp-media-grid">
                {sortedMedia.map((m, index) => (
                  <article className="erp-panel erp-media-card" key={m.id}>
                    <div
                      data-theme="dark"
                      className="ww-media-frame erp-media-thumb"
                    >
                      {m.mediaType === "VIDEO" ? (
                        <video src={m.url} controls muted playsInline preload="metadata" />
                      ) : (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={m.url}
                          alt={`${current.titleVi} #${index + 1}`}
                        />
                      )}
                    </div>
                    <div className="erp-media-meta">
                      <StatusBadge tone={m.role === "COVER" ? "gold" : "celestial"}>
                        {label(m.role)}
                      </StatusBadge>
                      <small className="ww-muted">
                        #{index + 1} · {label(m.mediaType)}
                      </small>
                    </div>
                    <label>
                      <small>{copy("erpMediaAssignVariant")}</small>
                      <select
                        className="ww-input"
                        disabled={form.busy}
                        value={m.variantId ?? ""}
                        onChange={(e) => {
                          const variantId = e.target.value || null;
                          updateMedia(
                            sortedMedia.map((item) =>
                              item.id === m.id ? { ...item, variantId } : item,
                            ),
                          );
                        }}
                      >
                        <option value="">{copy("erpMediaVariantAll")}</option>
                        {current.variants.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.sku} · {v.nameVi}
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className="erp-actions">
                      {m.mediaType === "IMAGE" && (
                        <Button
                          type="button"
                          variant="secondary"
                          disabled={form.busy || m.role === "COVER"}
                          onClick={() => {
                            updateMedia(
                              sortedMedia.map((item) => {
                                if (item.id === m.id)
                                  return { ...item, role: "COVER" as const };
                                if (item.role === "COVER")
                                  return { ...item, role: "GALLERY" as const };
                                return item;
                              }),
                            );
                          }}
                        >
                          {copy("erpMediaSetCover")}
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant="secondary"
                        disabled={form.busy || index === 0}
                        aria-label={copy("erpMediaMoveUp")}
                        onClick={() => {
                          const next = [...sortedMedia];
                          [next[index - 1], next[index]] = [
                            next[index],
                            next[index - 1],
                          ];
                          updateMedia(next);
                        }}
                      >
                        ↑
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        disabled={form.busy || index === sortedMedia.length - 1}
                        aria-label={copy("erpMediaMoveDown")}
                        onClick={() => {
                          const next = [...sortedMedia];
                          [next[index], next[index + 1]] = [
                            next[index + 1],
                            next[index],
                          ];
                          updateMedia(next);
                        }}
                      >
                        ↓
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        disabled={form.busy}
                        onClick={() =>
                          updateMedia(
                            sortedMedia.filter((item) => item.id !== m.id),
                          )
                        }
                      >
                        {copy("erp200")}
                      </Button>
                      <a
                        className="ww-text-link"
                        href={m.url}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {copy("erpMediaOpen")}
                      </a>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <p className="erp-panel ww-muted">{copy("erpMediaEmpty")}</p>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}

function VariantForm({
  productId,
  variant,
  onDirtyChange,
  onCancel,
  saved,
}: {
  productId: string;
  variant: C.ProductVariant | "new";
  onDirtyChange: (dirty: boolean) => void;
  onCancel: () => void;
  saved: () => void;
}) {
  const { t: copy, label } = useLocale();
  const v = variant === "new" ? undefined : variant;
  const form = useAuthForm();
  const [remove, setRemove] = useState(false);
  const [allowOrder, setAllowOrder] = useState(v?.allowOrder ?? false);
  const [isPreOrder, setIsPreOrder] = useState(v?.isPreOrder ?? false);

  const localDateTime = (value?: string | null) =>
    value
      ? new Date(
          new Date(value).getTime() - new Date(value).getTimezoneOffset() * 60000,
        )
          .toISOString()
          .slice(0, 16)
      : "";

  return (
    <div className="erp-panel erp-form">
      <div className="erp-alert-head">
        <h3>{v ? copy("erp205") : copy("erp206")}</h3>
        <Button type="button" variant="secondary" onClick={onCancel}>
          {copy("erp315")}
        </Button>
      </div>
      <ErpState error={form.error} />
      <form
        className="erp-form"
        onChange={() => onDirtyChange(true)}
        onSubmit={(e) => {
          e.preventDefault();
          const d = new FormData(e.currentTarget);
          void form.run(async () => {
            const sku = requireTrimmed(d.get("sku"), "Vui lòng nhập mã SKU.", 255);
            if (/[\r\n\t]/.test(sku)) failValidation("SKU không được chứa ký tự xuống dòng hoặc tab.");
            const slug = requireTrimmed(d.get("slug"), "Vui lòng nhập slug biến thể.", 200);
            if (!isValidSlug(slug)) failValidation("Slug biến thể chỉ gồm chữ thường a-z, số 0-9 và dấu gạch ngang.");
            const nameVi = requireTrimmed(d.get("nameVi"), "Vui lòng nhập tên phiên bản tiếng Việt.", 255);
            const price = Number(d.get("price"));
            if (!Number.isInteger(price) || price < 1 || price > MAX_INT) failValidation(`Giá bán phải là số nguyên từ 1 đến ${MAX_INT}.`);
            const salePrice = d.get("salePrice") ? Number(d.get("salePrice")) : null;
            if (salePrice !== null && (!Number.isInteger(salePrice) || salePrice < 1 || salePrice >= price)) {
              failValidation("Giá sale phải là số nguyên dương và thấp hơn giá gốc.");
            }
            const saleStartRaw = String(d.get("saleStartAt") ?? "").trim();
            const saleEndRaw = String(d.get("saleEndAt") ?? "").trim();
            const saleStartAt = saleStartRaw ? new Date(saleStartRaw).toISOString() : null;
            const saleEndAt = saleEndRaw ? new Date(saleEndRaw).toISOString() : null;
            if (saleStartAt && saleEndAt && new Date(saleStartAt) >= new Date(saleEndAt)) {
              failValidation("Thời gian kết thúc giảm giá phải sau thời gian bắt đầu.");
            }
            const etaText = optionalTrimmed(d.get("etaText"));
            if ((allowOrder || isPreOrder) && !etaText) {
              failValidation("Biến thể Order hoặc Pre-order bắt buộc có thông tin ETA.");
            }
            const lowStockThreshold = Number(d.get("lowStockThreshold"));
            if (!Number.isInteger(lowStockThreshold) || lowStockThreshold < 0 || lowStockThreshold > MAX_INT) {
              failValidation("Ngưỡng cảnh báo tồn thấp phải là số nguyên không âm.");
            }
            const cardCount = d.get("cardCount") ? Number(d.get("cardCount")) : null;
            if (cardCount !== null && (!Number.isInteger(cardCount) || cardCount < 1 || cardCount > MAX_INT)) {
              failValidation("Số lá bài phải là số nguyên dương.");
            }
            const body: C.VariantCreateInput = {
              sku,
              slug,
              nameVi,
              nameEn: optionalTrimmed(d.get("nameEn")),
              price,
              salePrice,
              saleStartAt,
              saleEndAt,
              allowOrder,
              isPreOrder,
              isActive: d.has("isActive"),
              etaText,
              etaDate: d.get("etaDate") ? String(d.get("etaDate")) : null,
              lowStockThreshold,
              isLimited: d.has("isLimited"),
              cardCount,
              cardSizeMm: optionalTrimmed(d.get("cardSizeMm")),
              paperGsm: optionalTrimmed(d.get("paperGsm")),
              cardFinish: optionalTrimmed(d.get("cardFinish")),
              edgeFinish: optionalTrimmed(d.get("edgeFinish")),
              boxType: optionalTrimmed(d.get("boxType")),
              guidebookType: d.get("guidebookType") as C.GuidebookType,
              guidebookLang: optionalTrimmed(d.get("guidebookLang")),
            };
            if (v) await adminApi.updateVariant(productId, v.id, body);
            else {
              const stockQuantity = Number(d.get("stockQuantity"));
              if (!Number.isInteger(stockQuantity) || stockQuantity < 0 || stockQuantity > MAX_INT) {
                failValidation("Tồn kho ban đầu phải là số nguyên không âm.");
              }
              await adminApi.createVariant(productId, {
                ...body,
                stockQuantity,
              });
            }
            saved();
          });
        }}
      >
        <div className="erp-grid">
          <Input
            name="sku"
            label={copy("erp54")}
            defaultValue={v?.sku ?? ""}
            maxLength={255}
            required
          />
          <Input
            name="slug"
            label={copy("erp207")}
            defaultValue={v?.slug ?? ""}
            pattern={SLUG_PATTERN}
            maxLength={200}
            required
          />
        </div>
        <div className="erp-grid">
          <Input
            name="nameVi"
            label={copy("erp119")}
            defaultValue={v?.nameVi ?? ""}
            maxLength={255}
            required
          />
          <Input
            name="nameEn"
            label={copy("erp120")}
            maxLength={255}
            defaultValue={v?.nameEn ?? ""}
          />
        </div>
        <div className="erp-grid">
          <Input
            label={copy("erp214")}
            name="price"
            type="number"
            min={1}
            max={MAX_INT}
            step={1}
            defaultValue={v?.price}
            required
          />
          <Input
            label={copy("erp215")}
            name="salePrice"
            type="number"
            min={1}
            max={MAX_INT}
            step={1}
            defaultValue={v?.salePrice ?? ""}
          />
        </div>
        <div className="erp-grid">
          <Input
            label={copy("erp217")}
            name="saleStartAt"
            type="datetime-local"
            defaultValue={localDateTime(v?.saleStartAt)}
          />
          <Input
            label={copy("erp216")}
            name="saleEndAt"
            type="datetime-local"
            defaultValue={localDateTime(v?.saleEndAt)}
          />
        </div>
        <div className="erp-grid">
          <Input
            name="etaText"
            label={copy("erp170")}
            maxLength={255}
            required={allowOrder || isPreOrder}
            defaultValue={v?.etaText ?? ""}
          />
          <Input
            label={copy("erp218")}
            name="etaDate"
            type="date"
            defaultValue={v?.etaDate?.slice(0, 10) ?? ""}
          />
        </div>
        <div className="erp-grid">
          <Input
            label={copy("erp219")}
            name="lowStockThreshold"
            type="number"
            min={0}
            max={MAX_INT}
            step={1}
            defaultValue={v?.lowStockThreshold ?? 0}
            required
          />
          {!v ? (
            <Input
              label={copy("erp223")}
              name="stockQuantity"
              type="number"
              min={0}
              max={MAX_INT}
              step={1}
              defaultValue={0}
              required
            />
          ) : (
            <Input
              label={copy("erp220")}
              name="cardCount"
              type="number"
              min={1}
              max={MAX_INT}
              step={1}
              defaultValue={v?.cardCount ?? ""}
            />
          )}
        </div>
        <div className="erp-grid">
          {!v && (
            <Input
              label={copy("erp220")}
              name="cardCount"
              type="number"
              min={1}
              max={MAX_INT}
              step={1}
              defaultValue=""
            />
          )}
          <Input
            name="cardSizeMm"
            label={copy("erp208")}
            maxLength={255}
            defaultValue={v?.cardSizeMm ?? ""}
          />
          <Input
            name="paperGsm"
            label={copy("erp209")}
            maxLength={255}
            defaultValue={v?.paperGsm ?? ""}
          />
        </div>
        <div className="erp-grid">
          <Input
            name="cardFinish"
            label={copy("erp210")}
            maxLength={255}
            defaultValue={v?.cardFinish ?? ""}
          />
          <Input
            name="edgeFinish"
            label={copy("erp211")}
            maxLength={255}
            defaultValue={v?.edgeFinish ?? ""}
          />
        </div>
        <div className="erp-grid">
          <Input
            name="boxType"
            label={copy("erp212")}
            maxLength={255}
            defaultValue={v?.boxType ?? ""}
          />
          <label>
            {copy("erp221")}
            <select
              className="ww-input"
              name="guidebookType"
              defaultValue={v?.guidebookType ?? "NONE"}
            >
              {["PRINTED", "QR_PDF", "NONE"].map((x) => (
                <option key={x} value={x}>
                  {label(x)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <Input
          name="guidebookLang"
          label={copy("erp213")}
          maxLength={255}
          defaultValue={v?.guidebookLang ?? ""}
        />
        <div className="erp-actions">
          <label>
            <span>
              <input
                name="allowOrder"
                type="checkbox"
                checked={allowOrder}
                onChange={(e) => setAllowOrder(e.target.checked)}
              />{" "}
              {copy("allowIncoming")}
            </span>
          </label>
          <label>
            <span>
              <input
                name="isPreOrder"
                type="checkbox"
                checked={isPreOrder}
                onChange={(e) => setIsPreOrder(e.target.checked)}
              />{" "}
              {copy("PRE_ORDER")}
            </span>
          </label>
          {(["isActive", "isLimited"] as const).map((name, i) => (
            <label key={name}>
              <span>
                <input
                  name={name}
                  type="checkbox"
                  defaultChecked={v?.[name] ?? name === "isActive"}
                />{" "}
                {[copy("erp89"), copy("erp222")][i]}
              </span>
            </label>
          ))}
        </div>
        <div className="erp-actions">
          <Button type="submit" state={form.busy ? "loading" : "default"}>
            {copy("erp224")}
          </Button>
        </div>
      </form>
      {v && (
        <div className="erp-panel erp-form">
          <h4>{copy("erpVariantStockSection")}</h4>
          <p className="ww-muted">
            {copy("erp225")} {v.stockQuantity}
            {copy("erp226")}
          </p>
          <form
            className="erp-form"
            onChange={() => onDirtyChange(true)}
            onSubmit={(e) => {
              e.preventDefault();
              const d = new FormData(e.currentTarget);
              void form.run(async () => {
                const delta = Number(d.get("delta"));
                const nextStock = v.stockQuantity + delta;
                if (!Number.isInteger(delta) || delta === 0 || nextStock < 0 || nextStock > MAX_INT) {
                  failValidation(`Mức điều chỉnh tồn kho phải là số nguyên khác 0 và giữ tồn trong khoảng 0–${MAX_INT}.`);
                }
                const reason = requireTrimmed(d.get("reason"), "Vui lòng nhập lý do điều chỉnh tồn kho.", 1000);
                await adminApi.adjustInventory({
                  variantId: v.id,
                  delta,
                  reason,
                });
                saved();
              });
            }}
          >
            <div className="erp-grid">
              <Input
                label={copy("erp227")}
                name="delta"
                type="number"
                min={-v.stockQuantity}
                max={MAX_INT - v.stockQuantity}
                step={1}
                required
              />
              <Input label={copy("erp228")} name="reason" maxLength={1000} required />
            </div>
            <div className="erp-actions">
              <Button type="submit" disabled={form.busy}>
                {copy("erp229")}
              </Button>
              <Button
                type="button"
                variant="secondary"
                onClick={() => setRemove(true)}
              >
                {copy("erp230")}
              </Button>
              {remove && (
                <Button
                  type="button"
                  disabled={form.busy}
                  onClick={() => {
                    void form.run(async () => {
                      await adminApi.deleteVariant(productId, v.id);
                      saved();
                    });
                  }}
                >
                  {copy("erp202")}
                </Button>
              )}
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
