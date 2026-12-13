const { createPortfolioServer } = require('./app');
const { connectMongoDB } = require('./config/db');
const analyticsService = require('./services/analyticsService');

const { server, config, store } = createPortfolioServer();
analyticsService.configureDataDir(config.dataDir);

let shuttingDown = false;
async function gracefulShutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\n[Argon Portfolio Server] Received ${signal}, flushing persistence before exit...`);
  try {
    await Promise.allSettled([
      analyticsService.persistNow(),
      typeof store.flushMongo === 'function' ? store.flushMongo() : Promise.resolve()
    ]);
  } finally {
    server.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 4000).unref();
  }
}

process.once('SIGINT', () => gracefulShutdown('SIGINT'));
process.once('SIGTERM', () => gracefulShutdown('SIGTERM'));

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`\n[Argon Portfolio Server] Port ${config.port} is already in use by another process.`);
    console.error(`[Argon Portfolio Server] Please close the running process or choose a different port.\n`);
    process.exit(1);
  } else {
    console.error('[Argon Portfolio Server] Server error:', err);
    process.exit(1);
  }
});

connectMongoDB(config.mongoUri, store, { allowFileFallback: config.allowFileFallback })
  .then(() => {
    server.listen(config.port, '0.0.0.0', () => {
      console.log(`[Argon Portfolio Server] Listening on http://localhost:${config.port}`);
      console.log(`[Argon Portfolio Server] Storage engine: ${store.mode}`);
      console.log(`[Argon Portfolio Server] Admin configured: ${store.hasAnyAdmin()}`);
    });
  })
  .catch((err) => {
    console.error('[Argon Portfolio Server] Startup aborted:', err.message);
    process.exit(1);
  });
