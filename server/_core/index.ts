import "dotenv/config";
import express from "express";
import { createServer } from "http";
import net from "net";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { registerOAuthRoutes } from "./oauth";
import { registerStorageProxy } from "./storageProxy";
import { appRouter } from "../routers";
import { clientKey, hit, limitForPath } from "./rate-limit";
import { createContext } from "./context";
import { serveStatic, setupVite } from "./vite";
import { registerStripeWebhook } from "../stripe-webhook";

function isPortAvailable(port: number): Promise<boolean> {
  return new Promise(resolve => {
    const server = net.createServer();
    server.listen(port, () => {
      server.close(() => resolve(true));
    });
    server.on("error", () => resolve(false));
  });
}

async function findAvailablePort(startPort: number = 3000): Promise<number> {
  for (let port = startPort; port < startPort + 20; port++) {
    if (await isPortAvailable(port)) {
      return port;
    }
  }
  throw new Error(`No available port found starting from ${startPort}`);
}

async function startServer() {
  const app = express();
  const server = createServer(app);

  // Stripe requires the exact raw request body to validate its signature.
  app.use("/api/webhooks/stripe", express.raw({ type: "application/json", limit: "2mb" }));
  registerStripeWebhook(app);

  // Configure body parser with larger size limit for file uploads.
  app.use(express.json({ limit: "50mb" }));
  app.use(express.urlencoded({ limit: "50mb", extended: true }));
  registerStorageProxy(app);
  registerOAuthRoutes(app);
  // Rate limiting por IP y tipo de operación (MEJORAS-PROPUESTAS.md §4).
  // En Vercel el límite se aplica dentro del bundle (server/api-trpc-handler.ts);
  // aquí cubre `pnpm start` (sirve también la SPA en el mismo proceso).
  app.use("/api/trpc", (req: any, res: any, next: any) => {
    const limit = limitForPath(req.path.replace(/^\/+|\/+$/g, ""));
    const verdict = hit(clientKey(req.headers ?? {}, req.path), limit.options);
    res.setHeader("x-ratelimit-limit", String(limit.options.max));
    res.setHeader("x-ratelimit-remaining", String(verdict.remaining));
    if (!verdict.allowed) {
      res.status(429).json({ error: { message: "Demasiadas peticiones. Inténtalo en unos segundos.", code: "TOO_MANY_REQUESTS" } });
      return;
    }
    next();
  });
  // tRPC API
  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext,
    })
  );
  // development mode uses Vite, production mode uses static files
  if (process.env.NODE_ENV === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  const preferredPort = parseInt(process.env.PORT || "3000");
  const port = await findAvailablePort(preferredPort);

  if (port !== preferredPort) {
    console.log(`Port ${preferredPort} is busy, using port ${port} instead`);
  }

  server.listen(port, () => {
    console.log(`Server running on http://localhost:${port}/`);
  });
}

startServer().catch(console.error);
