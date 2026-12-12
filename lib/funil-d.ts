/**
 * Ninho · Funil do grupo D (vídeo + planos com X). Server-only.
 *
 * Pedido do dono (12/12/2026): o B parou em 10/12 (00215 do Ninho-expo) e a
 * tela de paywall deixou de comparar B × D. Agora ela mede a efetividade do D
 * e mostra onde ele perde gente:
 *   chegaram aos planos → tocaram em assinar → puseram o cartão → assinaram
 * mais quem ficou sem cartão mas continua lançando, quem abriu a loja e
 * desistiu e o tempo do X (7 s × 10 s, sorteado pelo servidor desde 10/12).
 *
 * Quem entra: só quem caiu no D pelo sorteio (sorteado = true). Contas de
 * teste e bebê que não nasceu ficam de fora, como no resto da tela.
 * Cartão, pagou e decidido vêm da view teste_paywall_participantes (as mesmas
 * contas do resto da tela). Os passos do meio vêm de analytics_events.
 */
import { SKUS_OFERTA_UNICA } from '@/lib/precos';
import { appDb } from '@/lib/supabase/server';
import { lerTudo } from '@/lib/supabase/paginar';
import { fetchUsoPorUsuario } from '@/lib/app-users';
import { HORAS_ATIVO } from '@/lib/teste-bd';

/** Eventos do app usados no funil. */
const EV_VIU = 'tela_assinar_visualizada';
const EV_TOCOU = 'assinar_clique';
const EV_DESISTIU_NA_LOJA = 'compra_cancelada';
const EV_FALHOU = 'compra_falhou';
const EV_FECHOU = 'tela_assinar_fechada';
const EV_OFERTA = 'oferta_unica_exibida';
const EVENTOS = [EV_VIU, EV_TOCOU, EV_DESISTIU_NA_LOJA, EV_FALHOU, EV_FECHOU, EV_OFERTA];


export interface FatiaD {
  direcionados: number;
  viram: number;
  tocaram: number;
  cartao: number;
  assinaram: number;
  /** Abriram a loja (tocaram em assinar) e cancelaram lá, sem pôr o cartão. */
  desistiramNaLoja: number;
  /** A compra deu erro e a pessoa ficou sem cartão. */
  falharam: number;
  fecharamNoX: number;
  semCartao: number;
  /** Sem cartão e lançaram algo nas últimas HORAS_ATIVO horas. */
  semCartaoLancando: number;
  /** Com cartão e ainda nos 7 dias grátis da loja. */
  cartaoNoTeste: number;
  /** Com cartão e já decidiram (pagaram ou o teste da loja acabou). */
  cartaoDecididos: number;
  cartaoAssinaram: number;
  decididos: number;
  /** Viram a oferta única (X ou cancelou na loja). */
  viramOferta: number;
  /** Puseram o cartão num produto da oferta única. */
  cartaoPelaOferta: number;
}

export interface DiaD {
  /** AAAA-MM-DD no fuso de Dubai. */
  dia: string;
  direcionados: number;
  cartao: number;
}

export interface FunilD {
  inicio: string | null;
  total: FatiaD;
  /** Por tempo do X (segundos). Chave 0 = antes do sorteio do X (7 s fixo no código). */
  porX: { segundos: number; f: FatiaD }[];
  porDia: DiaD[];
  /** Quem pôs o cartão no D e ainda está nos 7 dias grátis da loja: em que
   *  dia (Dubai) os dias grátis acabam, para saber quando o número fecha. */
  fimDoTesteDoCartao: { dia: string; pessoas: number }[];
  /** Referência: B e C também pediam o cartão com 7 dias grátis da loja.
   *  De quem pôs o cartão e já passou dos 7 dias, quantos pagaram. Conta
   *  todo mundo do grupo (o C tem muita gente de antes do sorteio). */
  referencias: { grupo: 'B' | 'C'; decididos: number; assinaram: number }[];
}

