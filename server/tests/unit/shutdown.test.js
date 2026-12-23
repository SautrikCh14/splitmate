import { describe, it, expect, vi } from 'vitest';
import { createShutdown } from '../../src/utils/shutdown.js';

function fakes({ closeError = null, disconnectError = null, closeNever = false } = {}) {
  const order = [];
  return {
    order,
    server: {
      close: (callback) => {
        order.push('close');
        if (!closeNever) setTimeout(() => callback(closeError), 0);
      },
      closeIdleConnections: () => order.push('closeIdle'),
    },
    disconnect: async () => {
      order.push('disconnect');
      if (disconnectError) throw disconnectError;
    },
    exit: vi.fn((code) => order.push(`exit ${code}`)),
    log: vi.fn(),
  };
}

describe('shutting down cleanly', () => {
  it('stops taking requests, closes the database, then exits with success, in that order', async () => {
    const f = fakes();
    await createShutdown(f)('SIGTERM');
    expect(f.order).toEqual(['close', 'closeIdle', 'disconnect', 'exit 0']);
    expect(f.log.mock.calls[0][0]).toContain('SIGTERM');
  });

  it('only does it once, even if the signal arrives twice', async () => {
    const f = fakes();
    const shutdown = createShutdown(f);
    await Promise.all([shutdown('SIGTERM'), shutdown('SIGINT')]);
    expect(f.order.filter((step) => step === 'disconnect')).toHaveLength(1);
    expect(f.exit).toHaveBeenCalledTimes(1);
  });

  it('exits with failure if closing the server or the database fails', async () => {
    const first = fakes({ closeError: new Error('still busy') });
    await createShutdown(first)('SIGTERM');
    expect(first.order).not.toContain('disconnect');
    expect(first.exit).toHaveBeenCalledWith(1);

    const second = fakes({ disconnectError: new Error('db gone') });
    await createShutdown(second)('SIGTERM');
    expect(second.exit).toHaveBeenCalledWith(1);
    expect(second.log).toHaveBeenCalledWith('Shutdown failed: db gone');
  });

  it('forces an exit if finishing takes too long', async () => {
    vi.useFakeTimers();
    const f = fakes({ closeNever: true });
    createShutdown({ ...f, timeoutMs: 5000 })('SIGTERM');
    await vi.advanceTimersByTimeAsync(5001);
    expect(f.exit).toHaveBeenCalledWith(1);
    vi.useRealTimers();
  });
});