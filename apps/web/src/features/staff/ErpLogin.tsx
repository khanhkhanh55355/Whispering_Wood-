"use client";
import { useState } from "react";
import { useLocale } from "@/features/account/AppProviders";
import { useRouter } from "next/navigation";
import { useAccount } from "@/features/account/AppProviders";
import { useAuthForm, validPassword } from "@/features/account/useAuthForm";
import { authApi } from "@/lib/api/auth.api";
import { AppError } from "@/lib/api/client";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { ErpState } from "@/components/admin/ErpUi";
import { isValidEmail, failValidation } from "@/lib/validation";
export function ErpLogin() {
  const { t: copy } = useLocale();
  const { user, acceptSession } = useAccount();
  const router = useRouter();
  const form = useAuthForm();
  const [needTotp, setNeedTotp] = useState(false);
  const [useRecovery, setUseRecovery] = useState(false);
  const change = user?.role !== "MEMBER" && user?.mustChangePassword;
  return (
    <section className="erp-panel erp-form">
      <p className="erp-role">{copy("erp319")}</p>
      <h1 className="text-3xl">
        {change ? copy("erp320") : copy("erp321")}
      </h1>
      <p className="ww-muted text-sm">{copy("erp322")}</p>
      <form
        key={change ? 'change-password' : 'login'}
        className="erp-form"
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          void form.run(async () => {
            const password = String(data.get("password"));
            if (change && !validPassword(password))
              throw new AppError(
                "VALIDATION_ERROR",
                copy("erp323"),
              );
            const email = String(data.get("email") ?? "").trim().toLowerCase();
            if (!change && !isValidEmail(email))
              failValidation("Email không đúng định dạng.");
            const totpCode = String(data.get("totpCode") ?? "").trim();
            const recoveryCode = String(data.get("recoveryCode") ?? "").trim();
            if (!change && needTotp && !useRecovery && !/^\d{6}$/.test(totpCode))
              failValidation(copy("erpTotpCodeHint"));
            if (!change && needTotp && useRecovery && !/^[2-9A-HJ-NP-Za-hj-np-z]{4}[-\s]?[2-9A-HJ-NP-Za-hj-np-z]{4}$/.test(recoveryCode))
              failValidation(copy("erpTotpRecoveryInputHint"));
            let result;
            try {
              result = change
                ? await authApi.changePassword({
                    currentPassword: String(data.get("currentPassword")),
                    password,
                  })
                : await authApi.adminLogin({
                    email,
                    password,
                    ...(!useRecovery && totpCode ? { totpCode } : {}),
                    ...(useRecovery && recoveryCode ? { recoveryCode } : {}),
                  });
            } catch (err) {
              if (err instanceof AppError && err.code === "TOTP_REQUIRED") {
                setNeedTotp(true);
              }
              throw err;
            }
            if (result.data.user.role === "MEMBER") {
              await authApi.logout();
              throw new AppError(
                "AUTH_FORBIDDEN",
                copy("erp324"),
                403,
              );
            }
            setNeedTotp(false);
            setUseRecovery(false);
            acceptSession(result.data);
            if (!result.data.user.mustChangePassword) router.replace("/admin");
          });
        }}
      >
        {change ? (
          <Input
            label={copy("erp325")}
            name="currentPassword"
            type="password"
            autoComplete="current-password"
            maxLength={72}
            required
          />
        ) : (
          <Input
            label={copy("erp326")}
            name="email"
            type="email"
            autoComplete="username"
            maxLength={254}
            required
          />
        )}
        <Input
          label={change ? copy("erp327") : copy("erp328")}
          name="password"
          type="password"
          autoComplete={change ? "new-password" : "current-password"}
          maxLength={72}
          required
        />
        {!change && needTotp && (
          <>
            {useRecovery ? (
              <Input
                label={copy("erpTotpRecoveryLabel")}
                name="recoveryCode"
                autoComplete="off"
                maxLength={12}
                hint={copy("erpTotpRecoveryInputHint")}
                required
              />
            ) : (
              <Input
                label={copy("erpTotpCodeLabel")}
                name="totpCode"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                maxLength={6}
                hint={copy("erpTotpCodeHint")}
                required
              />
            )}
            <Button
              type="button"
              variant="secondary"
              onClick={() => setUseRecovery((v) => !v)}
            >
              {useRecovery ? copy("erpTotpUseCode") : copy("erpTotpUseRecovery")}
            </Button>
          </>
        )}
        <ErpState error={form.error} />
        <Button type="submit" state={form.busy ? "loading" : "default"}>
          {change ? copy("erp329") : copy("erp330")}
        </Button>
      </form>
    </section>
  );
}
