"use client";
import { useMemo, useState } from "react";
import { encode } from "uqr";
import { useAccount, useLocale } from "@/features/account/AppProviders";
import { useAuthForm } from "@/features/staff/useErp";
import { authApi } from "@/lib/api/auth.api";
import { failValidation } from "@/lib/validation";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { ErpState, StatusBadge } from "@/components/admin/ErpUi";
import type { TotpSetupResult } from "@/types/auth.types";

function TotpQrSvg({ value, label }: { value: string; label: string }) {
  const { size, path } = useMemo(() => {
    const matrix = encode(value, { ecc: "M", border: 2 });
    const parts: string[] = [];
    for (let y = 0; y < matrix.size; y++) {
      const row = matrix.data[y];
      if (!row) continue;
      for (let x = 0; x < row.length; x++) {
        if (row[x]) parts.push(`M${x},${y}h1v1h-1z`);
      }
    }
    return { size: matrix.size, path: parts.join("") };
  }, [value]);

  return (
    <div className="erp-totp-qr">
      <svg
        role="img"
        aria-label={label}
        viewBox={`0 0 ${size} ${size}`}
        width={192}
        height={192}
        shapeRendering="crispEdges"
      >
        <path d={path} fill="currentColor" />
      </svg>
    </div>
  );
}

