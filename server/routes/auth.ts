import { eq } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { users } from "../../drizzle/schema";
import {
  generateRecoveryCode,
  hashSecret,
  normalizeRecoveryCode,
  requireAuth,
  signAuthToken,
  verifySecret,
  type AuthedRequest,
} from "../crypto";
import { db } from "../db";

const AVATAR_COLORS = ["#69E5C1", "#F4B8A6", "#A9C7FF", "#FFD68A", "#D6C0F7", "#B9E2C2"];

const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, "اسم المستخدم يجب أن يكون 3 أحرف على الأقل")
  .max(32, "اسم المستخدم طويل جداً")
  .regex(/^[a-z0-9_.]+$/, "يسمح فقط بالأحرف الإنجليزية والأرقام والنقطة والشرطة السفلية");

const registerSchema = z.object({
  username: usernameSchema,
  password: z.string().min(6, "كلمة المرور يجب أن تكون 6 أحرف على الأقل"),
  displayName: z.string().trim().min(1).max(60).optional(),
  publicKey: z.string().min(16, "مفتاح التشفير الطرفي مطلوب"),
});

const loginSchema = z.object({
  username: usernameSchema,
  password: z.string().min(1, "كلمة المرور مطلوبة"),
  publicKey: z.string().min(16).optional(),
});

const resetSchema = z.object({
  username: usernameSchema,
  recoveryCode: z.string().min(8, "رمز الاسترداد غير صالح"),
  newPassword: z.string().min(6, "كلمة المرور الجديدة يجب أن تكون 6 أحرف على الأقل"),
  publicKey: z.string().min(16).optional(),
});

function serializeUser(user: typeof users.$inferSelect) {
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    publicKey: user.publicKey,
    avatarColor: user.avatarColor,
    encryptedKeyBackup: user.encryptedKeyBackup,
  };
}

export const authRouter = Router();

authRouter.post("/register", async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "بيانات غير صالحة" });
    return;
  }

  const { username, password, displayName, publicKey } = parsed.data;
  const existing = await db.select().from(users).where(eq(users.username, username)).limit(1);
  if (existing.length > 0) {
    res.status(409).json({ error: "اسم المستخدم محجوز بالفعل" });
    return;
  }

  const recoveryCode = generateRecoveryCode();
  const avatarColor = AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)];

  const [created] = await db
    .insert(users)
    .values({
      username,
      displayName: displayName || username,
      passwordHash: hashSecret(password),
      recoveryCodeHash: hashSecret(normalizeRecoveryCode(recoveryCode)),
      publicKey,
      avatarColor,
    })
    .returning();

  const token = await signAuthToken(created.id, created.username);
  res.status(201).json({
    token,
    user: serializeUser(created),
    recoveryCode,
  });
});

authRouter.post("/login", async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "بيانات غير صالحة" });
    return;
  }

  const { username, password, publicKey } = parsed.data;
  const [user] = await db.select().from(users).where(eq(users.username, username)).limit(1);

  if (!user || !verifySecret(password, user.passwordHash)) {
    res.status(401).json({ error: "اسم المستخدم أو كلمة المرور غير صحيحة" });
    return;
  }

  let updatedUser = user;
  if (publicKey && publicKey !== user.publicKey && !user.encryptedKeyBackup) {
    const [u] = await db
      .update(users)
      .set({ publicKey, lastSeenAt: new Date() })
      .where(eq(users.id, user.id))
      .returning();
    updatedUser = u;
  }

  const token = await signAuthToken(updatedUser.id, updatedUser.username);
  res.json({
    token,
    user: serializeUser(updatedUser),
  });
});

authRouter.post("/reset-password", async (req, res) => {
  const parsed = resetSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "بيانات غير صالحة" });
    return;
  }

  const { username, recoveryCode, newPassword, publicKey } = parsed.data;
  const [user] = await db.select().from(users).where(eq(users.username, username)).limit(1);

  if (!user || !verifySecret(normalizeRecoveryCode(recoveryCode), user.recoveryCodeHash)) {
    res.status(401).json({ error: "اسم المستخدم أو رمز الاسترداد غير صحيح" });
    return;
  }

  const newRecoveryCode = generateRecoveryCode();
  const [updated] = await db
    .update(users)
    .set({
      passwordHash: hashSecret(newPassword),
      recoveryCodeHash: hashSecret(normalizeRecoveryCode(newRecoveryCode)),
      ...(publicKey && !user.encryptedKeyBackup ? { publicKey } : {}),
      lastSeenAt: new Date(),
    })
    .where(eq(users.id, user.id))
    .returning();

  const token = await signAuthToken(updated.id, updated.username);
  res.json({
    token,
    user: serializeUser(updated),
    newRecoveryCode,
  });
});

authRouter.post("/backup-key", requireAuth, async (req: AuthedRequest, res) => {
  const schema = z.object({
    encryptedKeyBackup: z.string().min(16),
    publicKey: z.string().min(16).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "بيانات النسخ الاحتياطي غير صالحة" });
    return;
  }

  await db
    .update(users)
    .set({
      encryptedKeyBackup: parsed.data.encryptedKeyBackup,
      ...(parsed.data.publicKey ? { publicKey: parsed.data.publicKey } : {}),
    })
    .where(eq(users.id, req.auth!.userId));

  res.json({ ok: true });
});

authRouter.get("/me", requireAuth, async (req: AuthedRequest, res) => {
  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.id, req.auth!.userId))
    .limit(1);

  if (!user) {
    res.status(404).json({ error: "المستخدم غير موجود" });
    return;
  }
  res.json({ user: serializeUser(user) });
});

authRouter.patch("/profile", requireAuth, async (req: AuthedRequest, res) => {
  const schema = z.object({
    displayName: z.string().trim().min(1).max(60),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "الاسم غير صالح" });
    return;
  }

  const [updated] = await db
    .update(users)
    .set({ displayName: parsed.data.displayName })
    .where(eq(users.id, req.auth!.userId))
    .returning();

  res.json({ user: serializeUser(updated) });
});
