export type GoalInput = {
  id: string;
  name: string;
  targetCents: number; // 0 = sem teto
  savedCents: number; // derivado do extrato (opening + aportes - gastos da caixinha)
  months: number | null; // null = sem prazo (usa pct)
  pct: number | null; // 0-100, usado quando months é null
  priority: number; // menor = mais importante
  archived?: boolean;
};

export type PlanGoal = {
  id: string;
  name: string;
  targetCents: number;
  savedCents: number;
  months: number | null;
  pct: number | null;
  priority: number;
  faltaCents: number; // quanto falta para meta (Infinity representado como Number.POSITIVE_INFINITY; 0 para sem teto)
  idealCents: number;
  allocatedCents: number;
  etaMonths: number | null; // meses previstos para concluir nesse ritmo
  belowIdeal: boolean;
  overdue: boolean; // meta com prazo vencido e ainda aberta (sinalizado pelo chamador via monthsLeft<=0)
  progressPct: number | null; // 0-100, null se sem teto
};

export type PlanResult = {
  incomeCents: number;
  fixedCents: number;
  extraCents: number;
  oneOffFromMonthCents: number;
  balanceCents: number; // receita - fixos - extras (pode ser negativo)
  availableCents: number; // max(0, balance - pontuais do mes)
  leftoverCents: number; // sobra livre apos alocacao
  totalAllocatedCents: number;
  goals: PlanGoal[];
};

export type PlanInput = {
  incomeCents: number;
  fixedCents: number;
  extraCents: number;
  oneOffFromMonthCents: number;
  goals: GoalInput[];
  /** meses restantes para cada goal (id -> number). se <=0 e falta>0 => overdue. opcional. */
  monthsLeftByGoalId?: Record<string, number | null | undefined>;
};

function clampInt(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.trunc(n);
}

export function computePlan(input: PlanInput): PlanResult {
  const incomeCents = clampInt(input.incomeCents);
  const fixedCents = clampInt(input.fixedCents);
  const extraCents = clampInt(input.extraCents);
  const oneOffFromMonthCents = clampInt(input.oneOffFromMonthCents);

  const balanceCents = incomeCents - fixedCents - extraCents;
  const availableCents = Math.max(0, balanceCents - oneOffFromMonthCents);
  let remaining = availableCents;

  const activeGoals = input.goals
    .filter((g) => !g.archived)
    .slice()
    .sort((a, b) => a.priority - b.priority || a.name.localeCompare(b.name));

  const goals: PlanGoal[] = activeGoals.map((g) => {
    const targetCents = Math.max(0, clampInt(g.targetCents));
    const savedCents = clampInt(g.savedCents);
    const months = g.months == null ? null : Math.max(0, clampInt(g.months));
    const pct = g.pct == null ? null : Number(g.pct);

    const hasTarget = targetCents > 0;
    const faltaCents = hasTarget ? Math.max(0, targetCents - savedCents) : Number.POSITIVE_INFINITY;

    const monthsLeft = input.monthsLeftByGoalId?.[g.id];
    const overdue =
      hasTarget &&
      faltaCents > 0 &&
      months != null &&
      monthsLeft !== undefined &&
      monthsLeft !== null &&
      monthsLeft <= 0;

    let idealCents: number;
    if (faltaCents === 0) {
      idealCents = 0;
    } else if (months != null) {
      // prazo: (meta - guardado) / meses. se vencido, quita agora (falta inteira).
      const divisor = overdue ? 1 : months <= 0 ? 1 : months;
      idealCents = Math.floor(faltaCents / divisor);
    } else {
      // sem prazo: pct * disponivel
      const p = pct ?? 0;
      idealCents = Math.floor((availableCents * p) / 100);
    }

    // nunca alocar além do que falta (quando há meta) nem além do que resta
    if (hasTarget) idealCents = Math.min(idealCents, faltaCents);
    if (idealCents < 0) idealCents = 0;

    const allocatedCents = Math.min(idealCents, remaining);
    remaining -= allocatedCents;

    const belowIdeal = allocatedCents < idealCents;

    let etaMonths: number | null = null;
    if (hasTarget && faltaCents === 0) {
      etaMonths = 0;
    } else if (hasTarget && allocatedCents > 0) {
      etaMonths = Math.ceil(faltaCents / allocatedCents);
    } else {
      etaMonths = null;
    }

    const progressPct = hasTarget
      ? Math.max(0, Math.min(100, (savedCents / targetCents) * 100))
      : null;

    return {
      id: g.id,
      name: g.name,
      targetCents,
      savedCents,
      months,
      pct,
      priority: g.priority,
      faltaCents,
      idealCents,
      allocatedCents,
      etaMonths,
      belowIdeal,
      overdue,
      progressPct,
    };
  });

  const totalAllocatedCents = goals.reduce((s, g) => s + g.allocatedCents, 0);

  return {
    incomeCents,
    fixedCents,
    extraCents,
    oneOffFromMonthCents,
    balanceCents,
    availableCents,
    leftoverCents: remaining,
    totalAllocatedCents,
    goals,
  };
}

export function formatBRL(cents: number): string {
  const value = cents / 100;
  return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export function parseBRLToCents(input: string): number {
  // aceita "1.234,56", "1234,56", "1234.56", "R$ 1.234,56"
  const cleaned = input.replace(/[R$\s]/g, "").trim();
  if (!cleaned) return 0;
  // se tem virgula, assume formato pt-BR
  let normalized: string;
  if (cleaned.includes(",")) {
    normalized = cleaned.replace(/\./g, "").replace(",", ".");
  } else {
    normalized = cleaned;
  }
  const n = Number(normalized);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100);
}
