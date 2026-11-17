import { useEffect, useMemo, useState, type ComponentType, type ReactNode } from "react";
import { useProfileCurrency } from '@/hooks/useProfileCurrency'
import { Link, useNavigate } from "react-router-dom";
import { api } from "../services/api";
import { useMonthStore } from "../stores/monthStore";
import { useAuthStore } from "../stores/authStore";
import { useQuickAddStore } from "../stores/quickAddStore";
import { DashboardOverview } from "../types/index";
import type { Movement } from "../types";
import {
  TrendingDown, TrendingUp, Loader2, PiggyBank, HandCoins, Plus, ArrowUpRight,
  ArrowDownRight, ArrowRightLeft, ChevronRight, AlertTriangle, CalendarDays,
} from "lucide-react";
import { MONTHS } from "../lib/constants";
import { ResponsiveContainer, AreaChart, Area, XAxis, Tooltip, CartesianGrid } from "recharts";
import { cn } from "../lib/utils";
import { resolveIcon } from "../lib/iconMap";
import { resteAVivre } from "../lib/resteAVivre";
import { useChartColors } from "../hooks/useChartColors";
import { CoinRing } from "../components/ui/coin-ring";
import { coinTone } from "../components/ui/coinTone";
import { Amount } from "../components/ui/amount";
import { DashboardTransactionsModal, type CardTxnKind } from "../components/dashboard/DashboardTransactionsModal";

const DEFAULT_STATS: DashboardOverview = {
  total_expenses: 0,
  total_incomes: 0,
  available_balance: 0,
  total_savings: 0,
  caisses_available: 0,
  expense_trend: 0,
  income_trend: 0,
  savings_rate: 0,
  today_expenses: 0,
  today_incomes: 0,
  week_expenses: 0,
  week_incomes: 0,
};

const TYPE_LABELS: Record<string, string> = {
  apport: "Apport", regulation: "Régulation", transfer: "Transfert",
  expense: "Dépense", income: "Revenu", caisse_fund: "Financement caisse",
  caisse_refund: "Restitution caisse", caisse_close: "Clôture caisse", out: "Perte",
  debt_lend: "Prêt accordé", debt_borrow: "Emprunt",
  debt_repayment: "Remboursement", debt_reversal: "Annulation de dette",
};

interface BreakdownRow { category: string; amount: number; percentage: number; color: string; icon: string | null; count: number }
interface BudgetRow {
  category: { id: number; name: string; color: string; icon: string };
  allocated_amount: number; spent_amount: number; percentage_used: number; is_planned: boolean;
}
interface BudgetSummary { has_budget: boolean; total_allocated: number; categories: BudgetRow[] }

/** Carte « Sauge & Or » : surface blanche, rayon 2xl, pas de bordure en clair. */
function Panel({ className, children }: { className?: string; children: ReactNode }) {
  return <section className={cn("rounded-[var(--radius-2xl)] bg-card p-5 sm:p-6 dark:shadow-card", className)}>{children}</section>;
}

function PanelTitle({ title, sub, action }: { title: string; sub?: string; action?: ReactNode }) {
  return (
    <div className="mb-4 flex items-start justify-between gap-3">
      <div>
        <h2 className="text-[19px] font-extrabold text-foreground">{title}</h2>
        {sub && <p className="text-sm text-muted-foreground">{sub}</p>}
      </div>
      {action}
    </div>
  );
}

function SeeAll({ to, label }: { to: string; label: string }) {
  return (
    <Link to={to} className="inline-flex min-h-10 shrink-0 items-center gap-1 rounded-full px-3 text-sm font-bold text-primary hover:bg-primary-soft">
      {label} <ChevronRight className="h-4 w-4" aria-hidden="true" />
    </Link>
  );
}

