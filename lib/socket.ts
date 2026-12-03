import { io, type Socket } from "socket.io-client";
import { getEffectiveConnection } from "./server-config";

let socket: Socket | null = null;

export function connectSocket(token: string): Socket {
  disconnectSocket();
  const { baseUrl, extraHeaders } = getEffectiveConnection();
  socket = io(baseUrl, {
    auth: { token },
    extraHeaders,
    transports: ["websocket", "polling"],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1500,
  });
  return socket;
}

export function getSocket(): Socket | null {
  return socket;
}

export function disconnectSocket() {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
}
