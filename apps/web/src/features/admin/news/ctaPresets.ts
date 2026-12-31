import type { MessageKey } from '@/lib/i18n';
import { failValidation, isValidHttpsUrl } from '@/lib/validation';

export type NewsCtaKind =
  | 'none'
  | 'on_sale'
  | 'pre_order'
  | 'in_stock'
  | 'all_products'
  | 'cat_tarot'
  | 'cat_oracle'
  | 'cat_lenormand'
  | 'cat_other'
  | 'combos'
  | 'product_group'
  | 'combo_item'
  | 'external';

export const STATIC_CTA_PRESETS: ReadonlyArray<{
  kind: Exclude<NewsCtaKind, 'none' | 'product_group' | 'combo_item' | 'external'>;
  url: string;
  labelKey: MessageKey;
  defaultButtonKey: MessageKey;
}> = [
  {
    kind: 'on_sale',
    url: '/san-pham?onSale=true',
    labelKey: 'erpCtaOptSale',
    defaultButtonKey: 'erpCtaBtnSale',
  },
  {
    kind: 'pre_order',
    url: '/san-pham?stockMode=PRE_ORDER',
    labelKey: 'erpCtaOptPreOrder',
    defaultButtonKey: 'erpCtaBtnPreOrder',
  },
  {
    kind: 'in_stock',
    url: '/san-pham?stockMode=IN_STOCK',
    labelKey: 'erpCtaOptInStock',
    defaultButtonKey: 'erpCtaBtnInStock',
  },
  {
    kind: 'all_products',
    url: '/san-pham',
    labelKey: 'erpCtaOptAllProducts',
    defaultButtonKey: 'exploreDecks',
  },
  {
    kind: 'cat_tarot',
    url: '/san-pham?category=tarot',
    labelKey: 'erpCtaOptTarot',
    defaultButtonKey: 'erpCtaBtnTarot',
  },
  {
    kind: 'cat_oracle',
    url: '/san-pham?category=oracle',
    labelKey: 'erpCtaOptOracle',
    defaultButtonKey: 'erpCtaBtnOracle',
  },
  {
    kind: 'cat_lenormand',
    url: '/san-pham?category=lenormand',
    labelKey: 'erpCtaOptLenormand',
    defaultButtonKey: 'erpCtaBtnLenormand',
  },
  {
    kind: 'cat_other',
    url: '/san-pham?category=khac',
    labelKey: 'erpCtaOptOther',
    defaultButtonKey: 'erpCtaBtnOther',
  },
  {
    kind: 'combos',
    url: '/combo',
    labelKey: 'erpCtaOptCombos',
    defaultButtonKey: 'erpCtaBtnCombos',
  },
];

export interface ParsedCtaDestination {
  kind: NewsCtaKind;
  productSlugs: string[];
  comboSlug: string;
  externalUrl: string;
}

export function parseCtaDestination(ctaUrl?: string | null): ParsedCtaDestination {
  const raw = ctaUrl?.trim() ?? '';
  if (!raw) return { kind: 'none', productSlugs: [], comboSlug: '', externalUrl: '' };

  const matchedPreset = STATIC_CTA_PRESETS.find((preset) => preset.url === raw);
  if (matchedPreset) {
    return { kind: matchedPreset.kind, productSlugs: [], comboSlug: '', externalUrl: '' };
  }

  if (raw.startsWith('/san-pham?')) {
    const sp = new URLSearchParams(raw.slice('/san-pham?'.length));
    const slugs = sp
      .getAll('slugs')
      .flatMap((v) => v.split(','))
      .map((v) => v.trim())
      .filter(Boolean);
    if (slugs.length) {
      return { kind: 'product_group', productSlugs: [...new Set(slugs)], comboSlug: '', externalUrl: '' };
    }
  }

  const singleProduct = raw.match(/^\/san-pham\/([a-z0-9]+(?:-[a-z0-9]+)*)$/);
  if (singleProduct?.[1]) {
    return {
      kind: 'product_group',
      productSlugs: [singleProduct[1]],
      comboSlug: '',
      externalUrl: '',
    };
  }

  const singleCombo = raw.match(/^\/combo\/([a-z0-9]+(?:-[a-z0-9]+)*)$/);
  if (singleCombo?.[1]) {
    return { kind: 'combo_item', productSlugs: [], comboSlug: singleCombo[1], externalUrl: '' };
  }

  return { kind: 'external', productSlugs: [], comboSlug: '', externalUrl: raw };
}

export function defaultCtaButtonKey(kind: NewsCtaKind): MessageKey | null {
  if (kind === 'none') return null;
  const preset = STATIC_CTA_PRESETS.find((p) => p.kind === kind);
  if (preset) return preset.defaultButtonKey;
  if (kind === 'product_group') return 'erpCtaBtnProductGroup';
  if (kind === 'combo_item') return 'erpCtaBtnCombos';
  return 'newsExploreNow';
}

export function buildCtaUrl(state: ParsedCtaDestination): string | null {
  if (state.kind === 'none') return null;
  const preset = STATIC_CTA_PRESETS.find((p) => p.kind === state.kind);
  if (preset) return preset.url;

  if (state.kind === 'product_group') {
    const unique = [...new Set(state.productSlugs.map((s) => s.trim()).filter(Boolean))];
    if (!unique.length) {
      failValidation('Vui lòng chọn ít nhất 1 bộ bài cho nút hành động cuối bài.');
    }
    if (unique.length > 30) {
      failValidation('Chỉ chọn tối đa 30 bộ bài cho một nhóm.');
    }
    return unique.length === 1 ? `/san-pham/${unique[0]}` : `/san-pham?slugs=${unique.join(',')}`;
  }

  if (state.kind === 'combo_item') {
    const slug = state.comboSlug.trim();
    if (!slug) failValidation('Vui lòng chọn 1 Combo cho nút hành động cuối bài.');
    return `/combo/${slug}`;
  }

  const ext = state.externalUrl.trim();
  if (!ext || !isValidHttpsUrl(ext)) {
    failValidation('Liên kết ngoài phải là URL HTTPS hợp lệ (bắt đầu bằng https://).');
  }
  return ext;
}
