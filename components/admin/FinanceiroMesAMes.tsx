'use client';

/**
 * Faturamento e lucro · mês a mês (dono, 10/12/2026): gráfico, pizza do gasto
 * e tabela juntos. Clicar num mês do gráfico deixa só ele (na tabela e na
 * pizza), igual ao gráfico de Usuários ativos; "Limpar" volta tudo. A tabela
 * tem filtro em cada coluna, como as outras tabelas do painel. Tudo em AED.
 */

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ColumnFilter, applyColumnFilters } from '@/components/admin/ColumnFilter';
import { MesAMesChart, PizzaGasto, type FatiaGasto, type MesResultado } from '@/components/admin/PainelFinanceiro';
import { formatAED } from '@/lib/cambio';

export interface LinhaMes {
  chave: string; // yyyy-mm
  rotulo: string; // "nov/26"
  faturado: number;
  chegou: number;
  gasto: number;
  lucro: number;
  atual: boolean;
}

export interface LinhaExtra {
  rotulo: string;
  faturado: number;
  chegou: number;
  gasto: string; // texto pronto ("897,77 AED até hoje")
  lucro: number | null;
}

type Col = 'mes' | 'faturado' | 'chegou' | 'gasto' | 'lucro' | 'margem';
const COLS: { key: Col; label: string; direita?: boolean }[] = [
  { key: 'mes', label: 'Mês' },
  { key: 'faturado', label: 'Faturado', direita: true },
  { key: 'chegou', label: 'Chegou', direita: true },
  { key: 'gasto', label: 'Gasto', direita: true },
  { key: 'lucro', label: 'Lucro', direita: true },
  { key: 'margem', label: 'Margem', direita: true },
];

const margem = (lucro: number, rec: number) => (rec > 0 ? `${Math.round((lucro / rec) * 100)}%` : '—');
const cor = (v: number) => (v < 0 ? 'text-red-600' : 'text-green-700');

function valorDe(l: LinhaMes, c: Col): string {
  switch (c) {
    case 'mes': return l.rotulo;
    case 'faturado': return formatAED(l.faturado);
    case 'chegou': return formatAED(l.chegou);
    case 'gasto': return formatAED(l.gasto);
    case 'lucro': return formatAED(l.lucro);
    case 'margem': return margem(l.lucro, l.chegou);
  }
}

const SEM_FILTRO: Record<Col, Set<string> | null> = {
  mes: null, faturado: null, chegou: null, gasto: null, lucro: null, margem: null,
};

