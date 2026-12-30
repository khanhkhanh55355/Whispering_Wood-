"use client";
import { useLocale } from "@/features/account/AppProviders";
import { HeroSlidesEditor } from "./media/HeroSlidesEditor";
import { CategoryArchwaysEditor } from "./media/CategoryArchwaysEditor";
import { StudioCertificatesEditor } from "./media/StudioCertificatesEditor";

export function StorefrontMediaEditor({
  initialPostId,
  onClearInitialPost,
}: {
  initialPostId?: string | null;
  onClearInitialPost?: () => void;
} = {}) {
  const { t: copy } = useLocale();
  return (
    <section className="erp-form" aria-labelledby="erp-storefront-media-heading">
      <div className="erp-heading">
        <h2 id="erp-storefront-media-heading" className="text-2xl">
          {copy("heroMediaTitle")}
        </h2>
      </div>
      <HeroSlidesEditor
        initialPostId={initialPostId}
        onClearInitialPost={onClearInitialPost}
      />
      <CategoryArchwaysEditor />
      <StudioCertificatesEditor />
    </section>
  );
}
