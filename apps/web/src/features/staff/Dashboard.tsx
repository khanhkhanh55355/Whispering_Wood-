"use client";
import { useLocale } from "@/features/account/AppProviders";
import Link from "next/link";
import { useAccount } from "@/features/account/AppProviders";
import { useResource } from "./useErp";
import { staffApi } from "@/lib/api/staff.api";
import { adminApi } from "@/lib/api/admin.api";
import { KpiCards } from "@/components/admin/KpiCards";
import { ErpHeading, ErpState } from "@/components/admin/ErpUi";
import { OrdersPage } from "./OrdersPage";
export function Dashboard() {
  const { t: copy } = useLocale();
  const { user } = useAccount();
  const admin = useResource(
    adminApi.dashboard,
    `dashboard:${user?.id}`,
    user?.role === "ADMIN",
  );
  const staff = useResource(
    staffApi.dashboard,
    `dashboard:${user?.id}`,
    user?.role === "STAFF",
  );
  const state = user?.role === "ADMIN" ? admin : staff;
  const awaiting = useResource(
    () => adminApi.orders({ status: "PAID", limit: 1 }),
    `awaiting:${user?.id}`,
    user?.role === "ADMIN",
  );
  return (
    <>
      <ErpHeading title={copy("erp316")}>
        <Link
          className="ww-button"
          href={user?.role === "ADMIN" ? "/admin/san-pham" : "/admin/ho-tro"}
        >
          {user?.role === "ADMIN" ? copy("erp317") : copy("erp318")}
        </Link>
      </ErpHeading>
      <ErpState {...state} />
      {(admin.data || staff.data) && (
        <KpiCards
          admin={admin.data?.data}
          staff={staff.data?.data}
          awaitingConfirmation={awaiting.data?.meta?.total}
        />
      )}
      <OrdersPage compact />
    </>
  );
}
