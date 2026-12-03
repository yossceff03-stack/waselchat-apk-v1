import "dotenv/config";
import { createServer } from "node:http";
import express from "express";
import { authRouter } from "./routes/auth";
import { chatsRouter } from "./routes/chats";
import { setupSocket } from "./socket";

const app = express();
const httpServer = createServer(app);

app.set("trust proxy", 1);

app.use((req, res, next) => {
  res.header("Access-Control-Allow-Origin", process.env.CORS_ORIGIN || "*");
  res.header("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
  res.header(
    "Access-Control-Allow-Headers",
    "Content-Type, Authorization, X-Wasel-Proxy, X-Wasel-Target",
  );
  if (req.method === "OPTIONS") {
    res.sendStatus(204);
    return;
  }
  next();
});

app.use(express.json({ limit: "2mb" }));

app.get("/api/ping", (_req, res) => {
  res.json({ ok: true, service: "waselchat", time: Date.now() });
});

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, timestamp: Date.now() });
});

app.use("/api/auth", authRouter);
app.use("/api", chatsRouter);

setupSocket(httpServer);

const port = Number(process.env.PORT || 3000);
httpServer.listen(port, "0.0.0.0", () => {
  console.log(`[wasel-server] listening on 0.0.0.0:${port}`);
});
