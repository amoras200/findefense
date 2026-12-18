import { getAuth, unauthorized, badRequest } from "@/server/auth";
import { prisma } from "@/server/db";
import {
  VR_CATEGORIES,
  VR_CATEGORY_VALUES,
  VR_CREDIT_CATEGORY,
  type VrCategory,
} from "@/domain/vr";
import type { Prisma, PrismaClient } from "@prisma/client";
import { z } from "zod";

type Db = PrismaClient | Prisma.TransactionClient;

const patchSchema = z.object({
  creditCents: z.number().int().min(0),
  planned: z.object({
    VR_ALIMENTACAO: z.number().int().min(0),
    VR_LAZER: z.number().int().min(0),
    VR_MERCADO: z.number().int().min(0),
  }),
});

async function getSettings(householdId: string, db: Db = prisma) {
  const [credit, expenses] = await Promise.all([
    db.incomeSource.findFirst({ where: { householdId, category: VR_CREDIT_CATEGORY } }),
    db.fixedExpense.findMany({ where: { householdId, category: { in: [...VR_CATEGORY_VALUES] } } }),
  ]);

  const planned = Object.fromEntries(
    VR_CATEGORIES.map((category) => [
      category.key,
      expenses.find((expense) => expense.category === category.key)?.amountCents ?? 0,
    ]),
  ) as Record<VrCategory, number>;

  return { creditCents: credit?.amountCents ?? 0, planned };
}

export async function GET() {
  const auth = await getAuth();
  if (!auth) return unauthorized();
  return Response.json(await getSettings(auth.householdId));
}

export async function PATCH(req: Request) {
  const auth = await getAuth();
  if (!auth) return unauthorized();

  const body = await req.json().catch(() => null);
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) return badRequest("Dados inválidos");

  await prisma.$transaction(async (tx) => {
    const credit = await tx.incomeSource.findFirst({
      where: { householdId: auth.householdId, category: VR_CREDIT_CATEGORY },
    });
    if (credit) {
      await tx.incomeSource.update({
        where: { id: credit.id },
        data: { name: "VR (vale-refeição)", amountCents: parsed.data.creditCents, active: true },
      });
    } else {
      await tx.incomeSource.create({
        data: {
          id: `vr_credito_${auth.householdId}`,
          householdId: auth.householdId,
          name: "VR (vale-refeição)",
          amountCents: parsed.data.creditCents,
          category: VR_CREDIT_CATEGORY,
          active: true,
        },
      });
    }

    for (const category of VR_CATEGORIES) {
      const expense = await tx.fixedExpense.findFirst({
        where: { householdId: auth.householdId, category: category.key },
      });
      const data = {
        name: `${category.label} (VR)`,
        amountCents: parsed.data.planned[category.key],
        active: true,
      };
      if (expense) {
        await tx.fixedExpense.update({ where: { id: expense.id }, data });
      } else {
        await tx.fixedExpense.create({
          data: {
            id: `vr_${category.key.replace(/^VR_/, "").toLowerCase()}_${auth.householdId}`,
            householdId: auth.householdId,
            category: category.key,
            ...data,
          },
        });
      }
    }
  });

  return Response.json(await getSettings(auth.householdId));
}
