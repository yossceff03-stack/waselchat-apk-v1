import type { Server as HttpServer } from "node:http";
import { eq } from "drizzle-orm";
import { Server } from "socket.io";
import { conversationMembers, users } from "../drizzle/schema";
import { verifyAuthToken } from "./crypto";
import { db } from "./db";

const onlineSockets = new Map<number, Set<string>>();

export function isUserOnline(userId: number): boolean {
  return (onlineSockets.get(userId)?.size ?? 0) > 0;
}

let ioInstance: Server | null = null;

export function getIO(): Server | null {
  return ioInstance;
}

export function setupSocket(httpServer: HttpServer) {
  const io = new Server(httpServer, {
    cors: {
      origin: process.env.CORS_ORIGIN || "*",
      methods: ["GET", "POST"],
    },
    transports: ["websocket", "polling"],
  });

  io.use(async (socket, next) => {
    const token =
      typeof socket.handshake.auth?.token === "string"
        ? socket.handshake.auth.token
        : "";
    const auth = await verifyAuthToken(token);
    if (!auth) {
      next(new Error("Unauthorized"));
      return;
    }
    socket.data.userId = auth.userId;
    socket.data.username = auth.username;
    next();
  });

  io.on("connection", (socket) => {
    const userId = socket.data.userId as number;
    const set = onlineSockets.get(userId) ?? new Set<string>();
    const wasOffline = set.size === 0;
    set.add(socket.id);
    onlineSockets.set(userId, set);

    socket.join(`user:${userId}`);
    if (wasOffline) {
      io.emit("presence:update", { userId, online: true });
    }

    socket.on("typing:update", async (payload: { conversationId: number; typing: boolean }) => {
      if (!payload || typeof payload.conversationId !== "number") return;
      const members = await db
        .select({ userId: conversationMembers.userId })
        .from(conversationMembers)
        .where(eq(conversationMembers.conversationId, payload.conversationId));

      if (!members.some((m) => m.userId === userId)) return;
      for (const m of members) {
        if (m.userId !== userId) {
          io.to(`user:${m.userId}`).emit("typing:update", {
            conversationId: payload.conversationId,
            userId,
            typing: Boolean(payload.typing),
          });
        }
      }
    });

    socket.on("disconnect", async () => {
      const current = onlineSockets.get(userId);
      if (current) {
        current.delete(socket.id);
        if (current.size === 0) {
          onlineSockets.delete(userId);
          await db
            .update(users)
            .set({ lastSeenAt: new Date() })
            .where(eq(users.id, userId))
            .catch(() => undefined);
          io.emit("presence:update", { userId, online: false });
        }
      }
    });
  });

  ioInstance = io;
  return io;
}
