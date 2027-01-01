"use client";
import { useEffect, useMemo, useState } from "react";
import { useLocale } from "@/features/account/AppProviders";
import { useAuthForm } from "@/features/staff/useErp";
import { adminApi } from "@/lib/api/admin.api";
import { useAdminResource } from "../useAdmin";
import type * as C from "@/types/catalog.types";
import type { Locale } from "@/types/common.types";
import { emitToast } from "@/lib/toast";
import {
  EditorTab,
  TranslationDraft,
  LOCALES,
  toMediaInput,
  buildTranslationDrafts,
} from "./productEditor.helpers";
export interface ProductEditorProps {
  id: string;
  close: () => void;
  saved: (savedId?: string) => void;
  onSwitchProduct?: (nextId: string) => void;
}
export function useProductEditor({ id, close, saved }: ProductEditorProps) {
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
  const [pendingAction, setPendingAction] = useState<EditorTab | "close" | null>(null);
  const [generalDirty, setGeneralDirty] = useState(false);
  const [variantDirty, setVariantDirty] = useState(false);
  const [locale, setLocale] = useState<Locale>("vi");
  const [translationDrafts, setTranslationDrafts] = useState<Record<Locale, TranslationDraft>>(() =>
    buildTranslationDrafts(),
  );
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
  const savedTranslationMap = new Map(current?.translations.map((item) => [item.locale, item]));
  return {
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
    savedDrafts,
    dirtyLocales,
    activeDirty,
    requestTabChange,
    requestClose,
    confirmDiscard,
    refresh,
    run,
    newProduct,
    sortedMedia,
    updateMedia,
    savedTranslationMap,
  };
}
export type ProductEditorContext = ReturnType<typeof useProductEditor>;
