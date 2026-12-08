"use client";
import { useState } from "react";
import { adminApi } from "@/lib/api/admin.api";
import { useAdminResource } from "./useAdmin";
import { useAuthForm } from "@/features/staff/useErp";
import { ErpState, Pager } from "@/components/admin/ErpUi";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import type { Combo } from "@/types/catalog.types";
export function ComboEditor() {
  const [page, setPage] = useState(1);
  const list = useAdminResource(
    () => adminApi.list("combos", { page }),
    `combos:${page}`,
  );
  const [selected, setSelected] = useState<Combo | "new" | null>(null);
  return (
    <section className="erp-form">
      <div className="erp-heading">
        <h2 className="text-2xl">Combo</h2>
        <Button onClick={() => setSelected("new")}>Thêm Combo</Button>
      </div>
      <ErpState {...list} />
      {list.data && (
        <>
          <div className="erp-table-wrap">
            <table className="erp-table">
              <thead>
                <tr>
                  <th>Combo</th>
                  <th>Giá trọn gói</th>
                  <th>Thành phần</th>
                  <th>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {list.data.data.map((c) => (
                  <tr key={c.id}>
                    <td>{c.titleVi}</td>
                    <td>{c.comboPrice.toLocaleString("vi-VN")}đ</td>
                    <td>
                      {c.items.map((i) => (
                        <p key={i.id}>
                          {i.variant.sku} × {i.quantity}
                        </p>
                      ))}
                    </td>
                    <td>
                      <Button
                        variant="secondary"
                        onClick={() => setSelected(c)}
                      >
                        Sửa Combo
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!list.data.data.length && (
              <p className="erp-panel">Chưa có Combo.</p>
            )}
          </div>
          <Pager
            page={page}
            onPage={setPage}
            total={list.data.meta?.total ?? 0}
          />
        </>
      )}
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
function ComboForm({
  combo,
  close,
  saved,
}: {
  combo: Combo | "new";
  close: () => void;
  saved: () => void;
}) {
  const c = combo === "new" ? undefined : combo;
  const form = useAuthForm();
  const [items, setItems] = useState(
    c?.items.map((i) => ({ variantId: i.variantId, quantity: i.quantity })) ?? [
      { variantId: "", quantity: 1 },
    ],
  );
  const [remove, setRemove] = useState(false);
  const [productPage, setProductPage] = useState(1);
  const products = useAdminResource(
    () => adminApi.list("products", { page: productPage }),
    `combo-products:${productPage}`,
  );
  return (
    <Modal
      open
      title={c ? "Sửa Combo" : "Combo mới"}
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
            const body = {
              slug: String(d.get("slug")),
              titleVi: String(d.get("titleVi")),
              titleEn: String(d.get("titleEn")) || null,
              description: String(d.get("description")) || null,
              comboPrice: Number(d.get("price")),
              coverUrl: String(d.get("cover")) || null,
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
        {(["slug", "titleVi", "titleEn", "description"] as const).map(
          (name, i) => (
            <Input
              key={name}
              label={["Slug", "Tên Việt", "Tên Anh", "Mô tả"][i]}
              name={name}
              defaultValue={c?.[name] ?? ""}
              required={i < 2}
            />
          ),
        )}
        <Input
          label="Giá trọn gói VNĐ"
          name="price"
          type="number"
          min={1}
          step={1}
          defaultValue={c?.comboPrice}
          required
        />
        <Input
          label="Ảnh bìa URL"
          name="cover"
          type="url"
          defaultValue={c?.coverUrl ?? ""}
        />
        <label>
          <span>
            <input
              type="checkbox"
              name="published"
              defaultChecked={c?.isPublished}
            />{" "}
            Mở bán
          </span>
        </label>
        <h3>Thành phần Combo</h3>
        <ErpState {...products} />
        {items.map((item, index) => (
          <div key={index} className="erp-form">
            <label>
              Biến thể {index + 1}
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
                <option value="">Chọn biến thể</option>
                {item.variantId &&
                  !products.data?.data.some((p) =>
                    p.variants.some((v) => v.id === item.variantId),
                  ) && (
                    <option value={item.variantId}>
                      {c?.items.find((i) => i.variantId === item.variantId)
                        ?.variant.sku ?? item.variantId}
                    </option>
                  )}
                {products.data?.data.flatMap((p) =>
                  p.variants.map((v) => (
                    <option key={v.id} value={v.id}>
                      {p.titleVi} · {v.sku}
                    </option>
                  )),
                )}
              </select>
            </label>
            <Input
              label="Số lượng"
              type="number"
              min={1}
              step={1}
              required
              value={item.quantity}
              onChange={(e) =>
                setItems(
                  items.map((v, i) =>
                    i === index
                      ? { ...v, quantity: Number(e.target.value) }
                      : v,
                  ),
                )
              }
            />
            <Button
              variant="secondary"
              disabled={items.length <= 1}
              onClick={() => setItems(items.filter((_, i) => i !== index))}
            >
              Bỏ thành phần
            </Button>
          </div>
        ))}
        <Pager
          page={productPage}
          onPage={setProductPage}
          total={products.data?.meta?.total ?? 0}
        />
        <Button
          variant="secondary"
          onClick={() => setItems([...items, { variantId: "", quantity: 1 }])}
        >
          Thêm thành phần
        </Button>
        <Button type="submit" state={form.busy ? "loading" : "default"}>
          Lưu Combo
        </Button>
        {c && (
          <>
            <Button variant="secondary" onClick={() => setRemove(true)}>
              Xóa Combo…
            </Button>
            {remove && (
              <Button
                disabled={form.busy}
                onClick={() => {
                  void form.run(async () => {
                    await adminApi.deleteCombo(c.id);
                    saved();
                  });
                }}
              >
                Xác nhận xóa Combo
              </Button>
            )}
          </>
        )}
      </form>
    </Modal>
  );
}
