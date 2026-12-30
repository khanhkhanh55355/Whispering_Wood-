import type { Metadata } from 'next';
import { AuthForm } from '@/features/account/AuthForm';
import { buildNoIndexMetadata } from '@/lib/seo';

export const metadata: Metadata = buildNoIndexMetadata('Đăng nhập');

export default function Page() {
  return <AuthForm mode="login" />;
}
