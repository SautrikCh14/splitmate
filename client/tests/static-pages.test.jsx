import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import axe from 'axe-core';
import Contact from '../src/pages/Contact.jsx';
import Privacy from '../src/pages/Privacy.jsx';
import Terms from '../src/pages/Terms.jsx';
import Footer from '../src/components/landing/Footer.jsx';

const pages = [
  ['Contact', Contact],
  ['Privacy Policy', Privacy],
  ['Terms of Use', Terms],
];

async function problems(container) {
  const results = await axe.run(container, {
    runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'] },
    rules: { 'color-contrast': { enabled: false }, region: { enabled: false } },
  });
  return results.violations.map((violation) => `${violation.id}: ${violation.help}`);
}

describe.each(pages)('the %s page', (title, Page) => {
  it('has its title, a way back home, real content and the footer, and no "coming soon" text', () => {
    render(
      <MemoryRouter>
        <Page />
      </MemoryRouter>
    );
    expect(screen.getByRole('heading', { level: 1, name: title })).toBeTruthy();
    expect(screen.getAllByRole('link', { name: 'Back to home' })[0]).toHaveAttribute('href', '/');
    expect(screen.getAllByRole('heading', { level: 2 }).length).toBeGreaterThanOrEqual(3);
    expect(screen.getByRole('contentinfo')).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/coming soon/i);
  });

  it('has no accessibility problems the checker can find', async () => {
    const { container } = render(
      <MemoryRouter>
        <Page />
      </MemoryRouter>
    );
    expect(await problems(container)).toEqual([]);
  });
});

describe('what the pages say', () => {
  it('Contact points to the GitHub issues page and opens external links safely', () => {
    render(
      <MemoryRouter>
        <Contact />
      </MemoryRouter>
    );
    const issues = screen.getByRole('link', { name: 'open an issue on GitHub' });
    expect(issues).toHaveAttribute('href', 'https://github.com/SautrikCh14/splitmate/issues');
    for (const link of [issues, screen.getByRole('link', { name: 'GitHub' })]) {
      expect(link).toHaveAttribute('target', '_blank');
      expect(link.getAttribute('rel')).toContain('noopener');
    }
  });

  it('Privacy explains what is stored, cookies, who can see data and how deletion works', () => {
    render(
      <MemoryRouter>
        <Privacy />
      </MemoryRouter>
    );
    for (const heading of ['What we store', 'What we do not do', 'Who can see your data', 'Cookies', 'Deleting your account']) {
      expect(screen.getByRole('heading', { level: 2, name: heading })).toBeTruthy();
    }
    expect(screen.getByText(/Deleted user/)).toBeTruthy();
    expect(screen.getByText('Last updated: December 2026')).toBeTruthy();
  });

  it('Terms say that no money moves through the app', () => {
    render(
      <MemoryRouter>
        <Terms />
      </MemoryRouter>
    );
    expect(screen.getByText(/No money is ever moved or processed by the app/)).toBeTruthy();
  });
});

describe('the landing footer', () => {
  it('links to the three pages, and its About link works from any page', () => {
    const { container } = render(
      <MemoryRouter>
        <Footer />
      </MemoryRouter>
    );
    const footer = within(container);
    for (const path of ['/contact', '/privacy', '/terms']) {
      expect(container.querySelector(`a[href="${path}"]`), path).toBeTruthy();
    }
    expect(footer.getByRole('link', { name: /about/i })).toHaveAttribute('href', '/#about');
  });
});