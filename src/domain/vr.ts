export const VR_CREDIT_CATEGORY = "VR";

export const VR_CATEGORIES = [
  { key: "VR_ALIMENTACAO", label: "Alimentação" },
  { key: "VR_LAZER", label: "Lazer" },
  { key: "VR_MERCADO", label: "Mercado" },
] as const;

export type VrCategory = (typeof VR_CATEGORIES)[number]["key"];

export const VR_CATEGORY_VALUES: VrCategory[] = VR_CATEGORIES.map((category) => category.key);

export function isVrCategory(value: string | null | undefined): value is VrCategory {
  return VR_CATEGORY_VALUES.includes(value as VrCategory);
}

export function vrCategoryLabel(value: string | null | undefined) {
  return VR_CATEGORIES.find((category) => category.key === value)?.label ?? "VR";
}

type CategoryAmount = {
  category: string;
  amountCents: number;
  active?: boolean;
};

type VrSpend = {
  id: string;
  name: string;
  amountCents: number;
  category: string;
  createdAt: Date | string;
};

export function computeVrOverview(input: {
  incomes: CategoryAmount[];
  fixedExpenses: CategoryAmount[];
  spends: VrSpend[];
}) {
  const creditCents = input.incomes
    .filter((income) => income.active !== false && income.category === VR_CREDIT_CATEGORY)
    .reduce((sum, income) => sum + income.amountCents, 0);

  const categories = VR_CATEGORIES.map(({ key, label }) => {
    const plannedCents = input.fixedExpenses
      .filter((expense) => expense.active !== false && expense.category === key)
      .reduce((sum, expense) => sum + expense.amountCents, 0);
    const spentCents = input.spends
      .filter((spend) => spend.category === key)
      .reduce((sum, spend) => sum + spend.amountCents, 0);

    return {
      key,
      label,
      plannedCents,
      spentCents,
      remainingCents: plannedCents - spentCents,
    };
  });

  const spends = input.spends.filter((spend) => isVrCategory(spend.category));
  const spentCents = spends.reduce((sum, spend) => sum + spend.amountCents, 0);

  return {
    creditCents,
    plannedCents: categories.reduce((sum, category) => sum + category.plannedCents, 0),
    spentCents,
    remainingCents: creditCents - spentCents,
    categories,
    spends,
  };
}
