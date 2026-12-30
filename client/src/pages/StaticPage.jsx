import { Link } from 'react-router-dom';
import Footer from '../components/landing/Footer';

export function Section({ title, children }) {
  return (
    <section>
      <h2 className="font-display text-2xl font-semibold">{title}</h2>
      <div className="mt-3 space-y-3 text-muted">{children}</div>
    </section>
  );
}

export default function StaticPage({ title, updated, children }) {
  return (
    <div className="min-h-screen">
      <header className="border-b border-line">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4 sm:px-8">
          <Link to="/" className="font-display text-2xl font-semibold">
            SplitMate
          </Link>
          <Link to="/" className="text-sm font-medium text-muted transition hover:text-ink">
            Back to home
          </Link>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-5 py-14 sm:px-8">
        <h1 className="font-display text-4xl font-semibold sm:text-5xl">{title}</h1>
        {updated && <p className="mt-3 text-sm text-muted">Last updated: {updated}</p>}
        <div className="mt-10 space-y-10 leading-relaxed">{children}</div>
      </main>
      <Footer />
    </div>
  );
}