import { getAuth, unauthorized, badRequest, conflict } from "@/server/auth";
import { prisma } from "@/server/db";
import { z } from "zod";

const schema = z.object({
  name: z.string().min(1).max(120).optional(),
  category: z.string().min(1).max(60).optional(),
  targetCents: z.number().int().min(0).optional(),
  months: z.number().int().min(1).nullable().optional(),
  pct: z.number().int().min(0).max(100).nullable().optional(),
  priority: z.number().int().min(1).optional(),
  openingBalanceCents: z.number().int().optional(),
  startYm: z.string().regex(/^\d{4}-\d{2}$/).nullable().optional(),
  archived: z.boolean().optional(),
  version: z.number().int().min(1),
});

export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  const auth = await getAuth();
  if (!auth) return unauthorized();
  const body = await req.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) return badRequest("Dados inválidos");
  const { version, archived, ...data } = parsed.data;

  const existing = await prisma.goal.findFirst({ where: { id: params.id, householdId: auth.householdId } });
  if (!existing) return badRequest("Objetivo não encontrado");
  if (existing.version !== version) {
    return conflict("Este objetivo foi alterado por outra pessoa. Recarregue a página.", { current: existing });
  }

  const item = await prisma.goal.update({
    where: { id: existing.id },
    data: {
      ...data,
      ...(archived === true ? { archivedAt: new Date() } : archived === false ? { archivedAt: null } : {}),
      version: { increment: 1 },
    },
  });
  return Response.json(item);
}

export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  const auth = await getAuth();
  if (!auth) return unauthorized();
  const existing = await prisma.goal.findFirst({ where: { id: params.id, householdId: auth.householdId } });
  if (!existing) return badRequest("Objetivo não encontrado");
  await prisma.goal.update({ where: { id: existing.id }, data: { archivedAt: new Date(), version: { increment: 1 } } });
  return Response.json({ ok: true });
}
