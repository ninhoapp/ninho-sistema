/**
 * Ninho · Leitura dos usuários do app para o painel. Server-only.
 *
 * O estado de assinatura NÃO é recalculado aqui — vem pronto da view
 * `public.assinatura_estado` (migration 00022), que é a fonte única. Se a
 * regra de quem é pagante mudar, muda no SQL e o painel acompanha sozinho.
 */
import { SKUS_OFERTA_UNICA } from '@/lib/precos';
import { cache } from 'react';
import { cacheCompacto } from '@/lib/cache-compacto';
import { createHash } from 'node:crypto';
import { appDb, painelDb } from '@/lib/supabase/server';
import { lerTudo } from '@/lib/supabase/paginar';
import { resolverOrigem, appleAdsValido, type Origem } from '@/lib/origem';

/** Tag do cache de usuários do app — quem altera usuário chama revalidateTag. */
export const APP_USERS_TAG = 'app-users';

export type Estado = 'trial_ativo' | 'trial_expirado' | 'pagante' | 'churn' | 'free';

export interface AppUser {
  id: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  created_at: string;
  /** Fuso declarado no cadastro — é o que dá o país aproximado no painel. */
  timezone: string | null;
  /** O que ESTA CONTA contratou — nunca resolve herança. É o que conta pra
   *  faturamento/MRR (ver lib/metrics.ts isPagante): quem herda não paga
   *  nada, então não pode contar como assinante aqui. */
  estado: Estado;
  plan: 'free' | 'basico' | 'premium' | null;
  plan_interval: 'mensal' | 'anual' | null;
  trial_ends_at: string | null;
  current_period_end: string | null;
  /** O que a conta PODE USAR agora, já resolvendo o plano compartilhado
   *  (dono/cuidador do mesmo bebê que paga cobre os demais — ver
   *  supabase/migrations/00068 no app). Igual a `estado`/`plan`/... quando
   *  o acesso é próprio; muda só quando `herdadoDe` não é null. Pra exibir
   *  status/dias na tela de usuários — NUNCA pra faturamento. */
  estadoEfetivo: Estado;
  planoEfetivo: 'free' | 'basico' | 'premium';
  planIntervalEfetivo: 'mensal' | 'anual' | null;
  trialEndsAtEfetivo: string | null;
  currentPeriodEndEfetivo: string | null;
  /** Nome de quem paga, quando o acesso desta conta é herdado de outra que
   *  cuida do mesmo bebê. Null = acesso próprio (mesmo que seja free/trial). */
  herdadoDe: string | null;
  /** Nascimento (yyyy-mm-dd) do primeiro bebê que esta conta cadastrou.
   *  Null = ainda não cadastrou nenhum. Futuro = ainda não nasceu. */
  birthDate: string | null;
  /** Quando a conta assinou de fato — primeira compra verificada. Null = nunca
   *  pagou (ou pagou antes de `purchase_verifications` existir). NÃO confundir
   *  com `created_at`, que é a data do cadastro. */
  assinouEm: string | null;
  /** A compra verificada MAIS RECENTE é de um produto da oferta única de
   *  desistência (SKUS_OFERTA_UNICA): veio do resgate, não do fluxo normal,
   *  e paga o preço menor (lib/precos.ts). */
  ofertaUnica: boolean;
  /** Nos 7 dias grátis da loja (pôs o cartão, ainda não pagou). Não é
   *  assinante: `estado` vem como `trial_ativo` (ver ajustarTesteLoja). */
  emTesteLoja: boolean;
  /** Pôs o cartão nos dias grátis da loja (grupo B) e cancelou antes da 1ª
   *  cobrança: NÃO é churn (dono, 09/11/2026). Churn = pagou e cancelou. */
  cancelouTesteLoja: boolean;
  /** Fim dos 7 dias grátis da loja (grupo B/C com cartão), mesmo depois de
   *  pagar ou cancelar. Null = nunca pôs o cartão. Usado na previsão. */
  testeLojaAte: string | null;
  /** Conta de teste do dono/consultora de teste: fora das métricas, mas conta
   *  nos funis de link (é com elas que o dono testa o rastreio). */
  contaDoDono: boolean;
  /** Conta que já foi apagada (painel.contas_apagadas, migration 00227 do
   *  app). Só aparece na lista de `fetchContasApagadas`, que entra na taxa de
   *  conversão e no card "Total que já veio". */
  apagadaEm?: string;
  /** De onde a conta veio: Apple Ads (confirmado pela Apple) > /landing
   *  (tráfego orgânico, 00194) > resposta do onboarding > sem informação.
   *  Ver lib/origem.ts. */
  origem: Origem;
  /** Id da campanha do Apple Ads, quando `origem === 'apple_ads'`. O nome
   *  da campanha está no painel do Apple Ads — a Apple só devolve o id. */
  appleAdsCampaignId: number | null;
  /** Vitrine da App Store (ISO de 2 letras) pela Apple. NÃO é onde a pessoa
   *  está — ver o comentário em AppleAdsRow. */
  lojaApple: string | null;
  /** Código do parceiro (influenciador) que trouxe a conta, em maiúsculas.
   *  Null = não veio de parceiro. Fonte: public.indicacao_parceiro (00096). */
  parceiroCodigo: string | null;
  /** link = link rastreado; codigo = digitou no app; manual = o dono atribuiu. */
  parceiroMetodo: 'link' | 'codigo' | 'manual' | null;
  /** Quando a conta foi atribuída ao parceiro (indicacao_parceiro.created_at). */
  parceiroAtribuidoEm: string | null;
  /** Quando a conta foi atribuída a uma consultora com método que gera comissão
   *  (consultora_indicacoes: link, codigo_cadastro ou manual). */
  consultoraAtribuidaEm: string | null;
  /** Consultora dessa atribuição (consultoras.id). Null = não veio de consultora. */
  consultoraId: string | null;
  /**
   * Atribuição dupla (parceiro E consultora para a mesma conta): vale só o
   * registro mais antigo (Henrique, 08/11/2026). Null = não é dupla.
   */
  atribuicaoDupla: 'vale_parceiro' | 'vale_consultora' | null;
}

