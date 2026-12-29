import type { MessageKey } from '@/lib/i18n';

export interface PolicyLinkItem {
  slug: string;
  tabLabelKey: MessageKey;
  footerLabelKey: MessageKey;
}

/**
 * 09 chính sách công bố bắt buộc trên website TMĐT bán hàng trực tiếp
 * theo Luật TMĐT 2025 & Nghị định 248/2026/NĐ-CP.
 */
export const MANDATORY_POLICY_LINKS: readonly PolicyLinkItem[] = [
  { slug: 'purchase-policy', tabLabelKey: 'purchasePolicy', footerLabelKey: 'footerPurchasePolicy' },
  { slug: 'return-policy', tabLabelKey: 'returnPolicy', footerLabelKey: 'footerReturnPolicy48' },
  { slug: 'privacy-policy', tabLabelKey: 'privacyPolicy', footerLabelKey: 'footerPrivacyPolicy' },
  { slug: 'pricing-policy', tabLabelKey: 'pricingPolicy', footerLabelKey: 'footerPricingPolicy' },
  { slug: 'payment-policy', tabLabelKey: 'paymentPolicy', footerLabelKey: 'footerPaymentPolicy' },
  { slug: 'complaint-policy', tabLabelKey: 'complaintPolicy', footerLabelKey: 'footerComplaintPolicy' },
  { slug: 'online-support', tabLabelKey: 'onlineSupportPolicy', footerLabelKey: 'footerOnlineSupportPolicy' },
  { slug: 'terms-of-use', tabLabelKey: 'termsOfUsePolicy', footerLabelKey: 'footerTermsOfUsePolicy' },
  {
    slug: 'rights-and-obligations',
    tabLabelKey: 'rightsAndObligationsPolicy',
    footerLabelKey: 'footerRightsAndObligationsPolicy',
  },
] as const;
