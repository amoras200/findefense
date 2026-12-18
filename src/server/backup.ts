import { randomBytes, createHash } from "crypto";
import type { Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "./db";
import { z } from "zod";

const FORMAT = "minhas-financas-backup";
const VERSION = 2;

type Db = PrismaClient | Prisma.TransactionClient;

const optionalDate = z.coerce.date().nullable().optional();

export async function exportHousehold(householdId: string) {
  const household = await prisma.household.findUnique({ where: { id: householdId } });
  if (!household) throw new Error("HOUSEHOLD_NOT_FOUND");

  const [members, incomeSources, fixedExpenses, goals, months, oneOffSpends, ledger, invites] =
    await Promise.all([
      prisma.member.findMany({ where: { householdId }, include: { user: { select: { email: true, name: true } } } }),
      prisma.incomeSource.findMany({ where: { householdId } }),
      prisma.fixedExpense.findMany({ where: { householdId } }),
      prisma.goal.findMany({ where: { householdId } }),
      prisma.month.findMany({ where: { householdId } }),
      prisma.oneOffSpend.findMany({ where: { householdId } }),
      prisma.ledger.findMany({ where: { householdId } }),
      prisma.invite.findMany({ where: { householdId } }),
    ]);

  return {
    format: FORMAT,
    version: VERSION,
    exportedAt: new Date().toISOString(),
    household: { id: household.id, name: household.name, createdAt: household.createdAt.toISOString() },
    members: members.map((m) => ({
      userId: m.userId,
      email: m.user.email,
      name: m.user.name,
      role: m.role,
      createdAt: m.createdAt.toISOString(),
    })),
    incomeSources,
    fixedExpenses,
    goals,
    months,
    oneOffSpends,
    ledger,
    invites: invites.map((i) => ({
      id: i.id,
      expiresAt: i.expiresAt,
      usedAt: i.usedAt,
      createdAt: i.createdAt,
    })),
  };
}

const memberSchema = z.object({
  userId: z.string(),
  email: z.string().email(),
  name: z.string(),
  role: z.enum(["OWNER", "MEMBER"]),
  createdAt: optionalDate,
});

const incomeSchema = z.object({
  id: z.string(),
  name: z.string(),
  amountCents: z.number().int(),
  category: z.string().optional().default("SALARIO"),
  active: z.boolean(),
  createdAt: optionalDate,
  updatedAt: optionalDate,
});

const fixedSchema = incomeSchema.extend({
  category: z.string().optional().default("GERAL"),
});

const goalSchema = z.object({
  id: z.string(),
  name: z.string(),
  category: z.string(),
  targetCents: z.number().int(),
  months: z.number().int().nullable().optional(),
  pct: z.number().int().nullable().optional(),
  priority: z.number().int(),
  openingBalanceCents: z.number().int(),
  startYm: z.string().nullable().optional(),
  archivedAt: z.coerce.date().nullable().optional(),
  version: z.number().int().optional(),
  createdAt: optionalDate,
  updatedAt: optionalDate,
});

const monthSchema = z.object({
  id: z.string(),
  ym: z.string().regex(/^\d{4}-\d{2}$/),
  actualIncomeCents: z.number().int().nullable().optional(),
  extraCents: z.number().int(),
  closedAt: z.coerce.date().nullable().optional(),
  closeRunId: z.string().nullable().optional(),
  createdAt: optionalDate,
  updatedAt: optionalDate,
});

const spendSchema = z.object({
  id: z.string(),
  ym: z.string().regex(/^\d{4}-\d{2}$/),
  name: z.string(),
  amountCents: z.number().int(),
  category: z.string().optional().default("GERAL"),
  goalId: z.string().nullable().optional(),
  createdAt: optionalDate,
});

const ledgerSchema = z.object({
  id: z.string(),
  ym: z.string().regex(/^\d{4}-\d{2}$/),
  kind: z.enum(["INCOME", "SPEND", "CONTRIBUTION"]),
  goalId: z.string().nullable().optional(),
  description: z.string(),
  amountCents: z.number().int(),
  refId: z.string().nullable().optional(),
  createdBy: z.string().nullable().optional(),
  createdAt: optionalDate,
});

const inviteSchema = z.object({
  id: z.string(),
  expiresAt: z.coerce.date(),
  usedAt: z.coerce.date().nullable().optional(),
  createdAt: optionalDate,
});

export const backupSchema = z.object({
  format: z.literal(FORMAT),
  version: z.union([z.literal(1), z.literal(2)]),
  exportedAt: z.string().optional(),
  household: z.object({ id: z.string(), name: z.string(), createdAt: optionalDate }).optional(),
  members: z.array(memberSchema).default([]),
  incomeSources: z.array(incomeSchema).default([]),
  fixedExpenses: z.array(fixedSchema).default([]),
  goals: z.array(goalSchema).default([]),
  months: z.array(monthSchema).default([]),
  oneOffSpends: z.array(spendSchema).default([]),
  ledger: z.array(ledgerSchema).default([]),
  invites: z.array(inviteSchema).default([]),
});

export type Backup = z.infer<typeof backupSchema>;

export async function importHousehold(householdId: string, backup: Backup) {
  return prisma.$transaction(async (tx) => {
    const userIds = new Map<string, string>();
    const skippedMembers: string[] = [];
    for (const m of backup.members) {
      const user = await tx.user.findUnique({ where: { email: m.email.toLowerCase().trim() } });
      if (user) userIds.set(m.userId, user.id);
      else skippedMembers.push(m.email);
    }

    await tx.oneOffSpend.deleteMany({ where: { householdId } });
    await tx.ledger.deleteMany({ where: { householdId } });
    await tx.month.deleteMany({ where: { householdId } });
    await tx.goal.deleteMany({ where: { householdId } });
    await tx.fixedExpense.deleteMany({ where: { householdId } });
    await tx.incomeSource.deleteMany({ where: { householdId } });
    await tx.invite.deleteMany({ where: { householdId } });
    await tx.member.deleteMany({ where: { householdId } });

    const goalIds = new Map<string, string>();
    for (const g of backup.goals) {
      const created = await tx.goal.create({
        data: {
          householdId,
          name: g.name,
          category: g.category,
          targetCents: g.targetCents,
          months: g.months ?? null,
          pct: g.pct ?? null,
          priority: g.priority,
          openingBalanceCents: g.openingBalanceCents,
          startYm: g.startYm ?? null,
          archivedAt: g.archivedAt ?? null,
          version: g.version ?? 1,
          ...(g.createdAt ? { createdAt: g.createdAt } : {}),
          ...(g.updatedAt ? { updatedAt: g.updatedAt } : {}),
        },
      });
      goalIds.set(g.id, created.id);
    }

    for (const i of backup.incomeSources) {
      await tx.incomeSource.create({
        data: {
          householdId,
          name: i.name,
          amountCents: i.amountCents,
          category: i.category,
          active: i.active,
          ...(i.createdAt ? { createdAt: i.createdAt } : {}),
          ...(i.updatedAt ? { updatedAt: i.updatedAt } : {}),
        },
      });
    }
    for (const f of backup.fixedExpenses) {
      await tx.fixedExpense.create({
        data: {
          householdId,
          name: f.name,
          amountCents: f.amountCents,
          category: f.category,
          active: f.active,
          ...(f.createdAt ? { createdAt: f.createdAt } : {}),
          ...(f.updatedAt ? { updatedAt: f.updatedAt } : {}),
        },
      });
    }

    const monthYms = new Set(backup.months.map((m) => m.ym));
    for (const s of backup.oneOffSpends) monthYms.add(s.ym);
    for (const e of backup.ledger) monthYms.add(e.ym);
    const monthByYm = new Map(backup.months.map((m) => [m.ym, m]));
    for (const ym of monthYms) {
      const m = monthByYm.get(ym);
      await tx.month.create({
        data: {
          householdId,
          ym,
          actualIncomeCents: m?.actualIncomeCents ?? null,
          extraCents: m?.extraCents ?? 0,
          closedAt: m?.closedAt ?? null,
          closeRunId: m?.closeRunId ?? null,
          ...(m?.createdAt ? { createdAt: m.createdAt } : {}),
          ...(m?.updatedAt ? { updatedAt: m.updatedAt } : {}),
        },
      });
    }

    for (const s of backup.oneOffSpends) {
      await tx.oneOffSpend.create({
        data: {
          householdId,
          ym: s.ym,
          name: s.name,
          amountCents: s.amountCents,
          category: s.category,
          goalId: s.goalId ? goalIds.get(s.goalId) ?? null : null,
          ...(s.createdAt ? { createdAt: s.createdAt } : {}),
        },
      });
    }

    for (const e of backup.ledger) {
      await tx.ledger.create({
        data: {
          householdId,
          ym: e.ym,
          kind: e.kind,
          goalId: e.goalId ? goalIds.get(e.goalId) ?? null : null,
          description: e.description,
          amountCents: e.amountCents,
          refId: e.refId ?? null,
          createdBy: e.createdBy ? userIds.get(e.createdBy) ?? null : null,
          ...(e.createdAt ? { createdAt: e.createdAt } : {}),
        },
      });
    }

    for (const i of backup.invites) {
      const tokenHash = createHash("sha256").update(randomBytes(24)).digest("hex");
      await tx.invite.create({
        data: {
          householdId,
          tokenHash,
          expiresAt: i.expiresAt,
          usedAt: i.usedAt ?? null,
          ...(i.createdAt ? { createdAt: i.createdAt } : {}),
        },
      });
    }

    for (const [oldUserId, userId] of userIds) {
      const member = backup.members.find((m) => m.userId === oldUserId);
      if (!member) continue;
      await tx.member.create({
        data: {
          householdId,
          userId,
          role: member.role,
          ...(member.createdAt ? { createdAt: member.createdAt } : {}),
        },
      });
    }

    return { skippedMembers };
  });
}