import { appDbConfigured, type StatusConta } from '@/lib/status-conta';
export {
  appDbConfigured,
  STATUS_ASSINANTE,
  STATUS_TRIAL_EDITAVEL,
  type StatusConta,
} from '@/lib/status-conta';

interface ProfileRow {
  id: string;
  full_name: string | null;
  phone: string | null;
  created_at: string;
  timezone: string | null;
  como_conheceu: string | null;
}

interface EstadoRow {
  profile_id: string;
  plan: 'free' | 'basico' | 'premium' | null;
  plan_interval: 'mensal' | 'anual' | null;
  trial_ends_at: string | null;
  current_period_end: string | null;
  estado: Estado;
  /** Fim dos dias grátis da loja (grupo B do teste de paywall) — migration
   *  00093 do app. Ver ajustarTesteLoja. */
  teste_loja_ate: string | null;
}

/**
 * E-mail mora em `auth.users`, não em `public.profiles` — o conversor precisa
 * dele pra contatar. Só o service_role lê essa tabela.
 */
async function fetchEmails(): Promise<Map<string, string>> {
  const sb = appDb();
  const out = new Map<string, string>();
  const perPage = 1000;
  for (let page = 1; page <= 50; page++) {
    const { data, error } = await sb.auth.admin.listUsers({ page, perPage });
    if (error || !data?.users?.length) break;
    for (const u of data.users) {
      if (u.email) out.set(u.id, u.email);
    }
    if (data.users.length < perPage) break;
  }
  return out;
}

interface EfetivoRow {
  id: string;
  email: string | null;
  estado_efetivo: Estado;
  plano_efetivo: 'free' | 'basico' | 'premium';
  plan_interval_efetivo: 'mensal' | 'anual' | null;
  trial_ends_at_efetivo: string | null;
  current_period_end_efetivo: string | null;
  coberto_por: string | null;
}

/**
 * Plano EFETIVO de cada conta — já resolvendo o plano compartilhado entre
 * quem cuida do mesmo bebê (dono e cuidadores; quem paga cobre os demais,
 * em qualquer direção — ver supabase/migrations/00068 no app).
 *
 * Vem pronto de `public.usuarios_admin` (view de operador, só service_role
 * lê) — a MESMA fonte que resolve isso no app (`assinatura_efetiva_de`).
 * Não recalcular aqui: se a regra de herança mudar, muda no SQL e o painel
 * acompanha sozinho, igual já vale pra `estado`/`plan` (ver topo do arquivo).
 */
async function fetchPlanoEfetivo(): Promise<Map<string, EfetivoRow> | null> {
  const sb = appDb();
  const out = new Map<string, EfetivoRow>();
  // Numa chamada só (migration 00228 do app): paginando, cada página refaz o
  // plano efetivo de todas as contas (~4 s com 3.351 contas, 14/12/2026).
  // Sem a 00228 aplicada, volta a paginar a view.
  const json = await sb.rpc('usuarios_admin_json');
  if (!json.error && Array.isArray(json.data)) {
    for (const r of json.data as EfetivoRow[]) out.set(r.id, r);
    return out;
  }
  const { data, error } = await lerTudo<EfetivoRow>('usuarios_admin', (de, ate) =>
    sb
      .from('usuarios_admin')
      .select(
        'id,email,estado_efetivo,plano_efetivo,plan_interval_efetivo,trial_ends_at_efetivo,current_period_end_efetivo,coberto_por',
      )
      .order('id')
      .range(de, ate),
  );
  if (error) {
    // Falhar calado faria toda conta herdada mostrar "Free trial" de novo —
    // exatamente o bug que isto corrige. Melhor logar e cair no próprio
    // estado (fallback abaixo em fetchAppUsersRaw) do que silenciar o erro.
    console.error('[painel] usuarios_admin (plano efetivo) falhou:', error.message);
    return null;
  }
  for (const r of (data as EfetivoRow[] | null) ?? []) out.set(r.id, r);
  return out;
}

interface BabyRow {
  created_by: string;
  birth_date: string;
}

/**
 * Nascimento do PRIMEIRO bebê que cada conta cadastrou (`created_by` em
 * `babies` — quem registrou, não quem cuida). Uma conta com gêmeos ou dois
 * filhos cadastrados em épocas diferentes mostra só o mais antigo, pelo
 * mesmo motivo do `primeiro_bebe_em` do RPC de uso: é o relógio da conta,
 * não um resumo de todos os bebês dela.
 */
async function fetchPrimeiroNascimento(): Promise<Map<string, string>> {
  const sb = appDb();
  const out = new Map<string, string>();
  const { data } = await lerTudo<BabyRow>('babies', (de, ate) =>
    sb
      .from('babies')
      .select('created_by,birth_date')
      .is('deleted_at', null)
      .order('created_at', { ascending: true })
      .order('id')
      .range(de, ate),
  );
  for (const b of (data as BabyRow[] | null) ?? []) {
    if (!out.has(b.created_by)) out.set(b.created_by, b.birth_date);
  }
  return out;
}