interface Linha {
  profile_id: string;
  entrou_em: string;
  comecou_teste_loja: boolean | null;
  em_teste_loja: boolean | null;
  pagou: boolean | null;
  decidido: boolean | null;
}

const vazia = (): FatiaD => ({
  direcionados: 0, viram: 0, tocaram: 0, cartao: 0, assinaram: 0, desistiramNaLoja: 0, falharam: 0,
  fecharamNoX: 0, semCartao: 0, semCartaoLancando: 0, cartaoNoTeste: 0, cartaoDecididos: 0,
  cartaoAssinaram: 0, decididos: 0, viramOferta: 0, cartaoPelaOferta: 0,
});

const diaDubai = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Asia/Dubai' });

export async function fetchFunilD(): Promise<FunilD> {
  const sb = appDb();
  const part = await lerTudo<Linha>('funil D', (de, ate) =>
    sb
      .from('teste_paywall_participantes')
      .select('profile_id,entrou_em,comecou_teste_loja,em_teste_loja,pagou,decidido')
      .eq('grupo', 'D')
      .eq('sorteado', true)
      .order('profile_id')
      .range(de, ate),
  );
  if (part.error) throw new Error(`Funil do D: ${part.error.message}`);
  const linhas = part.data;
  if (linhas.length === 0) return { inicio: null, total: vazia(), porX: [], porDia: [], fimDoTesteDoCartao: [], referencias: [] };

  const noTeste = linhas.filter((l) => l.comecou_teste_loja && l.em_teste_loja).map((l) => String(l.profile_id));
  const [fimTeste, refB] = await Promise.all([
    noTeste.length
      ? sb.from('assinatura_estado').select('profile_id,teste_loja_ate').in('profile_id', noTeste.slice(0, 300))
      : Promise.resolve({ data: [] as { profile_id: string; teste_loja_ate: string | null }[], error: null }),
    lerTudo<{ grupo: string; decidido: boolean | null; pagou: boolean | null }>('funil D (referência B e C)', (de, ate) =>
      sb
        .from('teste_paywall_participantes')
        .select('profile_id,grupo,decidido,pagou')
        .in('grupo', ['B', 'C'])
        .eq('comecou_teste_loja', true)
        .order('profile_id')
        .range(de, ate),
    ),
  ]);
  if (fimTeste.error) throw new Error(`Funil do D (fim do teste): ${fimTeste.error.message}`);
  if (refB.error) throw new Error(`Funil do D (referência B e C): ${refB.error.message}`);
  const porFim = new Map<string, number>();
  for (const r of fimTeste.data ?? []) {
    if (!r.teste_loja_ate) continue;
    const dia = new Date(r.teste_loja_ate).toLocaleDateString('en-CA', { timeZone: 'Asia/Dubai' });
    porFim.set(dia, (porFim.get(dia) ?? 0) + 1);
  }
  const referencias = (['B', 'C'] as const).map((grupo) => {
    const g = refB.data.filter((r) => r.grupo === grupo && r.decidido);
    return { grupo, decididos: g.length, assinaram: g.filter((r) => r.pagou).length };
  });

  const ids = linhas.map((l) => String(l.profile_id));
  const eventos = new Map<string, Set<string>>();
  const pelaOferta = new Set<string>();
  const xPorPessoa = new Map<string, number>();
  // Em lotes, para a lista de ids não estourar o tamanho da URL.
  const lotes: string[][] = [];
  for (let i = 0; i < ids.length; i += 150) lotes.push(ids.slice(i, i + 150));
  const [uso] = await Promise.all([
    fetchUsoPorUsuario(),
    ...lotes.map(async (lote) => {
      const [ev, xs, compras] = await Promise.all([
        lerTudo<{ profile_id: string; event_name: string }>('funil D (eventos)', (de, ate) =>
          sb
            .from('analytics_events')
            .select('profile_id,event_name')
            .in('profile_id', lote)
            .in('event_name', EVENTOS)
            .order('id')
            .range(de, ate),
        ),
        sb.from('profiles').select('id,paywall_x_segundos').in('id', lote),
        sb
          .from('purchase_verifications')
          .select('profile_id')
          .in('profile_id', lote)
          .in('product_id', SKUS_OFERTA_UNICA)
          .eq('status', 'verificado'),
      ]);
      if (compras.error) throw new Error(`Funil do D (oferta): ${compras.error.message}`);
      for (const c of compras.data ?? []) pelaOferta.add(String(c.profile_id));
      if (ev.error) throw new Error(`Funil do D (eventos): ${ev.error.message}`);
      for (const e of ev.data) {
        const id = String(e.profile_id);
        let s = eventos.get(id);
        if (!s) eventos.set(id, (s = new Set()));
        s.add(e.event_name);
      }
      // A coluna só existe depois da 00215; sem ela, tudo cai em "antes".
      if (!xs.error) {
        for (const r of xs.data ?? []) {
          const v = (r as { paywall_x_segundos?: number | null }).paywall_x_segundos;
          if (typeof v === 'number') xPorPessoa.set(String(r.id), v);
        }
      }
    }),
  ]);

  const agora = Date.now();
  const total = vazia();
  const porX = new Map<number, FatiaD>();
  const porDia = new Map<string, DiaD>();
  let inicio: string | null = null;

  for (const l of linhas) {
    const id = String(l.profile_id);
    const ev = eventos.get(id) ?? new Set<string>();
    const cartao = !!l.comecou_teste_loja;
    const pagou = !!l.pagou;
    const ultimo = uso.get(id)?.ultimoRegistroAt;
    const lancando = !!ultimo && agora - new Date(ultimo).getTime() <= HORAS_ATIVO * 3_600_000;
    if (!inicio || l.entrou_em < inicio) inicio = l.entrou_em;

    const x = xPorPessoa.get(id) ?? 0;
    let fx = porX.get(x);
    if (!fx) porX.set(x, (fx = vazia()));

    for (const f of [total, fx]) {
      f.direcionados++;
      // Quem pôs o cartão passou pelos planos mesmo se o evento não chegou.
      if (ev.has(EV_VIU) || ev.has(EV_TOCOU) || cartao || pagou) f.viram++;
      if (ev.has(EV_TOCOU) || cartao || pagou) f.tocaram++;
      if (cartao) f.cartao++;
      if (pagou) f.assinaram++;
      if (ev.has(EV_FECHOU)) f.fecharamNoX++;
      if (!cartao) {
        f.semCartao++;
        if (lancando) f.semCartaoLancando++;
        if (ev.has(EV_DESISTIU_NA_LOJA)) f.desistiramNaLoja++;
        if (ev.has(EV_FALHOU)) f.falharam++;
      } else {
        if (l.em_teste_loja) f.cartaoNoTeste++;
        if (l.decidido) f.cartaoDecididos++;
        if (pagou) f.cartaoAssinaram++;
      }
      if (l.decidido) f.decididos++;
      if (ev.has(EV_OFERTA)) f.viramOferta++;
      if (pelaOferta.has(id)) f.cartaoPelaOferta++;
    }

    const dia = diaDubai(l.entrou_em);
    let d = porDia.get(dia);
    if (!d) porDia.set(dia, (d = { dia, direcionados: 0, cartao: 0 }));
    d.direcionados++;
    if (cartao) d.cartao++;
  }

  return {
    inicio,
    total,
    porX: [...porX.entries()].sort((a, b) => a[0] - b[0]).map(([segundos, f]) => ({ segundos, f })),
    porDia: [...porDia.values()].sort((a, b) => a.dia.localeCompare(b.dia)),
    fimDoTesteDoCartao: [...porFim.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([dia, pessoas]) => ({ dia, pessoas })),
    referencias,
  };
}
