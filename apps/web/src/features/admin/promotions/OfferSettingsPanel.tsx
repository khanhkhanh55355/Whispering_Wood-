"use client";
import { useLocale } from "@/features/account/AppProviders";
import { useState } from "react";
import { adminApi } from "@/lib/api/admin.api";
import { emitToast } from "@/lib/toast";
import { useAuthForm } from "@/features/staff/useErp";
import { ErpState } from "@/components/admin/ErpUi";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { MAX_INT, failValidation } from "@/lib/validation";
import type { BirthdayOffer, BirthdayShopOffer, StoreSetting } from "@/types/catalog.types";

export function DiscountFields({
  offer,
}: {
  offer?: {
    discountType: string;
    discountValue: number;
    maxDiscount?: number | null;
  };
}) {
  const { t: copy } = useLocale();
  const [discountType, setDiscountType] = useState(offer?.discountType ?? "PERCENT");
  const isPercent = discountType === "PERCENT";
  return (
    <>
      <label>
        {copy("erp256")}
        <select
          className="ww-input"
          name="type"
          value={discountType}
          onChange={(e) => setDiscountType(e.target.value)}
        >
          <option value="PERCENT">{copy("erp257")}</option>
          <option value="FIXED">{copy("erp258")}</option>
        </select>
      </label>
      <Input
        label={copy("erp259")}
        name="value"
        type="number"
        min={1}
        max={isPercent ? 100 : MAX_INT}
        step={1}
        defaultValue={offer?.discountValue}
        required
      />
      <Input
        label={copy("erp260")}
        name="max"
        type="number"
        min={1}
        max={MAX_INT}
        step={1}
        defaultValue={offer?.maxDiscount ?? ""}
        required={isPercent}
      />
    </>
  );
}

export function OfferSettings({ settings, saved }: { settings: StoreSetting; saved: () => void }) {
  const { t: copy } = useLocale();
  const form = useAuthForm();
  return (
    <section className="erp-form">
      <h2 className="text-2xl">{copy("erp261")}</h2>
      <ErpState error={form.error} />
      <form
        className="erp-panel erp-form"
        onSubmit={(e) => {
          e.preventDefault();
          const d = new FormData(e.currentTarget);
          void form.run(async () => {
            const rawCap = String(d.get("cap") ?? "").trim();
            const nextCap = rawCap !== "" ? Number(rawCap) : null;
            await adminApi.updateSettings({
              maxOrderDiscountPercent: nextCap,
            });
            const message =
              nextCap !== null && nextCap > 0
                ? copy("erpDiscountCapSaved").replace("{n}", String(nextCap))
                : copy("erpDiscountCapDisabled");
            form.setSuccess(message);
            emitToast({ message, tone: "celestial" });
            saved();
          });
        }}
      >
        <Input
          key={settings.updatedAt}
          label={copy("erp262")}
          name="cap"
          type="number"
          min={0}
          max={99}
          step={1}
          defaultValue={settings.maxOrderDiscountPercent ?? ""}
        />
        {form.success && (
          <p role="status" className="ww-success">
            {form.success}
          </p>
        )}
        <Button type="submit" state={form.busy ? "loading" : "default"}>
          {copy("erp263")}
        </Button>
      </form>
      <div className="erp-grid erp-grid-start">
        {(["birthdayUserOffer", "birthdayShopOffer"] as const).map((key, index) => (
          <BirthdayForm
            key={key}
            name={index ? copy("erp264") : copy("erp265")}
            showPerUserLimit={key === "birthdayShopOffer"}
            offer={settings[key]}
            saved={async (offer) => {
              await adminApi.updateSettings({ [key]: offer });
              saved();
            }}
          />
        ))}
      </div>
    </section>
  );
}

