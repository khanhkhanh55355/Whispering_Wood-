"use client";
import { useRouter } from "next/navigation";
import { useAccount } from "@/features/account/AppProviders";
import { useAuthForm, validPassword } from "@/features/account/useAuthForm";
import { authApi } from "@/lib/api/auth.api";
import { AppError } from "@/lib/api/client";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { ErpState } from "@/components/admin/ErpUi";
export function ErpLogin() {
  const { user, acceptSession } = useAccount();
  const router = useRouter();
  const form = useAuthForm();
  const change = user?.role !== "MEMBER" && user?.mustChangePassword;
  return (
    <section className="erp-panel erp-form">
      <p className="erp-role">WHISPERING WOODS · NỘI BỘ</p>
      <h1 className="text-3xl">
        {change ? "Đổi mật khẩu đầu tiên" : "Đăng nhập ERP"}
      </h1>
      <p className="ww-muted">
        Dành cho Admin & Staff. Các thao tác được phân quyền và ghi nhật ký.
      </p>
      <form
        className="erp-form"
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          void form.run(async () => {
            const password = String(data.get("password"));
            if (change && !validPassword(password))
              throw new AppError(
                "VALIDATION_ERROR",
                "Mật khẩu cần 8 ký tự, chữ hoa, chữ thường, số và tối đa 72 byte.",
              );
            const result = change
              ? await authApi.changePassword({
                  currentPassword: String(data.get("currentPassword")),
                  password,
                })
              : await authApi.login({
                  email: String(data.get("email")),
                  password,
                });
            if (result.data.user.role === "MEMBER") {
              await authApi.logout();
              throw new AppError(
                "AUTH_FORBIDDEN",
                "Tài khoản Member không có quyền đăng nhập nội bộ.",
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
            label="Mật khẩu hiện tại"
            name="currentPassword"
            type="password"
            autoComplete="current-password"
            required
          />
        ) : (
          <Input
            label="Email nội bộ"
            name="email"
            type="email"
            autoComplete="username"
            required
          />
        )}
        <Input
          label={change ? "Mật khẩu mới" : "Mật khẩu"}
          name="password"
          type="password"
          autoComplete={change ? "new-password" : "current-password"}
          required
        />
        <ErpState error={form.error} />
        <Button type="submit" state={form.busy ? "loading" : "default"}>
          {change ? "Lưu mật khẩu mới" : "Đăng nhập vận hành ↗"}
        </Button>
      </form>
    </section>
  );
}
