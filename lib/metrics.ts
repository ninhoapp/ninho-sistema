/**
 * Ninho · Métricas do painel. Server-safe (sem I/O — recebe os dados prontos).
 *
 * Os estados vêm da view `public.assinatura_estado`; aqui só se agrega.
 * Nada nesta camada estima receita de quem não paga: enquanto a cobrança não
 * existir no app, `pagantes` é 0 e a receita é 0 — número vazio, não fictício.
 */
import type { AppUser } from '@/lib/app-users';
import { appDbConfigured } from '@/lib/status-conta';
import type { Perfil, Cost, LeadOutcome } from '@/lib/painel/store';
import {
  PLANOS,
  PLANO_LABEL,
  precoDe,
  precoMensalizado,
  liquido,
  type PlanoKey,
  type PlanoTier,
  type PlanoCiclo,
  type ComissaoPorPlano,
  type Loja,
} from '@/lib/precos';
import { mesNoPainel } from '@/lib/dashboard-charts';
import { aedParaBrl } from '@/lib/cambio';

// ── Predicados ────────────────────────────────────────────
export const isPagante = (u: AppUser) => u.estado === 'pagante';
export const isTrialAtivo = (u: AppUser) => u.estado === 'trial_ativo';
export const isTrialExpirado = (u: AppUser) => u.estado === 'trial_expirado';
export const isChurn = (u: AppUser) => u.estado === 'churn';

/**
 * Tier + ciclo da assinatura da conta.
 *
 * As DUAS dimensões importam. Até 10/2026 isto olhava só o ciclo e devolvia
 * sempre preço de Premium — com 6 dos 12 assinantes no Básico, o MRR saía
 * R$ 30/mês inflado. Ciclo sozinho não diz preço nenhum.
 *
 * Sem tier definido assume Premium (o plano "cheio") e sem ciclo assume
 * mensal: é o que a loja cobra com mais frequência, e errar pra baixo numa
 * conta de receita é pior do que errar pra cima.
 */
export function tierDoUsuario(u: AppUser): PlanoTier {
  return u.plan === 'basico' ? 'basico' : 'premium';
}

export function cicloDoUsuario(u: AppUser): PlanoCiclo {
  return u.plan_interval === 'anual' ? 'anual' : 'mensal';
}

export function planoDoUsuario(u: AppUser): PlanoKey {
  return `${tierDoUsuario(u)}-${cicloDoUsuario(u)}` as PlanoKey;
}

/** Rótulo da assinatura — "Premium anual", "Básico mensal". */
export function planoLabel(u: AppUser): string {
  // "· oferta" = assinou pela oferta única de desistência (resgate), não
  // pelo fluxo normal — o dono olha isso para medir o resgate.
  return `${PLANO_LABEL[tierDoUsuario(u)]} ${cicloDoUsuario(u)}${u.ofertaUnica ? ' · oferta' : ''}`;
}

/** Preço de tabela: o que a loja cobra POR COBRANÇA (anual = valor do ano). */
export function priceForUser(u: AppUser): number {
  // Mensal assinado antes de 06/11/2026 segue no preço antigo (lib/precos.ts).
  return precoDe(tierDoUsuario(u), cicloDoUsuario(u), u.assinouEm ? new Date(u.assinouEm).toISOString() : null, u.ofertaUnica);
}

/**
 * Receita mensalizada (regime de COMPETÊNCIA): o anual entra rateado por 12.
 *
 * Serve pra MRR/ARPU/LTV, que precisam de um valor estável por mês. NÃO serve
 * pra responder "quanto entrou no caixa em outubro" — pra isso use
 * `receitaNoMes`, que é regime de caixa.
 */
export function monthlyRevenueForUser(u: AppUser): number {
  return precoMensalizado(tierDoUsuario(u), cicloDoUsuario(u), u.assinouEm ? new Date(u.assinouEm).toISOString() : null, u.ofertaUnica);
}

// ── Receita de caixa ──────────────────────────────────────
//
// O dinheiro do anual entra DE UMA VEZ: a loja cobra R$ 129,90 num mês só, e
// nos outros onze aquele assinante não gera nada. Ratear por 12 é útil pra
// MRR, mas mente sobre o caixa — foi por isso que o faturamento passou a
// contar cobrança, não mensalidade teórica.
//
// LIMITAÇÃO CONHECIDA: não existe log de cobrança no banco.
// `purchase_verifications` é log de VERIFICAÇÃO do app (a mesma pessoa aparece
// 4 vezes no mesmo dia), não de cobrança da loja. Então as datas são
// derivadas: primeira compra verificada + um ciclo de cada vez. Para quem
// nunca renovou — hoje, todo mundo — isso é exato. Quando os webhooks de
// renovação (App Store Server Notifications / RTDN) gravarem cada cobrança,
// troque esta derivação por aquela tabela.