interface CompraRow {
  profile_id: string;
  created_at: string;
  product_id: string | null;
}

/**
 * Quando cada conta assinou de fato — a PRIMEIRA verificação de compra
 * aceita (`purchase_verifications.status = 'verificado'`).
 *
 * Não dá pra usar `subscriptions.created_at`: essa linha nasce no CADASTRO,
 * junto com o trial, então marcaria a data errada pra todo mundo (a Mariah,
 * por exemplo, cadastrou em 28/09 e só assinou em 04/10). Também não serve
 * `current_period_end` menos um ciclo — isso dá o início do período ATUAL,
 * que numa renovação já não é mais a data em que a pessoa virou cliente.
 */
async function fetchAssinouEm(): Promise<{ assinouEm: Map<string, string>; ofertaUnica: Set<string> }> {
  const sb = appDb();
  const out = new Map<string, string>();
  const ultimo = new Map<string, string | null>();
  const { data, error } = await lerTudo<CompraRow>('purchase_verifications', (de, ate) =>
    sb
      .from('purchase_verifications')
      .select('profile_id,created_at,product_id')
      .eq('status', 'verificado')
      .order('created_at', { ascending: true })
      .order('id')
      .range(de, ate),
  );
  if (error) {
    console.error('[painel] purchase_verifications falhou:', error.message);
    return { assinouEm: out, ofertaUnica: new Set() };
  }
  // Ordenado crescente: o primeiro que cair no mapa é o mais antigo, e o
  // último a passar é a compra mais recente (o produto que vale hoje).
  for (const c of (data as CompraRow[] | null) ?? []) {
    if (!out.has(c.profile_id)) out.set(c.profile_id, c.created_at);
    ultimo.set(c.profile_id, c.product_id);
  }
  const ofertaUnica = new Set<string>();
  for (const [id, prod] of ultimo) if (prod && SKUS_OFERTA_UNICA.includes(prod)) ofertaUnica.add(id);
  return { assinouEm: out, ofertaUnica };
}

interface AppleAdsRow {
  profile_id: string;
  atribuido: boolean;
  campaign_id: number | null;
  /** Vitrine da App Store onde a pessoa baixou (AdServices), NÃO onde ela
   *  está: em 05/12/2026, 6 contas com celular em Asia/Dubai vieram como
   *  'US'. Fica numa coluna só dela no painel; o país de verdade sai do fuso
   *  (lib/pais.ts). */
  country_or_region: string | null;
}

/** Atribuição do Apple Ads por conta (edge function atribuicao-apple-ads do
 *  app grava). Falha não derruba o painel: todo mundo cai na resposta do
 *  onboarding ou em "sem informação". */
async function fetchAppleAds(): Promise<Map<string, AppleAdsRow>> {
  const out = new Map<string, AppleAdsRow>();
  const { data, error } = await lerTudo<AppleAdsRow>('atribuicao_apple_ads', (de, ate) =>
    appDb().from('atribuicao_apple_ads').select('profile_id,atribuido,campaign_id,country_or_region').order('profile_id').range(de, ate),
  );
  if (error) {
    console.error('[painel] atribuicao_apple_ads falhou:', error.message);
    return out;
  }
  for (const r of (data as AppleAdsRow[] | null) ?? []) out.set(r.profile_id, r);
  return out;
}

/** Quem veio pela /landing (public.origem_landing, migration 00194): conta →
 *  fonte ('organico' | 'tiktok'). Sem a 00194 a tabela não existe: loga e
 *  ninguém aparece como tráfego orgânico, sem derrubar o painel. */
async function fetchOrigemLanding(): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const { data, error } = await lerTudo<{ profile_id: string; fonte: string | null }>('origem_landing', (de, ate) =>
    appDb().from('origem_landing').select('profile_id,fonte').order('profile_id').range(de, ate),
  );
  if (error) {
    console.error('[painel] origem_landing falhou:', error.message);
    return out;
  }
  for (const r of data ?? []) out.set(r.profile_id, r.fonte || 'organico');
  return out;
}

interface IndicacaoRow {
  profile_id: string;
  promo_code: string;
  metodo: 'link' | 'codigo' | 'manual';
  created_at: string | null;
}

/** Atribuição a consultora que gera comissão, por conta (data e consultora). Falha não derruba o painel. */
async function fetchAtribuicaoConsultora(): Promise<Map<string, { em: string; consultoraId: string }>> {
  const out = new Map<string, { em: string; consultoraId: string }>();
  const { data, error } = await lerTudo<{ profile_id: string; criado_em: string; consultora_id: string }>('consultora_indicacoes', (de, ate) =>
    appDb()
      .from('consultora_indicacoes')
      .select('profile_id,criado_em,consultora_id')
      .in('metodo', ['link', 'codigo_cadastro', 'manual'])
      .order('profile_id')
      .range(de, ate),
  );
  if (error) {
    console.error('[painel] consultora_indicacoes falhou:', error.message);
    return out;
  }
  for (const r of data) out.set(r.profile_id, { em: r.criado_em, consultoraId: r.consultora_id });
  return out;
}

/** Parceiro de cada conta. Falha não derruba o painel: ninguém aparece com
 *  parceiro (e o erro vai pro log). */
