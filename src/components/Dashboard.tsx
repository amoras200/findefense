"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { formatBRL, ymLabel, addMonths } from "@/lib/format";

type PlanGoal = {
  id: string;
  name: string;
  targetCents: number;
  savedCents: number;
  months: number | null;
  pct: number | null;
  priority: number;
  faltaCents: number;
  idealCents: number;
  allocatedCents: number;
  etaMonths: number | null;
  belowIdeal: boolean;
  overdue: boolean;
  progressPct: number | null;
  version?: number;
};

type VrCategoryData = {
  key: string;
  label: string;
  plannedCents: number;
  spentCents: number;
  remainingCents: number;
};

type VrData = {
  creditCents: number;
  plannedCents: number;
  spentCents: number;
  remainingCents: number;
  categories: VrCategoryData[];
  spends: { id: string; name: string; amountCents: number; category: string; createdAt: string }[];
};

type MonthData = {
  month: { ym: string; actualIncomeCents: number | null; extraCents: number; closedAt: string | null };
  incomeExpectedCents: number;
  incomes: { id: string; name: string; amountCents: number; active: boolean }[];
  fixed: { id: string; name: string; amountCents: number; active: boolean }[];
  spends: { id: string; name: string; amountCents: number; goalId: string | null; createdAt: string }[];
  vr: VrData;
  plan: {
    incomeCents: number;
    fixedCents: number;
    extraCents: number;
    oneOffFromMonthCents: number;
    balanceCents: number;
    availableCents: number;
    leftoverCents: number;
    totalAllocatedCents: number;
    goals: PlanGoal[];
  };
};

type LedgerEntry = {
  id: string;
  ym: string;
  kind: "INCOME" | "SPEND" | "CONTRIBUTION";
  goalId: string | null;
  description: string;
  amountCents: number;
  createdAt: string;
  goal?: { name: string } | null;
};

