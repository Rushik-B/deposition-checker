'use client';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body>
        <main className="page-shell">
          <section className="app-card empty-state">
            <p className="eyebrow">Fatal error</p>
            <h1>The app failed to initialize</h1>
            <p>{error.message}</p>
            <button className="button button-primary" onClick={() => reset()} type="button">
              Retry
            </button>
          </section>
        </main>
      </body>
    </html>
  );
}
