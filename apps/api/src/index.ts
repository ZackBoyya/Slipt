import "dotenv/config";
import { createApp } from "./app";
import { assertAuthConfig } from "./auth";
import { pool } from "./db";

assertAuthConfig();

const app = createApp();
const port = Number(process.env.PORT) || 4000;
const server = app.listen(port, "0.0.0.0", () => {
  console.log(`Slipt API listening on http://0.0.0.0:${port}`);
});

let isShuttingDown = false;

async function shutdown(signal: string): Promise<void> {
  if (isShuttingDown) {
    return;
  }
  isShuttingDown = true;
  console.log(`Received ${signal}, shutting down Slipt API...`);

  const forceExitTimer = setTimeout(() => {
    console.error("Forced shutdown after 10s timeout");
    process.exit(1);
  }, 10_000);
  forceExitTimer.unref();

  server.closeIdleConnections?.();
  server.close(async (closeErr) => {
    try {
      await pool.end();
    } catch (poolErr) {
      console.error("Error closing PostgreSQL pool:", poolErr);
    } finally {
      clearTimeout(forceExitTimer);
    }

    if (closeErr) {
      console.error("Error closing HTTP server:", closeErr);
      process.exit(1);
    }
    process.exit(0);
  });
}

process.on("SIGTERM", () => {
  void shutdown("SIGTERM");
});
process.on("SIGINT", () => {
  void shutdown("SIGINT");
});
process.on("unhandledRejection", (reason) => {
  console.error("Unhandled promise rejection:", reason);
});