export default function Dashboard({ initialData, ym, user }: { initialData: MonthData; ym: string; user: { name: string; email: string; role: "OWNER" | "MEMBER" } }) {
  const router = useRouter();
  const [data, setData] = useState<MonthData>(initialData);
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [msg, setMsg] = useState<{ kind: "error" | "ok"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);

  // form states
  const [actualIncome, setActualIncome] = useState(data.month.actualIncomeCents == null ? "" : (data.month.actualIncomeCents / 100).toFixed(2).replace(".", ","));
  const [extra, setExtra] = useState((data.month.extraCents / 100).toFixed(2).replace(".", ","));
  const [newIncome, setNewIncome] = useState({ name: "", amount: "" });
  const [newFixed, setNewFixed] = useState({ name: "", amount: "" });
  const [newSpend, setNewSpend] = useState({ name: "", amount: "", goalId: "" });
  const [newGoal, setNewGoal] = useState({ name: "", target: "", months: "", pct: "", priority: "" });
  const [vrForm, setVrForm] = useState(() => ({
    credit: centsToInput(data.vr.creditCents),
    planned: Object.fromEntries(data.vr.categories.map((category) => [category.key, centsToInput(category.plannedCents)])) as Record<string, string>,
  }));
  const [newVrSpend, setNewVrSpend] = useState({ name: "", amount: "", category: data.vr.categories[0]?.key ?? "VR_ALIMENTACAO" });

  useEffect(() => { setData(initialData); }, [initialData]);
  useEffect(() => {
    setActualIncome(data.month.actualIncomeCents == null ? "" : (data.month.actualIncomeCents / 100).toFixed(2).replace(".", ","));
    setExtra((data.month.extraCents / 100).toFixed(2).replace(".", ","));
  }, [data.month.actualIncomeCents, data.month.extraCents]);
  useEffect(() => {
    setVrForm({
      credit: centsToInput(data.vr.creditCents),
      planned: Object.fromEntries(data.vr.categories.map((category) => [category.key, centsToInput(category.plannedCents)])),
    });
  }, [data.vr]);

  const refresh = useCallback(async () => {
    const res = await fetch(`/api/months/${ym}`, { cache: "no-store" });
    if (res.ok) setData(await res.json());
    router.refresh();
  }, [ym, router]);

  const loadLedger = useCallback(async () => {
    const res = await fetch(`/api/ledger?ym=${ym}`, { cache: "no-store" });
    if (res.ok) setLedger(await res.json());
  }, [ym]);

  useEffect(() => { loadLedger(); }, [loadLedger]);

  function flash(kind: "error" | "ok", text: string) {
    setMsg({ kind, text });
    setTimeout(() => setMsg(null), 4000);
  }

  async function api(path: string, init?: RequestInit) {
    setBusy(true);
    try {
      const res = await fetch(path, { headers: { "Content-Type": "application/json" }, ...init });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 409) {
          flash("error", body.error || "Conflito: recarregando...");
          await refresh();
          return null;
        }
        throw new Error(body.error || "Erro");
      }
      return body;
    } catch (e: any) {
      flash("error", e.message || "Erro");
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function saveMonth() {
    const actual = actualIncome.trim() === "" ? null : Math.round(parseMoney(actualIncome) * 100);
    const extraCents = Math.round(parseMoney(extra) * 100);
    const r = await api(`/api/months/${ym}`, { method: "PATCH", body: JSON.stringify({ actualIncomeCents: actual, extraCents }) });
    if (r) { flash("ok", "Mês atualizado"); await refresh(); }
  }

  async function addIncome() {
    const amountCents = Math.round(parseMoney(newIncome.amount) * 100);
    if (!newIncome.name || amountCents < 0) return;
    const r = await api("/api/income-sources", { method: "POST", body: JSON.stringify({ name: newIncome.name, amountCents }) });
    if (r) { setNewIncome({ name: "", amount: "" }); await refresh(); }
  }
  async function removeIncome(id: string) { if (await api(`/api/income-sources/${id}`, { method: "DELETE" })) await refresh(); }

  async function addFixed() {
    const amountCents = Math.round(parseMoney(newFixed.amount) * 100);
    if (!newFixed.name || amountCents < 0) return;
    const r = await api("/api/fixed-expenses", { method: "POST", body: JSON.stringify({ name: newFixed.name, amountCents }) });
    if (r) { setNewFixed({ name: "", amount: "" }); await refresh(); }
  }
  async function removeFixed(id: string) { if (await api(`/api/fixed-expenses/${id}`, { method: "DELETE" })) await refresh(); }

  async function addSpend() {
    const amountCents = Math.round(parseMoney(newSpend.amount) * 100);
    if (!newSpend.name || amountCents <= 0) return;
    const r = await api(`/api/months/${ym}/spends`, { method: "POST", body: JSON.stringify({ name: newSpend.name, amountCents, goalId: newSpend.goalId || null }) });
    if (r) { setNewSpend({ name: "", amount: "", goalId: "" }); await refresh(); await loadLedger(); }
  }
  async function removeSpend(id: string) { if (await api(`/api/spends/${id}`, { method: "DELETE" })) { await refresh(); await loadLedger(); } }

  async function saveVrSettings() {
    const planned = Object.fromEntries(
      data.vr.categories.map((category) => [category.key, Math.round(parseMoney(vrForm.planned[category.key] ?? "0") * 100)]),
    );
    const r = await api("/api/vr", {
      method: "PATCH",
      body: JSON.stringify({ creditCents: Math.round(parseMoney(vrForm.credit) * 100), planned }),
    });
    if (r) { flash("ok", "VR atualizado"); await refresh(); }
  }

  async function addVrSpend() {
    const amountCents = Math.round(parseMoney(newVrSpend.amount) * 100);
    if (!newVrSpend.name || amountCents <= 0) return;
    const r = await api(`/api/months/${ym}/spends`, {
      method: "POST",
      body: JSON.stringify({ name: newVrSpend.name, amountCents, category: newVrSpend.category, goalId: null }),
    });
    if (r) {
      setNewVrSpend({ name: "", amount: "", category: newVrSpend.category });
      await refresh();
      await loadLedger();
    }
  }

  async function addGoal() {
    if (!newGoal.name) return;
    const body: any = {
      name: newGoal.name,
      targetCents: Math.round(parseMoney(newGoal.target) * 100),
      months: newGoal.months ? parseInt(newGoal.months, 10) : null,
      pct: newGoal.pct ? parseInt(newGoal.pct, 10) : null,
      priority: newGoal.priority ? parseInt(newGoal.priority, 10) : 100,
      startYm: ym,
    };
    const r = await api("/api/goals", { method: "POST", body: JSON.stringify(body) });
    if (r) { setNewGoal({ name: "", target: "", months: "", pct: "", priority: "" }); await refresh(); }
  }

  async function saveGoal(goal: PlanGoal, form: { name: string; target: string; months: string; pct: string; priority: string; version: number }) {
    const r = await api(`/api/goals/${goal.id}`, {
      method: "PATCH",
      body: JSON.stringify({
        name: form.name,
        targetCents: Math.round(parseMoney(form.target) * 100),
        months: form.months ? parseInt(form.months, 10) : null,
        pct: form.pct ? parseInt(form.pct, 10) : null,
        priority: form.priority ? parseInt(form.priority, 10) : goal.priority,
        version: form.version,
      }),
    });
    if (r) { flash("ok", "Objetivo salvo"); await refresh(); }
  }

  async function archiveGoal(goal: PlanGoal, version: number) {
    if (!confirm(`Arquivar "${goal.name}"?`)) return;
    const r = await api(`/api/goals/${goal.id}`, { method: "PATCH", body: JSON.stringify({ archived: true, version }) });
    if (r) await refresh();
  }

  async function closeMonth() {
    if (!confirm(`Confirmar aportes de ${ymLabel(ym)}? Isso registra a receita e os aportes no extrato.`)) return;
    const r = await api(`/api/months/${ym}/close`, { method: "POST" });
    if (r) { flash("ok", "Mês fechado. Próximo mês criado."); await refresh(); await loadLedger(); }
  }
  async function reopenMonth() {
    if (!confirm(`Reabrir ${ymLabel(ym)}? Os aportes deste fechamento serão removidos.`)) return;
    const r = await api(`/api/months/${ym}/reopen`, { method: "POST" });
    if (r) { flash("ok", "Mês reaberto."); await refresh(); await loadLedger(); }
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  function navigateMonth(delta: number) {
    const next = addMonths(ym, delta);
    router.push(`/?ym=${next}`);
  }

  async function createInvite() {
    const url = await api("/api/invites", { method: "POST" });
    if (!url) return;
    setInviteUrl(url.url || `${window.location.origin}/accept-invite?token=${url.token}`);
    try {
      await navigator.clipboard.writeText(url.url || `${window.location.origin}/accept-invite?token=${url.token}`);
      flash("ok", "Convite gerado e link copiado. Válido por 7 dias, uso único.");
    } catch {
      flash("ok", "Convite gerado. Copie o link abaixo e envie para a outra pessoa.");
    }
  }

  async function downloadBackup() {
    setBusy(true);
    try {
      const res = await fetch("/api/export", { cache: "no-store" });
      if (!res.ok) throw new Error("Falha ao gerar backup");
      const blob = await res.blob();
      const href = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = href;
      a.download = `minhas-financas-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(href);
      flash("ok", "Backup baixado.");
    } catch (e: any) {
      flash("error", e.message || "Falha ao baixar backup");
    } finally {
      setBusy(false);
    }
  }

  async function uploadBackup(file: File) {
    if (!confirm("Importar substitui TODOS os dados financeiros desta casa pelo conteúdo do arquivo. Continuar?")) return;
    setBusy(true);
    try {
      const text = await file.text();
      const payload = JSON.parse(text);
      const res = await fetch("/api/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "Falha ao importar");
      flash("ok", "Backup importado. Recarregando...");
      await refresh();
      await loadLedger();
    } catch (e: any) {
      flash("error", e.message || "Falha ao importar");
    } finally {
      setBusy(false);
    }
  }

  const p = data.plan;
  const closed = !!data.month.closedAt;

  return (
    <div className="page">
      <div className="header">
        <div>
          <h1>Minhas Finanças</h1>
          <p>Planejador por objetivos · {user.name}</p>
        </div>
        <div className="header-actions">
          <button className="btn small" onClick={() => navigateMonth(-1)}>&larr;</button>
          <strong style={{ minWidth: 150, textAlign: "center", textTransform: "capitalize" }}>{ymLabel(ym)}</strong>
          <button className="btn small" onClick={() => navigateMonth(1)}>&rarr;</button>
          {user.role === "OWNER" && <button className="btn small" onClick={createInvite} disabled={busy}>Convidar</button>}
          <button className="btn small" onClick={logout}>Sair</button>
        </div>
      </div>

      {msg && <div className={`notice ${msg.kind === "error" ? "error" : "ok"}`}>{msg.text}</div>}
      {inviteUrl && (
        <div className="notice ok">
          Link do convite (uso único, 7 dias): <input readOnly value={inviteUrl} onFocus={(e) => e.currentTarget.select()} />
        </div>
      )}
      {closed && <div className="notice ok">Este mês está fechado. Reabra para editar ou registrar novos aportes.</div>}

      <div className="section">
        <div className="summary-grid">
          <Stat label="Receita do mês" value={p.incomeCents} sub={data.month.actualIncomeCents == null ? "usando valor esperado" : "valor real informado"} />
          <Stat label="Gastos fixos + extras" value={-(p.fixedCents + p.extraCents)} negative={p.fixedCents + p.extraCents > 0} sub={`Fixos ${formatBRL(p.fixedCents)} + extras ${formatBRL(p.extraCents)}`} />
          <Stat label="Disponível para objetivos" value={p.availableCents} positive={p.availableCents > 0} negative={p.balanceCents < 0} sub={p.balanceCents < 0 ? "Saldo negativo" : "Receita − fixos − extras − pontuais"} />
          <Stat label="Sobra livre" value={p.leftoverCents} positive={p.leftoverCents > 0} sub={`Alocado: ${formatBRL(p.totalAllocatedCents)}`} />
        </div>
      </div>

      <div className="section card">
        <h2>Este mês</h2>
        <div className="row">
          <div>
            <label htmlFor="actualIncome">Receita real recebida (R$)</label>
            <input id="actualIncome" inputMode="decimal" placeholder={formatBRL(data.incomeExpectedCents)} value={actualIncome} onChange={(e) => setActualIncome(e.target.value)} disabled={closed} />
            <div className="muted" style={{ marginTop: 4 }}>Vazio = usa o esperado ({formatBRL(data.incomeExpectedCents)}). VR fica no card separado.</div>
          </div>
          <div>
            <label htmlFor="extra">Gastos extras / imprevistos (R$)</label>
            <input id="extra" inputMode="decimal" value={extra} onChange={(e) => setExtra(e.target.value)} disabled={closed} />
          </div>
          <div className="shrink">
            <button className="btn primary" onClick={saveMonth} disabled={busy || closed}>Salvar mês</button>
          </div>
        </div>
      </div>

      <div className="section card">
        <h2>Receitas esperadas</h2>
        <div className="list">
          {data.incomes.map((i) => (
            <div className="list-item" key={i.id}>
              <div className="item-main">
                <div className="item-name">{i.name}</div>
                <div className="item-meta">{i.active ? "ativa" : "inativa"}</div>
              </div>
              <div className="item-value">{formatBRL(i.amountCents)}</div>
              <div className="item-actions">
                <button className="btn danger" onClick={() => removeIncome(i.id)} aria-label={`Remover ${i.name}`}>remover</button>
              </div>
            </div>
          ))}
          {data.incomes.length === 0 && <div className="empty">Nenhuma receita cadastrada.</div>}
        </div>
        <div className="inline-form">
          <div className="span2">
            <label>Nome</label>
            <input value={newIncome.name} onChange={(e) => setNewIncome({ ...newIncome, name: e.target.value })} placeholder="Ex.: Salário" />
          </div>
          <div>
            <label>Valor (R$)</label>
            <input inputMode="decimal" value={newIncome.amount} onChange={(e) => setNewIncome({ ...newIncome, amount: e.target.value })} placeholder="0,00" />
          </div>
          <div>
            <button className="btn" onClick={addIncome} disabled={busy}>+ receita</button>
          </div>
        </div>
      </div>

      <div className="section card">
        <h2>Gastos fixos mensais</h2>
        <div className="list">
          {data.fixed.map((f) => (
            <div className="list-item" key={f.id}>
              <div className="item-main">
                <div className="item-name">{f.name}</div>
              </div>
              <div className="item-value">{formatBRL(f.amountCents)}</div>
              <div className="item-actions">
                <button className="btn danger" onClick={() => removeFixed(f.id)} aria-label={`Remover ${f.name}`}>remover</button>
              </div>
            </div>
          ))}
          {data.fixed.length === 0 && <div className="empty">Nenhum gasto fixo.</div>}
        </div>
        <div className="inline-form">
          <div className="span2">
            <label>Nome</label>
            <input value={newFixed.name} onChange={(e) => setNewFixed({ ...newFixed, name: e.target.value })} placeholder="Ex.: Aluguel" />
          </div>
          <div>
            <label>Valor (R$)</label>
            <input inputMode="decimal" value={newFixed.amount} onChange={(e) => setNewFixed({ ...newFixed, amount: e.target.value })} placeholder="0,00" />
          </div>
          <div>
            <button className="btn" onClick={addFixed} disabled={busy}>+ gasto fixo</button>
          </div>
        </div>
      </div>

      <div className="section card">
        <h2>VR do mês</h2>
        <p className="muted" style={{ marginBottom: 12 }}>
          Alimentação, Lazer e Mercado. Não acumula: cada mês começa do zero.
        </p>
        <div className="summary-grid">
          <Stat label="Crédito VR" value={data.vr.creditCents} sub="valor mensal" />
          <Stat label="Planejado" value={data.vr.plannedCents} sub="soma das categorias" />
          <Stat label="Gasto no mês" value={-data.vr.spentCents} negative={data.vr.spentCents > 0} />
          <Stat
            label="Saldo do mês"
            value={data.vr.remainingCents}
            positive={data.vr.remainingCents > 0}
            negative={data.vr.remainingCents < 0}
            sub="não vai para o próximo mês"
          />
        </div>

        <div className="row" style={{ marginTop: 12 }}>
          <div>
            <label>Crédito VR (R$)</label>
            <input
              inputMode="decimal"
              value={vrForm.credit}
              onChange={(e) => setVrForm({ ...vrForm, credit: e.target.value })}
              disabled={busy || closed}
            />
          </div>
          {data.vr.categories.map((category) => (
            <div key={category.key}>
              <label>{category.label} planejado (R$)</label>
              <input
                inputMode="decimal"
                value={vrForm.planned[category.key] ?? ""}
                onChange={(e) => setVrForm({ ...vrForm, planned: { ...vrForm.planned, [category.key]: e.target.value } })}
                disabled={busy || closed}
              />
            </div>
          ))}
          <div className="shrink">
            <button className="btn primary" onClick={saveVrSettings} disabled={busy || closed}>Salvar VR</button>
          </div>
        </div>

        <div className="list" style={{ marginTop: 12 }}>
          {data.vr.categories.map((category) => (
            <div className="list-item" key={category.key}>
              <div className="item-main">
                <div className="item-name">{category.label}</div>
                <div className="item-meta">Gasto: {formatBRL(category.spentCents)}</div>
              </div>
              <div className="item-value">{formatBRL(category.remainingCents)}</div>
            </div>
          ))}
        </div>

        <div className="inline-form" style={{ marginTop: 12 }}>
          <div className="span2">
            <label>Novo gasto VR</label>
            <input
              value={newVrSpend.name}
              onChange={(e) => setNewVrSpend({ ...newVrSpend, name: e.target.value })}
              placeholder="Ex.: Almoço de trabalho"
              disabled={busy || closed}
            />
          </div>
          <div>
            <label>Valor (R$)</label>
            <input
              inputMode="decimal"
              value={newVrSpend.amount}
              onChange={(e) => setNewVrSpend({ ...newVrSpend, amount: e.target.value })}
              disabled={busy || closed}
            />
          </div>
          <div>
            <label>Categoria</label>
            <select
              value={newVrSpend.category}
              onChange={(e) => setNewVrSpend({ ...newVrSpend, category: e.target.value })}
              disabled={busy || closed}
            >
              {data.vr.categories.map((category) => (
                <option key={category.key} value={category.key}>{category.label}</option>
              ))}
            </select>
          </div>
          <div>
            <button className="btn" onClick={addVrSpend} disabled={busy || closed}>+ gasto VR</button>
          </div>
        </div>

        <div className="list" style={{ marginTop: 12 }}>
          {data.vr.spends.map((spend) => (
            <div className="list-item" key={spend.id}>
              <div className="item-main">
                <div className="item-name">{spend.name}</div>
                <div className="item-meta">
                  {vrLabel(spend.category, data.vr.categories)}
                  {" · "}{new Date(spend.createdAt).toLocaleDateString("pt-BR")}
                </div>
              </div>
              <div className="item-value" style={{ color: "var(--red)" }}>- {formatBRL(spend.amountCents)}</div>
              <div className="item-actions">
                <button className="btn danger" onClick={() => removeSpend(spend.id)} disabled={busy || closed} aria-label={`Remover ${spend.name}`}>remover</button>
              </div>
            </div>
          ))}
          {data.vr.spends.length === 0 && <div className="empty">Nenhum gasto VR neste mês.</div>}
        </div>
      </div>

      <div className="section">
        <h2 className="section-title">Objetivos</h2>
        <div className="goals">
          {p.goals.map((g) => (
            <GoalCard key={g.id} goal={g} onSave={saveGoal} onArchive={archiveGoal} />
          ))}
        </div>
        <div className="card" style={{ marginTop: 12 }}>
          <h3>Novo objetivo</h3>
          <div className="inline-form">
            <div className="span2">
              <label>Nome</label>
              <input value={newGoal.name} onChange={(e) => setNewGoal({ ...newGoal, name: e.target.value })} placeholder="Ex.: Viagem" />
            </div>
            <div>
              <label>Meta (R$) (0 = sem teto)</label>
              <input inputMode="decimal" value={newGoal.target} onChange={(e) => setNewGoal({ ...newGoal, target: e.target.value })} />
            </div>
            <div>
              <label>Prazo (meses)</label>
              <input inputMode="numeric" value={newGoal.months} onChange={(e) => setNewGoal({ ...newGoal, months: e.target.value })} placeholder="vazio = usa %" />
            </div>
            <div>
              <label>% do disponível</label>
              <input inputMode="numeric" value={newGoal.pct} onChange={(e) => setNewGoal({ ...newGoal, pct: e.target.value })} placeholder="ex.: 10" />
            </div>
            <div>
              <label>Prioridade</label>
              <input inputMode="numeric" value={newGoal.priority} onChange={(e) => setNewGoal({ ...newGoal, priority: e.target.value })} placeholder="1" />
            </div>
            <div>
              <button className="btn" onClick={addGoal} disabled={busy}>+ objetivo</button>
            </div>
          </div>
          <p className="muted" style={{ marginTop: 8 }}>Prazo preenchido = valor mensal fixo. Sem prazo = aplica % do disponível. Sem teto = target 0.</p>
        </div>
      </div>

      <div className="section card">
        <h2>Gastos pontuais do mês</h2>
        <div className="list">
          {data.spends.map((s) => (
            <div className="list-item" key={s.id}>
              <div className="item-main">
                <div className="item-name">{s.name}</div>
                <div className="item-meta">
                  {s.goalId ? `Saiu da caixinha: ${p.goals.find((g) => g.id === s.goalId)?.name || "objetivo"}` : "Saiu do dinheiro do mês"}
                  {" · "}{new Date(s.createdAt).toLocaleDateString("pt-BR")}
                </div>
              </div>
              <div className="item-value" style={{ color: "var(--red)" }}>- {formatBRL(s.amountCents)}</div>
              <div className="item-actions">
                <button className="btn danger" onClick={() => removeSpend(s.id)} aria-label={`Remover ${s.name}`}>remover</button>
              </div>
            </div>
          ))}
          {data.spends.length === 0 && <div className="empty">Nenhum gasto pontual neste mês.</div>}
        </div>
        <div className="inline-form">
          <div className="span2">
            <label>O que foi</label>
            <input value={newSpend.name} onChange={(e) => setNewSpend({ ...newSpend, name: e.target.value })} placeholder="Ex.: Perfume" />
          </div>
          <div>
            <label>Valor (R$)</label>
            <input inputMode="decimal" value={newSpend.amount} onChange={(e) => setNewSpend({ ...newSpend, amount: e.target.value })} />
          </div>
          <div>
            <label>Origem</label>
            <select value={newSpend.goalId} onChange={(e) => setNewSpend({ ...newSpend, goalId: e.target.value })}>
              <option value="">Dinheiro do mês</option>
              {p.goals.filter((g) => g.targetCents > 0 || g.savedCents > 0).map((g) => (
                <option key={g.id} value={g.id}>Caixinha: {g.name}</option>
              ))}
            </select>
          </div>
          <div>
            <button className="btn" onClick={addSpend} disabled={busy || closed}>+ gasto</button>
          </div>
        </div>
      </div>

      <div className="section card">
        <h2>Confirmar aportes do mês</h2>
        <p className="muted" style={{ marginBottom: 12 }}>
          Registra a receita e um aporte por objetivo no extrato, soma ao saldo guardado e cria o próximo mês.
        </p>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {!closed ? (
            <button className="btn primary" onClick={closeMonth} disabled={busy}>Confirmar aportes de {ymLabel(ym)}</button>
          ) : (
            <button className="btn" onClick={reopenMonth} disabled={busy}>Reabrir mês</button>
          )}
        </div>
      </div>

      <div className="section card">
        <h2>Extrato</h2>
        <div className="table-wrap">
          <table className="ledger">
            <thead>
              <tr>
                <th>Data</th>
                <th>Descrição</th>
                <th>Objetivo</th>
                <th style={{ textAlign: "right" }}>Valor</th>
              </tr>
            </thead>
            <tbody>
              {ledger.map((e) => (
                <tr key={e.id}>
                  <td className="muted mono">{new Date(e.createdAt).toLocaleDateString("pt-BR")}</td>
                  <td>
                    {e.description}
                    <div className="muted">{kindLabel(e.kind)}</div>
                  </td>
                  <td className="muted">{e.goal?.name || "—"}</td>
                  <td className={`amount ${e.kind === "INCOME" ? "amt-pos" : e.kind === "SPEND" ? "amt-neg" : "amt-neu"}`}>
                    {e.kind === "SPEND" ? "- " : e.kind === "INCOME" ? "+ " : ""}{formatBRL(e.amountCents)}
                  </td>
                </tr>
              ))}
              {ledger.length === 0 && (
                <tr><td colSpan={4} className="empty">Nenhum lançamento neste mês.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="section card">
        <h2>Backup</h2>
        <p className="muted" style={{ marginBottom: 12 }}>
          Baixe um JSON com todos os dados da casa. Importar substitui os dados atuais pelo backup.
        </p>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <button className="btn" onClick={downloadBackup} disabled={busy}>Baixar backup</button>
          <label className="btn" style={{ display: "inline-block" }}>
            Importar backup
            <input
              type="file"
              accept="application/json,.json"
              style={{ display: "none" }}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void uploadBackup(file);
                e.target.value = "";
              }}
            />
          </label>
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value, sub, positive, negative }: { label: string; value: number; sub?: string; positive?: boolean; negative?: boolean }) {
  const cls = negative ? "negative" : positive ? "positive" : "";
  return (
    <div className="stat">
      <div className="label">{label}</div>
      <div className={`value ${cls}`}>{formatBRL(value)}</div>
      {sub && <div className="sub">{sub}</div>}
    </div>
  );
}

function GoalCard({ goal, onSave, onArchive }: {
  goal: PlanGoal;
  onSave: (g: PlanGoal, form: { name: string; target: string; months: string; pct: string; priority: string; version: number }) => Promise<void>;
  onArchive: (g: PlanGoal, version: number) => Promise<void>;
}) {
  const version = goal.version ?? 1;
  const [form, setForm] = useState({
    name: goal.name,
    target: (goal.targetCents / 100).toFixed(2).replace(".", ","),
    months: goal.months == null ? "" : String(goal.months),
    pct: goal.pct == null ? "" : String(goal.pct),
    priority: String(goal.priority),
    version,
  });
  useEffect(() => {
    setForm({
      name: goal.name,
      target: (goal.targetCents / 100).toFixed(2).replace(".", ","),
      months: goal.months == null ? "" : String(goal.months),
      pct: goal.pct == null ? "" : String(goal.pct),
      priority: String(goal.priority),
      version: goal.version ?? 1,
    });
  }, [goal]);

  const faltaLabel = goal.targetCents === 0 ? "Sem teto" : formatBRL(goal.faltaCents);

  return (
    <div className={`goal ${goal.belowIdeal ? "below" : ""}`}>
      <div className="goal-head">
        <div>
          <p className="goal-name">{goal.name}</p>
          <div className="goal-cat">{goal.months != null ? `Prazo: ${goal.months} meses` : goal.pct != null ? `${goal.pct}% do disponível` : "Sem regra"}</div>
        </div>
        <span className="goal-prio">prio {goal.priority}</span>
      </div>

      {goal.progressPct != null && (
        <div className="bar" aria-label="Progresso">
          <span style={{ width: `${Math.min(100, goal.progressPct)}%` }} />
        </div>
      )}

      <dl className="goal-values">
        <div><dt>Meta</dt><dd>{goal.targetCents === 0 ? "Sem teto" : formatBRL(goal.targetCents)}</dd></div>
        <div><dt>Guardado</dt><dd className="positive">{formatBRL(goal.savedCents)}</dd></div>
        <div><dt>Separar neste mês</dt><dd className={goal.belowIdeal ? "negative" : "positive"}>{formatBRL(goal.allocatedCents)}</dd></div>
        <div><dt>Falta</dt><dd>{faltaLabel}</dd></div>
      </dl>

      <div className="goal-foot">
        <span>{goal.progressPct != null ? `${goal.progressPct.toFixed(0)}% concluído` : "sem barra de progresso"}</span>
        <span>
          {goal.etaMonths === 0 ? "Concluído" : goal.etaMonths ? `~${goal.etaMonths} mês(es) p/ concluir` : "—"}
          {goal.overdue ? <span className="badge-overdue"> · atrasado</span> : null}
        </span>
      </div>

      {goal.belowIdeal && (
        <div className="warn">
          Abaixo do ideal: o ideal era {formatBRL(goal.idealCents)} (faltaram {formatBRL(goal.idealCents - goal.allocatedCents)}).
        </div>
      )}

      <details className="edit-goal">
        <summary>Editar objetivo</summary>
        <div className="stack">
          <div className="row">
            <div><label>Nome</label><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
            <div><label>Prioridade</label><input inputMode="numeric" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} /></div>
          </div>
          <div className="row">
            <div><label>Meta (R$)</label><input inputMode="decimal" value={form.target} onChange={(e) => setForm({ ...form, target: e.target.value })} /></div>
            <div><label>Prazo (meses)</label><input inputMode="numeric" value={form.months} onChange={(e) => setForm({ ...form, months: e.target.value })} /></div>
            <div><label>% disponível</label><input inputMode="numeric" value={form.pct} onChange={(e) => setForm({ ...form, pct: e.target.value })} /></div>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button className="btn small primary" onClick={() => onSave(goal, form)}>Salvar</button>
            <button className="btn small danger" onClick={() => onArchive(goal, form.version)}>Arquivar</button>
          </div>
        </div>
      </details>
    </div>
  );
}

function centsToInput(cents: number) {
  return (cents / 100).toFixed(2).replace(".", ",");
}

function vrLabel(key: string, categories: VrCategoryData[]) {
  return categories.find((category) => category.key === key)?.label ?? "VR";
}

function parseMoney(v: string): number {
  const cleaned = v.replace(/[R$\s]/g, "").trim();
  if (!cleaned) return 0;
  const normalized = cleaned.includes(",") ? cleaned.replace(/\./g, "").replace(",", ".") : cleaned;
  const n = Number(normalized);
  return Number.isFinite(n) ? n : 0;
}

function kindLabel(kind: string) {
  if (kind === "INCOME") return "Receita";
  if (kind === "SPEND") return "Gasto";
  if (kind === "CONTRIBUTION") return "Aporte";
  return kind;
}
