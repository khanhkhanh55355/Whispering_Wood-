"use client";
import { Fragment } from "react";
import Link from "next/link";
import { MANDATORY_POLICY_LINKS } from "@/features/catalog/policyLinks";
import { SHOP_EMAIL, SHOP_FANPAGE_URL, SHOP_PHONE_DISPLAY } from "./StoreNavigationBar";
import type { StoreShellContext } from "./useStoreShell";

const SHOP_PHONE_HREF = `tel:${SHOP_PHONE_DISPLAY.replace(/\s+/g, "")}`;

export function StoreFooter({
  t,
  messengerUrl,
}: Pick<StoreShellContext, "t"> & { messengerUrl?: string | null }) {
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
          <Link href="/chung-nhan">{t("certificatesNav")}</Link>
          <span className="ww-footer-sep" aria-hidden="true">
            ·
          </span>
          {MANDATORY_POLICY_LINKS.map((item, index) => (
            <Fragment key={item.slug}>
              {index > 0 && (
                <span className="ww-footer-sep" aria-hidden="true">
                  ·
                </span>
              )}
              <Link href={`/chinh-sach/${item.slug}`}>{t(item.footerLabelKey)}</Link>
            </Fragment>
          ))}
        </nav>
        <address className="ww-footer-legal" aria-label={t("footerLegalTitle")}>
          <p className="ww-footer-legal-row">
            <span className="ww-footer-legal-piece">{t("footerLegalOwner")}</span>
            <span className="ww-footer-sep" aria-hidden="true">
              {" · "}
            </span>
            <span className="ww-footer-legal-piece tabular-nums">{t("footerLegalTax")}</span>
          </p>
          <p>{t("footerLegalAddress")}</p>
          <p className="ww-footer-contact-line">
            <span className="ww-footer-contact-piece">
              {t("footerHotline")}:{" "}
              <a href={SHOP_PHONE_HREF} className="tabular-nums">
                {SHOP_PHONE_DISPLAY}
              </a>
            </span>
            <span className="ww-footer-sep" aria-hidden="true">
              {" · "}
            </span>
            <span className="ww-footer-contact-piece">{t("footerLegalHours")}</span>
          </p>
          <p className="ww-footer-contact-line">
            <span className="ww-footer-contact-piece ww-footer-email-piece">
              Email: <a href={`mailto:${SHOP_EMAIL}`}>{SHOP_EMAIL}</a>
            </span>
            <span className="ww-footer-sep" aria-hidden="true">
              {" · "}
            </span>
            <span className="ww-footer-contact-piece">
              <a
                href={messengerUrl || SHOP_FANPAGE_URL}
                target="_blank"
                rel="noopener noreferrer"
              >
                {t("contactFanpage")} ↗
              </a>
            </span>
          </p>
        </address>
        <div className="ww-footer-meta">
          <p className="ww-footer-copyright">© 2026 WHISPERING WOODS</p>
          <p className="ww-footer-disclaimer">{t("disclaimer")}</p>
        </div>
      </div>
    </footer>
  );
}
