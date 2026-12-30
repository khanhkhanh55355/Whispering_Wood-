import type { Metadata } from 'next';
import { AuthForm } from '@/features/account/AuthForm';
import { buildNoIndexMetadata } from '@/lib/seo';

export const metadata: Metadata = buildNoIndexMetadata('Quên mật khẩu');

export default function Page() {
  return <AuthForm mode="forgot" />;
}
