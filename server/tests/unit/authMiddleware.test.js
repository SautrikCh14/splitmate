import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../src/config/env.js', () => ({
  env: { JWT_SECRET: 'q8Zr3vLk0pXw7nTb2YcJ5hMd9AeUfGs1RiOa4VxBt6WyNj', NODE_ENV: 'test' },
}));
vi.mock('../../src/services/authService.js', () => ({ findSessionUser: vi.fn() }));

const { requireAuth } = await import('../../src/middleware/authMiddleware.js');
const { findSessionUser } = await import('../../src/services/authService.js');
const { COOKIE_NAME, setAuthCookie } = await import('../../src/utils/authCookie.js');

function cookieFor(subject, remember = false) {
  let token;
  setAuthCookie({ cookie: (name, value) => (token = value) }, subject, remember);
  return token;
}

const request = (token) => ({ cookies: token === undefined ? {} : { [COOKIE_NAME]: token } });

beforeEach(() => findSessionUser.mockReset());

describe('protecting a route', () => {
  it('lets in someone whose cookie matches their account, and says whether they asked to be remembered', async () => {
    findSessionUser.mockResolvedValue({ id: 'u1', name: 'Alex' });
    const req = request(cookieFor({ userId: 'u1', tokenVersion: 3 }, true));
    const next = vi.fn();
    await requireAuth(req, {}, next);
    expect(findSessionUser).toHaveBeenCalledWith('u1', 3);
    expect(req.user).toEqual({ id: 'u1', name: 'Alex' });
    expect(req.auth).toEqual({ remember: true });
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('asks for a login when there is no cookie, without touching the database', async () => {
    const next = vi.fn();
    await expect(requireAuth(request(undefined), {}, next)).rejects.toMatchObject({ status: 401, message: 'Please log in to continue' });
    expect(findSessionUser).not.toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
  });

  it('says the session has expired for a forged cookie, without touching the database', async () => {
    const next = vi.fn();
    await expect(requireAuth(request('garbage'), {}, next)).rejects.toMatchObject({ status: 401, message: 'Your session has expired. Please log in again.' });
    expect(findSessionUser).not.toHaveBeenCalled();
  });

  it('refuses a cookie when the account says it is out of date, deleted or missing', async () => {
    findSessionUser.mockResolvedValue(null);
    const next = vi.fn();
    await expect(requireAuth(request(cookieFor({ userId: 'u1', tokenVersion: 0 })), {}, next)).rejects.toMatchObject({ status: 401 });
    expect(next).not.toHaveBeenCalled();
  });
});