import { getAuth, unauthorized, badRequest } from "@/server/auth";
import { prisma } from "@/server/db";
import { nextYm } from "@/server/month";

function validYm(ym: string) {
  return /^\d{4}-\d{2}$/.test(ym);
}

export async function POST(_req: Request, { params }: { params: { ym: string } }) {
  const auth = await getAuth();
  if (!auth) return unauthorized();
  const { ym } = params;
  if (!validYm(ym)) return badRequest("Mês inválido");

  try {
    await prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<Array<{ id: string; closed_at: Date | null; close_run_id: string | null }>>`
        SELECT id, "closedAt" as closed_at, "closeRunId" as close_run_id FROM "Month"
        WHERE "householdId" = ${auth.householdId} AND ym = ${ym}
        FOR UPDATE
      `;
      if (rows.length === 0 || !rows[0].closed_at) throw new Error("NOT_CLOSED");

      const nym = nextYm(ym);
      const next = await tx.month.findUnique({
        where: { householdId_ym: { householdId: auth.householdId, ym: nym } },
      });
      if (next?.closedAt) throw new Error("NEXT_CLOSED");

      const closeRunId = rows[0].close_run_id;
      if (closeRunId) {
        await tx.ledger.deleteMany({
          where: { householdId: auth.householdId, ym, refId: closeRunId, kind: { in: ["INCOME", "CONTRIBUTION"] } },
        });
      } else {
        // fallback legado: remove income/contributions do mês sem ref de gasto pontual
        await tx.ledger.deleteMany({
          where: { householdId: auth.householdId, ym, kind: { in: ["INCOME", "CONTRIBUTION"] } },
        });
      }

      await tx.month.update({
        where: { id: rows[0].id },
        data: { closedAt: null, closeRunId: null },
      });
      // mantém mês seguinte (vazio) se existir; não apaga para não perder dados
    });

    return Response.json({ ok: true });
  } catch (e: any) {
    if (e?.message === "NOT_CLOSED") return badRequest("Este mês não está fechado");
    if (e?.message === "NEXT_CLOSED") return badRequest("Reabra o mês seguinte antes de reabrir este");
    console.error(e);
    return Response.json({ error: "Falha ao reabrir o mês" }, { status: 500 });
  }
}
