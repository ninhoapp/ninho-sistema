/**
 * Preços dos planos do Ninho. Módulo leve, sem dependências de servidor —
 * pode ser importado tanto em Server quanto em Client Components.
 *
 * A landing (seção "Planos") e o painel leem tudo deste arquivo — mexer aqui
 * propaga para o site inteiro.
 */
/**
 * Tabela de preços — DOIS planos pagos, cada um com dois ciclos.
 *
 * ⚠️ ESPELHA `src/features/subscription/plans.ts` do app
 * (PLAN_DISPLAY_FALLBACK). Mudou lá, muda aqui: é daqui que saem receita,
 * MRR, ARPU, LTV e comissão no painel.
 *
 * O painel ignorava o Básico até 10/2026 e cobrava preço de Premium de todo
 * mundo — com 6 dos 12 assinantes no Básico, isso inflava o MRR em R$ 30/mês.
 * Por isso `plan` (o tier) é tão obrigatório quanto `plan_interval` em
 * qualquer conta de dinheiro: ciclo sozinho não diz o preço.
 */
export type PlanoTier = 'basico' | 'premium';
export type PlanoCiclo = 'mensal' | 'anual';

/** Tabela em vigor para quem assina a partir de 06/11/2026 (mensais
 *  aumentados pelo dono em 05/11/2026; anuais iguais). */
export const PRECOS: Record<PlanoTier, Record<PlanoCiclo, number>> = {
  basico: { mensal: 12.9, anual: 89.9 },
  premium: { mensal: 17.9, anual: 129.9 },
};

/** Dia em que o mensal novo começou a valer na App Store (Brasil). */
export const PRECO_MENSAL_NOVO_DESDE = "2026-11-06T00:00:00-03:00";

/** Mensal de quem assinou ANTES de 06/11/2026: a Apple mantém o preço antigo
 *  para assinantes existentes (inclui quem pôs o cartão no grupo B). */
export const PRECOS_MENSAIS_ANTIGOS: Record<PlanoTier, number> = { basico: 9.9, premium: 14.9 };

export const PLANO_LABEL: Record<PlanoTier, string> = {
  basico: 'Básico',
  premium: 'Premium',
};

/** Oferta única de desistência (dono, 12/12/2026; 00225 do Ninho-expo):
 *  os dois anuais com preço menor, que aparecem UMA vez para quem desiste na
 *  tela de planos. O preço vale enquanto a pessoa assinar. Espelha
 *  NINHO_SKUS_OFERTA_UNICA de src/features/subscription/plans.ts do app. */
export const SKUS_OFERTA_UNICA = ['ninho_bebe_premium_anual_oferta', 'ninho_basico_anual_oferta'];
export const PRECOS_OFERTA_UNICA: Record<PlanoTier, number> = { basico: 59.9, premium: 89.9 };

/** Preço de tabela de um tier + ciclo. `ofertaUnica`: assinou pela oferta de
 *  desistência (só existe no anual) — vale o preço que ela paga de verdade,
 *  em receita, MRR e comissão (dono, 12/12/2026). */
export function precoDe(tier: PlanoTier, ciclo: PlanoCiclo, assinouEm?: string | null, ofertaUnica = false): number {
  if (ofertaUnica && ciclo === 'anual') return PRECOS_OFERTA_UNICA[tier];
  // Sem data (pagou antes de purchase_verifications existir) também é antigo.
  if (ciclo === "mensal" && assinouEm !== undefined && (!assinouEm || assinouEm < PRECO_MENSAL_NOVO_DESDE_ISO)) {
    return PRECOS_MENSAIS_ANTIGOS[tier];
  }
  return PRECOS[tier][ciclo];
}

const PRECO_MENSAL_NOVO_DESDE_ISO = new Date(PRECO_MENSAL_NOVO_DESDE).toISOString();

/** Quanto esse plano vale POR MÊS — anual entra rateado por 12, pra não
 *  inflar o mês em que a loja cobrou os 12 de uma vez. */
export function precoMensalizado(tier: PlanoTier, ciclo: PlanoCiclo, assinouEm?: string | null, ofertaUnica = false): number {
  const p = precoDe(tier, ciclo, assinouEm, ofertaUnica);
  return ciclo === 'anual' ? p / 12 : p;
}