async function fetchIndicacoes(): Promise<Map<string, IndicacaoRow>> {
  const out = new Map<string, IndicacaoRow>();
  const { data, error } = await lerTudo<IndicacaoRow>('indicacao_parceiro', (de, ate) =>
    appDb().from('indicacao_parceiro').select('profile_id,promo_code,metodo,created_at').order('profile_id').range(de, ate),
  );
  if (error) {
    console.error('[painel] indicacao_parceiro falhou:', error.message);
    return out;
  }
  for (const r of (data as IndicacaoRow[] | null) ?? []) out.set(r.profile_id, r);
  return out;
}

/**
 * Parceiro E consultora na mesma conta: vale o registro mais antigo. Sem data
 * no do parceiro (linha antiga), vale o parceiro. Empate: parceiro.
 */
function quemVale(parceiroEm: string | null, consultoraEm: string | null): AppUser['atribuicaoDupla'] {
  if (parceiroEm === null || consultoraEm === null) return null;
  if (!parceiroEm) return 'vale_parceiro';
  return new Date(consultoraEm).getTime() < new Date(parceiroEm).getTime() ? 'vale_consultora' : 'vale_parceiro';
}

/** Bebês de cada conta (dono ou cuidador): diz quem divide o plano com quem. */
async function fetchBebesPorConta(): Promise<Map<string, Set<string>>> {
  const out = new Map<string, Set<string>>();
  const { data, error } = await lerTudo<{ profile_id: string; baby_id: string }>('caregivers', (de, ate) =>
    appDb().from('caregivers').select('profile_id,baby_id').is('deleted_at', null).order('id').range(de, ate),
  );
  if (error) {
    console.error('[painel] caregivers (quem paga por quem) falhou:', error.message);
    return out;
  }
  for (const r of data ?? []) {
    const s = out.get(r.profile_id) ?? new Set<string>();
    s.add(r.baby_id);
    out.set(r.profile_id, s);
  }
  return out;
}

/**
 * Quem HERDA o plano de alguém que está nos 7 dias grátis da loja (ou que
 * cancelou o cartão antes da 1ª cobrança) não pode aparecer como assinante.
 * O banco chama esse plano de ativo (o app libera o Premium no teste), e o
 * ajuste de ajustarTesteLoja só valia para quem pôs o cartão. Caso de
 * 25/11/2026: a Chloe, cuidadora convidada pelo Jack, aparecia "Premium anual
 * · herdado de Jack" enquanto o Jack estava no teste da loja e já tinha
 * desligado a renovação. Aqui quem herda passa a ter o estado de quem paga.
 * Quem paga = conta com o nome de `coberto_por` que cuida do mesmo bebê.
 */
function herdarTesteLoja(users: AppUser[], bebes: Map<string, Set<string>>): AppUser[] {
  const porId = new Map(users.map((u) => [u.id, u]));
  const contasDoBebe = new Map<string, string[]>();
  for (const [conta, set] of bebes) {
    for (const b of set) contasDoBebe.set(b, [...(contasDoBebe.get(b) ?? []), conta]);
  }
  return users.map((u) => {
    if (!u.herdadoDe || u.estadoEfetivo !== 'pagante') return u;
    const juntos = new Set<string>();
    for (const b of bebes.get(u.id) ?? []) for (const c of contasDoBebe.get(b) ?? []) if (c !== u.id) juntos.add(c);
    const pagador = [...juntos]
      .map((id) => porId.get(id))
      .find((x) => x && !x.herdadoDe && x.testeLojaAte && (x.name ?? '').trim() === u.herdadoDe!.trim());
    if (!pagador || pagador.estado === 'pagante') return u;
    return {
      ...u,
      estadoEfetivo: pagador.estado,
      trialEndsAtEfetivo: pagador.emTesteLoja ? pagador.testeLojaAte : pagador.trial_ends_at,
      cancelouTesteLoja: pagador.cancelouTesteLoja,
    };
  });
}

