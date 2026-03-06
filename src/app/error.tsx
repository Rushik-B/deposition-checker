'use client';

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="page-shell">
      <section className="app-card empty-state">
        <p className="eyebrow">Application error</p>
        <h1>Something broke while rendering the page</h1>
        <p>{error.message}</p>
        <button className="button button-primary" onClick={() => reset()} type="button">
          Try again
        </button>
      </section>
    </main>
  );
}
