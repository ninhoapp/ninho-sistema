/**
 * Ninho · Teste B × D (migration 00205 do Ninho-expo, modo 'BD'). Server-only.
 *
 * Pedido do dono (04/12/2026): dois funis lado a lado para, depois de 10 a 15
 * dias, decidir se fica só o B ou só o D.
 *   B = cadastro com PERGUNTAS + planos sem X (B hard: o X só aparece quando o
 *       servidor libera, 4 min depois de a tela de planos abrir).
 *   D = vídeo "Como o app funciona" + planos com X em 7 s.
 *
 * Quem entra na conta: só quem caiu no grupo pelo SORTEIO (sorteado = true).
 * Fica de fora quem entrou forçado (contas de teste), bebê que ainda não
 * nasceu (vai para o D sem sorteio) e o B antigo (vídeo + cartão, out–nov).
 * O B novo é reconhecido por profiles.grupo_paywall_perguntas; o teste começa
 * no primeiro B novo sorteado, e o D conta a partir do mesmo instante (os dois
 * lados no mesmo período).
 *
 * As contas de cartão, pagamento e "já decidiu" são as da view
 * teste_paywall_participantes (as mesmas do resto da tela):
 *   pôs o cartão = começou o teste da loja;
 *   assinou      = compra verificada que passou do teste da loja;
 *   decidido     = já assinou ou o período grátis já acabou.
 * Conversão = assinaram ÷ decididos (quem ainda está nos dias grátis fica de
 * fora, regra do dono de 26/10/2026).
 */
import { appDb } from '@/lib/supabase/server';
import { cacheCompacto } from '@/lib/cache-compacto';
import { lerTudo } from '@/lib/supabase/paginar';
import { fetchUsoPorUsuario } from '@/lib/app-users';

/** "Ativo" no D sem cartão: lançou algo nas últimas 48 horas. */
export const HORAS_ATIVO = 48;
/** Quem entrou há menos disso ainda pode estar respondendo as perguntas. */
export const MINUTOS_RESPONDENDO = 30;
/** Abaixo disso de decididos em cada lado, a comparação ainda é sorte. */
export const MINIMO_DECIDIDOS_BD = 50;

export interface FunilB {
  direcionados: number;
  /** Abriram a tela de planos = terminaram as perguntas (paywall_relogio_desde). */
  chegaramAosPlanos: number;
  /** Entraram há menos de 30 min e ainda não chegaram aos planos. */
  respondendoAgora: number;
  cartao: number;
  /** Saíram pelo X depois dos 4 min, sem cartão. */
  saiuSemCartao: number;
  /** Na tela de planos agora, sem cartão e ainda não liberados. */
  presosNosPlanos: number;
  assinaram: number;
  decididos: number;
  cartaoDecididos: number;
  cartaoAssinaram: number;
  cartaoNoTeste: number;
}

export interface FunilD {
  direcionados: number;
  cartao: number;
  semCartao: number;
  semCartaoAtivos: number;
  assinaram: number;
  /** Assinaram sem ter passado pelo teste da loja (assinaram depois, pelo app). */
  assinaramSemCartao: number;
  decididos: number;
  cartaoDecididos: number;
  cartaoAssinaram: number;
  cartaoNoTeste: number;
}

export interface TesteBD {
  /** null: o modo BD ainda não sorteou nenhum B novo. */
  inicio: string | null;
  /** Dias desde o início (contado no servidor, na leitura). */
  dias: number;
  /** A 00205 ainda não foi aplicada (a coluna do B novo não existe). */
  migracaoPendente: boolean;
  modo: string | null;
  b: FunilB;
  d: FunilD;
  /** D fora do sorteio no período (bebê que não nasceu, contas de teste). */
  dForaDoSorteio: number;
  /** B novo fora do sorteio (contas de teste forçadas). */
  bForaDoSorteio: number;
}

interface Linha {
  profile_id: string;
  grupo: string;
  entrou_em: string;
  sorteado: boolean | null;
  comecou_teste_loja: boolean | null;
  em_teste_loja: boolean | null;
  pagou: boolean | null;
  decidido: boolean | null;
  liberado_em: string | null;
}

const funilBVazio = (): FunilB => ({
  direcionados: 0, chegaramAosPlanos: 0, respondendoAgora: 0, cartao: 0, saiuSemCartao: 0, presosNosPlanos: 0,
  assinaram: 0, decididos: 0, cartaoDecididos: 0, cartaoAssinaram: 0, cartaoNoTeste: 0,
});
const funilDVazio = (): FunilD => ({
  direcionados: 0, cartao: 0, semCartao: 0, semCartaoAtivos: 0, assinaram: 0, assinaramSemCartao: 0,
  decididos: 0, cartaoDecididos: 0, cartaoAssinaram: 0, cartaoNoTeste: 0,
});

