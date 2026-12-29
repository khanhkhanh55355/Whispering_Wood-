"use client";
import Link from "next/link";
import type { StoreShellContext } from "./useStoreShell";
export function StoreFooter({ t }: Pick<StoreShellContext, "t">) {
  return (
    <footer className="ww-footer">
      <div className="ww-footer-minimal">
        <div className="ww-footer-lockup">
          <div className="ww-footer-antlers" aria-hidden="true">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              className="ww-footer-antlers-img ww-footer-antlers-img--dark"
              src="/assets/branding/footer-antlers-dark.webp"
              alt=""
              width={920}
              height={372}
              loading="lazy"
              decoding="async"
            />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              className="ww-footer-antlers-img ww-footer-antlers-img--light"
              src="/assets/branding/footer-antlers-light.webp"
              alt=""
              width={920}
              height={372}
              loading="lazy"
              decoding="async"
            />
          </div>
          <div className="ww-footer-wordmark">WHISPERING WOODS</div>
        </div>
        <nav className="ww-footer-policies" aria-label={t("policies")}>
          <Link href="/chinh-sach/purchase-policy">{t("footerPurchasePolicy")}</Link>
          <span className="ww-footer-sep" aria-hidden="true">
            ·
          </span>
          <Link href="/chinh-sach/return-policy">{t("footerReturnPolicy48")}</Link>
          <span className="ww-footer-sep" aria-hidden="true">
            ·
          </span>
          <Link href="/chinh-sach/privacy-policy">{t("footerPrivacyPolicy")}</Link>
        </nav>
        <p className="ww-footer-meta">© 2026 WHISPERING WOODS · {t("disclaimer")}</p>
      </div>
    </footer>
  );
}
