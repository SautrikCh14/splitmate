export function createShutdown({ server, disconnect, exit = process.exit, log = console.log, timeoutMs = 10000 }) {
  let shuttingDown = false;

  return async function shutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;
    log(`${signal} received. Finishing current requests, then shutting down.`);

    const timer = setTimeout(() => {
      log('Shutdown took too long. Forcing exit.');
      exit(1);
    }, timeoutMs);
    timer.unref();

    try {
      await new Promise((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
        server.closeIdleConnections?.();
      });
      await disconnect();
      clearTimeout(timer);
      exit(0);
    } catch (error) {
      log(`Shutdown failed: ${error.message}`);
      clearTimeout(timer);
      exit(1);
    }
  };
}