const pct1 = (n: number) => n.toLocaleString("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** Évolution vs mois précédent : la couleur dit si c'est une bonne nouvelle, la flèche dit le sens. */
function Trend({ value, goodWhenUp, suffix = "vs mois dernier" }: { value: number; goodWhenUp: boolean; suffix?: string }) {
  const up = value >= 0;
  const good = up === goodWhenUp;
  return (
    <span className={cn("text-xs font-bold", good ? "text-income" : "text-expense")}>
      {up ? "▲" : "▼"} {pct1(Math.abs(value))} % <span className="font-semibold text-muted-foreground">{suffix}</span>
    </span>
  );
}

function StatTile({ label, icon: Icon, tone, children, onClick, footer }: {
  label: string; icon: ComponentType<{ className?: string }>; tone: "income" | "expense" | "saving" | "primary";
  children: ReactNode; onClick: () => void; footer?: ReactNode;
}) {
  const toneClass = {
    income: "bg-income-soft text-income", expense: "bg-expense-soft text-expense",
    saving: "bg-saving-soft text-saving-strong", primary: "bg-primary-soft text-primary-hover",
  }[tone];
  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex w-full min-w-0 cursor-pointer flex-col rounded-[var(--radius-xl)] bg-surface-subtle p-3 text-left sm:p-4 transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
    >
      <span className="flex items-center gap-2">
        <span className={cn("flex h-8 w-8 items-center justify-center rounded-full", toneClass)}>
          <Icon className="h-4 w-4" aria-hidden="true" />
        </span>
        <span className="text-sm font-semibold text-muted-foreground">{label}</span>
        <ChevronRight className="ml-auto h-4 w-4 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" aria-hidden="true" />
      </span>
      <span className="mt-2 text-lg leading-tight sm:text-[22px]">{children}</span>
      {footer && <span className="mt-1">{footer}</span>}
    </button>
  );
}