// Atalhos do Premium — a landing fala só dele, e esses nomes já estavam
// espalhados por lá antes do Básico existir.
export const PRECO_MENSAL = PRECOS.premium.mensal;
export const PRECO_ANUAL = PRECOS.premium.anual;

/**
 * Duração do free trial, em dias.
 *
 * ⚠️ ANDA JUNTO COM O BANCO. A mesma constante existe em SQL como
 * `public.trial_dias()` (migration 00022), que é quem de fato carimba o
 * `trial_ends_at` de cada usuário no cadastro. Mudou aqui, muda lá — senão a
 * landing promete um prazo e o app concede outro.
 */
export const DIAS_TRIAL = 7;

/** Mensalidade equivalente do plano anual (o que aparece no toggle "Anual"). */
export const PRECO_ANUAL_POR_MES = PRECO_ANUAL / 12;

/** Economia em R$ de quem assina o anual em vez de 12x o mensal. */
export const ECONOMIA_ANUAL = PRECO_MENSAL * 12 - PRECO_ANUAL;

/** Desconto do anual, em % inteiro (para o badge "X% off"). */
export const DESCONTO_ANUAL_PCT = Math.round(
  (ECONOMIA_ANUAL / (PRECO_MENSAL * 12)) * 100
);

// Quanto de cada venda CHEGA ao Ninho, por loja. Todo campo de "receita
// líquida" do painel passa por aqui; não espalhe estes números.
//
// Apple (Brasil): a Apple tira os impostos do preço ANTES da comissão de 15%
// (Small Business Program). Conferido no Sales Summary da Apple, coluna
// Developer Proceeds ÷ Customer Price (28/11/2026): Básico mensal 9,90 → 7,35;
// Premium mensal 14,90 → 11,07; Básico anual 89,90 → 66,77; anual com código
// 69,90 → 51,91. Todos dão 74,2% a 74,3%. Antes o painel usava 85%.
//
// Google Play (Brasil): ainda NÃO conferido num relatório do Play. Por ora só
// a comissão de 15% (85%). Se o relatório de ganhos do Play mostrar imposto
// retido, troque aqui.
export type Loja = 'apple' | 'google';
export const FATOR_LIQUIDO: Record<Loja, number> = { apple: 0.743, google: 0.85 };
export const LOJA_LABEL: Record<Loja, string> = { apple: 'App Store', google: 'Google Play' };

/** Loja de cada conta pelo aparelho dela. Sem aparelho conhecido: Apple. */
export function lojaDoSistema(sistema: string | null | undefined): Loja {
  return sistema === 'android' ? 'google' : 'apple';
}

/** Valor que chega ao Ninho depois de imposto e taxa da loja. Sem loja: Apple. */
export function liquido(valorBruto: number, loja: Loja = 'apple'): number {
  return valorBruto * FATOR_LIQUIDO[loja];
}

/** Texto curto para dicas de tela: "chega 74,3% na Apple, 85% no Google". */
export const TEXTO_LIQUIDO = `chega ${String(FATOR_LIQUIDO.apple * 100).replace('.', ',')}% na Apple (imposto + 15%) e ${FATOR_LIQUIDO.google * 100}% no Google`;

export type PlanoKey = 'basico-mensal' | 'basico-anual' | 'premium-mensal' | 'premium-anual';

export interface PlanoInfo {
  key: PlanoKey;
  label: string;
  price: number;
  /** true = Apple/Google cobram (e pagam) uma única vez por ciclo anual. */
  anual: boolean;
}

/** Os QUATRO produtos que existem nas lojas — é sobre eles que a comissão
 *  do conversor é calculada. Antes esta lista tinha só o Premium, e a
 *  comissão de quem vendesse Básico saía errada. */
export const PLANOS: PlanoInfo[] = [
  { key: 'basico-mensal', label: 'Básico mensal', price: PRECOS.basico.mensal, anual: false },
  { key: 'basico-anual', label: 'Básico anual', price: PRECOS.basico.anual, anual: true },
  { key: 'premium-mensal', label: 'Premium mensal', price: PRECOS.premium.mensal, anual: false },
  { key: 'premium-anual', label: 'Premium anual', price: PRECOS.premium.anual, anual: true },
];

export interface ComissaoPorPlano {
  plano: PlanoInfo;
  valor: number; // R$ de comissão por cobrança desse plano
}

export function brl(v: number): string {
  return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

/** Só o número, no formato usado na landing (ex: "19,90"). */
export function numeroBr(v: number): string {
  return v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