export function TotpSecurityModal({
  open,
  mandatory = false,
  onClose,
}: {
  open: boolean;
  mandatory?: boolean;
  onClose: () => void;
}) {
  const { t: copy } = useLocale();
  const { user, acceptSession } = useAccount();
  const form = useAuthForm();
  const [setupData, setSetupData] = useState<TotpSetupResult | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [copied, setCopied] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const enabled = Boolean(user?.totpEnabled);

  if (!open || !user) return null;

  const canClose = !form.busy && (!mandatory || enabled);

  return (
    <Modal
      open={open}
      title={copy("erpTotpTitle")}
      hideClose={mandatory && !enabled}
      onClose={() => {
        if (canClose) {
          setSetupData(null);
          setRecoveryCodes(null);
          setCopied(false);
          setNotice(null);
          onClose();
        }
      }}
    >
      <div className="erp-form">
        <div className="erp-status-stack">
          <StatusBadge tone={enabled ? "celestial" : "gold"}>
            {enabled ? copy("erpTotpEnabled") : copy("erpTotpDisabled")}
          </StatusBadge>
          {enabled && typeof user.recoveryCodesRemaining === "number" && (
            <StatusBadge tone={user.recoveryCodesRemaining > 2 ? "neutral" : "gold"}>
              {copy("erpTotpRecoveryRemaining")}: {user.recoveryCodesRemaining}
            </StatusBadge>
          )}
        </div>
        {mandatory && !enabled && (
          <p className="erp-panel" role="alert">
            {copy("erpTotpMandatoryNotice")}
          </p>
        )}
        <ErpState error={form.error} />
        {notice && (
          <p className="erp-panel" role="status">
            {notice}
          </p>
        )}

        {recoveryCodes && recoveryCodes.length > 0 && (
          <div className="erp-totp-recovery" role="region" aria-label={copy("erpTotpRecoveryTitle")}>
            <p className="font-semibold text-sm">{copy("erpTotpRecoveryTitle")}</p>
            <p className="ww-muted text-xs">{copy("erpTotpRecoveryHint")}</p>
            <ul className="erp-totp-recovery-grid">
              {recoveryCodes.map((rc) => (
                <li key={rc}>
                  <code>{rc}</code>
                </li>
              ))}
            </ul>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                if (typeof navigator !== "undefined" && navigator.clipboard) {
                  void navigator.clipboard.writeText(recoveryCodes.join("\n"));
                  setCopied(true);
                }
              }}
            >
              {copied ? copy("erpTotpRecoveryCopied") : copy("erpTotpRecoveryCopy")}
            </Button>
          </div>
        )}

        {!enabled && !setupData && (
          <>
            <p className="ww-muted text-sm">{copy("erpTotpScanHint")}</p>
            <Button
              type="button"
              state={form.busy ? "loading" : "default"}
              onClick={() => {
                setNotice(null);
                setRecoveryCodes(null);
                void form.run(async () => {
                  const res = await authApi.setupTotp();
                  setSetupData(res.data);
                });
              }}
            >
              {copy("erpTotpStart")}
            </Button>
          </>
        )}

        {!enabled && setupData && (
          <form
            className="erp-form"
            onSubmit={(event) => {
              event.preventDefault();
              const data = new FormData(event.currentTarget);
              setNotice(null);
              void form.run(async () => {
                const code = String(data.get("code") ?? "").trim();
                if (!/^\d{6}$/.test(code)) failValidation(copy("erpTotpCodeHint"));
                const res = await authApi.confirmTotp({ code });
                acceptSession(res.data);
                setSetupData(null);
                setRecoveryCodes(res.data.recoveryCodes ?? null);
                setCopied(false);
                setNotice(copy("erpTotpSaved"));
              });
            }}
          >
            <p className="ww-muted text-sm">{copy("erpTotpScanHint")}</p>
            <TotpQrSvg value={setupData.otpauthUrl} label={copy("erpTotpTitle")} />
            <div className="erp-totp-secret">
              <span className="ww-muted text-xs">{copy("erpTotpSecretLabel")}</span>
              <code>{setupData.secret}</code>
            </div>
            <Input
              label={copy("erpTotpCodeLabel")}
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              maxLength={6}
              hint={copy("erpTotpCodeHint")}
              required
            />
            <Button type="submit" state={form.busy ? "loading" : "default"}>
              {copy("erpTotpConfirm")}
            </Button>
          </form>
        )}

        {enabled && (
          <form
            className="erp-form"
            onSubmit={(event) => {
              event.preventDefault();
              const formEl = event.currentTarget;
              const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
              const action = submitter?.value ?? "disable";
              const data = new FormData(formEl);
              setNotice(null);
              void form.run(async () => {
                const currentPassword = String(data.get("currentPassword") ?? "");
                const code = String(data.get("code") ?? "").trim();
                if (!currentPassword) failValidation(copy("erpTotpCurrentPassword"));
                if (!/^\d{6}$/.test(code)) failValidation(copy("erpTotpCodeHint"));
                if (action === "regenerate") {
                  const res = await authApi.regenerateRecoveryCodes({ currentPassword, code });
                  acceptSession(res.data);
                  setRecoveryCodes(res.data.recoveryCodes ?? null);
                  setCopied(false);
                  setNotice(copy("erpTotpRecoveryRegenerated"));
                } else {
                  const res = await authApi.disableTotp({ currentPassword, code });
                  acceptSession(res.data);
                  setRecoveryCodes(null);
                  setNotice(copy("erpTotpDisabledDone"));
                }
              });
            }}
          >
            <p className="ww-muted text-sm">{copy("erpTotpDisableHint")}</p>
            <Input
              label={copy("erpTotpCurrentPassword")}
              name="currentPassword"
              type="password"
              autoComplete="current-password"
              maxLength={72}
              required
            />
            <Input
              label={copy("erpTotpCodeLabel")}
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              maxLength={6}
              hint={copy("erpTotpCodeHint")}
              required
            />
            <div className="erp-actions">
              <Button
                type="submit"
                value="regenerate"
                variant="secondary"
                state={form.busy ? "loading" : "default"}
              >
                {copy("erpTotpRecoveryRegenerate")}
              </Button>
              <Button
                type="submit"
                value="disable"
                variant="secondary"
                state={form.busy ? "loading" : "default"}
              >
                {copy("erpTotpDisable")}
              </Button>
            </div>
          </form>
        )}
      </div>
    </Modal>
  );
}
