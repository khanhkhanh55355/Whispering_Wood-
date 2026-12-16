"use client";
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
            const result = change
              ? await authApi.changePassword({
                  currentPassword: String(data.get("currentPassword")),
                  password,
                })
              : await authApi.login({
                  email,
                  password,
                });
            if (result.data.user.role === "MEMBER") {
              await authApi.logout();
              throw new AppError(
                "AUTH_FORBIDDEN",
                copy("erp324"),
                403,
              );
            }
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
        <ErpState error={form.error} />
        <Button type="submit" state={form.busy ? "loading" : "default"}>
          {change ? copy("erp329") : copy("erp330")}
        </Button>
      </form>
    </section>
  );
}
