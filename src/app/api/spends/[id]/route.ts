import { getAuth, unauthorized, badRequest } from "@/server/auth";
import { prisma } from "@/server/db";

export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  const auth = await getAuth();
  if (!auth) return unauthorized();
  const spend = await prisma.oneOffSpend.findFirst({
    where: { id: params.id, householdId: auth.householdId },
    include: { month: true },
  });
  if (!spend) return badRequest("Gasto não encontrado");
  if (spend.month.closedAt) {
    return Response.json({ error: "Este mês está fechado. Reabra para remover gastos." }, { status: 409 });
  }

  await prisma.$transaction(async (tx) => {
    await tx.ledger.deleteMany({ where: { householdId: auth.householdId, refId: spend.id } });
    await tx.oneOffSpend.delete({ where: { id: spend.id } });
  });

  return Response.json({ ok: true });
}
