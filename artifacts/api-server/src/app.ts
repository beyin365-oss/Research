import express, { type Express } from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import path from "node:path";
import { existsSync } from "node:fs";
import router from "./routes";
import { logger } from "./lib/logger";
import { clerkMiddleware } from "@clerk/express";
import { CLERK_PROXY_PATH, clerkProxyMiddleware, getClerkProxyHost } from "./middlewares/clerkProxyMiddleware";
import { publishableKeyFromHost } from "@clerk/shared/keys";

const app: Express = express();

app.use(CLERK_PROXY_PATH, clerkProxyMiddleware());
app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
app.use(cors());
app.use(
  clerkMiddleware((req) => ({
    publishableKey: publishableKeyFromHost(
      getClerkProxyHost(req) ?? "",
      process.env.CLERK_PUBLISHABLE_KEY,
    ),
  })),
);
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use("/api", router);

// In Replit, the frontend and API are separate artifact services. On generic
// hosts, the root build/start scripts run both builds and let this API serve
// the compiled SPA from the same origin.
const frontendCandidates = [
  process.env.FRONTEND_DIST_DIR,
  path.resolve(process.cwd(), "artifacts/patternai/dist/public"),
  path.resolve(process.cwd(), "../patternai/dist/public"),
].filter((candidate): candidate is string => Boolean(candidate));
const frontendDist = frontendCandidates.find((candidate) => existsSync(candidate));
if (frontendDist) {
  app.use(express.static(frontendDist, { index: "index.html" }));
  app.get(/^(?!\/api(?:\/|$)).*/, (_req, res) => {
    res.sendFile(path.join(frontendDist, "index.html"));
  });
}

export default app;
