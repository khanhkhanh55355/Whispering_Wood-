"use client";
import { useState } from "react";
import { adminApi } from "@/lib/api/admin.api";
import { useAdminResource } from "./useAdmin";
import { useAuthForm } from "@/features/staff/useErp";
import { ErpHeading, ErpState, Pager } from "@/components/admin/ErpUi";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import type {
  Voucher,
  VoucherInput,
  BirthdayOffer,
  StoreSetting,
} from "@/types/catalog.types";
import { AccountsEditor } from "./AccountsEditor";
export function PromotionsPage() {
  const [page, setPage] = useState(1);
  const list = useAdminResource(
    () => adminApi.list("vouchers", { page }),
    `vouchers:${page}`,
  );
  const settings = useAdminResource(adminApi.settings, "offers");
  const [selected, setSelected] = useState<Voucher | "new" | null>(null);
  return (
    <>
      <ErpHeading title="Khuyến mãi, Sinh nhật & Loyalty">
        <Button onClick={() => setSelected("new")}>Tạo Voucher</Button>
      </ErpHeading>
      <p className="erp-panel">
        Voucher / sinh nhật tối đa 5% subtotal, cộng điểm tối đa 5% cùng
        subtotal; tổng tối đa 10% và còn chịu ngân sách Admin. Chỉ áp dụng hàng
        nguyên giá. minOrderValue chỉ tính hàng nguyên giá trong phạm vi, không
        tính hàng sale.
      </p>
      <ErpState {...list} />
      {list.data && (
        <>
          <div className="erp-table-wrap">
            <table className="erp-table">
              <thead>
                <tr>
                  <th>Voucher</th>
                  <th>Mức giảm</th>
                  <th>Ngưỡng nguyên giá</th>
                  <th>Sử dụng</th>
                  <th>Thời gian</th>
                  <th>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {list.data.data.map((v) => (
                  <tr key={v.id}>
                    <td>
                      {v.code}
                      <br />
                      {v.isActive ? "Đang bật" : "Đã tắt"}
                    </td>
                    <td>
                      {v.discountValue}
                      {v.discountType === "PERCENT" ? "%" : "đ"}
                      <br />
                      Trần: {v.maxDiscount ?? "—"}
                    </td>
                    <td>{v.minOrderValue.toLocaleString("vi-VN")}đ</td>
                    <td>
                      {v.usedCount}/{v.usageLimit ?? "Không giới hạn"}
                    </td>
                    <td>
                      {new Date(v.startAt).toLocaleString("vi-VN")} →{" "}
                      {new Date(v.endAt).toLocaleString("vi-VN")}
                    </td>
                    <td>
                      <Button
                        variant="secondary"
                        onClick={() => setSelected(v)}
                      >
                        Sửa Voucher
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!list.data.data.length && (
              <p className="erp-panel">Chưa có Voucher.</p>
            )}
          </div>
          <Pager
            page={page}
            onPage={setPage}
            total={list.data.meta?.total ?? 0}
          />
        </>
      )}
      <ErpState {...settings} />
      {settings.data && (
        <OfferSettings
          key={settings.data.data.updatedAt}
          settings={settings.data.data}
          saved={settings.retry}
        />
      )}
      <AccountsEditor group="customers" />
      {selected && (
        <VoucherForm
          voucher={selected}
          close={() => setSelected(null)}
          saved={() => {
            setSelected(null);
            list.retry();
          }}
        />
      )}
    </>
  );
}
function VoucherForm({
  voucher,
  close,
  saved,
}: {
  voucher: Voucher | "new";
  close: () => void;
  saved: () => void;
}) {
  const v = voucher === "new" ? undefined : voucher;
  const form = useAuthForm();
  const [remove, setRemove] = useState(false);
  const local = (s?: string) =>
    s
      ? new Date(
          new Date(s).getTime() - new Date(s).getTimezoneOffset() * 60000,
        )
          .toISOString()
          .slice(0, 16)
      : "";
  return (
    <Modal
      open
      title={v ? "Sửa Voucher" : "Voucher mới"}
      onClose={() => {
        if (!form.busy) close();
      }}
    >
      <form
        className="erp-form"
        onSubmit={(e) => {
          e.preventDefault();
          const d = new FormData(e.currentTarget);
          const body: VoucherInput = {
            code: String(d.get("code")),
            discountType: d.get("type") as "PERCENT" | "FIXED",
            discountValue: Number(d.get("value")),
            maxDiscount: d.get("max") ? Number(d.get("max")) : null,
            minOrderValue: Number(d.get("min")),
            scope: d.get("scope") as VoucherInput["scope"],
            scopeTargetIds: String(d.get("targets"))
              .split(/[\s,]+/)
              .filter(Boolean),
            usageLimit: d.get("usage") ? Number(d.get("usage")) : null,
            perUserLimit: Number(d.get("perUser")),
            startAt: new Date(String(d.get("start"))).toISOString(),
            endAt: new Date(String(d.get("end"))).toISOString(),
            isActive: d.has("active"),
            excludeSaleItems: true,
          };
          void form.run(async () => {
            if (v) await adminApi.updateVoucher(v.id, body);
            else await adminApi.createVoucher(body);
            saved();
          });
        }}
      >
        <ErpState error={form.error} />
        <Input label="Mã Voucher" name="code" defaultValue={v?.code} required />
        <DiscountFields offer={v} />
        <Input
          label="Ngưỡng hàng nguyên giá (VNĐ)"
          name="min"
          type="number"
          min={0}
          step={1}
          defaultValue={v?.minOrderValue ?? 0}
          required
        />
        <label>
          Phạm vi
          <select
            className="ww-input"
            name="scope"
            defaultValue={v?.scope ?? "ALL"}
          >
            {["ALL", "CATEGORY", "PRODUCT"].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <Input
          label="ID danh mục / sản phẩm trong phạm vi (ngăn cách dấu phẩy; ALL để trống)"
          name="targets"
          defaultValue={v?.scopeTargetIds?.join(",") ?? ""}
        />
        <Input
          label="Tổng lượt dùng (trống = không giới hạn)"
          name="usage"
          type="number"
          min={1}
          step={1}
          defaultValue={v?.usageLimit ?? ""}
        />
        <Input
          label="Lượt mỗi Member"
          name="perUser"
          type="number"
          min={1}
          step={1}
          defaultValue={v?.perUserLimit ?? 1}
          required
        />
        <Input
          label="Bắt đầu"
          name="start"
          type="datetime-local"
          defaultValue={local(v?.startAt)}
          required
        />
        <Input
          label="Kết thúc"
          name="end"
          type="datetime-local"
          defaultValue={local(v?.endAt)}
          required
        />
        <label>
          <span>
            <input
              type="checkbox"
              name="active"
              defaultChecked={v?.isActive ?? false}
            />{" "}
            Bật Voucher
          </span>
        </label>
        <Button type="submit" state={form.busy ? "loading" : "default"}>
          Lưu Voucher
        </Button>
        {v && (
          <>
            <Button variant="secondary" onClick={() => setRemove(true)}>
              Xóa Voucher…
            </Button>
            {remove && (
              <Button
                disabled={form.busy}
                onClick={() => {
                  void form.run(async () => {
                    await adminApi.deleteVoucher(v.id);
                    saved();
                  });
                }}
              >
                Xác nhận xóa
              </Button>
            )}
          </>
        )}
      </form>
    </Modal>
  );
}
function DiscountFields({
  offer,
}: {
  offer?: {
    discountType: string;
    discountValue: number;
    maxDiscount?: number | null;
  };
}) {
  return (
    <>
      <label>
        Loại giảm
        <select
          className="ww-input"
          name="type"
          defaultValue={offer?.discountType ?? "PERCENT"}
        >
          <option value="PERCENT">Phần trăm</option>
          <option value="FIXED">VNĐ cố định</option>
        </select>
      </label>
      <Input
        label="Giá trị giảm (thực áp dụng tối đa 5% subtotal)"
        name="value"
        type="number"
        min={1}
        step={1}
        defaultValue={offer?.discountValue}
        required
      />
      <Input
        label="Trần VNĐ (bắt buộc với phần trăm)"
        name="max"
        type="number"
        min={1}
        step={1}
        defaultValue={offer?.maxDiscount ?? ""}
      />
    </>
  );
}
function OfferSettings({
  settings,
  saved,
}: {
  settings: StoreSetting;
  saved: () => void;
}) {
  const form = useAuthForm();
  return (
    <section className="erp-form">
      <h2 className="text-2xl">Ngân sách & Ưu đãi sinh nhật</h2>
      <ErpState error={form.error} />
      <form
        className="erp-panel erp-form"
        onSubmit={(e) => {
          e.preventDefault();
          const d = new FormData(e.currentTarget);
          void form.run(async () => {
            await adminApi.updateSettings({
              maxOrderDiscountPercent:
                d.get("cap") !== "" ? Number(d.get("cap")) : null,
            });
            saved();
          });
        }}
      >
        <Input
          label="Trần tổng Admin (0–99%, để trống = tắt ưu đãi bổ sung)"
          name="cap"
          type="number"
          min={0}
          max={99}
          step={1}
          defaultValue={settings.maxOrderDiscountPercent ?? ""}
        />
        <Button type="submit" disabled={form.busy}>
          Lưu trần tổng
        </Button>
      </form>
      <div className="erp-grid">
        {(["birthdayUserOffer", "birthdayShopOffer"] as const).map(
          (key, index) => (
            <BirthdayForm
              key={key}
              name={index ? "Sinh nhật Shop" : "Sinh nhật Member"}
              offer={settings[key]}
              saved={async (offer) => {
                await adminApi.updateSettings({ [key]: offer });
                saved();
              }}
            />
          ),
        )}
      </div>
    </section>
  );
}
function BirthdayForm({
  name,
  offer,
  saved,
}: {
  name: string;
  offer: BirthdayOffer | null;
  saved: (offer: BirthdayOffer | null) => Promise<void>;
}) {
  const form = useAuthForm();
  const [enabled, setEnabled] = useState(!!offer);
  return (
    <form
      className="erp-panel erp-form"
      onSubmit={(e) => {
        e.preventDefault();
        const d = new FormData(e.currentTarget);
        void form.run(() =>
          saved(
            enabled
              ? {
                  discountType: d.get("type") as "PERCENT" | "FIXED",
                  discountValue: Number(d.get("value")),
                  maxDiscount: d.get("max") ? Number(d.get("max")) : null,
                  minOrderValue: Number(d.get("min")),
                  daysBefore: Number(d.get("before")),
                  daysAfter: Number(d.get("after")),
                }
              : null,
          ),
        );
      }}
    >
      <h3 className="text-xl">{name}</h3>
      <label>
        <span>
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => setEnabled(e.target.checked)}
          />{" "}
          Bật ưu đãi
        </span>
      </label>
      {enabled && (
        <>
          <DiscountFields offer={offer ?? undefined} />
          <Input
            label="Ngưỡng nguyên giá"
            name="min"
            type="number"
            min={0}
            step={1}
            defaultValue={offer?.minOrderValue}
            required
          />
          <Input
            label="Số ngày trước"
            name="before"
            type="number"
            min={0}
            max={366}
            step={1}
            defaultValue={offer?.daysBefore}
            required
          />
          <Input
            label="Số ngày sau"
            name="after"
            type="number"
            min={0}
            max={366}
            step={1}
            defaultValue={offer?.daysAfter}
            required
          />
        </>
      )}
      <ErpState error={form.error} />
      {form.success && <p role="status">{form.success}</p>}
      <Button type="submit" state={form.busy ? "loading" : "default"}>
        Lưu {name}
      </Button>
    </form>
  );
}
