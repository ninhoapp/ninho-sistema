import type { FatiaD, FunilD } from '@/lib/funil-d';
import { HORAS_ATIVO } from '@/lib/teste-bd';
import { pct } from '@/lib/teste-paywall';
import { VerticalBarChart } from '@/components/admin/VerticalBarChart';

/**
 * Efetividade do D (pedido do dono, 12/12/2026): funil em forma de funil de
 * verdade, quem fica sem cartão mas continua lançando, a taxa de conversão da
 * Visão geral nas últimas quinzenas, o tempo do X e o cartão por dia.
 */

const COR = '#E2709F';
const COR_CLARA = '#F3B9D0';
const ALTURA = 76;
const DIAS_GRAFICO = 14;
/** Abaixo disso, a comparação entre tempos do X ainda é sorte. */
const MINIMO_POR_X = 50;

export interface QuinzenaConversao {
  label: string;
  de: string;
  ate: string;
  assinantes: number;
  base: number;
  taxa: number | null;
}

const pctBR = (v: number) => `${v.toFixed(1).replace('.', ',')}%`;
const dataBR = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

interface Etapa {
  rotulo: string;
  valor: number;
  /** % em relação à etapa anterior (ou ao total, na primeira). */
  taxa: string;
  taxaDe: string;
  extra?: string;
}

