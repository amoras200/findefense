import { getAuth, unauthorized, badRequest } from "@/server/auth";
import { prisma } from "@/server/db";
import { z } from "zod";

const schema = z.object({
  name: z.string().min(1).max(120),
  amountCents: z.number().int().min(0),
});

export async function GET() {
  const auth = await getAuth();
  if (!auth) return unauthorized();
  const items = await prisma.incomeSource.findMany({ where: { householdId: auth.householdId }, orderBy: { createdAt: "asc" } });
  return Response.json(items);
}

export async function POST(req: Request) {
  const auth = await getAuth();
  if (!auth) return unauthorized();
  const body = await req.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) return badRequest("Dados inválidos");
  const item = await prisma.incomeSource.create({ data: { householdId: auth.householdId, ...parsed.data } });
  return Response.json(item, { status: 201 });
}