function chaveMes(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** Meses (yyyy-mm) em que esta assinatura foi cobrada, do início até hoje. */
export function mesesComCobranca(u: AppUser, hoje: Date = new Date()): string[] {
  if (!u.assinouEm) return [];

  // Quem cancelou parou de ser cobrado: a última cobrança é anterior ao fim do
  // período pago. Sem esse corte, um churn continuaria gerando receita todo mês.
  const fim =
    isPagante(u) || !u.current_period_end
      ? hoje.getTime()
      : Math.min(new Date(u.current_period_end).getTime() - 1, hoje.getTime());

  const anual = cicloDoUsuario(u) === 'anual';
  const out: string[] = [];
  const d = new Date(u.assinouEm);

  // Teto de segurança: 240 iterações = 20 anos de mensal.
  for (let i = 0; i < 240 && d.getTime() <= fim; i++) {
    out.push(chaveMes(d));
    if (anual) d.setFullYear(d.getFullYear() + 1);
    else d.setMonth(d.getMonth() + 1);
  }
  return out;
}

/** Quanto ESTA conta pôs no caixa no mês (yyyy-mm). Valor CHEIO da cobrança. */
export function receitaNoMes(u: AppUser, mes: string, hoje: Date = new Date()): number {
  const cobrancas = mesesComCobranca(u, hoje).filter((m) => m === mes).length;
  return cobrancas * priceForUser(u);
}

/** Receita bruta de caixa do mês, somando todas as contas. */
export function receitaBrutaDoMes(users: AppUser[], mes: string, hoje: Date = new Date()): number {
  return users.reduce((s, u) => s + receitaNoMes(u, mes, hoje), 0);
}

/** Loja de cada conta (Apple ou Google), para o líquido certo de cada uma. */
export type LojaDe = (u: AppUser) => Loja;

/** Receita LÍQUIDA de caixa do mês: cada cobrança com o fator da loja dela. */
export function receitaLiquidaDoMes(users: AppUser[], mes: string, lojaDe: LojaDe, hoje: Date = new Date()): number {
  return users.reduce((s, u) => s + liquido(receitaNoMes(u, mes, hoje), lojaDe(u)), 0);
}

/** Receita LÍQUIDA de todo o período, com o fator da loja de cada conta. */
export function receitaLiquidaTotal(users: AppUser[], lojaDe: LojaDe, hoje: Date = new Date()): number {
  return users.reduce((s, u) => s + liquido(mesesComCobranca(u, hoje).length * priceForUser(u), lojaDe(u)), 0);
}

/**
 * Receita bruta de TODO o período: cada cobrança que já aconteceu, desde a
 * primeira assinatura. Soma os mesmos eventos que `receitaBrutaDoMes` conta
 * mês a mês — então o acumulado sempre bate com a soma dos meses.
 */
export function receitaBrutaTotal(users: AppUser[], hoje: Date = new Date()): number {
  return users.reduce(
    (s, u) => s + mesesComCobranca(u, hoje).length * priceForUser(u),
    0
  );
}

/** Primeiro mês (yyyy-mm) com alguma cobrança. Null = ninguém pagou ainda. */
export function primeiroMesComReceita(users: AppUser[], hoje: Date = new Date()): string | null {
  let min: string | null = null;
  for (const u of users) {
    for (const m of mesesComCobranca(u, hoje)) {
      if (min === null || m < min) min = m;
    }
  }
  return min;
}

// ── Comissão ──────────────────────────────────────────────
/** Quanto a comissão vale em R$ para cada tipo de plano. */
export function commissionPerPlan(p: Perfil): ComissaoPorPlano[] {
  return PLANOS.map((plano) => {
    const valor =
      p.commission_type === 'valor'
        ? Number(p.commission_amount) || 0
        : ((Number(p.commission_percent) || 0) / 100) * plano.price;
    return { plano, valor };
  });
}

/** Valor da comissão por um assinante, conforme o tipo configurado no perfil. */
export function commissionValue(p: Perfil, u: AppUser): number {
  if (p.commission_type === 'valor') return Number(p.commission_amount) || 0;
  return ((Number(p.commission_percent) || 0) / 100) * priceForUser(u);
}

/** Rótulo legível da comissão + duração. */
export function commissionLabel(p: Perfil): string {
  const base =
    p.commission_type === 'valor'
      ? `${formatBRL(Number(p.commission_amount) || 0)} / assinante`
      : `${Number(p.commission_percent) || 0}% da assinatura`;
  const n = p.commission_duration_months && p.commission_duration_months > 0 ? p.commission_duration_months : null;
  // O anual consome 12 meses de duração numa cobrança só: com até 12 meses, paga 1x.
  const dur = n
    ? `por ${n} ${n === 1 ? 'mês' : 'meses'} no mensal${n <= 12 ? ' · 1x no anual' : ''}`
    : 'vitalícia';
  return `${base} · ${dur}`;
}

// ── Visão geral ───────────────────────────────────────────
export interface OverviewMetrics {
  appConfigured: boolean;
  totalUsuarios: number;
  pagantes: number;
  trialAtivo: number;
  trialExpirado: number;
  churn: number;
  free: number;
  receitaMensalEstimada: number;
}

export function buildOverview(users: AppUser[]): OverviewMetrics {
  const pagantesArr = users.filter(isPagante);
  return {
    appConfigured: appDbConfigured(),
    totalUsuarios: users.length,
    pagantes: pagantesArr.length,
    trialAtivo: users.filter(isTrialAtivo).length,
    trialExpirado: users.filter(isTrialExpirado).length,
    churn: users.filter(isChurn).length,
    free: users.filter((u) => u.estado === 'free').length,
    receitaMensalEstimada: pagantesArr.reduce((s, u) => s + monthlyRevenueForUser(u), 0),
  };
}

// ── Taxa de conversão (bebês já nascidos) ─────────────────
/** Bebê com até esta idade (em dias) não entra na taxa de conversão. */
export const IDADE_MIN_CONVERSAO_DIAS = 3;

export interface TaxaConversao {
  /** 0–100. */
  taxa: number;
  assinantes: number;
  /** Base: expirados + assinantes + churn que passaram no filtro do bebê. */
  base: number;
  expirados: number;
  /** Contas fora da conta por causa do bebê (sem bebê, não nasceu ou ≤3 dias). */
  foraPeloBebe: number;
}

/** Dias de vida do bebê hoje, no calendário de São Paulo. Negativo = ainda
 *  não nasceu. Null = conta sem bebê cadastrado. */
export function diasDeVida(birthDate: string | null, hoje: Date = new Date()): number | null {
  if (!birthDate) return null;
  const hojeBR = hoje.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  return Math.round((Date.parse(hojeBR) - Date.parse(birthDate.slice(0, 10))) / 86_400_000);
}

/**
 * Taxa de conversão do trial contando SÓ bebês que já nasceram há mais de
 * 3 dias. Regra do dono (15/10/2026): quem tem bebê a caminho (idade
 * negativa) ou recém-nascido (até 3 dias) ainda não teve como usar o app
 * de verdade — tratar como "não converteu" afunda a taxa sem motivo.
 *
 * Mesma lógica de base da taxa do KPI (só quem já decidiu: expirado +
 * assinante + churn; trial ativo fica de fora), com o filtro do bebê
 * aplicado à base INTEIRA — numerador e denominador — pra não comparar
 * grupos diferentes. Idade é a de HOJE, a mesma que a tela de usuários
 * mostra. Quem herda o plano de outra conta (cuidador coberto por quem
 * paga) não entra: não foi uma decisão de compra dele.
 */
/**
 * Onde a conta entra na taxa de conversão: 'assinante', 'expirado' ou 'churn'
 * (estão na base), 'fora' (bebê sem 4+ dias de vida ou conta sem bebê) ou
 * null (ainda no teste, free ou plano herdado — não entram).
 * Uma regra só para a taxa geral e para a taxa por período.
 */
export function classeConversao(
  u: AppUser,
  hoje: Date = new Date()
): 'assinante' | 'expirado' | 'churn' | 'fora' | null {
  if (!isPagante(u) && !isTrialExpirado(u) && !isChurn(u)) return null;
  if (u.herdadoDe) return null;
  const dias = diasDeVida(u.birthDate, hoje);
  if (dias === null || dias <= IDADE_MIN_CONVERSAO_DIAS) return 'fora';
  if (isPagante(u)) return 'assinante';
  if (isChurn(u)) return 'churn';
  return 'expirado';
}

export function taxaConversaoNascidos(users: AppUser[], hoje: Date = new Date()): TaxaConversao {
  let assinantes = 0;
  let expirados = 0;
  let churn = 0;
  let foraPeloBebe = 0;
  for (const u of users) {
    const c = classeConversao(u, hoje);
    if (c === 'assinante') assinantes++;
    else if (c === 'expirado') expirados++;
    else if (c === 'churn') churn++;
    else if (c === 'fora') foraPeloBebe++;
  }
  const base = assinantes + expirados + churn;
  return { taxa: base > 0 ? (assinantes / base) * 100 : 0, assinantes, base, expirados, foraPeloBebe };
}

/** Contas que chegaram à decisão num dia, para a taxa de conversão por período. */
export interface ConversaoDoDia {
  /** Dia em que o teste grátis acabou, AAAA-MM-DD no fuso de Dubai (padrão do painel). */
  dia: string;
  assinantes: number;
  /** Expirados + churn: o teste acabou e não assinam hoje. */
  naoAssinaram: number;
}

/**
 * Taxa de conversão separada pelo dia em que o TESTE ACABOU — o dia da decisão
 * (regra do dono, 12/12/2026). Somar os dias de um período dá a taxa de quem
 * chegou à decisão naquele período. Quem ainda está no teste não tem decisão e
 * não entra. Conta sem data de fim de teste usa o dia do cadastro. Mesma regra
 * da taxa geral (`classeConversao`): a soma de todos os dias dá a taxa geral.
 */
export function conversaoPorDiaDeDecisao(users: AppUser[], hoje: Date = new Date()): ConversaoDoDia[] {
  const porDia = new Map<string, ConversaoDoDia>();
  for (const u of users) {
    const c = classeConversao(u, hoje);
    if (c !== 'assinante' && c !== 'expirado' && c !== 'churn') continue;
    // Quem assinou antes do fim do teste já decidiu: conta no máximo até hoje,
    // senão cairia numa data futura sem os que ainda vão decidir.
    const fim = Math.min(new Date(u.trial_ends_at ?? u.created_at).getTime(), hoje.getTime());
    const dia = new Date(fim).toLocaleDateString('en-CA', { timeZone: 'Asia/Dubai' });
    let d = porDia.get(dia);
    if (!d) porDia.set(dia, (d = { dia, assinantes: 0, naoAssinaram: 0 }));
    if (c === 'assinante') d.assinantes++;
    else d.naoAssinaram++;
  }
  return [...porDia.values()].sort((a, b) => a.dia.localeCompare(b.dia));
}

/** Texto do card — igual nas três telas que mostram a taxa. */
export function taxaConversaoHint(t: TaxaConversao): string {
  return `${t.assinantes} ÷ ${t.base} que terminaram o teste · só bebês com 4+ dias de vida`;
}

/**
 * Reconstrói a visão geral como estava numa data passada, para o comparativo
 * "vs período anterior".
 *
 * ⚠️ É APROXIMAÇÃO, não histórico exato. `trial_ends_at` e `created_at` são
 * datas fixas, então trial ativo/expirado saem corretos para qualquer data.
 * Já "pagante" só temos o snapshot de hoje — quem paga hoje é contado como se
 * já pagasse naquela data (desde que já existisse). Cancelamento ou reembolso
 * ocorrido no meio do caminho não aparece. Para histórico exato seria preciso
 * uma tabela de eventos de cobrança, que ainda não existe.
 */
export function buildOverviewAt(users: AppUser[], at: number): OverviewMetrics {
  const existiam = users.filter((u) => new Date(u.created_at).getTime() <= at);

  const trialAtivo = existiam.filter(
    (u) => u.trial_ends_at != null && new Date(u.trial_ends_at).getTime() > at && !isPagante(u)
  ).length;
  const trialExpirado = existiam.filter(
    (u) => u.trial_ends_at != null && new Date(u.trial_ends_at).getTime() <= at && !isPagante(u)
  ).length;
  const pagantesArr = existiam.filter(isPagante);

  return {
    appConfigured: appDbConfigured(),
    totalUsuarios: existiam.length,
    pagantes: pagantesArr.length,
    trialAtivo,
    trialExpirado,
    churn: existiam.filter(isChurn).length,
    free: existiam.length - pagantesArr.length - trialAtivo - trialExpirado,
    receitaMensalEstimada: pagantesArr.reduce((s, u) => s + monthlyRevenueForUser(u), 0),
  };
}

// ── Repasses ──────────────────────────────────────────────
/**
 * No Ninho o repasse é sempre do conversor, e sempre sobre os leads que ELE
 * marcou como 'convertido'. Não existe atribuição por link/código — não há
 * influencer.
 */
export interface RepassePerfil {
  perfil: Perfil;
  convertidos: number; // leads que ele marcou como convertido
  pagantes: number; // desses, quantos pagam hoje
  trials: number; // desses, quantos ainda estão em trial (previsão)
  consolidado: number; // R$ já devido
  previsao: number; // R$ potencial se os trials virarem
}

export function repasseDoPerfil(
  perfil: Perfil,
  users: AppUser[],
  outcomes: LeadOutcome[]
): RepassePerfil {
  const convertidoIds = new Set(
    outcomes
      .filter((o) => o.perfil_id === perfil.id && o.outcome === 'convertido')
      .map((o) => o.profile_id)
  );
  const convertidos = users.filter((u) => convertidoIds.has(u.id));
  const pagantesArr = convertidos.filter(isPagante);
  const trialsArr = convertidos.filter(isTrialAtivo);

  return {
    perfil,
    convertidos: convertidos.length,
    pagantes: pagantesArr.length,
    trials: trialsArr.length,
    consolidado: pagantesArr.reduce((s, u) => s + commissionValue(perfil, u), 0),
    previsao: trialsArr.reduce((s, u) => s + commissionValue(perfil, u), 0),
  };
}

export function buildRepasses(
  perfis: Perfil[],
  users: AppUser[],
  outcomes: LeadOutcome[]
): RepassePerfil[] {
  return perfis
    .filter((p) => p.role === 'conversor')
    .map((p) => repasseDoPerfil(p, users, outcomes));
}

// ── Custos e lucro ────────────────────────────────────────
export interface PnL {
  receita: number;
  repasses: number;
  custosFixos: number;
  custosVariaveis: number;
  custoTotal: number;
  lucro: number;
  margem: number; // %
}

/** Soma os custos de um mês (yyyy-mm). Sem mês, soma tudo. Em AED, como Despesas. */
export function custosDoMes(costs: Cost[], mes?: string) {
  const alvo = costs.filter((c) => !mes || c.ref_month.slice(0, 7) === mes);
  const fixos = alvo.filter((c) => c.kind === 'fixo').reduce((s, c) => s + Number(c.amount), 0);
  const variaveis = alvo
    .filter((c) => c.kind === 'variavel')
    .reduce((s, c) => s + Number(c.amount), 0);
  return { fixos, variaveis, total: fixos + variaveis };
}

export function buildPnL(
  receita: number,
  costs: Cost[],
  repasses: RepassePerfil[],
  mes?: string
): PnL {
  // Receita e repasses são em R$; Despesas é em AED. Converte antes de somar.
  const aed = custosDoMes(costs, mes);
  const c = { fixos: aedParaBrl(aed.fixos), variaveis: aedParaBrl(aed.variaveis), total: aedParaBrl(aed.total) };
  const totalRepasses = repasses.reduce((s, r) => s + r.consolidado, 0);
  const custoTotal = c.total + totalRepasses;
  const lucro = receita - custoTotal;
  return {
    receita,
    repasses: totalRepasses,
    custosFixos: c.fixos,
    custosVariaveis: c.variaveis,
    custoTotal,
    lucro,
    margem: receita > 0 ? (lucro / receita) * 100 : 0,
  };
}

// ── Custo de aquisição ────────────────────────────────────
/**
 * Canal de um custo de marketing, pelo nome lançado em Despesas. Não existe
 * campo de canal: "Apple ads" e "Meta ads" são escritos à mão, então a regra
 * é pelo texto. O que não é Apple nem Meta (vídeo, criativo...) entra só no
 * total.
 */
export function canalDoCusto(c: Cost): 'apple' | 'meta' | 'outros' {
  if (/apple/i.test(c.label)) return 'apple';
  if (/meta|instagram|facebook/i.test(c.label)) return 'meta';
  return 'outros';
}

/** Quem virou assinante (primeira compra verificada), inclusive quem cancelou depois. */
export function assinantesNovos(users: AppUser[], mes?: string): AppUser[] {
  return users.filter(
    (u) => u.assinouEm && (isPagante(u) || isChurn(u)) && (!mes || mesNoPainel(u.assinouEm) === mes)
  );
}

export interface CustoAquisicao {
  gasto: number;
  gastoApple: number;
  gastoMeta: number;
  gastoOutros: number;
  assinantes: number;
  /** Confirmados pela Apple (AdServices), um a um. */
  assinantesApple: number;
  /** Todos os que NÃO vieram confirmados da Apple. A Meta não diz quem veio
   *  do anúncio (iPhone sem ATT), então o custo da Meta é o MELHOR CASO: como
   *  se todos esses tivessem vindo dela. O real é mais alto. */
  assinantesNaoApple: number;
  /** AED por assinante. Null = ninguém assinou (não dá para dividir). `meta` é o melhor caso. */
  total: number | null;
  apple: number | null;
  meta: number | null;
}

/**
 * Custo de aquisição = gasto de marketing ÷ assinantes novos. Sem mês, todo o
 * período. Valores em AED, como estão em Despesas (regra do dono, 24/10/2026:
 * Despesas é tudo em AED).
 */
export function custoAquisicao(costs: Cost[], users: AppUser[], mes?: string): CustoAquisicao {
  const mk = costs.filter((c) => c.category === 'marketing' && (!mes || c.ref_month.slice(0, 7) === mes));
  const soma = (canal: 'apple' | 'meta' | 'outros') =>
    mk.filter((c) => canalDoCusto(c) === canal).reduce((s, c) => s + Number(c.amount), 0);
  const gastoApple = soma('apple');
  const gastoMeta = soma('meta');
  const gastoOutros = soma('outros');
  const gasto = gastoApple + gastoMeta + gastoOutros;
  const novos = assinantesNovos(users, mes);
  const assinantesApple = novos.filter((u) => u.origem === 'apple_ads').length;
  const assinantesNaoApple = novos.length - assinantesApple;
  const div = (a: number, b: number) => (b > 0 ? a / b : null);
  return {
    gasto, gastoApple, gastoMeta, gastoOutros,
    assinantes: novos.length, assinantesApple, assinantesNaoApple,
    total: div(gasto, novos.length),
    apple: div(gastoApple, assinantesApple),
    meta: div(gastoMeta, assinantesNaoApple),
  };
}

// ── Plano × realizado ─────────────────────────────────────
export interface MesRealizado {
  mes: string;
  novos: number;
  /** Assinantes pagando no fim do mês (ou hoje, no mês corrente). */
  ativos: number;
  /** MRR bruto em R$ desses assinantes. */
  mrr: number;
  /** Receita líquida de caixa do mês (R$). */
  faturamentoLiq: number;
  /** Gasto de marketing lançado em Despesas (AED: Despesas é tudo em AED). */
  gastoMarketing: number;
  gastoApple: number;
  gastoMeta: number;
}

/**
 * O que aconteceu de verdade num mês (yyyy-mm). Mês futuro = null.
 *
 * ⚠️ "Ativos no fim do mês" de meses passados usa o estado de hoje: quem
 * cancelou conta até o fim do período pago (`current_period_end`). Não há log
 * de cobrança, então é a melhor leitura possível (mesma limitação de
 * `mesesComCobranca`).
 */
export function realizadoDoMes(
  users: AppUser[],
  costs: Cost[],
  mes: string,
  hoje: Date = new Date()
): MesRealizado | null {
  const atual = mesNoPainel(hoje);
  if (mes > atual) return null;
  const [y, m] = mes.split('-').map(Number);
  // Fim do mês em Dubai (UTC+4, sem horário de verão).
  const fimMes = Date.UTC(y, m, 1) - 4 * 3600 * 1000;
  const fim = mes === atual ? hoje.getTime() : fimMes;
  const ativosArr = users.filter((u) => {
    if (!u.assinouEm || new Date(u.assinouEm).getTime() > fim) return false;
    if (isPagante(u)) return true;
    return isChurn(u) && !!u.current_period_end && new Date(u.current_period_end).getTime() > fim;
  });
  const ca = custoAquisicao(costs, users, mes);
  return {
    mes,
    novos: ca.assinantes,
    ativos: ativosArr.length,
    mrr: ativosArr.reduce((s, u) => s + monthlyRevenueForUser(u), 0),
    faturamentoLiq: liquido(receitaBrutaDoMes(users, mes, hoje)),
    gastoMarketing: ca.gasto,
    gastoApple: ca.gastoApple,
    gastoMeta: ca.gastoMeta,
  };
}

// ── Formatação ────────────────────────────────────────────
export function formatBRL(v: number): string {
  return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export function formatDate(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('pt-BR');
}

export function pctChange(atual: number, anterior: number): number {
  if (anterior === 0) return atual === 0 ? 0 : 100;
  return ((atual - anterior) / anterior) * 100;
}
