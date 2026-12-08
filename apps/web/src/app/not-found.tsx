export default function NotFound() {
  return (
    <main className="mx-auto max-w-xl px-5 py-20 text-center">
      <h1 className="text-3xl font-bold">Không tìm thấy trang (404)</h1>
      <p className="mt-2" style={{ color: 'var(--text-secondary)' }}>
        Trang hoặc bộ bài bạn tìm không tồn tại.
      </p>
    </main>
  );
}
