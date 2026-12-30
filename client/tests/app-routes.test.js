import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { navItems } from '../src/components/layout/navItems.js';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const app = read('../src/App.jsx');
const routePaths = [...app.matchAll(/path="([^"]+)"/g)].map((match) => match[1]);

describe('the routes in App.jsx', () => {
  it('has no placeholder pages left', () => {
    expect(app).not.toMatch(/PagePlaceholder/);
  });

  it('gives every menu item a page', () => {
    for (const item of navItems) expect(routePaths, item.label).toContain(item.to);
  });

  it('shows a real page for each menu item, not a redirect', () => {
    for (const item of navItems) {
      const match = new RegExp(`path="${item.to}" element=\\{<(\\w+)`).exec(app);
      expect(match, item.to).toBeTruthy();
      expect(match[1], item.to).not.toBe('Navigate');
    }
  });

  it('puts Recurring and Activity in the menu, so people can find them', () => {
    const labels = navItems.map((item) => item.label);
    expect(labels).toContain('Recurring');
    expect(labels).toContain('Activity');
  });

  it('keeps the menu free of repeats', () => {
    expect(new Set(navItems.map((item) => item.to)).size).toBe(navItems.length);
    expect(new Set(navItems.map((item) => item.label)).size).toBe(navItems.length);
  });

  it('gives every link in the landing footer and navigation a page', () => {
    for (const file of ['../src/components/landing/Footer.jsx', '../src/components/landing/LandingNav.jsx']) {
      const paths = [...read(file).matchAll(/to="(\/[^"#]*)"/g)].map((match) => match[1]);
      for (const path of paths) expect(routePaths, `${file}: ${path}`).toContain(path);
    }
  });

  it('keeps the password reset pages open to everyone, even people who are logged in', () => {
    const publicOnly = app.slice(app.indexOf('<PublicOnlyRoute />'), app.indexOf('</Route>', app.indexOf('<PublicOnlyRoute />')));
    expect(publicOnly).not.toMatch(/forgot-password|reset-password/);
    expect(routePaths).toContain('/forgot-password');
    expect(routePaths).toContain('/reset-password');
  });

  it('sends every other address to the home page', () => {
    expect(app).toMatch(/path="\*" element=\{<Navigate to="\/" replace \/>\}/);
  });
});