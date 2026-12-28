"use client";
import { useEffect, useState } from "react";
import { useLocale } from "@/features/account/AppProviders";
import type { StepUpTotpRequest } from "@/lib/stepUpTotp";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";

export function StepUpTotpModal() {
  const { t: copy } = useLocale();
  const [pending, setPending] = useState<StepUpTotpRequest | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<StepUpTotpRequest>).detail;
      if (!detail) return;
      setCode("");
      setError(null);
      setPending(detail);
    };
    window.addEventListener("ww:step-up-totp", handler);
    return () => window.removeEventListener("ww:step-up-totp", handler);
  }, []);

  if (!pending) return null;

  const cancel = () => {
    const current = pending;
    setPending(null);
    setCode("");
    setError(null);
    current.reject(new Error("STEP_UP_CANCELLED"));
  };

  return (
    <Modal open={true} title={copy("erpStepUpTitle")} onClose={cancel}>
      <form
        className="erp-form"
        onSubmit={(event) => {
          event.preventDefault();
          const trimmed = code.trim();
          if (!/^\d{6}$/.test(trimmed)) {
            setError(copy("erpTotpCodeHint"));
            return;
          }
          const current = pending;
          setPending(null);
          setCode("");
          setError(null);
          current.resolve(trimmed);
        }}
      >
        <p className="ww-muted text-sm">{copy("erpStepUpHint")}</p>
        {error && (
          <p className="erp-panel" role="alert">
            {error}
          </p>
        )}
        <Input
          label={copy("erpTotpCodeLabel")}
          name="stepUpTotpCode"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]{6}"
          maxLength={6}
          hint={copy("erpTotpCodeHint")}
          required
        />
        <div className="erp-actions">
          <Button type="submit">{copy("erpStepUpConfirm")}</Button>
          <Button type="button" variant="secondary" onClick={cancel}>
            {copy("erpStepUpCancel")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
