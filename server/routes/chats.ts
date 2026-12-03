import { and, desc, eq, ilike, inArray, ne, or } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { conversationMembers, conversations, messages, users } from "../../drizzle/schema";
import { requireAuth, type AuthedRequest } from "../crypto";
import { db } from "../db";
import { getIO, isUserOnline } from "../socket";

export const chatsRouter = Router();
chatsRouter.use(requireAuth);

chatsRouter.get("/users/search", async (req: AuthedRequest, res) => {
  const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
  const me = req.auth!.userId;

  const rows = await db
    .select({
      id: users.id,
      username: users.username,
      displayName: users.displayName,
      publicKey: users.publicKey,
      avatarColor: users.avatarColor,
      lastSeenAt: users.lastSeenAt,
    })
    .from(users)
    .where(
      q
        ? and(
            ne(users.id, me),
            or(ilike(users.username, `%${q}%`), ilike(users.displayName, `%${q}%`)),
          )
        : ne(users.id, me),
    )
    .limit(30);

  res.json({
    users: rows.map((u) => ({
      ...u,
      online: isUserOnline(u.id),
    })),
  });
});

chatsRouter.get("/chats", async (req: AuthedRequest, res) => {
  const me = req.auth!.userId;

  const myMemberships = await db
    .select({ conversationId: conversationMembers.conversationId })
    .from(conversationMembers)
    .where(eq(conversationMembers.userId, me));

  if (myMemberships.length === 0) {
    res.json({ chats: [] });
    return;
  }

  const convIds = myMemberships.map((m) => m.conversationId);
  const convRows = await db
    .select()
    .from(conversations)
    .where(inArray(conversations.id, convIds))
    .orderBy(desc(conversations.updatedAt));

  const memberRows = await db
    .select({
      conversationId: conversationMembers.conversationId,
      id: users.id,
      username: users.username,
      displayName: users.displayName,
      publicKey: users.publicKey,
      avatarColor: users.avatarColor,
      lastSeenAt: users.lastSeenAt,
    })
    .from(conversationMembers)
    .innerJoin(users, eq(conversationMembers.userId, users.id))
    .where(inArray(conversationMembers.conversationId, convIds));

  const result = await Promise.all(
    convRows.map(async (conv) => {
      const members = memberRows
        .filter((m) => m.conversationId === conv.id)
        .map((m) => ({
          id: m.id,
          username: m.username,
          displayName: m.displayName,
          publicKey: m.publicKey,
          avatarColor: m.avatarColor,
          online: isUserOnline(m.id),
        }));

      const [lastMessage] = await db
        .select()
        .from(messages)
        .where(eq(messages.conversationId, conv.id))
        .orderBy(desc(messages.id))
        .limit(1);

      return {
        id: conv.id,
        type: conv.type,
        title: conv.title,
        updatedAt: conv.updatedAt,
        members,
        lastMessage: lastMessage ?? null,
      };
    }),
  );

  res.json({ chats: result });
});

chatsRouter.post("/chats/direct", async (req: AuthedRequest, res) => {
  const schema = z.object({
    targetUserId: z.number().int().positive(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "معرف المستخدم غير صالح" });
    return;
  }

  const me = req.auth!.userId;
  const targetId = parsed.data.targetUserId;
  if (me === targetId) {
    res.status(400).json({ error: "لا يمكنك بدء محادثة مع نفسك" });
    return;
  }

  const [targetUser] = await db.select().from(users).where(eq(users.id, targetId)).limit(1);
  if (!targetUser) {
    res.status(404).json({ error: "المستخدم غير موجود" });
    return;
  }

  const myConvs = await db
    .select({ conversationId: conversationMembers.conversationId })
    .from(conversationMembers)
    .where(eq(conversationMembers.userId, me));

  if (myConvs.length > 0) {
    const targetShared = await db
      .select({ conversationId: conversationMembers.conversationId })
      .from(conversationMembers)
      .where(
        and(
          eq(conversationMembers.userId, targetId),
          inArray(
            conversationMembers.conversationId,
            myConvs.map((c) => c.conversationId),
          ),
        ),
      );

    for (const shared of targetShared) {
      const [conv] = await db
        .select()
        .from(conversations)
        .where(and(eq(conversations.id, shared.conversationId), eq(conversations.type, "direct")))
        .limit(1);
      if (conv) {
        res.json({ conversationId: conv.id });
        return;
      }
    }
  }

  const [created] = await db
    .insert(conversations)
    .values({ type: "direct" })
    .returning();

  await db.insert(conversationMembers).values([
    { conversationId: created.id, userId: me },
    { conversationId: created.id, userId: targetId },
  ]);

  res.status(201).json({ conversationId: created.id });
});

chatsRouter.get("/chats/:id", async (req: AuthedRequest, res) => {
  const convId = Number(req.params.id);
  const me = req.auth!.userId;
  if (!Number.isInteger(convId) || convId <= 0) {
    res.status(400).json({ error: "معرف المحادثة غير صالح" });
    return;
  }

  const members = await db
    .select({
      id: users.id,
      username: users.username,
      displayName: users.displayName,
      publicKey: users.publicKey,
      avatarColor: users.avatarColor,
    })
    .from(conversationMembers)
    .innerJoin(users, eq(conversationMembers.userId, users.id))
    .where(eq(conversationMembers.conversationId, convId));

  if (!members.some((m) => m.id === me)) {
    res.status(403).json({ error: "غير مصرح لك بالوصول لهذه المحادثة" });
    return;
  }

  const msgRows = await db
    .select()
    .from(messages)
    .where(eq(messages.conversationId, convId))
    .orderBy(messages.id)
    .limit(100);

  res.json({
    chat: {
      id: convId,
      members: members.map((m) => ({ ...m, online: isUserOnline(m.id) })),
    },
    messages: msgRows,
  });
});

chatsRouter.post("/chats/:id/messages", async (req: AuthedRequest, res) => {
  const convId = Number(req.params.id);
  const me = req.auth!.userId;
  if (!Number.isInteger(convId) || convId <= 0) {
    res.status(400).json({ error: "معرف المحادثة غير صالح" });
    return;
  }

  const envelopeSchema = z.object({
    nonce: z.string().min(8),
    key: z.string().min(8),
  });
  const bodySchema = z.object({
    ciphertext: z.string().min(4),
    nonce: z.string().min(8),
    senderPublicKey: z.string().min(16),
    encryptedKeys: z.record(z.string(), envelopeSchema),
  });

  const parsed = bodySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "صيغة الرسالة المشفرة غير صالحة" });
    return;
  }

  const members = await db
    .select({ userId: conversationMembers.userId })
    .from(conversationMembers)
    .where(eq(conversationMembers.conversationId, convId));

  if (!members.some((m) => m.userId === me)) {
    res.status(403).json({ error: "غير مصرح لك بالإرسال في هذه المحادثة" });
    return;
  }

  const [saved] = await db
    .insert(messages)
    .values({
      conversationId: convId,
      senderId: me,
      ciphertext: parsed.data.ciphertext,
      nonce: parsed.data.nonce,
      senderPublicKey: parsed.data.senderPublicKey,
      encryptedKeys: parsed.data.encryptedKeys,
    })
    .returning();

  await db
    .update(conversations)
    .set({ updatedAt: new Date() })
    .where(eq(conversations.id, convId));

  const io = getIO();
  if (io) {
    for (const member of members) {
      io.to(`user:${member.userId}`).emit("message:new", saved);
    }
  }

  res.status(201).json({ message: saved });
});
