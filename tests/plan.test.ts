import { describe, it, expect } from "vitest";
import { computePlan, formatBRL, parseBRLToCents } from "../src/domain/plan";

describe("computePlan - cenário da spec (seção 2)", () => {
  it("reproduz os números do cenário inicial", () => {
    // Renda 2000 (estágio) + 1188 (VR) = 3188; fixos: almoço 450 + mercado 738 = 1188
    // disponível = 3188 - 1188 = 2000
    const plan = computePlan({
      incomeCents: 318800,
      fixedCents: 118800,
      extraCents: 0,
      oneOffFromMonthCents: 0,
      goals: [
        { id: "divida", name: "Dívida do banco", targetCents: 200000, savedCents: 0, months: 5, pct: null, priority: 1 },
        { id: "res-inicial", name: "Reserva inicial", targetCents: 120000, savedCents: 0, months: null, pct: 10, priority: 2 },
        { id: "carro", name: "Conserto do carro", targetCents: 350000, savedCents: 0, months: null, pct: 20, priority: 3 },
        { id: "res-completa", name: "Reserva completa", targetCents: 230000, savedCents: 0, months: null, pct: 5, priority: 4 },
        { id: "roupas", name: "Roupas novas", targetCents: 60000, savedCents: 0, months: null, pct: 5, priority: 5 },
        { id: "perfume", name: "Perfume bom", targetCents: 40000, savedCents: 0, months: null, pct: 5, priority: 6 },
        { id: "lazer", name: "Lazer do casal", targetCents: 0, savedCents: 0, months: null, pct: 10, priority: 7 },
      ],
    });

    expect(plan.balanceCents).toBe(200000);
    expect(plan.availableCents).toBe(200000);

    const byId = Object.fromEntries(plan.goals.map((g) => [g.id, g]));
    expect(byId["divida"].idealCents).toBe(40000); // 2000/5
    expect(byId["divida"].allocatedCents).toBe(40000);
    expect(byId["res-inicial"].idealCents).toBe(20000); // 10% de 2000
    expect(byId["carro"].idealCents).toBe(40000); // 20%
    expect(byId["res-completa"].idealCents).toBe(10000); // 5%
    expect(byId["roupas"].idealCents).toBe(10000);
    expect(byId["perfume"].idealCents).toBe(10000);
    expect(byId["lazer"].idealCents).toBe(20000); // 10% sem teto

    // total 150000, sobra 50000
    expect(plan.totalAllocatedCents).toBe(150000);
    expect(plan.leftoverCents).toBe(50000);
    expect(plan.goals.every((g) => !g.belowIdeal)).toBe(true);
  });
});

describe("computePlan - prioridade e corte", () => {
  it("corta objetivos de menor prioridade quando falta dinheiro", () => {
    const plan = computePlan({
      incomeCents: 100000, // 1000
      fixedCents: 0,
      extraCents: 0,
      oneOffFromMonthCents: 0,
      goals: [
        { id: "a", name: "A", targetCents: 80000, savedCents: 0, months: 1, pct: null, priority: 1 },
        { id: "b", name: "B", targetCents: 80000, savedCents: 0, months: 1, pct: null, priority: 2 },
      ],
    });
    const byId = Object.fromEntries(plan.goals.map((g) => [g.id, g]));
    expect(byId["a"].allocatedCents).toBe(80000);
    expect(byId["a"].belowIdeal).toBe(false);
    expect(byId["b"].allocatedCents).toBe(20000);
    expect(byId["b"].belowIdeal).toBe(true);
    expect(plan.leftoverCents).toBe(0);
  });
});

