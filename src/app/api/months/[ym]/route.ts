import { getAuth, unauthorized, badRequest } from "@/server/auth";
import { getMonthPlan } from "@/server/month";
import { prisma } from "@/server/db";
import { z } from "zod";

function validYm(ym: string) {
  return /^\d{4}-\d{2}$/.test(ym);
}

export async function GET(_req: Request, { params }: { params: { ym: string } }) {
  const auth = await getAuth();
  if (!auth) return unauthorized();
  const { ym } = params;
  if (!validYm(ym)) return badRequest("Mês inválido (use YYYY-MM)");
  const data = await getMonthPlan(auth.householdId, ym);
  return Response.json(data);
}

const patchSchema = z.object({
  actualIncomeCents: z.number().int().min(0).nullable().optional(),
  extraCents: z.number().int().min(0).optional(),
});

export async function PATCH(req: Request, { params }: { params: { ym: string } }) {
  const auth = await getAuth();
  if (!auth) return unauthorized();
  const { ym } = params;
  if (!validYm(ym)) return badRequest("Mês inválido (use YYYY-MM)");
  const body = await req.json().catch(() => null);
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) return badRequest("Dados inválidos");

  const existing = await prisma.month.findUnique({
    where: { householdId_ym: { householdId: auth.householdId, ym } },
  });
  if (existing?.closedAt) {
    return Response.json({ error: "Este mês está fechado. Reabra para editar." }, { status: 409 });
  }

  const month = await prisma.month.upsert({
    where: { householdId_ym: { householdId: auth.householdId, ym } },
    update: {
      ...(parsed.data.actualIncomeCents !== undefined ? { actualIncomeCents: parsed.data.actualIncomeCents } : {}),
      ...(parsed.data.extraCents !== undefined ? { extraCents: parsed.data.extraCents } : {}),
    },
    create: {
      householdId: auth.householdId,
      ym,
      actualIncomeCents: parsed.data.actualIncomeCents ?? null,
      extraCents: parsed.data.extraCents ?? 0,
    },
  });

  return Response.json(month);
}
