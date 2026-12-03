import crypto from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { SignJWT, jwtVerify } from "jose";

const JWT_SECRET =
  process.env.JWT_SECRET || "dev-only-change-this-jwt-secret-in-render";

function getSecretKey() {
  return new TextEncoder().encode(JWT_SECRET);
}

export function hashSecret(value: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(value, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifySecret(value: string, storedHash: string): boolean {
  const [salt, keyHex] = storedHash.split(":");
  if (!salt || !keyHex) return false;
  const expected = Buffer.from(keyHex, "hex");
  const actual = crypto.scryptSync(value, salt, 64);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

export function generateRecoveryCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.randomBytes(12);
  let raw = "";
  for (let i = 0; i < 12; i++) {
    raw += chars[bytes[i] % chars.length];
  }
  return `WSL-${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
}

export function normalizeRecoveryCode(code: string): string {
  return code.trim().toUpperCase();
}

export async function signAuthToken(userId: number, username: string): Promise<string> {
  return new SignJWT({ sub: String(userId), username })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("90d")
    .sign(getSecretKey());
}

export async function verifyAuthToken(
  token: string,
): Promise<{ userId: number; username: string } | null> {
  try {
    const { payload } = await jwtVerify(token, getSecretKey(), {
      algorithms: ["HS256"],
    });
    const userId = Number(payload.sub);
    const username = typeof payload.username === "string" ? payload.username : "";
    if (!Number.isInteger(userId) || userId <= 0 || !username) return null;
    return { userId, username };
  } catch {
    return null;
  }
}

export type AuthedRequest = Request & {
  auth?: { userId: number; username: string };
};

export async function requireAuth(
  req: AuthedRequest,
  res: Response,
  next: NextFunction,
) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) {
    res.status(401).json({ error: "يرجى تسجيل الدخول أولاً" });
    return;
  }
  const token = header.slice("Bearer ".length).trim();
  const parsed = await verifyAuthToken(token);
  if (!parsed) {
    res.status(401).json({ error: "انتهت صلاحية الجلسة، أعد تسجيل الدخول" });
    return;
  }
  req.auth = parsed;
  next();
}
