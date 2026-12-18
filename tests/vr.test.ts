import { describe, it, expect } from "vitest";
import { computeVrOverview, isVrCategory } from "../src/domain/vr";

describe("computeVrOverview", () => {
  it("separa crédito, planejado e gasto por categoria sem misturar o plano geral", () => {
    const overview = computeVrOverview({
      incomes: [
        { category: "SALARIO", amountCents: 200000, active: true },
        { category: "VR", amountCents: 118800, active: true },
      ],
      fixedExpenses: [
        { category: "VR_ALIMENTACAO", amountCents: 66000, active: true },
        { category: "VR_LAZER", amountCents: 12800, active: true },
        { category: "VR_MERCADO", amountCents: 40000, active: true },
        { category: "GERAL", amountCents: 10000, active: true },
      ],
      spends: [
        { id: "1", name: "Almoço", amountCents: 10000, category: "VR_ALIMENTACAO", createdAt: new Date() },
        { id: "2", name: "Cinema", amountCents: 5000, category: "VR_LAZER", createdAt: new Date() },
        { id: "3", name: "Mercado", amountCents: 20000, category: "VR_MERCADO", createdAt: new Date() },
        { id: "4", name: "Outro", amountCents: 30000, category: "GERAL", createdAt: new Date() },
      ],
    });

    expect(overview.creditCents).toBe(118800);
    expect(overview.plannedCents).toBe(118800);
    expect(overview.spentCents).toBe(35000);
    expect(overview.remainingCents).toBe(83800);
    expect(overview.categories).toEqual([
      { key: "VR_ALIMENTACAO", label: "Alimentação", plannedCents: 66000, spentCents: 10000, remainingCents: 56000 },
      { key: "VR_LAZER", label: "Lazer", plannedCents: 12800, spentCents: 5000, remainingCents: 7800 },
      { key: "VR_MERCADO", label: "Mercado", plannedCents: 40000, spentCents: 20000, remainingCents: 20000 },
    ]);
    expect(overview.spends).toHaveLength(3);
  });

  it("não acumula saldo entre meses", () => {
    const expenses = [
      { category: "VR_ALIMENTACAO", amountCents: 66000, active: true },
      { category: "VR_LAZER", amountCents: 12800, active: true },
      { category: "VR_MERCADO", amountCents: 40000, active: true },
    ];

    const first = computeVrOverview({
      incomes: [{ category: "VR", amountCents: 118800, active: true }],
      fixedExpenses: expenses,
      spends: [{ id: "1", name: "Almoço", amountCents: 66000, category: "VR_ALIMENTACAO", createdAt: new Date() }],
    });
    const second = computeVrOverview({
      incomes: [{ category: "VR", amountCents: 118800, active: true }],
      fixedExpenses: expenses,
      spends: [],
    });

    expect(first.remainingCents).toBe(52800);
    expect(second.remainingCents).toBe(118800);
    expect(second.categories[0].remainingCents).toBe(66000);
  });

  it("ignora despesas VR inativas e reconhece apenas categorias conhecidas", () => {
    const overview = computeVrOverview({
      incomes: [{ category: "VR", amountCents: 118800, active: false }],
      fixedExpenses: [{ category: "VR_LAZER", amountCents: 12800, active: false }],
      spends: [],
    });

    expect(overview.creditCents).toBe(0);
    expect(overview.categories[1].plannedCents).toBe(0);
    expect(isVrCategory("VR_MERCADO")).toBe(true);
    expect(isVrCategory("GERAL")).toBe(false);
  });
});