describe("computePlan - regras", () => {
  it("imprevisto e pontual do mes reduzem disponível", () => {
    const plan = computePlan({
      incomeCents: 200000,
      fixedCents: 0,
      extraCents: 30000, // imprevisto
      oneOffFromMonthCents: 20000, // pontual do mes
      goals: [{ id: "a", name: "A", targetCents: 0, savedCents: 0, months: null, pct: 100, priority: 1 }],
    });
    expect(plan.balanceCents).toBe(170000);
    expect(plan.availableCents).toBe(150000);
    expect(plan.goals[0].allocatedCents).toBe(150000);
  });

  it("não aloca além do que falta para a meta", () => {
    const plan = computePlan({
      incomeCents: 200000,
      fixedCents: 0,
      extraCents: 0,
      oneOffFromMonthCents: 0,
      goals: [{ id: "a", name: "A", targetCents: 50000, savedCents: 30000, months: 1, pct: null, priority: 1 }],
    });
    expect(plan.goals[0].faltaCents).toBe(20000);
    expect(plan.goals[0].idealCents).toBe(20000);
    expect(plan.goals[0].allocatedCents).toBe(20000);
    expect(plan.leftoverCents).toBe(180000);
  });

  it("arredonda para baixo e deixa resto na sobra", () => {
    const plan = computePlan({
      incomeCents: 100, // R$1,00
      fixedCents: 0,
      extraCents: 0,
      oneOffFromMonthCents: 0,
      goals: [
        { id: "a", name: "A", targetCents: 0, savedCents: 0, months: null, pct: 33, priority: 1 },
        { id: "b", name: "B", targetCents: 0, savedCents: 0, months: null, pct: 33, priority: 2 },
        { id: "c", name: "C", targetCents: 0, savedCents: 0, months: null, pct: 33, priority: 3 },
      ],
    });
    // 33% de 100c = 33c cada, sobra 1c
    expect(plan.goals.map((g) => g.allocatedCents)).toEqual([33, 33, 33]);
    expect(plan.leftoverCents).toBe(1);
  });

  it("saldo negativo fica vermelho (balance negativo, available 0)", () => {
    const plan = computePlan({
      incomeCents: 100000,
      fixedCents: 150000,
      extraCents: 0,
      oneOffFromMonthCents: 0,
      goals: [{ id: "a", name: "A", targetCents: 50000, savedCents: 0, months: 1, pct: null, priority: 1 }],
    });
    expect(plan.balanceCents).toBe(-50000);
    expect(plan.availableCents).toBe(0);
    expect(plan.goals[0].allocatedCents).toBe(0);
    expect(plan.goals[0].belowIdeal).toBe(true);
  });

  it("objetivo já concluído não recebe aporte", () => {
    const plan = computePlan({
      incomeCents: 100000,
      fixedCents: 0,
      extraCents: 0,
      oneOffFromMonthCents: 0,
      goals: [{ id: "a", name: "A", targetCents: 50000, savedCents: 50000, months: 1, pct: null, priority: 1 }],
    });
    expect(plan.goals[0].faltaCents).toBe(0);
    expect(plan.goals[0].allocatedCents).toBe(0);
    expect(plan.goals[0].etaMonths).toBe(0);
  });

  it("marca overdue quando prazo acabou e falta > 0", () => {
    const plan = computePlan({
      incomeCents: 100000,
      fixedCents: 0,
      extraCents: 0,
      oneOffFromMonthCents: 0,
      goals: [{ id: "a", name: "A", targetCents: 200000, savedCents: 0, months: 5, pct: null, priority: 1 }],
      monthsLeftByGoalId: { a: 0 },
    });
    expect(plan.goals[0].overdue).toBe(true);
    expect(plan.goals[0].idealCents).toBe(200000); // ideal = falta inteira (prazo vencido)
    expect(plan.goals[0].allocatedCents).toBe(100000); // limitado pelo disponivel
    expect(plan.goals[0].belowIdeal).toBe(true);
  });
});

describe("format/parse BRL", () => {
  it("formata centavos em BRL", () => {
    expect(formatBRL(200000)).toContain("2.000,00");
  });
  it("parseia BRL para centavos", () => {
    expect(parseBRLToCents("R$ 1.234,56")).toBe(123456);
    expect(parseBRLToCents("2000")).toBe(200000);
    expect(parseBRLToCents("738,00")).toBe(73800);
  });
});
