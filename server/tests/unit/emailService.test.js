import { describe, it, expect, vi, afterEach } from 'vitest';
import { sendResetEmail } from '../../src/services/emailService.js';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('sending email', () => {
  it('calls Resend with the key and sender', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('RESEND_API_KEY', 'test-key');
    vi.stubEnv('EMAIL_FROM', 'SplitMate <no-reply@example.com>');
    const fetch = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal('fetch', fetch);

    sendResetEmail('alex@example.com', 'https://site.example/reset-password?token=abc');

    const [url, options] = fetch.mock.calls[0];
    expect(url).toBe('https://api.resend.com/emails');
    expect(options.headers.Authorization).toBe('Bearer test-key');
    expect(JSON.parse(options.body)).toMatchObject({ from: 'SplitMate <no-reply@example.com>', to: ['alex@example.com'] });
  });

  it('never logs the link in production', () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('RESEND_API_KEY', '');
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});

    sendResetEmail('alex@example.com', 'https://site.example/secret-link');

    expect(log).not.toHaveBeenCalled();
    expect(JSON.stringify(error.mock.calls)).not.toContain('secret-link');
  });
});