export function FinanceiroMesAMes({
  meses,
  grafico,
  projecao,
  previsao,
  fatiasTotal,
  fatiasPorMes,
  mesUrl,
}: {
  meses: LinhaMes[];
  grafico: MesResultado[];
  projecao: LinhaExtra;
  previsao: LinhaExtra;
  fatiasTotal: FatiaGasto[];
  fatiasPorMes: Record<string, FatiaGasto[]>;
  /** Mês aberto nos cartões (?mes=), destacado na tabela. */
  mesUrl: string;
}) {
  const [filtros, setFiltros] = useState<Record<Col, Set<string> | null>>(SEM_FILTRO);

  // O mês escolhido no gráfico é o filtro da coluna Mês com um valor só.
  const rotuloDe = (chave: string) => meses.find((m) => m.chave === chave)?.rotulo ?? chave;
  const selecionado =
    filtros.mes && filtros.mes.size === 1 ? meses.find((m) => filtros.mes!.has(m.rotulo))?.chave ?? null : null;

  function escolher(chave: string) {
    const rot = rotuloDe(chave);
    setFiltros((f) => ({ ...f, mes: selecionado === chave ? null : new Set([rot]) }));
  }

  const visiveis = useMemo(() => applyColumnFilters(meses, filtros, valorDe), [meses, filtros]);
  const filtrando = Object.values(filtros).some((v) => v !== null);
  const opcoes = (c: Col) => Array.from(new Set(meses.map((l) => valorDe(l, c))));

  const soma = visiveis.reduce(
    (s, l) => ({ faturado: s.faturado + l.faturado, chegou: s.chegou + l.chegou, gasto: s.gasto + l.gasto, lucro: s.lucro + l.lucro }),
    { faturado: 0, chegou: 0, gasto: 0, lucro: 0 },
  );
  const temAtual = visiveis.some((l) => l.atual);

  const fatias = selecionado ? fatiasPorMes[selecionado] ?? [] : fatiasTotal;
  const gastoPizza = fatias.reduce((s, f) => s + f.valor, 0);

  return (
    <>
      <div className="mb-6 grid gap-4 lg:grid-cols-[1.6fr_1fr]">
        <section className="rounded-2xl border border-ninho-borda bg-white p-5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-ninho-grafite">Mês a mês: faturado, gasto e lucro</h2>
              <p className="text-xs text-ninho-cinza">Toque num mês para ver só ele; toque de novo para voltar.</p>
            </div>
            {selecionado && (
              <button
                type="button"
                onClick={() => setFiltros((f) => ({ ...f, mes: null }))}
                className="rounded-pill border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-500 transition hover:bg-red-100"
              >
                ✕ Limpar ({rotuloDe(selecionado)})
              </button>
            )}
          </div>
          <div className="mb-1 mt-2 flex flex-wrap gap-4 text-xs text-ninho-cinza">
            <span className="flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: '#9F86E0' }} />Faturado</span>
            <span className="flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: 'repeating-linear-gradient(45deg,#C9B8EE 0 3px,#EDE4FB 3px 6px)' }} />Ainda vai entrar (mês atual)</span>
            <span className="flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: '#F3A6A6' }} />Gasto</span>
            <span className="flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5 rounded-full border-2" style={{ borderColor: '#4CAF74' }} />Lucro (mês atual: projetado)</span>
          </div>
          <MesAMesChart meses={grafico} selecionado={selecionado} onSelect={escolher} />
        </section>
        <section className="rounded-2xl border border-ninho-borda bg-white p-5">
          <h2 className="text-sm font-bold text-ninho-grafite">
            Para onde foi o dinheiro · {selecionado ? rotuloDe(selecionado) : 'todo o período'}
          </h2>
          <p className="text-xs text-ninho-cinza">Gasto {formatAED(gastoPizza)}</p>
          <PizzaGasto fatias={fatias} formatar={formatAED} />
        </section>
      </div>

      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-ninho-grafite">
          Mês a mês <span className="font-normal text-ninho-cinza">· clique no nome do mês para abrir os detalhes dele</span>
        </h2>
        {filtrando && (
          <button
            type="button"
            onClick={() => setFiltros(SEM_FILTRO)}
            className="rounded-pill border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-500 transition hover:bg-red-100"
          >
            ✕ Limpar filtros
          </button>
        )}
      </div>
      <div className="mb-6 overflow-x-auto rounded-2xl border border-ninho-borda bg-white px-3">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-ninho-borda text-[11px] uppercase tracking-wide text-ninho-cinza">
              {COLS.map((c) => (
                <th key={c.key} className={`px-2 py-2.5 font-medium ${c.direita ? 'text-right' : 'text-left'}`}>
                  {c.label}
                  <ColumnFilter
                    options={opcoes(c.key)}
                    selected={filtros[c.key]}
                    onChange={(next) => setFiltros((f) => ({ ...f, [c.key]: next }))}
                  />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visiveis.length === 0 && (
              <tr>
                <td colSpan={6} className="px-2 py-6 text-center text-ninho-cinza">Nenhum mês com esses filtros.</td>
              </tr>
            )}
            {visiveis.map((r) => (
              <tr key={r.chave} className={`border-b border-ninho-borda ${r.chave === mesUrl ? 'bg-[#FAF7FE]' : ''}`}>
                <td className="px-2 py-2.5">
                  <Link href={`?mes=${r.chave}`} className="hover:underline">
                    <span className={r.chave === mesUrl ? 'font-bold' : ''}>{r.rotulo}</span>
                    {r.atual && <span className="text-ninho-cinza"> · até hoje</span>}
                  </Link>
                </td>
                <td className="px-2 py-2.5 text-right">{formatAED(r.faturado)}</td>
                <td className="px-2 py-2.5 text-right">{formatAED(r.chegou)}</td>
                <td className="px-2 py-2.5 text-right">{formatAED(r.gasto)}</td>
                <td className={`px-2 py-2.5 text-right ${cor(r.lucro)}`}>{formatAED(r.lucro)}</td>
                <td className={`px-2 py-2.5 text-right ${cor(r.lucro)}`}>{margem(r.lucro, r.chegou)}</td>
              </tr>
            ))}
            {temAtual &&
              [projecao, previsao].map((x) => (
                <tr key={x.rotulo} className="border-b border-ninho-borda italic text-ninho-cinza">
                  <td className="px-2 py-2.5">{x.rotulo}</td>
                  <td className="px-2 py-2.5 text-right">{formatAED(x.faturado)}</td>
                  <td className="px-2 py-2.5 text-right">{formatAED(x.chegou)}</td>
                  <td className="px-2 py-2.5 text-right">{x.gasto}</td>
                  <td className={`px-2 py-2.5 text-right ${x.lucro === null ? '' : cor(x.lucro)}`}>
                    {x.lucro === null ? '—' : formatAED(x.lucro)}
                  </td>
                  <td className="px-2 py-2.5 text-right">{x.lucro === null ? '—' : margem(x.lucro, x.chegou)}</td>
                </tr>
              ))}
            {visiveis.length > 0 && (
              <tr className="font-bold">
                <td className="px-2 py-2.5">{filtrando && visiveis.length > 1 ? `Total dos ${visiveis.length} meses` : 'Total'}</td>
                <td className="px-2 py-2.5 text-right">{formatAED(soma.faturado)}</td>
                <td className="px-2 py-2.5 text-right">{formatAED(soma.chegou)}</td>
                <td className="px-2 py-2.5 text-right">{formatAED(soma.gasto)}</td>
                <td className={`px-2 py-2.5 text-right ${cor(soma.lucro)}`}>{formatAED(soma.lucro)}</td>
                <td className={`px-2 py-2.5 text-right ${cor(soma.lucro)}`}>{margem(soma.lucro, soma.chegou)}</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
