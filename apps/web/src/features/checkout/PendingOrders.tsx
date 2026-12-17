"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useAccount, useLocale } from "@/features/account/AppProviders";
import { authApi } from "@/lib/api/auth.api";
import { ordersApi } from "@/lib/api/orders.api";
import { useResource } from "@/features/catalog/useResource";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { formatMoney } from "@/lib/format";
import type { OrderDetail, PendingOrder } from "@/types/orders.types";

export function readPayment(owner?: string) {
  try {
    const saved = JSON.parse(sessionStorage.getItem("ww-payment") ?? "null");
    return saved?.owner === owner
      ? (saved as { code: string; token?: string; owner?: string })
      : null;
  } catch {
    return null;
  }
}
export async function resumePayment(code: string, owner?: string) {
  const saved = readPayment(owner);
  const order = (
    await ordersApi.detail(code, saved?.code === code ? saved.token : undefined)
  ).data;
  try {
    sessionStorage.setItem(
      "ww-payment",
      JSON.stringify({
        code,
        token: order.guestOrderToken ?? undefined,
        owner,
      }),
    );
  } catch {
    /* Keep the verified order usable in memory. */
  }
  return order;
}
export function PendingOrderBanner() {
  const { user } = useAccount();
  const { t, errorText } = useLocale();
  const router = useRouter();
  const [error, setError] = useState<Error | null>(null);
  const [now, setNow] = useState(0);
  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const resource = useResource(async () => {
    if (user?.role === "MEMBER")
      return (await authApi.orders({ status: "PENDING_PAYMENT", limit: 100 }))
        .data;
    const saved = readPayment();
    if (!saved?.token) return [];
    return [(await ordersApi.detail(saved.code, saved.token)).data];
  }, `pending-banner:${user?.id}`);
  const retry = resource.retry;
  useEffect(() => {
    const refresh = () => retry();
    window.addEventListener("ww:pending-orders-updated", refresh);
    return () =>
      window.removeEventListener("ww:pending-orders-updated", refresh);
  }, [retry]);
  const pending = resource.data?.filter(
    (o) => o.status === "PENDING_PAYMENT" && Date.parse(o.expiresAt) > now,
  );
  if (!now || !pending?.length) return null;
  return (
    <aside className="ww-notice ww-stack">
      <p>{t("pendingOrderHint")}</p>
      {pending.map((o) => (
        <Button
          variant="secondary"
          key={o.orderCode}
          onClick={() => {
            void resumePayment(o.orderCode, user?.id)
              .then(() => router.push("/thanh-toan"))
              .catch(setError);
          }}
        >
          {t("resumeQr")} · {o.orderCode}
        </Button>
      ))}
      {error && <p role="alert">{errorText(error)}</p>}
    </aside>
  );
}
export function PendingOrderModal({
  orders,
  close,
  resumed,
  cancelled,
}: {
  orders: PendingOrder[] | null;
  close: () => void;
  resumed: (order: OrderDetail) => void;
  cancelled: () => void;
}) {
  const { user } = useAccount();
  const { t, locale, errorText } = useLocale();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  async function act(order: PendingOrder, cancel: boolean) {
    setBusy(true);
    setError(null);
    try {
      const detail = await resumePayment(order.orderCode, user?.id);
      if (cancel) {
        await ordersApi.cancel(order.orderCode, {
          guestOrderToken: detail.guestOrderToken ?? undefined,
        });
        try {
          sessionStorage.removeItem("ww-payment");
        } catch {
          /* Storage may be disabled. */
        }
        window.dispatchEvent(new Event("ww:pending-orders-updated"));
        cancelled();
      } else resumed(detail);
    } catch (cause) {
      setError(cause as Error);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      open={orders !== null}
      onClose={() => {
        if (!busy) close();
      }}
      title={t("pendingOrderTitle")}
      closeLabel={t("close")}
    >
      <div className="ww-stack">
        <p>{t("pendingOrderHint")}</p>
        {orders?.length === 0 && (
          <p>
            {t("pendingOrderLookupHint")}{" "}
            <Link className="ww-text-link" href="/tra-cuu-don">
              {t("lookup")}
            </Link>
          </p>
        )}
        {orders?.map((o) => (
          <article className="ww-panel ww-stack" key={o.orderCode}>
            <p>
              {o.orderCode} · {formatMoney(o.finalAmount, locale)}
            </p>
            <p>
              {t("expiresAt")} ·{" "}
              <time>{new Date(o.expiresAt).toLocaleString(locale)}</time>
            </p>
            <Button
              disabled={busy}
              onClick={() => {
                void act(o, false);
              }}
            >
              {t("resumeQr")}
            </Button>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => {
                void act(o, true);
              }}
            >
              {t("cancelOldOrder")}
            </Button>
          </article>
        ))}
        {error && (
          <p className="ww-error" role="alert">
            {errorText(error)}
          </p>
        )}
      </div>
    </Modal>
  );
}
