"use client";
import { useState } from "react";
import { useLocale } from "@/features/account/AppProviders";
import { adminApi } from "@/lib/api/admin.api";
import { useAdminResource } from "../useAdmin";
import { useAuthForm } from "@/features/staff/useErp";
import { ErpState, StatusBadge } from "@/components/admin/ErpUi";
import { Button } from "@/components/ui/Button";
import { emitToast } from "@/lib/toast";
import { allStudios } from "../StudiosPanel";
import { formatCertificateDate } from "@/features/catalog/certificates";
import type { StudioCertificate } from "@/types/catalog.types";
import { StudioCertificateForm } from "./StudioCertificateForm";

export function StudioCertificatesEditor() {
  const { t: copy, locale } = useLocale();
  const certificates = useAdminResource(
    () => adminApi.list("certificates", { limit: 100 }),
    "certificates",
  );
  const studios = useAdminResource(allStudios, "certificate-studios");
  const [selected, setSelected] = useState<StudioCertificate | "new" | null>(null);
  const quickForm = useAuthForm();

  const list = certificates.data?.data ?? [];

  return (
    <div className="erp-panel erp-form">
      <div className="erp-heading">
        <div>
          <h3>{copy("erpCertsTitle")}</h3>
          <p className="ww-muted">{copy("erpCertsHint")}</p>
        </div>
        <Button onClick={() => setSelected("new")}>{copy("erpCertAdd")}</Button>
      </div>
      <ErpState {...certificates} />
      <ErpState error={quickForm.error} />
      {quickForm.success && <p role="status">{quickForm.success}</p>}
      {certificates.data && (
        <div className="erp-table-wrap">
          <table className="erp-table">
            <thead>
              <tr>
                <th>{copy("displayOrder")}</th>
                <th>{copy("erpCertPartnerName")}</th>
                <th>{copy("certificateIssuedLabel")}</th>
                <th>{copy("erp74")}</th>
                <th>{copy("erp75")}</th>
              </tr>
            </thead>
            <tbody>
              {list.map((cert) => {
                const issued = formatCertificateDate(cert.issuedDate, locale);
                return (
                  <tr key={cert.id}>
                    <td className="tabular-nums">{cert.sortOrder}</td>
                    <td>
                      <div className="erp-banner-cell">
                        <div data-theme="dark" className="ww-media-frame erp-cert-thumb">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={cert.imageUrl} alt={cert.title} />
                        </div>
                        <div>
                          <strong>{cert.partnerName}</strong>
                          <p className="ww-muted">{cert.title}</p>
                          {cert.studio && (
                            <small className="ww-muted">
                              {copy("studio")}: {cert.studio.name}
                            </small>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="tabular-nums">{issued ?? "—"}</td>
                    <td>
                      <StatusBadge tone={cert.isActive ? "celestial" : "rose"}>
                        {cert.isActive ? copy("erp238") : copy("erp239")}
                      </StatusBadge>
                    </td>
                    <td>
                      <div className="erp-actions">
                        <Button variant="secondary" onClick={() => setSelected(cert)}>
                          {copy("erp187")}
                        </Button>
                        <Button
                          variant="secondary"
                          disabled={quickForm.busy}
                          onClick={() => {
                            void quickForm.run(async () => {
                              await adminApi.updateCertificate(cert.id, {
                                isActive: !cert.isActive,
                              });
                              certificates.retry();
                              quickForm.setSuccess(copy("erpCertSaved"));
                              emitToast({ message: copy("erpCertSaved"), tone: "celestial" });
                            });
                          }}
                        >
                          {cert.isActive ? copy("erp239") : copy("erp238")}
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!list.length && <p className="erp-panel">{copy("erpCertEmpty")}</p>}
        </div>
      )}
      {selected && (
        <StudioCertificateForm
          key={selected === "new" ? "new" : selected.id}
          certificate={selected}
          studios={studios.data ?? []}
          defaultSortOrder={
            selected === "new"
              ? list.length
                ? Math.max(...list.map((c) => c.sortOrder)) + 1
                : 0
              : selected.sortOrder
          }
          close={() => setSelected(null)}
          saved={(message) => {
            setSelected(null);
            certificates.retry();
            quickForm.setSuccess(message);
            emitToast({ message, tone: "celestial" });
          }}
        />
      )}
    </div>
  );
}
