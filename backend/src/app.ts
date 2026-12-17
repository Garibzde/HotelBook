import express from "express";
import cors from "cors";
import helmet from "helmet";
import { env } from "./config/env.js";
import { httpLogger } from "./middleware/httpLogger.js";
import { notFound } from "./middleware/notFound.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { sendSuccess } from "./utils/response.js";
import apiRouter from "./routes/index.js";
import path from "node:path";
import { apiLimiter } from "./middleware/rateLimit.js";
import paymentRoutes from "./routes/payment.routes.js";
import docsRoutes from "./routes/docs.routes.js";

const app = express();
if(env.TRUST_PROXY > 0){
  app.set("trust proxy", env.TRUST_PROXY);
}

app.use(httpLogger);
app.use(helmet());
app.use(cors({ origin: env.CORS_ORIGIN.split(",").map((origin) => origin.trim()) }));
app.use(docsRoutes);

app.get("/api/health", (_req, res) => {
  sendSuccess(
    res,
    { status: "ok", timestamp: new Date().toISOString() },
    "HotelBook API is running",
  );
});

app.use(
  "/uploads",
  express.static(path.resolve(env.UPLOAD_DIR), {
    setHeaders: (res) => {
      res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
    },
  }),
);
app.use("/api/payments", paymentRoutes);
app.use(express.json({ limit: "1mb" }));
app.use("/api", apiLimiter);
app.use("/api", apiRouter);




app.use(notFound);
app.use(errorHandler);

export default app;
