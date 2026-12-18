import { createHash, randomBytes } from "crypto";
import { prisma } from "./db";

const INVITE_DAYS = 7;

export class InviteError extends Error {}

export function generateInviteToken(): string {
  return randomBytes(24).toString("hex");
}

export function hashInviteToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function createInvite(householdId: string) {
  const token = generateInviteToken();
  const invite = await prisma.invite.create({
    data: {
      householdId,
      tokenHash: hashInviteToken(token),
      expiresAt: new Date(Date.now() + INVITE_DAYS * 24 * 60 * 60 * 1000),
    },
  });
  return { token, expiresAt: invite.expiresAt };
}

export async function listInvites(householdId: string) {
  const invites = await prisma.invite.findMany({
    where: { householdId },
    orderBy: { createdAt: "desc" },
    select: { id: true, expiresAt: true, usedAt: true, createdAt: true },
  });
  return invites;
}

export async function acceptInvite(input: {
  token: string;
  email: string;
  name: string;
  passwordHash: string;
}) {
  const tokenHash = hashInviteToken(input.token);
  const email = input.email.toLowerCase().trim();

  return prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<
      Array<{ id: string; household_id: string; expires_at: Date; used_at: Date | null }>
    >`
      SELECT id, "householdId" as household_id, "expiresAt" as expires_at, "usedAt" as used_at
      FROM "Invite" WHERE "tokenHash" = ${tokenHash} FOR UPDATE
    `;
    const invite = rows[0];
    if (!invite || invite.used_at || invite.expires_at < new Date()) {
      throw new InviteError("Convite inválido ou expirado");
    }

    const existing = await tx.user.findUnique({ where: { email } });
    if (existing) throw new InviteError("Este e-mail já possui uma conta");

    const user = await tx.user.create({
      data: { email, name: input.name.trim(), passwordHash: input.passwordHash },
    });
    await tx.member.create({
      data: { householdId: invite.household_id, userId: user.id, role: "MEMBER" },
    });
    await tx.invite.update({
      where: { id: invite.id },
      data: { usedAt: new Date() },
    });
    return user;
  });
}
