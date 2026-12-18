import { getAuth, unauthorized, badRequest } from "@/server/auth";
import { prisma } from "@/server/db";
import { z } from "zod";

const schema = z.object({
  name: z.string().min(1).max(120).optional(),
  amountCents: z.number().int().min(0).optional(),
  active: z.boolean().optional(),
});

export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  const auth = await getAuth();
  if (!auth) return unauthorized();
  const body = await req.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) return badRequest("Dados inválidos");
  const existing = await prisma.incomeSource.findFirst({ where: { id: params.id, householdId: auth.householdId } });
  if (!existing) return badRequest("Não encontrado");
  const item = await prisma.incomeSource.update({ where: { id: existing.id }, data: parsed.data });
  return Response.json(item);
}

export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  const auth = await getAuth();
  if (!auth) return unauthorized();
  const existing = await prisma.incomeSource.findFirst({ where: { id: params.id, householdId: auth.householdId } });
  if (!existing) return badRequest("Não encontrado");
  await prisma.incomeSource.delete({ where: { id: existing.id } });
  return Response.json({ ok: true });
}
