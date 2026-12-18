import { getAuth, unauthorized, badRequest } from "@/server/auth";
import { prisma } from "@/server/db";
import { getGoalSavedCents } from "@/server/month";
import { isVrCategory, vrCategoryLabel } from "@/domain/vr";
import { z } from "zod";

function validYm(ym: string) {
  return /^\d{4}-\d{2}$/.test(ym);
}

const schema = z.object({
  name: z.string().min(1).max(120),
  amountCents: z.number().int().positive(),
  goalId: z.string().nullable().optional(), // null = dinheiro do mes
  category: z
    .string()
    .refine((value) => value === "GERAL" || isVrCategory(value), "Categoria inválida")
    .optional()
    .default("GERAL"),
});

export async function POST(req: Request, { params }: { params: { ym: string } }) {
  const auth = await getAuth();
  if (!auth) return unauthorized();
  const { ym } = params;
  if (!validYm(ym)) return badRequest("Mês inválido");

  const body = await req.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) return badRequest("Dados inválidos");
  const { name, amountCents, goalId, category } = parsed.data;
  if (goalId && category !== "GERAL") return badRequest("Gasto VR não pode sair de uma caixinha");

  const month = await prisma.month.upsert({
    where: { householdId_ym: { householdId: auth.householdId, ym } },
    update: {},
    create: { householdId: auth.householdId, ym },
  });
  if (month.closedAt) {
    return Response.json({ error: "Este mês está fechado. Reabra para lançar gastos." }, { status: 409 });
  }

  if (goalId) {
    const goal = await prisma.goal.findFirst({ where: { id: goalId, householdId: auth.householdId } });
    if (!goal) return badRequest("Objetivo não encontrado");
    const saved = await getGoalSavedCents(auth.householdId, goalId);
    if (amountCents > saved) {
      return badRequest(`Saldo insuficiente na caixinha (disponível: ${(saved / 100).toFixed(2)})`);
    }
  }

  const spend = await prisma.$transaction(async (tx) => {
    const s = await tx.oneOffSpend.create({
      data: { householdId: auth.householdId, ym, name, amountCents, category, goalId: goalId ?? null },
    });
    await tx.ledger.create({
      data: {
        householdId: auth.householdId,
        ym,
        kind: "SPEND",
        goalId: goalId ?? null,
        description: goalId
          ? `Gasto da caixinha: ${name}`
          : category === "GERAL"
            ? `Gasto pontual: ${name}`
            : `Gasto VR (${vrCategoryLabel(category)}): ${name}`,
        amountCents,
        refId: s.id,
        createdBy: auth.user.id,
      },
    });
    return s;
  });

  return Response.json(spend, { status: 201 });
}