async function fetchAppUsersRaw(): Promise<AppUser[]> {
  if (!appDbConfigured()) return [];
  const sb = appDb();

  // profiles e a view não têm FK declarada entre si, então PostgREST não faz o
  // embed — busca separado e junta aqui.
  const [profilesRes, estadosRes, efetivosRes, nascimentos, compras, appleAds, indicacoes, consultoraEm, landing, bebes] = await Promise.all([
    lerTudo<ProfileRow>('profiles', (de, ate) =>
      sb
        .from('profiles')
        .select('id,full_name,phone,created_at,timezone,como_conheceu')
        .is('deleted_at', null)
        .order('created_at', { ascending: false })
        .order('id')
        .range(de, ate),
    ),
    lerTudo<EstadoRow>('assinatura_estado', (de, ate) =>
      sb
        .from('assinatura_estado')
        .select('profile_id,plan,plan_interval,trial_ends_at,current_period_end,estado,teste_loja_ate')
        .order('profile_id')
        .range(de, ate),
    ),
    fetchPlanoEfetivo(),
    fetchPrimeiroNascimento(),
    fetchAssinouEm(),
    fetchAppleAds(),
    fetchIndicacoes(),
    fetchAtribuicaoConsultora(),
    fetchOrigemLanding(),
    fetchBebesPorConta(),
  ]);

  // O e-mail vem de `usuarios_admin` (que lê auth.users). A API admin de auth
  // pagina e é a chamada mais lenta do painel — só cai nela se a view falhou.
  const efetivos = efetivosRes ?? new Map<string, EfetivoRow>();
  const emails = efetivosRes
    ? new Map(Array.from(efetivosRes.values(), (r) => [r.id, r.email ?? ''] as const))
    : await fetchEmails();

  const profiles = (profilesRes.data as ProfileRow[] | null) ?? [];
  const estados = (estadosRes.data as EstadoRow[] | null) ?? [];
  const estadoByProfile = new Map(estados.map((e) => [e.profile_id, e]));

  const lista: AppUser[] = profiles.map((p) => {
    const e = estadoByProfile.get(p.id);
    const ef = efetivos.get(p.id);
    const teste = ajustarTesteLoja(e, corrigirChurnPorData(e), compras.assinouEm.get(p.id) ?? null);
    const estadoProprio = teste.estado;
    const apple = appleAds.get(p.id);
    const ind = indicacoes.get(p.id);
    return {
      id: p.id,
      name: p.full_name,
      email: emails.get(p.id) || null,
      phone: p.phone,
      created_at: p.created_at,
      timezone: p.timezone,
      // Sem linha de assinatura o usuário é 'free'. Depois da 00022 isso não
      // deve acontecer (trigger + backfill), mas não vale inventar estado.
      estado: estadoProprio,
      plan: e?.plan ?? null,
      plan_interval: e?.plan_interval ?? null,
      trial_ends_at: e?.trial_ends_at ?? null,
      current_period_end: e?.current_period_end ?? null,
      // Sem linha em usuarios_admin (falha de rede/permissão — ver
      // fetchPlanoEfetivo) cai pro próprio estado: nunca esconde uma conta
      // que paga só porque a query de herança falhou.
      // Teste da loja (sem herança): a view diz `pagante`; aqui vale o ajuste.
      // Com teste da loja (grupo B) e sem herança, vale o cálculo corrigido acima:
      // a view chama de churn quem cancelou o cartão antes da 1ª cobrança.
      estadoEfetivo: e?.teste_loja_ate && !ef?.coberto_por ? estadoProprio : (ef?.estado_efetivo ?? estadoProprio),
      planoEfetivo: ef?.plano_efetivo ?? (e?.plan === 'basico' ? 'basico' : e?.plan === 'premium' ? 'premium' : 'free'),
      planIntervalEfetivo: ef?.plan_interval_efetivo ?? e?.plan_interval ?? null,
      trialEndsAtEfetivo:
        teste.emTesteLoja && !ef?.coberto_por
          ? (e?.teste_loja_ate ?? null)
          : (ef?.trial_ends_at_efetivo ?? e?.trial_ends_at ?? null),
      currentPeriodEndEfetivo: ef?.current_period_end_efetivo ?? e?.current_period_end ?? null,
      herdadoDe: ef?.coberto_por ?? null,
      birthDate: nascimentos.get(p.id) ?? null,
      assinouEm: teste.assinouEm,
      ofertaUnica: compras.ofertaUnica.has(p.id),
      emTesteLoja: teste.emTesteLoja,
      cancelouTesteLoja: teste.cancelouTesteLoja === true && !ef?.coberto_por,
      testeLojaAte: e?.teste_loja_ate ?? null,
      contaDoDono: CONTAS_DO_DONO.has((emails.get(p.id) || '').toLowerCase()),
      origem: resolverOrigem(apple?.atribuido === true, p.como_conheceu, apple?.campaign_id ?? null, landing.get(p.id) ?? null),
      // Vitrine da App Store (AdServices). Independe de a campanha ser válida:
      // a loja é a loja mesmo quando o id de campanha é do TestFlight.
      lojaApple: apple?.country_or_region ?? null,
      // Só expõe a campanha quando ela é real — o id de TestFlight não é campanha.
      appleAdsCampaignId: appleAdsValido(apple?.atribuido === true, apple?.campaign_id ?? null)
        ? apple!.campaign_id
        : null,
      parceiroCodigo: ind ? ind.promo_code.toUpperCase() : null,
      parceiroMetodo: ind?.metodo ?? null,
      parceiroAtribuidoEm: ind?.created_at ?? null,
      consultoraAtribuidaEm: consultoraEm.get(p.id)?.em ?? null,
      consultoraId: consultoraEm.get(p.id)?.consultoraId ?? null,
      atribuicaoDupla: quemVale(ind?.created_at ?? (ind ? '' : null), consultoraEm.get(p.id)?.em ?? null),
    };
  });
  return herdarTesteLoja(lista, bebes);
}

/**
 * Usuários do app, com cache curto.
 *
 * Quase toda tela do painel chama isto, e são 4 consultas + junção em memória.
 * Sem cache, cada clique no menu refazia tudo do zero. Duas camadas:
 *  - `unstable_cache` (10 min, entre requisições): navegar entre telas fica
 *    rápido. Ações que mudam usuário chamam revalidateTag(APP_USERS_TAG), então
 *    o que o próprio admin faz aparece na hora; cadastro novo no app aparece
 *    em até 10 minutos.
 *  - `cache` do React: dentro de uma mesma requisição não vai ao banco 2x.
 */
/** Todos, inclusive as contas de teste do dono. Só para os funis de link
 *  (parceiros e consultoras), onde o dono testa o rastreio. */
export const fetchAppUsersTodos = cache(
  // 10 min (era 60 s): a lista inteira de usuários é a leitura mais pesada do
  // painel no Supabase. Ação do admin continua aparecendo na hora (revalidateTag).
  // Comprimido: em JSON a lista passou de 2 MB e a Vercel parou de guardar (19/11/2026).
  cacheCompacto(fetchAppUsersRaw, ['app-users-v9'], { revalidate: 600, tags: [APP_USERS_TAG] })
);

/**
 * Usuários reais lidos agora, sem o cache de 10 min. Só para Usuários ativos:
 * o `unstable_cache` devolve a lista velha na 1ª visita depois de vencer (e
 * só atualiza no fundo), e o dono via o número do dia errado até recarregar
 * 2 ou 3 vezes (10/11/2026).
 */