export async function fetchTesteBD(): Promise<TesteBD> {
  const sb = appDb();
  const [cfg, novos] = await Promise.all([
    sb.from('teste_paywall_config').select('*').limit(1).maybeSingle(),
    // Só existe depois da 00205; sem ela, o erro é "column does not exist".
    sb.from('profiles').select('id,grupo_paywall_em,paywall_relogio_desde').eq('grupo_paywall_perguntas', true).is('deleted_at', null),
  ]);
  if (cfg.error) throw new Error(`Teste B × D: ${cfg.error.message}`);
  const modo = (cfg.data as { modo?: string } | null)?.modo ?? null;
  const base: TesteBD = { inicio: null, dias: 0, migracaoPendente: false, modo, b: funilBVazio(), d: funilDVazio(), dForaDoSorteio: 0, bForaDoSorteio: 0 };
  if (novos.error) {
    if (/grupo_paywall_perguntas|column/i.test(novos.error.message)) return { ...base, migracaoPendente: true };
    throw new Error(`Teste B × D: ${novos.error.message}`);
  }
  const relogio = new Map<string, string | null>();
  for (const p of novos.data ?? []) relogio.set(String(p.id), (p.paywall_relogio_desde as string | null) ?? null);
  if (relogio.size === 0) return base;

  const ids = [...relogio.keys()];
  const { data: sorteadosB, error: eB } = await sb
    .from('teste_paywall_participantes')
    .select('profile_id,entrou_em,sorteado')
    .in('profile_id', ids);
  if (eB) throw new Error(`Teste B × D: ${eB.message}`);
  const inicios = (sorteadosB ?? []).filter((l) => l.sorteado).map((l) => String(l.entrou_em)).sort();
  const inicio = inicios[0] ?? null;
  if (!inicio) return { ...base, bForaDoSorteio: ids.length };

  const [part, uso] = await Promise.all([
    lerTudo<Linha>('teste_paywall_participantes', (de, ate) =>
      sb
        .from('teste_paywall_participantes')
        .select('profile_id,grupo,entrou_em,sorteado,comecou_teste_loja,em_teste_loja,pagou,decidido,liberado_em')
        .in('grupo', ['B', 'D'])
        .gte('entrou_em', inicio)
        .order('profile_id')
        .range(de, ate),
    ),
    fetchUsoPorUsuario(),
  ]);
  if (part.error) throw new Error(`Teste B × D: ${part.error.message}`);

  const agora = Date.now();
  const b = funilBVazio();
  const d = funilDVazio();
  let dFora = 0;
  let bFora = 0;
  for (const l of part.data) {
    const id = String(l.profile_id);
    const cartao = !!l.comecou_teste_loja;
    const pagou = !!l.pagou;
    const decidido = !!l.decidido;
    if (relogio.has(id)) {
      if (!l.sorteado) { bFora++; continue; }
      b.direcionados++;
      const chegou = !!relogio.get(id) || cartao || pagou;
      if (chegou) b.chegaramAosPlanos++;
      else if (agora - new Date(l.entrou_em).getTime() < MINUTOS_RESPONDENDO * 60_000) b.respondendoAgora++;
      if (cartao) b.cartao++;
      else if (l.liberado_em && chegou) b.saiuSemCartao++;
      else if (chegou && !pagou) b.presosNosPlanos++;
      if (pagou) b.assinaram++;
      if (decidido) b.decididos++;
      if (cartao && decidido) b.cartaoDecididos++;
      if (cartao && pagou) b.cartaoAssinaram++;
      if (cartao && l.em_teste_loja) b.cartaoNoTeste++;
    } else if (l.grupo === 'D') {
      if (!l.sorteado) { dFora++; continue; }
      d.direcionados++;
      if (cartao) d.cartao++;
      else {
        d.semCartao++;
        const ultimo = uso.get(id)?.ultimoRegistroAt;
        if (ultimo && agora - new Date(ultimo).getTime() <= HORAS_ATIVO * 3_600_000) d.semCartaoAtivos++;
        if (pagou) d.assinaramSemCartao++;
      }
      if (pagou) d.assinaram++;
      if (decidido) d.decididos++;
      if (cartao && decidido) d.cartaoDecididos++;
      if (cartao && pagou) d.cartaoAssinaram++;
      if (cartao && l.em_teste_loja) d.cartaoNoTeste++;
    }
  }
  const dias = Math.max(1, Math.ceil((agora - new Date(inicio).getTime()) / 86_400_000));
  return { inicio, dias, migracaoPendente: false, modo, b, d, dForaDoSorteio: dFora, bForaDoSorteio: bFora };
}

/** Guardado por 2 min: lê a view de participantes, que é pesada. */
export const fetchTesteBDGuardado = cacheCompacto(fetchTesteBD, ['teste-bd-v1'], { revalidate: 120 });
