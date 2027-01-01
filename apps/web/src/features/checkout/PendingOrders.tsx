"use client";
import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { Clock } from "lucide-react";
import { useAccount, useLocale } from "@/features/account/AppProviders";
import { authApi } from "@/lib/api/auth.api";
import { ordersApi } from "@/lib/api/orders.api";
import { AppError } from "@/lib/api/client";
import { useResource } from "@/features/catalog/useResource";
import { CountdownTimer } from "@/components/store/CountdownTimer";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { formatMoney } from "@/lib/format";
import { emitToast } from "@/lib/toast";
import type { OrderDetail, PendingOrder } from "@/types/orders.types";
import {
  findPendingPayment,
  forgetPendingPayment,
  isPendingOrderActive,
  readPayment,
  readPendingPayments,
  rememberPendingPayment,
  requestResumePayment,
} from "./pendingPaymentStorage";

export {
  clearActivePayment,
  consumeResumePayment,
  findPendingPayment,
  forgetPendingPayment,
  isPendingOrderActive,
  readPayment,
  readPendingPayments,
  rememberPendingPayment,
  requestResumePayment,
} from "./pendingPaymentStorage";

export async function resumePayment(code: string, owner?: string) {
  const saved = findPendingPayment(code, owner) ?? readPayment(owner);
  const token = saved?.code === code ? saved.token : undefined;
  const order = (await ordersApi.detail(code, token)).data;
  if (isPendingOrderActive(order)) {
    rememberPendingPayment(
      { code, token: order.guestOrderToken ?? token, owner },
      { setActive: true, notify: false },
    );
  }
  requestResumePayment(code, owner);
  return order;
}

export function usePendingOrders() {
  const { user, loading: authLoading } = useAccount();
  const [now, setNow] = useState(0);

  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const resource = useResource(
    async () => {
      if (user?.role === "MEMBER") {
        return (await authApi.orders({ status: "PENDING_PAYMENT", limit: 100 }, { quiet: true })).data;
      }
      if (user) return [];
      const savedList = readPendingPayments(undefined).filter((entry) => Boolean(entry.token));
      if (!savedList.length) return [];
      const settled = await Promise.allSettled(
        savedList.map(async (entry) => ({
          entry,
          order: (await ordersApi.detail(entry.code, entry.token, { quiet: true })).data,
        })),
      );
      const activeOrders: OrderDetail[] = [];
      for (let i = 0; i < settled.length; i += 1) {
        const result = settled[i]!;
        const entry = savedList[i]!;
        if (result.status === "fulfilled") {
          if (isPendingOrderActive(result.value.order)) {
            activeOrders.push(result.value.order);
          } else {
            forgetPendingPayment(entry.code, { notify: false });
          }
        } else if (
          result.reason instanceof AppError &&
          (result.reason.status === 401 ||
            result.reason.status === 403 ||
            result.reason.status === 404)
        ) {
          forgetPendingPayment(entry.code, { notify: false });
        }
      }
      return activeOrders;
    },
    `pending-banner:${user?.id ?? "guest"}`,
    !authLoading,
  );

  const retry = resource.retry;
  useEffect(() => {
    const refresh = () => retry();
    window.addEventListener("ww:pending-orders-updated", refresh);
    return () => window.removeEventListener("ww:pending-orders-updated", refresh);
  }, [retry]);

  const pending = (resource.data ?? []).filter((o) => isPendingOrderActive(o, now));
  return { pending: now ? pending : [], retry, ready: now > 0 };
}

export function PendingOrderBanner({
  compact = false,
  onNavigate,
}: {
  compact?: boolean;
  onNavigate?: () => void;
}) {
  const { user } = useAccount();
  const { t, locale, errorText } = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const { pending, retry } = usePendingOrders();
  const [activeQrCode, setActiveQrCode] = useState<string | null>(null);
  const [busyCode, setBusyCode] = useState<string | null>(null);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    if (pathname !== "/thanh-toan") setActiveQrCode(null);
  }, [pathname]);

  useEffect(() => {
    const onActiveQr = (event: Event) => {
      const code = (event as CustomEvent<string | null>).detail ?? null;
      setActiveQrCode(code);
    };
    window.addEventListener("ww:active-qr-order", onActiveQr);
    return () => window.removeEventListener("ww:active-qr-order", onActiveQr);
  }, []);

  const handleResume = useCallback(
    async (orderCode: string) => {
      setBusyCode(orderCode);
      setError(null);
      try {
        const detail = await resumePayment(orderCode, user?.id);
        onNavigate?.();
        if (pathname === "/thanh-toan") {
          window.dispatchEvent(new CustomEvent("ww:resume-payment", { detail }));
        } else {
          router.push("/thanh-toan");
        }
      } catch (cause) {
        setError(cause as Error);
      } finally {
        setBusyCode(null);
      }
    },
    [onNavigate, pathname, router, user?.id],
  );

  const handleCancel = useCallback(
    async (orderCode: string) => {
      setBusyCode(orderCode);
      setError(null);
      try {
        const saved = findPendingPayment(orderCode, user?.id);
        await ordersApi.cancel(
          orderCode,
          saved?.token ? { guestOrderToken: saved.token } : {},
        );
        forgetPendingPayment(orderCode);
        emitToast({ message: t("orderCancelled"), tone: "celestial", durationMs: 2600 });
        retry();
      } catch (cause) {
        setError(cause as Error);
      } finally {
        setBusyCode(null);
      }
    },
    [retry, t, user?.id],
  );

  const visible = pending.filter((o) => o.orderCode !== activeQrCode);
  if (!visible.length) return null;

  return (
    <aside
      className={compact ? "ww-pending-bar ww-pending-bar--compact" : "ww-pending-bar"}
      aria-label={t("pendingOrderBannerTitle")}
    >
      <div className="ww-pending-bar-inner">
        <div className="ww-pending-bar-head">
          <Clock size={15} aria-hidden="true" />
          <strong>{t("pendingOrderBannerTitle")}</strong>
          {!compact && <span className="ww-muted">{t("pendingOrderHint")}</span>}
        </div>
        <div className="ww-pending-bar-list">
          {visible.map((o) => {
            const isBusy = busyCode === o.orderCode;
            return (
              <div className="ww-pending-bar-item" key={o.orderCode}>
                <div className="ww-pending-bar-meta">
                  <span className="ww-pending-bar-code tabular-nums">{o.orderCode}</span>
                  <span className="ww-price tabular-nums">
                    {formatMoney(o.finalAmount, locale)}
                  </span>
                  <span className="ww-pending-bar-timer">
                    <CountdownTimer until={o.expiresAt} onExpire={retry} />
                  </span>
                </div>
                <div className="ww-pending-bar-actions">
                  <Button
                    variant="secondary"
                    disabled={busyCode !== null}
                    state={isBusy ? "loading" : "default"}
                    onClick={() => {
                      void handleResume(o.orderCode);
                    }}
                  >
                    {t("resumeQr")} · {o.orderCode}
                  </Button>
                  <Button
                    variant="secondary"
                    disabled={busyCode !== null}
                    onClick={() => {
                      void handleCancel(o.orderCode);
                    }}
                  >
                    {t("cancelOrder")}
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
        {error && (
          <p className="ww-error" role="alert">
            {errorText(error)}
          </p>
        )}
      </div>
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
        forgetPendingPayment(order.orderCode);
        cancelled();
      } else {
        resumed(detail);
      }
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
            <p className="tabular-nums">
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