export const fetchAppUsersAoVivo = cache(async (): Promise<AppUser[]> =>
  (await fetchAppUsersRaw()).filter((u) => !u.contaDoDono),
);

/**
 * Todas as contas (inclusive as de teste do dono) lidas agora, sem o cache de
 * 10 min. Para as telas de parceiros e consultoras: cliques e downloads são
 * lidos na hora, e o cadastro vinha da lista guardada, então ficava em 0 por
 * até 10 min depois de a pessoa criar a conta (teste do dono, 19/11/2026).
 */
export const fetchAppUsersTodosAoVivo = cache(async (): Promise<AppUser[]> => fetchAppUsersRaw());

/** Usuários reais: sem as contas de teste do dono (dono, 09/11/2026). */
export const fetchAppUsers = cache(async (): Promise<AppUser[]> =>
  (await fetchAppUsersTodos()).filter((u) => !u.contaDoDono),
);

/**
 * Corrige `pagante` quando o período pago já venceu.
 *
 * Hoje a view `assinatura_estado` (migration 00066 do app) já faz essa
 * mesma checagem no SQL — esta função ficou redundante, mas inofensiva, e
 * continua aqui como segunda trava: se algum dia a view voltar a confiar só
 * em `status` (webhook atrasado/nunca chegou), o painel não volta a contar
 * quem já parou de pagar como "Assinante"/inflar MRR sozinho.
 */
function corrigirChurnPorData(e: EstadoRow | undefined): Estado {
  const estado = e?.estado ?? 'free';
  if (estado === 'pagante' && e?.current_period_end) {
    if (new Date(e.current_period_end).getTime() < Date.now()) return 'churn';
  }
  return estado;
}

/**
 * Assinante = só quem pagou de fato (regra do dono, 27/10/2026).
 *
 * No grupo B do teste de paywall a loja dá 7 dias grátis: a assinatura já
 * nasce `active` (a view diz `pagante`) e a compra é verificada no INÍCIO do
 * teste. Sem este ajuste o painel contava como assinante e como dinheiro no
 * caixa quem só pôs o cartão (37 × 30 em 27/10). Então:
 *  - ainda nos dias grátis → `trial_ativo`, sem data de assinatura;
 *  - o teste acabou e não pagou (cancelou antes) → `trial_expirado`;
 *  - pagou → a assinatura conta a partir do fim do teste (1ª cobrança).
 * O app continua liberando o plano a quem está no teste: isto é só contagem.
 */
function ajustarTesteLoja(
  e: EstadoRow | undefined,
  estado: Estado,
  verificadoEm: string | null,
): { estado: Estado; assinouEm: string | null; emTesteLoja: boolean; cancelouTesteLoja?: boolean } {
  const fim = e?.teste_loja_ate ? new Date(e.teste_loja_ate).getTime() : null;
  if (fim === null) return { estado, assinouEm: verificadoEm, emTesteLoja: false };

  if (Date.now() < fim) {
    // A Apple cobra a renovação até 24 h ANTES do fim dos dias grátis. Quando
    // a sincronizar-assinaturas vê a cobrança, o fim do período anda (mais de
    // um dia além do teste) e o dono recebe "Novo assinante" — mas o painel
    // esperava o relógio passar do teste e ficava horas sem contar (dono,
    // 30/11/2026: dois avisos de manhã, painel parado em 25/11). Pagou já
    // conta, com a data de hoje (a cobrança aconteceu antes de agora).
    const jaCobrou =
      estado === 'pagante' &&
      e?.current_period_end != null &&
      new Date(e.current_period_end).getTime() > fim + 86_400_000;
    if (jaCobrou) return { estado, assinouEm: new Date().toISOString(), emTesteLoja: false };
    if (estado === 'pagante') return { estado: 'trial_ativo', assinouEm: null, emTesteLoja: true };
    if (estado === 'churn') return { estado: 'trial_expirado', assinouEm: null, emTesteLoja: false };
    return { estado, assinouEm: null, emTesteLoja: false };
  }

  // Depois do teste: só pagou quem continua pagante ou teve período pago
  // além do fim do teste (renovou ao menos uma vez antes de cancelar).
  const pagouAlgo =
    estado === 'pagante' ||
    (e?.current_period_end != null && new Date(e.current_period_end).getTime() > fim + 86_400_000);
  if (!pagouAlgo) {
    return { estado: estado === 'churn' ? 'trial_expirado' : estado, assinouEm: null, emTesteLoja: false, cancelouTesteLoja: true };
  }
  return { estado, assinouEm: new Date(fim).toISOString(), emTesteLoja: false };
}

// ─── Status da conta (rótulo legível) — tipo e listas em lib/status-conta ──
/**
 * Lê os campos EFETIVOS (`estadoEfetivo`/`planoEfetivo`/...), não os
 * próprios — uma conta herdando Premium de quem cuida do mesmo bebê tem que
 * aparecer como "Premium", não como "Free trial" só porque o trial DELA
 * venceu. Quem quiser saber quem paga de verdade (faturamento/MRR) usa
 * `u.estado`/`u.plan` direto, nunca esta função — ver `isPagante` em
 * lib/metrics.ts.
 */
/** Contas de teste do dono: ficam fora de usuários, métricas e funis. */
export const CONTAS_DO_DONO = new Set([
  'mailsonoliveira41@gmail.com',
  'ninhoap00@gmail.com',
  'somiapp00@gmail.com',
  'joana.oliveira85@gmail.com',
  'joana.oliveira85@yahoo.com.br',
]);

