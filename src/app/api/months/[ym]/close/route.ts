import { getAuth, unauthorized, badRequest } from "@/server/auth";
import { prisma } from "@/server/db";
import { getMonthPlan, nextYm } from "@/server/month";
import { randomUUID } from "crypto";

function validYm(ym: string) {
  return /^\d{4}-\d{2}$/.test(ym);
}

export async function POST(_req: Request, { params }: { params: { ym: string } }) {
  const auth = await getAuth();
  if (!auth) return unauthorized();
  const { ym } = params;
  if (!validYm(ym)) return badRequest("Mês inválido");

  try {
    const result = await prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<Array<{ id: string; closed_at: Date | null }>>`
        SELECT id, "closedAt" as closed_at FROM "Month"
        WHERE "householdId" = ${auth.householdId} AND ym = ${ym}
        FOR UPDATE
      `;
      let monthId: string;
      if (rows.length === 0) {
        const created = await tx.month.create({ data: { householdId: auth.householdId, ym } });
        monthId = created.id;
        await tx.$queryRaw`SELECT id FROM "Month" WHERE id = ${monthId} FOR UPDATE`;
      } else {
        if (rows[0].closed_at) throw new Error("ALREADY_CLOSED");
        monthId = rows[0].id;
      }

      const data = await getMonthPlan(auth.householdId, ym, tx);
      const closeRunId = randomUUID();

      await tx.ledger.create({
        data: {
          householdId: auth.householdId,
          ym,
          kind: "INCOME",
          goalId: null,
          description: `Receita do mês ${ym}`,
          amountCents: data.plan.incomeCents,
          refId: closeRunId,
          createdBy: auth.user.id,
        },
      });

      for (const g of data.plan.goals) {
        if (g.allocatedCents <= 0) continue;
        await tx.ledger.create({
          data: {
            householdId: auth.householdId,
            ym,
            kind: "CONTRIBUTION",
            goalId: g.id,
            description: `Aporte: ${g.name}`,
            amountCents: g.allocatedCents,
            refId: closeRunId,
            createdBy: auth.user.id,
          },
        });
      }

      await tx.month.update({ where: { id: monthId }, data: { closedAt: new Date(), closeRunId } });

      const nym = nextYm(ym);
      await tx.month.upsert({
        where: { householdId_ym: { householdId: auth.householdId, ym: nym } },
        update: {},
        create: { householdId: auth.householdId, ym: nym, extraCents: 0 },
      });

      return { closeRunId, nextYm: nym };
    });

    return Response.json({ ok: true, ...result });
  } catch (e: any) {
    if (e?.message === "ALREADY_CLOSED") {
      return Response.json({ error: "Este mês já foi fechado" }, { status: 409 });
    }
    console.error(e);
    return Response.json({ error: "Falha ao fechar o mês" }, { status: 500 });
  }
}
