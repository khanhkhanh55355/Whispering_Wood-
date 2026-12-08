import vi from '../../messages/vi.json';
import en from '../../messages/en.json';
import zh from '../../messages/zh.json';
import ko from '../../messages/ko.json';
import type { Locale } from '@/types/common.types';
export const locales: Locale[] = ['vi', 'en', 'zh', 'ko'];
export const localeNames: Record<Locale, string> = { vi: 'Tiếng Việt', en: 'English', zh: '中文', ko: '한국어' };
export const resolveLocale = (value?: string | null): Locale => locales.includes(value as Locale) ? value as Locale : 'vi';
const dictionaries = { vi, en, zh, ko };
export type MessageKey = keyof typeof vi.ui;
export function translate(locale: Locale, key: MessageKey) { return dictionaries[locale]?.ui[key] || vi.ui[key]; }
export function getDictionary(locale: string = 'vi') { return dictionaries[resolveLocale(locale)]; }
export function localizedContent<T>(content: Partial<Record<Locale, T>>, locale: Locale): T | undefined { return content[locale] ?? content.vi; }