export function accountStatus(u: AppUser): StatusConta {
  if (u.estadoEfetivo === 'pagante') {
    const anual = u.planIntervalEfetivo === 'anual';
    if (u.planoEfetivo === 'basico') return anual ? 'Básico anual' : 'Básico mensal';
    return anual ? 'Premium anual' : 'Premium mensal';
  }
  if (u.estadoEfetivo === 'trial_ativo') return 'Free trial ativo';
  if (u.estadoEfetivo === 'trial_expirado') return u.cancelouTesteLoja ? 'Cancelou o teste' : 'Free trial expirado';
  if (u.estadoEfetivo === 'churn') return 'Churn';
  return 'Cadastrado';
}

/**
 * Move o fim do trial de UMA conta.
 *
 * `data` é yyyy-mm-dd e vira 23:59:59 em São Paulo (-03:00, fixo desde o fim
 * do horário de verão). O usuário é brasileiro, então "vale até o dia X"
 * precisa acabar no fim do dia DELE — gravar 23:59:59 UTC tiraria o acesso
 * às 20:59 no relógio dele, três horas antes do combinado.
 *
 * Escreve direto em `public.subscriptions`, não na view: a view é projeção,
 * e aqui só uma coluna muda. O trigger `subscriptions_bloquear_trial_cliente`
 * não atrapalha — ele só barra `authenticated`/`anon`, e o painel entra como
 * `service_role`.
 *
 * NÃO mexe em `status` de propósito. Quem estava `trialing` e venceu volta a
 * valer sozinho pela data nova (a view recalcula `estado`); reabrir trial de
 * quem já é pagante seria outra operação, com outro risco.
 */
export async function atualizarFimTrial(
  profileId: string,
  data: string
): Promise<{ ok: boolean; error?: string }> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) return { ok: false, error: 'Data inválida.' };

  const sb = appDb();
  const { error, count } = await sb
    .from('subscriptions')
    .update({ trial_ends_at: `${data}T23:59:59-03:00` }, { count: 'exact' })
    .eq('profile_id', profileId)
    .is('deleted_at', null);

  if (error) return { ok: false, error: error.message };
  if (!count) return { ok: false, error: 'Nenhuma assinatura encontrada para esse usuário.' };
  return { ok: true };
}

// ─── Uso por usuário ───────────────────────────────────────────────────
/**
 * Métricas de uso — base do funil "baixou → cadastrou → usou de fato →
 * assina".
 *
 * Vem pronta do banco (RPC `get_uso_por_usuario`, migrations 00063 e 00065
 * do app) porque o PostgREST corta em 1.000 linhas e `activities` cresce
 * rápido: agregar no Postgres é a única forma de não perder linha em
 * silêncio. A regra de "registro real" (atividades) sai inteira da view
 * `registros_reais`, que é a fonte única — nada de recopiar filtro aqui.
 * Momentos têm contagem própria (00065), separada de propósito: são uma
 * ação de produto diferente de rotina, e misturadas numa coluna só não
 * dava pra saber qual das duas explicava um pico de "lançamentos".
 *
 * NOTA sobre `diasAbertura`: só há histórico a partir de 19/08/2026, quando
 * `analytics_events` começou a gravar `app_aberto`. O número começa do zero
 * pra todo mundo e vai enchendo; enquanto não amadurece, quem consome cai
 * em `diasRegistro`.
 */
export interface UsoUsuario {
  registros: number;
  diasRegistro: number;
  ultimoRegistroAt: string | null;
  /** Momentos (fotos/álbum) criados pela conta — contagem própria, não
   *  passa por `registros_reais` (essa é só de rotina/atividades). */
  momentos: number;
  ultimoMomentoAt: string | null;
  diasAbertura: number;
  ultimoAppAbertoAt: string | null;
  /** Bebês vinculados hoje. Zero = onboarding não concluído. */
  bebes: number;
  /** Primeiro vínculo com um bebê — o relógio das métricas de uso. */
  primeiroBebeEm: string | null;
  sistema: 'ios' | 'android' | 'web' | null;
  appVersion: string | null;
}

interface UsoRow {
  profile_id: string;
  registros: number;
  dias_registro: number;
  ultimo_registro_at: string | null;
  momentos: number;
  ultimo_momento_at: string | null;
  dias_abertura: number;
  ultimo_app_aberto_at: string | null;
  bebes: number;
  primeiro_bebe_em: string | null;
  sistema: 'ios' | 'android' | 'web' | null;
  app_version: string | null;
}

/**
 * O uso de todo mundo numa chamada só (migration 00200: get_uso_por_usuario_json).
 * Antes o painel paginava a RPC de 1.000 em 1.000 e o banco rodava a função
 * inteira a cada página: ~4,3 s × 3 = 13 s, o grosso da lentidão de
 * Faturamento, Visão geral e Usuários ativos (medido em 30/11/2026). Se a
 * 00200 ainda não foi aplicada, volta a paginar a antiga.
 */
async function lerUsoRowsAgora(): Promise<UsoRow[]> {
  const sb = appDb();
  const json = await sb.rpc('get_uso_por_usuario_json');
  if (!json.error && Array.isArray(json.data)) return json.data as UsoRow[];
  const { data, error } = await lerTudo<UsoRow>('get_uso_por_usuario', (de, ate) =>
    sb.rpc('get_uso_por_usuario').order('profile_id').range(de, ate),
  );
  if (error) throw new Error(error.message);
  return data;
}

/**
 * Mesma leitura, guardada 10 min entre visitas. Erro sobe como exceção para
 * não guardar uma tabela vazia.
 */
