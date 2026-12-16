"use client";
import { useLocale } from "@/features/account/AppProviders";
import { useState } from "react";
import { useResource, useAuthForm } from "../useErp";
import { staffApi } from "@/lib/api/staff.api";
import { ErpState } from "@/components/admin/ErpUi";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { emitToast } from "@/lib/toast";
import {
  MIN_BIRTHDAY,
  PHONE_PATTERN,
  failValidation,
  isValidPhone,
  optionalTrimmed,
  requireTrimmed,
  todayVn,
} from "@/lib/validation";

export function CustomerAssist({ id }: { id: string }) {
  const { t: copy } = useLocale();
  const customer = useResource(() => staffApi.customer(id), `customer:${id}`);
  const form = useAuthForm();
  const [address, setAddress] = useState("");
  return (
    <div className="erp-form">
      <ErpState {...customer} />
      {customer.data && (
        <form
          key={customer.data.data.id}
          className="erp-panel erp-form"
          onSubmit={(e) => {
            e.preventDefault();
            const d = new FormData(e.currentTarget);
            void form.run(async () => {
              const phone = optionalTrimmed(d.get("phone"));
              if (phone && !isValidPhone(phone))
                failValidation("Số điện thoại VN phải gồm 10 số (03/05/07/08/09).");
              const birthday = optionalTrimmed(d.get("birthday"));
              if (birthday && (birthday < MIN_BIRTHDAY || birthday > todayVn()))
                failValidation("Ngày sinh không hợp lệ.");
              const base = {
                fullName: requireTrimmed(d.get("fullName"), "Vui lòng nhập họ và tên.", 255),
                phone,
                birthday,
                reason: requireTrimmed(d.get("reason"), "Vui lòng nhập lý do chỉnh sửa.", 1000),
              };
              const fields = address
                ? {
                    fullName: requireTrimmed(
                      d.get("addressName"),
                      "Vui lòng nhập tên người nhận.",
                      255,
                    ),
                    phone: requireTrimmed(
                      d.get("addressPhone"),
                      "Vui lòng nhập số điện thoại nhận hàng.",
                      10,
                    ),
                    province: requireTrimmed(
                      d.get("province"),
                      "Vui lòng nhập tỉnh/thành phố.",
                      255,
                    ),
                    district: requireTrimmed(d.get("district"), "Vui lòng nhập quận/huyện.", 255),
                    ward: requireTrimmed(d.get("ward"), "Vui lòng nhập phường/xã.", 255),
                    street: requireTrimmed(d.get("street"), "Vui lòng nhập địa chỉ đường.", 255),
                  }
                : null;
              if (fields && !isValidPhone(fields.phone))
                failValidation("Số điện thoại địa chỉ phải gồm 10 số (03/05/07/08/09).");
              await staffApi.updateCustomer(id, {
                ...base,
                ...(address === "new" && fields
                  ? {
                      address: {
                        ...fields,
                        ...(d.get("replace") ? { replaceAddressId: String(d.get("replace")) } : {}),
                      },
                    }
                  : address && fields
                    ? { addressId: address, addressPatch: fields }
                    : {}),
              });
              customer.retry();
              form.setSuccess(copy("erp389"));
              emitToast({ message: copy("erp389"), tone: "celestial" });
            });
          }}
        >
          <h3>
            {copy("erp390")} {customer.data.data.email}
          </h3>
          <Input
            label={copy("erp96")}
            name="fullName"
            defaultValue={customer.data.data.fullName}
            maxLength={255}
            required
          />
          <Input
            label={copy("erp97")}
            name="phone"
            type="tel"
            defaultValue={customer.data.data.phone ?? ""}
            pattern={PHONE_PATTERN}
            maxLength={10}
          />
          <Input
            label={copy("erp391")}
            name="birthday"
            type="date"
            min={MIN_BIRTHDAY}
            max={todayVn()}
            defaultValue={customer.data.data.birthday?.slice(0, 10) ?? ""}
          />
          <label>
            {copy("erp392")} {customer.data.data.addresses.length}
            {copy("erp393")}
            <select
              className="ww-input"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
            >
              <option value="">{copy("erp394")}</option>
              {customer.data.data.addresses.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.street}
                </option>
              ))}
              <option value="new">{copy("erp395")}</option>
            </select>
          </label>
          {address && (
            <div key={address} className="erp-form">
              {(["fullName", "phone", "province", "district", "ward", "street"] as const).map(
                (name, i) => (
                  <Input
                    key={name}
                    name={i === 0 ? "addressName" : i === 1 ? "addressPhone" : name}
                    label={
                      [
                        copy("erp348"),
                        copy("erp396"),
                        copy("erp349"),
                        copy("erp350"),
                        copy("erp351"),
                        copy("erp397"),
                      ][i]
                    }
                    defaultValue={
                      customer.data?.data.addresses.find((a) => a.id === address)?.[name] ?? ""
                    }
                    maxLength={name === "phone" ? 10 : 255}
                    {...(name === "phone" ? { type: "tel", pattern: PHONE_PATTERN } : {})}
                    required
                  />
                ),
              )}
              {address === "new" && customer.data.data.addresses.length >= 3 && (
                <label>
                  {copy("erp398")}
                  <select className="ww-input" name="replace" required>
                    <option value="">{copy("erp399")}</option>
                    {customer.data.data.addresses.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.street}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          )}
          <Input label={copy("erp400")} name="reason" required maxLength={1000} />
          <ErpState error={form.error} />
          {form.success && <p role="status">{form.success}</p>}
          <Button type="submit" state={form.busy ? "loading" : "default"}>
            {copy("erp401")}
          </Button>
        </form>
      )}
    </div>
  );
}