export function BirthdayForm({
  name,
  showPerUserLimit = false,
  offer,
  saved,
}: {
  name: string;
  showPerUserLimit?: boolean;
  offer: BirthdayShopOffer | null;
  saved: (offer: BirthdayOffer | BirthdayShopOffer | null) => Promise<void>;
}) {
  const { t: copy } = useLocale();
  const form = useAuthForm();
  const [enabled, setEnabled] = useState(!!offer);
  return (
    <form
      className="erp-panel erp-form"
      onSubmit={(e) => {
        e.preventDefault();
        const d = new FormData(e.currentTarget);
        void form.run(async () => {
          if (!enabled) {
            await saved(null);
            const message = copy("erpBirthdayOfferSaved").replace("{name}", name);
            form.setSuccess(message);
            emitToast({ message, tone: "celestial" });
            return;
          }
          const discountType = d.get("type") as "PERCENT" | "FIXED";
          const discountValue = Number(d.get("value"));
          const maxDiscount = d.get("max") ? Number(d.get("max")) : null;
          if (
            !Number.isInteger(discountValue) ||
            discountValue < 1 ||
            discountValue > (discountType === "PERCENT" ? 100 : MAX_INT)
          ) {
            failValidation(
              discountType === "PERCENT"
                ? "Phần trăm giảm phải từ 1 đến 100."
                : `Mức giảm phải từ 1 đến ${MAX_INT}.`,
            );
          }
          if (
            discountType === "PERCENT" &&
            (!maxDiscount ||
              !Number.isInteger(maxDiscount) ||
              maxDiscount < 1 ||
              maxDiscount > MAX_INT)
          ) {
            failValidation("Ưu đãi giảm theo % bắt buộc có mức giảm tối đa.");
          }
          const minOrderValue = Number(d.get("min"));
          if (!Number.isInteger(minOrderValue) || minOrderValue < 0 || minOrderValue > MAX_INT)
            failValidation("Giá trị đơn tối thiểu không hợp lệ.");
          const daysBefore = Number(d.get("before"));
          const daysAfter = Number(d.get("after"));
          if (
            !Number.isInteger(daysBefore) ||
            daysBefore < 0 ||
            daysBefore > 366 ||
            !Number.isInteger(daysAfter) ||
            daysAfter < 0 ||
            daysAfter > 366
          ) {
            failValidation("Số ngày trước/sau sinh nhật phải từ 0 đến 366.");
          }
          const perUserLimit = showPerUserLimit ? Number(d.get("perUserLimit") || 1) : undefined;
          if (showPerUserLimit && (!Number.isInteger(perUserLimit) || perUserLimit! < 1 || perUserLimit! > MAX_INT)) {
            failValidation("Lượt dùng mỗi thành viên phải là số nguyên dương.");
          }
          await saved({
            discountType,
            discountValue,
            maxDiscount,
            minOrderValue,
            daysBefore,
            daysAfter,
            ...(showPerUserLimit ? { perUserLimit } : {}),
          });
          const message = copy("erpBirthdayOfferSaved").replace("{name}", name);
          form.setSuccess(message);
          emitToast({ message, tone: "celestial" });
        });
      }}
    >
      <h3 className="text-xl">{name}</h3>
      <label>
        <span>
          <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />{" "}
          {copy("erp266")}
        </span>
      </label>
      {enabled && (
        <>
          <DiscountFields offer={offer ?? undefined} />
          <Input
            label={copy("erp236")}
            name="min"
            type="number"
            min={0}
            max={MAX_INT}
            step={1}
            defaultValue={offer?.minOrderValue}
            required
          />
          <Input
            label={copy("erp267")}
            name="before"
            type="number"
            min={0}
            max={366}
            step={1}
            defaultValue={offer?.daysBefore}
            required
          />
          <Input
            label={copy("erp268")}
            name="after"
            type="number"
            min={0}
            max={366}
            step={1}
            defaultValue={offer?.daysAfter}
            required
          />
          {showPerUserLimit && (
            <Input
              label={copy("perUserLimit")}
              name="perUserLimit"
              type="number"
              min={1}
              max={MAX_INT}
              step={1}
              defaultValue={offer?.perUserLimit ?? 1}
              required
            />
          )}
        </>
      )}
      <ErpState error={form.error} />
      {form.success && (
        <p role="status" className="ww-success">
          {form.success}
        </p>
      )}
      <Button type="submit" state={form.busy ? "loading" : "default"}>
        {copy("erp269")} {name}
      </Button>
    </form>
  );
}