const lerUsoRows = cacheCompacto(lerUsoRowsAgora, ['uso-por-usuario-v3'], { revalidate: 600 });

export async function fetchUsoPorUsuario(opts: { aoVivo?: boolean } = {}): Promise<Map<string, UsoUsuario>> {
  const map = new Map<string, UsoUsuario>();
  if (!appDbConfigured()) return map;

  let data: UsoRow[];
  try {
    data = opts.aoVivo ? await lerUsoRowsAgora() : await lerUsoRows();
  } catch (e) {
    // Falhar calado aqui viraria uma tabela inteira de zeros passando por
    // "ninguém usa o app" — o tipo de número que muda decisão de produto.
    console.error('[painel] get_uso_por_usuario falhou:', e instanceof Error ? e.message : e);
    return map;
  }

  for (const r of data) {
    map.set(r.profile_id, {
      registros: Number(r.registros) || 0,
      diasRegistro: Number(r.dias_registro) || 0,
      ultimoRegistroAt: r.ultimo_registro_at,
      momentos: Number(r.momentos) || 0,
      ultimoMomentoAt: r.ultimo_momento_at,
      diasAbertura: Number(r.dias_abertura) || 0,
      ultimoAppAbertoAt: r.ultimo_app_aberto_at,
      bebes: Number(r.bebes) || 0,
      primeiroBebeEm: r.primeiro_bebe_em,
      sistema: r.sistema,
      appVersion: r.app_version,
    });
  }
  return map;
}

interface ApagadaRow {
  profile_id: string;
  criada_em: string;
  apagada_em: string;
  email_md5: string | null;
  nascimento: string | null;
  estado: Estado | null;
  plan: 'free' | 'basico' | 'premium' | null;
  trial_ends_at: string | null;
  current_period_end: string | null;
  teste_loja_ate: string | null;
  assinou_em: string | null;
  herdado: boolean;
}

/**
 * Contas que já foram apagadas, no formato de AppUser (dono, 14/12/2026).
 *
 * O dono apaga contas antigas que nunca usaram o app. A taxa de conversão é
 * de TODAS as contas que já vieram: sem estas, cada conta apagada tiraria um
 * "expirado" da base e a taxa subiria sozinha. A função que apaga
 * (painel.excluir_usuario) guarda o mínimo antes de apagar; aqui o estado
 * passa pelos mesmos ajustes das contas vivas. Sem nome, e-mail ou telefone.
 * Antes da migration 00227 a tabela não existe e a lista vem vazia.
 */
export const fetchContasApagadas = cache(async (): Promise<AppUser[]> => {
  if (!appDbConfigured()) return [];
  const { data, error } = await lerTudo<ApagadaRow>('contas_apagadas', (de, ate) =>
    painelDb()
      .from('contas_apagadas')
      .select(
        'profile_id,criada_em,apagada_em,email_md5,nascimento,estado,plan,trial_ends_at,current_period_end,teste_loja_ate,assinou_em,herdado',
      )
      .order('profile_id')
      .range(de, ate),
  );
  if (error) return [];
  const md5Dono = new Set(Array.from(CONTAS_DO_DONO, (e) => createHash('md5').update(e).digest('hex')));
  return data
    .filter((r) => !md5Dono.has(r.email_md5 ?? ''))
    .map((r): AppUser => {
      const e: EstadoRow = {
        profile_id: r.profile_id,
        plan: r.plan,
        plan_interval: null,
        trial_ends_at: r.trial_ends_at,
        current_period_end: r.current_period_end,
        // A linha é um retrato do dia em que apagou: quem se apagou no meio
        // do teste vira "teste vencido" quando a data passa, igual à view.
        estado:
          r.estado === 'trial_ativo' && r.trial_ends_at && new Date(r.trial_ends_at).getTime() <= Date.now()
            ? 'trial_expirado'
            : (r.estado ?? 'free'),
        teste_loja_ate: r.teste_loja_ate,
      };
      const teste = ajustarTesteLoja(e, corrigirChurnPorData(e), r.assinou_em);
      return {
        id: r.profile_id,
        name: null,
        email: null,
        phone: null,
        created_at: r.criada_em,
        timezone: null,
        estado: teste.estado,
        plan: r.plan,
        plan_interval: null,
        trial_ends_at: r.trial_ends_at,
        current_period_end: r.current_period_end,
        estadoEfetivo: teste.estado,
        planoEfetivo: r.plan === 'basico' || r.plan === 'premium' ? r.plan : 'free',
        planIntervalEfetivo: null,
        trialEndsAtEfetivo: r.trial_ends_at,
        currentPeriodEndEfetivo: r.current_period_end,
        // Só importa se tem ou não (classeConversao); o nome não é guardado.
        herdadoDe: r.herdado ? '(conta apagada)' : null,
        birthDate: r.nascimento,
        assinouEm: teste.assinouEm,
        ofertaUnica: false,
        emTesteLoja: teste.emTesteLoja,
        cancelouTesteLoja: teste.cancelouTesteLoja === true && !r.herdado,
        testeLojaAte: r.teste_loja_ate,
        contaDoDono: false,
        origem: resolverOrigem(false, null, null, null),
        appleAdsCampaignId: null,
        lojaApple: null,
        parceiroCodigo: null,
        parceiroMetodo: null,
        parceiroAtribuidoEm: null,
        consultoraAtribuidaEm: null,
        consultoraId: null,
        atribuicaoDupla: null,
        apagadaEm: r.apagada_em,
      };
    });
});
