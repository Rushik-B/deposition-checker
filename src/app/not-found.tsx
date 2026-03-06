import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="page-shell">
      <section className="app-card empty-state">
        <p className="eyebrow">404</p>
        <h1>Route not found</h1>
        <p>This project exposes the contradiction detector at the root route.</p>
        <Link className="button button-primary" href="/">
          Go back home
        </Link>
      </section>
    </main>
  );
}