export default function DashboardPage() {
  const { currentMonth, currentYear } = useMonthStore();
  const { user } = useAuthStore();
  const { openExpense, openIncome, expenseVersion, incomeVersion } = useQuickAddStore();
  const navigate = useNavigate();
  const colors = useChartColors();
  const [stats, setStats] = useState<DashboardOverview>(DEFAULT_STATS);
  const [trends, setTrends] = useState<{ month: string; incomes: number; expenses: number }[]>([]);
  const [breakdown, setBreakdown] = useState<BreakdownRow[]>([]);
  const [budgets, setBudgets] = useState<BudgetSummary | null>(null);
  const [movements, setMovements] = useState<Movement[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeKind, setActiveKind] = useState<CardTxnKind | null>(null);
  const [txnModalOpen, setTxnModalOpen] = useState(false);

  const openTxn = (kind: CardTxnKind) => {
    setActiveKind(kind);
    setTxnModalOpen(true);
  };

  const { currency } = useProfileCurrency();
  const monthLabel = `${MONTHS[currentMonth - 1] ?? ""} ${currentYear}`;

  const now = new Date();
  const isCurrentMonth = currentMonth === now.getMonth() + 1 && currentYear === now.getFullYear();

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch data on month/year change
    setLoading(true);
    setError(null);
    const params = { month: currentMonth, year: currentYear };

    Promise.all([
      api.get("/dashboard", { params }),
      api.get("/analytics/trends", { params }),
      api.get("/analytics/breakdown", { params: { ...params, type: "expense" } }),
      api.get("/movements", { params: { ...params, limit: 6 } }),
      // Les budgets enrichissent la page sans être indispensables : un échec ne bloque rien.
      api.get("/budgets/by-category", { params }).catch(() => null),
    ])
      .then(([dRes, tRes, bRes, mRes, budRes]) => {
        setStats(dRes.data?.data || dRes.data || DEFAULT_STATS);
        setTrends(tRes.data?.data || tRes.data || []);
        setBreakdown(bRes.data?.data || bRes.data || []);
        setMovements(mRes.data?.data || mRes.data || []);
        setBudgets(budRes?.data ?? null);
      })
      .catch(() => {
        setStats(DEFAULT_STATS);
        setError("Impossible de charger les données. Vérifiez votre connexion puis réessayez.");
      })
      .finally(() => setLoading(false));
    // Rechargé aussi après un ajout depuis la fenêtre globale.
  }, [currentMonth, currentYear, expenseVersion, incomeVersion]);

  const fmt = (n: number) => new Intl.NumberFormat("fr-FR").format(n ?? 0);

  const reste = resteAVivre({
    incomes: Number(stats.total_incomes) || 0,
    expenses: Number(stats.total_expenses) || 0,
    budgetTotal: budgets?.has_budget ? budgets.total_allocated : null,
  });
  const resteBasis = budgets?.has_budget && budgets.total_allocated > 0 ? "du budget du mois" : "des revenus du mois";

  const chartData = useMemo(
    () => trends.map((t) => ({ month: t.month, Revenus: Number(t.incomes) || 0, Dépenses: Number(t.expenses) || 0 })),
    [trends],
  );

  // Répartition : 5 catégories au plus + « Autres » (docs/DESIGN.md § 8).
  const categories = useMemo(() => {
    const sorted = [...breakdown].sort((a, b) => b.amount - a.amount);
    if (sorted.length <= 6) return sorted;
    const rest = sorted.slice(5);
    return [
      ...sorted.slice(0, 5),
      {
        category: "Autres", icon: null, color: colors["chart-5"], count: rest.reduce((s, r) => s + r.count, 0),
        amount: rest.reduce((s, r) => s + Number(r.amount), 0),
        percentage: Math.round(rest.reduce((s, r) => s + Number(r.percentage), 0) * 10) / 10,
      },
    ];
  }, [breakdown, colors]);

  const watchedBudgets = useMemo(
    () => (budgets?.categories ?? [])
      .filter((c) => c.is_planned)
      .sort((a, b) => b.percentage_used - a.percentage_used)
      .slice(0, 4),
    [budgets],
  );

  const outgoing = (m: Movement) =>
    ["expense", "caisse_refund", "caisse_close", "out", "transfer"].includes(m.type);

  /** Dernier point de chaque courbe : une petite pièce. */
  const lastDot = (props: { cx?: number; cy?: number; index?: number }) => {
    if (props.index !== chartData.length - 1 || props.cx == null || props.cy == null) return <g key={`d${props.index}`} />;
    return <circle key={`d${props.index}`} cx={props.cx} cy={props.cy} r={6} fill={colors["coin-face"]} stroke={colors["coin-edge"]} strokeWidth={2.5} />;
  };

  const quickActions = [
    { label: "Dépense", icon: TrendingDown, onClick: openExpense, primary: true },
    { label: "Revenu", icon: TrendingUp, onClick: openIncome },
    { label: "Transfert", icon: ArrowRightLeft, onClick: () => navigate("/comptes") },
    { label: "Épargner", icon: PiggyBank, onClick: () => navigate("/epargnes") },
  ];

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* En-tête de page (le sélecteur de mois et les actions sont dans l'en-tête global) */}
      <header>
        <p className="text-sm font-semibold text-muted-foreground">{monthLabel}</p>
        <h1 className="text-[26px] font-extrabold leading-tight tracking-tight text-foreground sm:text-[30px]">
          Bonjour {user?.name?.split(" ")[0]}
        </h1>
      </header>

      {/* Actions rapides (mobile) */}
      <div className="grid grid-cols-4 gap-2 sm:hidden">
        {quickActions.map((a) => (
          <button
            key={a.label}
            type="button"
            onClick={a.onClick}
            className={cn(
              "flex h-[72px] flex-col items-center justify-center gap-1 rounded-[var(--radius-xl)] text-xs font-bold transition-colors",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]",
              a.primary ? "bg-primary text-primary-foreground hover:bg-primary-hover" : "bg-card text-foreground hover:bg-muted",
            )}
          >
            <a.icon className="h-5 w-5" aria-hidden="true" />
            {a.label}
          </button>
        ))}
      </div>

      {error && (
        <div role="alert" className="flex items-center gap-2 rounded-[var(--radius-lg)] bg-saving-soft px-4 py-3 text-sm font-semibold text-saving-strong">
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" /> {error}
        </div>
      )}

      {loading ? (
        <div className="flex h-64 items-center justify-center" aria-live="polite">
          <Loader2 className="h-8 w-8 animate-spin text-primary" aria-hidden="true" />
          <span className="sr-only">Chargement du tableau de bord</span>
        </div>
      ) : (
        <>
          {/* Héros (2/3) + tuiles (1/3) */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
            <Panel className="lg:col-span-2">
              <div className="flex flex-col items-center gap-6 sm:flex-row sm:items-center sm:gap-8">
                <CoinRing
                  value={reste ?? 0}
                  size={220}
                  className="h-[180px] w-[180px] shrink-0 sm:h-[220px] sm:w-[220px]"
                  inverted
                  tone={reste === null ? "primary" : "auto"}
                  caption="RESTE À VIVRE"
                  centerText={reste === null ? "—" : undefined}
                  label={reste === null
                    ? "Reste à vivre : pas encore de revenu ni de budget ce mois-ci"
                    : `Reste à vivre : ${Math.round(reste)} % ${resteBasis}`}
                />
                <div className="w-full min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => openTxn("accounts")}
                    className="w-full rounded-[var(--radius-lg)] text-center hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] sm:text-left"
                  >
                    <span className="block text-sm font-semibold text-muted-foreground">Solde disponible</span>
                    <span className="block text-[34px] leading-tight sm:text-[38px]">
                      <Amount value={Number(stats.available_balance)} currency={currency} kind="neutral" signed={false} />
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {reste === null ? "Ajoutez un revenu ou un budget pour suivre votre reste à vivre." : `Tous comptes confondus · ${Math.round(reste)} % ${resteBasis} restant`}
                    </span>
                  </button>
                  <div className="mt-5 grid grid-cols-2 gap-3">
                    <StatTile label="Revenus" icon={TrendingUp} tone="income" onClick={() => openTxn("incomes_month")}
                      footer={<Trend value={stats.income_trend} goodWhenUp suffix="vs m-1" />}>
                      <Amount value={Number(stats.total_incomes)} currency={currency} kind="income" />
                    </StatTile>
                    <StatTile label="Dépenses" icon={TrendingDown} tone="expense" onClick={() => openTxn("expenses_month")}
                      footer={<Trend value={stats.expense_trend} goodWhenUp={false} suffix="vs m-1" />}>
                      <Amount value={-Number(stats.total_expenses)} currency={currency} />
                    </StatTile>
                  </div>
                </div>
              </div>
            </Panel>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-1">
              <StatTile label="Caisses · reste à dépenser" icon={HandCoins} tone="primary" onClick={() => openTxn("caisses")}>
                <Amount value={Number(stats.caisses_available ?? 0)} currency={currency} kind="neutral" signed={false} />
              </StatTile>
              <StatTile label="Épargne" icon={PiggyBank} tone="saving" onClick={() => openTxn("savings")}
                footer={<span className="text-xs font-semibold text-muted-foreground">{pct1(Number(stats.savings_rate) || 0)} % des revenus épargnés</span>}>
                <Amount value={Number(stats.total_savings)} currency={currency} kind="saving" signed={false} />
              </StatTile>
              {isCurrentMonth && (
                <div className="rounded-[var(--radius-xl)] bg-surface-subtle p-4 sm:col-span-2 lg:col-span-1">
                  <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-muted-foreground">
                    <CalendarDays className="h-4 w-4" aria-hidden="true" /> Aujourd'hui et cette semaine
                  </p>
                  <div className="grid grid-cols-2 gap-x-3 gap-y-1">
                    {([
                      ["expenses_today", "Dépenses du jour", -Number(stats.today_expenses ?? 0)],
                      ["incomes_today", "Revenus du jour", Number(stats.today_incomes ?? 0)],
                      ["expenses_week", "Dépenses semaine", -Number(stats.week_expenses ?? 0)],
                      ["incomes_week", "Revenus semaine", Number(stats.week_incomes ?? 0)],
                    ] as const).map(([kind, label, value]) => (
                      <button
                        key={kind}
                        type="button"
                        onClick={() => openTxn(kind)}
                        className="min-h-11 rounded-lg px-2 py-1 text-left hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                      >
                        <span className="block text-xs text-muted-foreground">{label}</span>
                        <Amount value={value} currency={currency} kind={value < 0 ? "expense" : "income"} className="text-sm" />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Fil de trésorerie (3/5) + budgets (2/5) */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-5">
            <Panel className="lg:col-span-3">
              <PanelTitle
                title="Évolution sur 6 mois"
                sub="Revenus et dépenses"
                action={
                  <div className="flex items-center gap-3 text-xs font-semibold text-muted-foreground">
                    <span className="flex items-center gap-1.5"><span className="h-[3px] w-4 rounded-full" style={{ background: colors["chart-1"] }} /> Revenus</span>
                    <span className="flex items-center gap-1.5"><span className="h-[3px] w-4 rounded-full" style={{ background: colors["chart-2"] }} /> Dépenses</span>
                  </div>
                }
              />
              <div className="h-60" role="img" aria-label={`Évolution des revenus et dépenses sur 6 mois, jusqu'à ${monthLabel}`}>
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chartData} margin={{ top: 10, right: 12, left: 12, bottom: 0 }}>
                    <defs>
                      <linearGradient id="gradInc" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={colors["chart-1"]} stopOpacity={0.16} />
                        <stop offset="100%" stopColor={colors["chart-1"]} stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid stroke={colors.border} strokeWidth={1} vertical={false} />
                    <XAxis dataKey="month" tick={{ fill: colors["muted-foreground"], fontSize: 12 }} axisLine={false} tickLine={false} />
                    <Tooltip
                      formatter={(value) => `${fmt(Number(value))} ${currency}`}
                      contentStyle={{ background: colors.card, border: `1px solid ${colors.border}`, borderRadius: 14, fontSize: 13, color: colors.foreground }}
                      labelStyle={{ color: colors["muted-foreground"], fontWeight: 700 }}
                    />
                    <Area type="monotone" dataKey="Revenus" stroke={colors["chart-1"]} strokeWidth={3} fill="url(#gradInc)" dot={lastDot} activeDot={{ r: 5 }} />
                    <Area type="monotone" dataKey="Dépenses" stroke={colors["chart-2"]} strokeWidth={3} fill="none" dot={lastDot} activeDot={{ r: 5 }} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </Panel>

            <Panel className="lg:col-span-2">
              <PanelTitle title="Budgets à surveiller" sub={monthLabel} action={<SeeAll to="/budgets" label="Budgets" />} />
              {watchedBudgets.length === 0 ? (
                <div className="flex flex-col items-center gap-3 py-6 text-center">
                  <CoinRing value={0} size={72} tone="primary" label="Aucun budget défini ce mois-ci" />
                  <p className="text-sm text-muted-foreground">Aucun budget défini pour {monthLabel}.</p>
                  <Link to="/budgets" className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground hover:bg-primary-hover">
                    <Plus className="h-4 w-4" aria-hidden="true" /> Définir un budget
                  </Link>
                </div>
              ) : (
                <ul className="space-y-3">
                  {watchedBudgets.map((b) => {
                    const pct = Math.round(b.percentage_used);
                    const tone = coinTone(pct);
                    return (
                      <li key={b.category.id} className="flex items-center gap-3">
                        <CoinRing value={pct} size={52} label={`${b.category.name} : ${pct} % du budget consommé`} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[15px] font-bold text-foreground">{b.category.name}</p>
                          <p className="truncate text-xs text-muted-foreground">
                            {fmt(b.spent_amount)} sur {fmt(b.allocated_amount)} {currency}
                          </p>
                        </div>
                        <span className={cn("text-sm font-extrabold tabular-nums",
                          tone === "expense" ? "text-expense" : tone === "saving" ? "text-saving-strong" : "text-primary")}>
                          {pct} %
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Panel>
          </div>

          {/* Opérations (3/5) + répartition (2/5) */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-5">
            <Panel className="lg:col-span-3">
              <PanelTitle title="Dernières opérations" sub={monthLabel} action={<SeeAll to="/mouvements" label="Tout voir" />} />
              {movements.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">Aucun mouvement ce mois-ci.</p>
              ) : (
                <ul className="divide-y divide-border">
                  {movements.map((m) => {
                    const out = outgoing(m);
                    return (
                      <li key={m.id} className="flex items-center gap-3 py-3">
                        <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-full",
                          out ? "bg-expense-soft text-expense" : "bg-income-soft text-income")}>
                          {out ? <ArrowUpRight className="h-4 w-4" aria-hidden="true" /> : <ArrowDownRight className="h-4 w-4" aria-hidden="true" />}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[15px] font-semibold text-foreground">{m.label || TYPE_LABELS[m.type] || m.type}</p>
                          <p className="text-xs text-muted-foreground">
                            {TYPE_LABELS[m.type] || m.type} · {new Date(m.created_at).toLocaleDateString("fr-FR", { day: "numeric", month: "short" })}
                          </p>
                        </div>
                        <Amount value={out ? -Number(m.amount) : Number(m.amount)} currency={m.currency_code} className="shrink-0 text-[15px]" />
                      </li>
                    );
                  })}
                </ul>
              )}
            </Panel>

            <Panel className="lg:col-span-2">
              <PanelTitle title="Dépenses par catégorie" sub={monthLabel} />
              {categories.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">Aucune dépense ce mois-ci.</p>
              ) : (
                <ul className="space-y-3.5">
                  {categories.map((c) => {
                    const Icon = resolveIcon(c.icon);
                    return (
                      <li key={c.category}>
                        <div className="mb-1.5 flex items-center justify-between gap-2 text-sm">
                          <span className="flex min-w-0 items-center gap-2">
                            <Icon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                            <span className="truncate font-semibold text-foreground">{c.category}</span>
                          </span>
                          <span className="shrink-0 font-bold tabular-nums text-muted-foreground">
                            {fmt(Number(c.amount))} · {c.percentage} %
                          </span>
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-muted">
                          <div className="h-full rounded-full" style={{ width: `${Math.min(100, Number(c.percentage))}%`, backgroundColor: c.color || colors["chart-4"] }} />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Panel>
          </div>
        </>
      )}

      <DashboardTransactionsModal
        open={txnModalOpen}
        onOpenChange={setTxnModalOpen}
        kind={activeKind}
        month={currentMonth}
        year={currentYear}
        currency={currency}
      />
    </div>
  );
}
