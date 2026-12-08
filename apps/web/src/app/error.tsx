'use client';

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="mx-auto max-w-xl px-5 py-20 text-center">
      <h1 className="text-3xl font-bold">Đã xảy ra lỗi hệ thống</h1>
      <p className="mt-2" style={{ color: 'var(--text-secondary)' }}>
        Vui lòng thử tải lại trang hoặc liên hệ CSKH để được hỗ trợ.
      </p>
      <button
        type="button"
        onClick={reset}
        className="mt-6 rounded-lg px-5 py-2.5 font-semibold"
        style={{ backgroundColor: 'var(--cta-bg)', color: 'var(--cta-text)' }}
      >
        Thử lại
      </button>
    </main>
  );
}