/** Funil de verdade: cada faixa é um trapézio cuja largura acompanha o número. */
function Funil({ etapas, perdas }: { etapas: Etapa[]; perdas: (string | null)[] }) {
  const max = Math.max(1, etapas[0]?.valor ?? 1);
  // Largura mínima para a faixa não sumir quando o número é pequeno.
  const larg = (v: number) => Math.max((v / max) * 100, v > 0 ? 14 : 8);
  return (
    <div>
      {etapas.map((e, i) => {
        const topo = larg(e.valor);
        const proxima = etapas[i + 1];
        const base = proxima ? larg(proxima.valor) : topo * 0.82;
        const cor = i === etapas.length - 1 ? '#2F8A5B' : COR;
        return (
          <div key={e.rotulo}>
            {/* A linha cresce com o texto (antes a altura era fixa e o texto
                invadia a etapa de baixo); o trapézio estica junto. */}
            <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] items-stretch gap-4" style={{ minHeight: ALTURA }}>
              {/* Bloco com clip-path em vez de SVG: no Safari do iPhone o SVG
                  com altura 100% travava a linha e o texto invadia a etapa de
                  baixo. Absoluto, o desenho segue a altura que o texto pedir. */}
              <div className="relative" aria-hidden>
                <div
                  className="absolute inset-0"
                  style={{
                    background: cor,
                    opacity: 1 - i * 0.12,
                    clipPath: `polygon(${50 - topo / 2}% 0, ${50 + topo / 2}% 0, ${50 + base / 2}% calc(100% - 4px), ${50 - base / 2}% calc(100% - 4px))`,
                  }}
                />
              </div>
              <div className="flex min-w-0 flex-col justify-center py-2">
                <div className="text-sm font-semibold leading-tight text-ninho-grafite">{e.rotulo}</div>
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <span className="text-2xl font-black tabular-nums text-ninho-grafite">{e.valor}</span>
                  <span className="text-sm font-semibold" style={{ color: cor }}>
                    {e.taxa}
                  </span>
                </div>
                <div className="text-xs leading-snug text-ninho-cinza">{e.taxaDe}</div>
                {e.extra && <div className="mt-0.5 text-xs leading-snug text-ninho-cinza">{e.extra}</div>}
                {perdas[i] && <p className="mt-1 text-xs leading-snug text-state-danger">↳ {perdas[i]}</p>}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function Indicador({ titulo, valor, detalhe, cor = 'text-ninho-grafite' }: {
  titulo: string; valor: string; detalhe: string; cor?: string;
}) {
  return (
    <div className="rounded-2xl border border-ninho-borda bg-white p-4">
      <div className="text-[11px] font-bold uppercase tracking-wide text-ninho-cinza">{titulo}</div>
      <div className={`mt-1 text-2xl font-extrabold tabular-nums ${cor}`}>{valor}</div>
      <div className="mt-0.5 text-xs text-ninho-cinza">{detalhe}</div>
    </div>
  );
}

/** Pedido do dono (12/12/2026): de todos que puseram o cartão no D, quantos
 *  assinaram e qual o %, contando só quem já passou dos 7 dias grátis. Com a
 *  referência do B e do C (mesmo cartão com 7 dias grátis) enquanto o D é novo. */
function CartaoParaAssinatura({ f, d }: { f: FatiaD; d: FunilD }) {
  const refs = d.referencias.filter((r) => r.decididos > 0);
  const soma = refs.reduce((a, r) => ({ dec: a.dec + r.decididos, ass: a.ass + r.assinaram }), { dec: 0, ass: 0 });
  const taxaJunta = soma.dec > 0 ? soma.ass / soma.dec : null;
  const ultimoDia = d.fimDoTesteDoCartao.at(-1)?.dia;
  return (
    <div className="mb-6 rounded-2xl border border-ninho-borda bg-white p-5">
      <h3 className="text-sm font-bold text-ninho-grafite">Puseram o cartão → assinaram</h3>
      <div className="mt-3 grid gap-4 sm:grid-cols-3">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-wide text-ninho-cinza">D · já decidiram (passaram dos 7 dias)</div>
          <div className="mt-1 text-3xl font-black tabular-nums text-ninho-grafite">
            {f.cartaoDecididos > 0 ? pct(f.cartaoAssinaram, f.cartaoDecididos) : '—'}
          </div>
          <div className="text-xs text-ninho-cinza">
            {f.cartaoAssinaram} de {f.cartaoDecididos} assinaram · de {f.cartao} que puseram o cartão
          </div>
        </div>
        <div>
          <div className="text-[11px] font-bold uppercase tracking-wide text-ninho-cinza">D · ainda nos 7 dias grátis</div>
          <div className="mt-1 text-3xl font-black tabular-nums text-ninho-grafite">{f.cartaoNoTeste}</div>
          <div className="text-xs text-ninho-cinza">
            {ultimoDia ? `Os 7 dias acabam até ${dataBR(ultimoDia)}: ` : ''}
            {d.fimDoTesteDoCartao.map((x) => `${dataBR(x.dia)} (${x.pessoas})`).join(' · ')}
          </div>
        </div>
        <div>
          <div className="text-[11px] font-bold uppercase tracking-wide text-ninho-cinza">Referência: B e C (mesmo cartão)</div>
          <div className="mt-1 text-3xl font-black tabular-nums text-ninho-roxo-escuro">
            {taxaJunta == null ? '—' : pct(soma.ass, soma.dec)}
          </div>
          <div className="text-xs text-ninho-cinza">
            {soma.ass} de {soma.dec} assinaram
            {refs.map((r) => ` · ${r.grupo}: ${pct(r.assinaram, r.decididos)} (${r.assinaram} de ${r.decididos})`).join('')}
            {taxaJunta != null && f.cartaoNoTeste > 0
              ? ` · no mesmo ritmo, uns ${Math.round(f.cartaoNoTeste * taxaJunta)} dos ${f.cartaoNoTeste} do D assinariam`
              : ''}
          </div>
        </div>
      </div>
    </div>
  );
}

function nomeX(s: number) {
  return s === 0 ? 'Antes de 10/12 (7 s fixo)' : `X em ${s} s`;
}

function TabelaX({ porX }: { porX: { segundos: number; f: FatiaD }[] }) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-ninho-borda bg-white">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-ninho-borda text-left text-xs text-ninho-cinza">
            <th className="px-4 py-3 font-semibold">Tempo do X</th>
            <th className="px-4 py-3 text-right font-semibold">Pessoas</th>
            <th className="px-4 py-3 text-right font-semibold">Tocaram em assinar</th>
            <th className="px-4 py-3 text-right font-semibold">Puseram o cartão</th>
            <th className="px-4 py-3 text-right font-semibold">Sem cartão, lançando</th>
            <th className="px-4 py-3 text-right font-semibold">Assinaram</th>
          </tr>
        </thead>
        <tbody>
          {porX.map(({ segundos, f }) => (
            <tr key={segundos} className="border-b border-ninho-borda last:border-b-0">
              <td className="px-4 py-2.5 font-semibold text-ninho-grafite">{nomeX(segundos)}</td>
              <td className="px-4 py-2.5 text-right">{f.direcionados}</td>
              <td className="px-4 py-2.5 text-right">
                {pct(f.tocaram, f.viram)} <span className="text-xs text-ninho-cinza">({f.tocaram})</span>
              </td>
              <td className="px-4 py-2.5 text-right font-semibold">
                {pct(f.cartao, f.viram)} <span className="text-xs font-normal text-ninho-cinza">({f.cartao})</span>
              </td>
              <td className="px-4 py-2.5 text-right">
                {pct(f.semCartaoLancando, f.semCartao)}{' '}
                <span className="text-xs text-ninho-cinza">({f.semCartaoLancando})</span>
              </td>
              <td className="px-4 py-2.5 text-right">{f.assinaram}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function FunilDSecao({ d, quinzenas, hoje }: { d: FunilD; quinzenas: QuinzenaConversao[]; hoje: string }) {
  const f = d.total;
  if (!d.inicio) {
    return (
      <section className="mb-8 rounded-2xl border border-ninho-borda bg-white p-8 text-center text-sm text-ninho-cinza">
        Ninguém caiu no D pelo sorteio ainda.
      </section>
    );
  }

  const naoTocaram = f.viram - f.tocaram;
  const tocaramSemCartao = f.tocaram - f.cartao;
  const etapas: Etapa[] = [
    {
      rotulo: 'Chegaram aos planos',
      valor: f.viram,
      taxa: pct(f.viram, f.direcionados),
      taxaDe: `de ${f.direcionados} direcionados ao D`,
    },
    {
      rotulo: 'Tocaram em assinar',
      valor: f.tocaram,
      taxa: pct(f.tocaram, f.viram),
      taxaDe: 'de quem viu os planos',
    },
    {
      rotulo: 'Puseram o cartão',
      valor: f.cartao,
      taxa: pct(f.cartao, f.tocaram),
      taxaDe: `de quem tocou · ${pct(f.cartao, f.viram)} de quem viu os planos`,
      extra: f.cartaoNoTeste > 0 ? `${f.cartaoNoTeste} ainda nos 7 dias grátis da loja` : undefined,
    },
    {
      rotulo: 'Assinaram (pagaram)',
      valor: f.cartaoAssinaram,
      taxa: f.cartaoDecididos > 0 ? pct(f.cartaoAssinaram, f.cartaoDecididos) : '—',
      taxaDe:
        f.cartaoDecididos > 0
          ? `de quem pôs o cartão e já passou dos 7 dias (${f.cartaoAssinaram} de ${f.cartaoDecididos})`
          : 'ninguém com cartão passou dos 7 dias ainda',
      extra: `${pct(f.cartaoAssinaram, f.cartao)} de todos que puseram o cartão${
        f.assinaram > f.cartaoAssinaram ? ` · +${f.assinaram - f.cartaoAssinaram} assinaram depois, sem o teste da loja` : ''
      }`,
    },
  ];
  const perdas = [
    naoTocaram > 0 ? `${naoTocaram} (${pct(naoTocaram, f.viram)}) fecharam sem tocar em assinar` : null,
    tocaramSemCartao > 0
      ? `${tocaramSemCartao} tocaram e não puseram o cartão${
          f.desistiramNaLoja > 0 ? ` · ${f.desistiramNaLoja} abriram a loja e cancelaram lá` : ''
        }${f.falharam > 0 ? ` · ${f.falharam} com erro na compra` : ''}`
      : null,
    f.cartao - f.cartaoNoTeste - f.cartaoAssinaram > 0
      ? `${f.cartao - f.cartaoNoTeste - f.cartaoAssinaram} cancelaram dentro dos 7 dias`
      : null,
    null,
  ];

  const parados = f.semCartao - f.semCartaoLancando;
  const ultimos = d.porDia.filter((x) => x.dia > diaMenos(hoje, DIAS_GRAFICO));
  const xSorteado = d.porX.filter((x) => x.segundos > 0);
  const xPouco = xSorteado.some((x) => x.f.direcionados < MINIMO_POR_X);

  return (
    <section className="mb-8">
      <h2 className="mb-1 text-base font-bold text-ninho-grafite">Efetividade do D · vídeo + planos com X</h2>
      <p className="mb-4 text-sm text-ninho-cinza">
        Desde 10/12 todo mundo vai para o D. Conta só quem caiu no D pelo sorteio, desde {dataBR(d.inicio.slice(0, 10))}.
      </p>

      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        {quinzenas.map((q, i) => {
          const ant = quinzenas[i - 1];
          const dif = q.taxa != null && ant?.taxa != null ? q.taxa - ant.taxa : null;
          return (
            <Indicador
              key={q.de}
              titulo={`Conversão · ${q.label}${q.ate >= hoje ? ' (em andamento)' : ''}`}
              valor={q.taxa == null ? '—' : pctBR(q.taxa)}
              cor={i === quinzenas.length - 1 ? 'text-ninho-roxo-escuro' : 'text-ninho-grafite'}
              detalhe={`${q.assinantes} de ${q.base} que terminaram o teste${
                dif != null ? ` · ${dif >= 0 ? '+' : ''}${dif.toFixed(1).replace('.', ',')} pts` : ''
              }`}
            />
          );
        })}
      </div>
      <p className="mb-6 -mt-2 text-xs text-ninho-cinza">
        Mesma taxa da Visão geral (todos os usuários, não só o D): assinaram ÷ quem teve o teste grátis terminado na
        quinzena, só bebês com 4+ dias de vida.
      </p>

      <CartaoParaAssinatura f={f} d={d} />

      <div className="mb-6 grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="rounded-2xl border border-ninho-borda bg-white p-5">
          <h3 className="mb-3 text-sm font-bold text-ninho-grafite">Funil do D</h3>
          <Funil etapas={etapas} perdas={perdas} />
        </div>

        <div className="flex flex-col gap-3">
          <div className="rounded-2xl border border-ninho-borda bg-white p-5">
            <h3 className="text-sm font-bold text-ninho-grafite">Não puseram o cartão</h3>
            <div className="mt-1 text-2xl font-black tabular-nums text-ninho-grafite">
              {f.semCartao}{' '}
              <span className="text-sm font-semibold text-ninho-cinza">{pct(f.semCartao, f.direcionados)} do D</span>
            </div>
            <div className="mt-3 flex h-7 overflow-hidden rounded-lg bg-ninho-nuvem">
              <div className="h-full" style={{ width: `${f.semCartao ? (f.semCartaoLancando / f.semCartao) * 100 : 0}%`, background: COR }} />
              <div className="h-full" style={{ width: `${f.semCartao ? (parados / f.semCartao) * 100 : 0}%`, background: COR_CLARA }} />
            </div>
            <div className="mt-2 flex justify-between text-xs">
              <span>
                <i className="mr-1 inline-block h-2 w-2 rounded-full" style={{ background: COR }} />
                <strong>{f.semCartaoLancando}</strong> continuam lançando ({pct(f.semCartaoLancando, f.semCartao)})
              </span>
              <span>
                <i className="mr-1 inline-block h-2 w-2 rounded-full" style={{ background: COR_CLARA }} />
                <strong>{parados}</strong> parados
              </span>
            </div>
            <p className="mt-2 text-xs text-ninho-cinza">
              Lançando = registrou algo nas últimas {HORAS_ATIVO} h. Desde 10/12, quem não põe o cartão tem 3 dias
              grátis (+1 por dia de uso, até 7).
            </p>
          </div>
          <Indicador
            titulo="Oferta única · anual com desconto"
            valor={f.viramOferta > 0 ? `${f.cartaoPelaOferta} de ${f.viramOferta}` : '—'}
            cor={f.cartaoPelaOferta > 0 ? 'text-state-success' : 'text-ninho-grafite'}
            detalhe={
              f.viramOferta > 0
                ? `${pct(f.cartaoPelaOferta, f.viramOferta)} de quem viu a oferta pôs o cartão nela · aparece uma vez para quem desiste (X ou cancelou na loja)`
                : 'Ainda ninguém viu: entra com o build novo e os 2 produtos aprovados pela Apple.'
            }
          />
          <Indicador
            titulo="Fecharam no X"
            valor={String(f.fecharamNoX)}
            detalhe={`${pct(f.fecharamNoX, f.viram)} de quem viu os planos`}
          />
          <Indicador
            titulo="Abriram a loja e desistiram"
            valor={String(f.desistiramNaLoja)}
            cor={f.desistiramNaLoja > 0 ? 'text-state-danger' : 'text-ninho-grafite'}
            detalhe={`${pct(f.desistiramNaLoja, f.tocaram)} de quem tocou em assinar · viram o pedido de cartão da loja e cancelaram`}
          />
        </div>
      </div>

      <div className="mb-6 grid gap-4 lg:grid-cols-2">
        <div>
          <h3 className="mb-1 text-sm font-bold text-ninho-grafite">Tempo do X · sorteado pelo servidor</h3>
          <p className="mb-2 text-xs text-ninho-cinza">
            Percentuais sobre quem viu os planos (lançando: sobre quem ficou sem cartão).
            {xPouco ? ` Ainda poucos casos (menos de ${MINIMO_POR_X} em cada): a diferença pode ser sorte.` : ''}
          </p>
          <TabelaX porX={d.porX} />
        </div>
        <div>
          <h3 className="mb-1 text-sm font-bold text-ninho-grafite">Puseram o cartão, por dia de entrada</h3>
          <p className="mb-2 text-xs text-ninho-cinza">
            Últimos {DIAS_GRAFICO} dias, fuso de Dubai. Embaixo: cartões / pessoas no D naquele dia.
          </p>
          <VerticalBarChart
            height={150}
            data={ultimos.map((x) => ({
              label: dataBR(x.dia),
              value: x.direcionados > 0 ? (x.cartao / x.direcionados) * 100 : 0,
              color: COR,
              highlight: x.dia === hoje,
            }))}
            formatValue={(v) => (v > 0 ? `${Math.round(v)}%` : '0')}
          />
          <div className="mt-1 flex gap-1 px-3 sm:gap-3 sm:px-5">
            {ultimos.map((x) => (
              <p key={x.dia} className="min-w-0 flex-1 truncate text-center text-[10px] text-ninho-cinza">
                {x.cartao}/{x.direcionados}
              </p>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

function diaMenos(iso: string, dias: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - dias);
  return d.toISOString().slice(0, 10);
}
