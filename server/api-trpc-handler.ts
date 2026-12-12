import "dotenv/config";
import { nodeHTTPRequestHandler } from "@trpc/server/adapters/node-http";
import { appRouter } from "./routers";
import { createContext } from "./_core/context";
import { clientKey, hit, limitForPath } from "./_core/rate-limit";

function getTrpcPath(req: any) {
  const queryPath = req.query?.trpc;
  if (Array.isArray(queryPath)) return queryPath.join("/");
  if (typeof queryPath === "string") return queryPath;

  const url = new URL(req.url || "/", "https://taximun.vercel.app");
  return decodeURIComponent(url.pathname.replace(/^\/api\/trpc\/?/, ""));
}

export default async function handler(req: any, res: any) {
  res.setHeader("x-taximun-api", "trpc-node-handler");

  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    res.end();
    return;
  }

  const path = getTrpcPath(req);

  // Rate limiting por IP y tipo de operación (MEJORAS-PROPUESTAS.md §4).
  // Ver el aviso de alcance en server/_core/rate-limit.ts (por instancia).
  const limit = limitForPath(path);
  const verdict = hit(clientKey(req.headers ?? {}, path), limit.options);
  res.setHeader("x-ratelimit-limit", String(limit.options.max));
  res.setHeader("x-ratelimit-remaining", String(verdict.remaining));
  if (!verdict.allowed) {
    res.statusCode = 429;
    res.setHeader("retry-after", String(Math.ceil(verdict.retryAfterMs / 1000)));
    res.setHeader("content-type", "application/json; charset=utf-8");
    res.end(JSON.stringify({
      error: {
        json: {
          message: `Demasiadas peticiones (límite ${limit.options.max}/${limit.options.windowMs / 1000}s). Inténtalo en unos segundos.`,
          code: -32005,
          data: { code: "TOO_MANY_REQUESTS", httpStatus: 429, path },
        },
      },
    }));
    return;
  }

  return nodeHTTPRequestHandler({
    router: appRouter,
    req,
    res,
    path,
    createContext: (opts) => createContext(opts as any),
    onError({ error, path }) {
      console.error("Taximun tRPC error", { path, message: error.message, code: error.code });
    },
  });
}
