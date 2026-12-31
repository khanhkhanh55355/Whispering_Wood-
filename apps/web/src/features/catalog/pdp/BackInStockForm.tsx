"use client";
import { useEffect, useState } from "react";
import { useAccount, useLocale } from "@/features/account/AppProviders";
import { catalogApi } from "@/lib/api/catalog.api";
import { Honeypot } from "@/components/ui/Honeypot";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { emitToast } from "@/lib/toast";
import { isValidEmail } from "@/lib/validation";

export function BackInStockForm({ variantId }: { variantId: string }) {
  const { user } = useAccount();
  const { t, locale, errorText } = useLocale();
  const [email, setEmail] = useState(user?.email ?? "");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    setDone(false);
    setError(null);
  }, [variantId]);

  return (
    <section className="ww-panel ww-stack ww-restock-box" aria-label={t("backInStockTitle")}>
      <h3>{t("backInStockTitle")}</h3>
      <p className="ww-muted">{t("backInStockHint")}</p>
      {done ? (
        <p className="ww-notice" role="status">
          {t("backInStockDone")}
        </p>
      ) : (
        <form
          className="ww-inline-form"
          onSubmit={(event) => {
            event.preventDefault();
            if (new FormData(event.currentTarget).get("website")) return;
            const trimmed = email.trim().toLowerCase();
            if (!isValidEmail(trimmed)) {
              setError(new Error(t("invalidFields")));
              return;
            }
            setBusy(true);
            setError(null);
            void catalogApi
              .subscribeBackInStock(variantId, { email: trimmed, locale })
              .then(() => {
                setDone(true);
                emitToast({ message: t("backInStockDone"), tone: "celestial" });
              })
              .catch((err) => setError(err as Error))
              .finally(() => setBusy(false));
          }}
        >
          <Honeypot />
          <Input
            label={t("email")}
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            maxLength={254}
          />
          <Button type="submit" state={busy ? "loading" : "default"}>
            {t("backInStockSubmit")}
          </Button>
        </form>
      )}
      {error && (
        <p className="ww-error" role="alert">
          {errorText(error)}
        </p>
      )}
    </section>
  );
}
