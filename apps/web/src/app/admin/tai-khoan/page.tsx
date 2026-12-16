import { Suspense } from "react";
import { AccountsPage } from "@/features/admin/AccountsEditor";

export default function Page() {
  return (
    <Suspense>
      <AccountsPage />
    </Suspense>
  );
}
