'use client';

/**
 * Faturamento e lucro · mês a mês (dono, 10/12/2026): gráfico, pizza do gasto
 * e tabela juntos. Clicar num mês do gráfico deixa só ele (na tabela e na
 * pizza), igual ao gráfico de Usuários ativos; "Limpar" volta tudo.
 *
 * A tabela segue o PADRÃO das tabelas do painel (Assinantes / Usuários
 * ativos): ordena clicando no cabeçalho (↑ ↓ e volta), filtro ▾ em cada
 * coluna com os valores ordenados pelo número, coluna com largura de
 * arrastar, contador, "✕ Limpar" e Excel. Tudo em AED.
 *
 * Só o que CHEGOU (líquido) — sem faturado bruto (dono, 10/12/2026). No mês
 * atual entram a previsão de gasto (média por dia × dias que faltam, ver
 * lib/projecao-gasto.ts) e, com ela, a previsão de lucro e de margem.
 */

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { applyColumnFilters } from '@/components/admin/ColumnFilter';
import { ThSort, nextSort, type SortState } from '@/components/admin/ThSort';
import { DualScrollTable, useLargurasColunas } from '@/components/admin/TabelaPessoas';
import { ExportExcelButton } from '@/components/admin/ExportExcelButton';
import { MesAMesChart, PizzaGasto, type FatiaGasto, type MesResultado } from '@/components/admin/PainelFinanceiro';
import { formatAED } from '@/lib/cambio';

export interface LinhaMes {
  chave: string; // yyyy-mm
  rotulo: string; // "nov/26"
  /** fechado: mês que passou · atual: até hoje · futuro: só previsão. */
  tipo: 'fechado' | 'atual' | 'futuro';
  /** Chegou (líquido) até agora; no futuro, o previsto. */
  chegou: number;
  /** Chegou até o fim do mês, se ninguém cancelar (= chegou nos fechados). */
  chegouPrevisto: number;
  /** Gasto lançado (0 no futuro). */
  gasto: number;
  /** Quanto ainda deve sair até o fim do mês (0 nos fechados). */
  previsaoGasto: number;
}

type Col = 'mes' | 'chegou' | 'prevChegou' | 'gasto' | 'prevGasto' | 'lucro' | 'prevLucro' | 'margem';

const CABECALHOS: [Col, string][] = [
  ['mes', 'Mês'],
  ['chegou', 'Faturado (o que chegou)'],
  ['prevChegou', 'Previsão de faturado'],
  ['gasto', 'Gasto'],
  ['prevGasto', 'Previsão de gasto'],
  ['lucro', 'Lucro'],
  ['prevLucro', 'Previsão de lucro'],
  ['margem', 'Margem'],
];
/** Colunas de previsão (fim do mês): fundo lilás claro, ao lado do "agora". */
const PREVISAO: Set<Col> = new Set(['prevChegou', 'prevGasto', 'prevLucro']);
const COLUNAS: Col[] = CABECALHOS.map(([c]) => c);
const LARGURAS = [150, 150, 150, 130, 140, 130, 140, 100];
const COLUNAS_NUMERICAS: Set<Col> = new Set(['chegou', 'prevChegou', 'gasto', 'prevGasto', 'lucro', 'prevLucro', 'margem']);

const SEM_FILTRO = () => Object.fromEntries(COLUNAS.map((c) => [c, null])) as Record<Col, Set<string> | null>;

const lucroDe = (l: LinhaMes) => (l.tipo === 'futuro' ? null : l.chegou - l.gasto);
const prevLucroDe = (l: LinhaMes) => l.chegouPrevisto - l.gasto - l.previsaoGasto;
const pct = (lucro: number | null, rec: number) => (lucro === null || rec <= 0 ? null : lucro / rec);
const textoPct = (v: number | null) => (v === null ? '—' : `${Math.round(v * 100)}%`);
const textoAed = (v: number | null) => (v === null ? '—' : formatAED(v));
const cor = (v: number | null) => (v === null ? 'text-ninho-cinza' : v < 0 ? 'text-red-600' : 'text-green-700');

function numero(l: LinhaMes, c: Col): number | null {
  switch (c) {
    case 'mes': return null;
    case 'chegou': return l.tipo === 'futuro' ? null : l.chegou;
    case 'prevChegou': return l.chegouPrevisto;
    case 'gasto': return l.tipo === 'futuro' ? null : l.gasto;
    case 'prevGasto': return l.gasto + l.previsaoGasto;
    case 'lucro': return lucroDe(l);
    case 'prevLucro': return prevLucroDe(l);
    case 'margem': return l.tipo === 'futuro' ? null : pct(lucroDe(l), l.chegou);
  }
}

/** Texto da célula — igual ao que aparece, para o filtro não sumir com linha. */
function colValue(l: LinhaMes, c: Col): string {
  if (c === 'mes') return l.rotulo;
  const v = numero(l, c);
  return c === 'margem' ? textoPct(v) : textoAed(v);
}

function sortValue(l: LinhaMes, c: Col): number | string {
  if (c === 'mes') return l.chave;
  return numero(l, c) ?? -Infinity;
}

export function FinanceiroMesAMes({
  meses,
  grafico,
  fatiasTotal,
  fatiasPorMes,
  mesUrl,
  notaPrevisao,
}: {
  meses: LinhaMes[];
  grafico: MesResultado[];
  fatiasTotal: FatiaGasto[];
  fatiasPorMes: Record<string, FatiaGasto[]>;
  /** Mês aberto nos cartões (?mes=), destacado na tabela. */
  mesUrl: string;
  /** Como a previsão de gasto foi feita (texto pronto do servidor). */
  notaPrevisao: string;
}) {
  const { larguras, iniciarArraste } = useLargurasColunas(LARGURAS);
  const [sort, setSort] = useState<SortState<Col> | null>(null);
  const [filtros, setFiltros] = useState<Record<Col, Set<string> | null>>(SEM_FILTRO);

  // O mês escolhido no gráfico é o filtro da coluna Mês com um valor só.
  const rotuloDe = (chave: string) => meses.find((m) => m.chave === chave)?.rotulo ?? chave;
  const selecionado =
    filtros.mes && filtros.mes.size === 1 ? meses.find((m) => filtros.mes!.has(m.rotulo))?.chave ?? null : null;

  function escolher(chave: string) {
    if (!meses.some((m) => m.chave === chave)) return;
    const rot = rotuloDe(chave);
    setFiltros((f) => ({ ...f, mes: selecionado === chave ? null : new Set([rot]) }));
  }

  const filterOptions = useMemo(() => {
    const out = {} as Record<Col, string[]>;
    for (const col of COLUNAS) {
      const vals = Array.from(new Set(meses.map((r) => colValue(r, col))));
      const porTexto = new Map(meses.map((r) => [colValue(r, col), sortValue(r, col)]));
      vals.sort((a, b) => {
        const va = porTexto.get(a) ?? '';
        const vb = porTexto.get(b) ?? '';
        return COLUNAS_NUMERICAS.has(col) ? Number(va) - Number(vb) : String(va).localeCompare(String(vb), 'pt-BR');
      });
      out[col] = vals;
    }
    return out;
  }, [meses]);

  const filtradas = useMemo(() => {
    const r = applyColumnFilters([...meses], filtros, colValue);
    if (sort) {
      r.sort((a, b) => {
        const va = sortValue(a, sort.key);
        const vb = sortValue(b, sort.key);
        const cmp = typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va).localeCompare(String(vb), 'pt-BR');
        return sort.dir === 'asc' ? cmp : -cmp;
      });
    }
    return r;
  }, [meses, filtros, sort]);

  const temFiltro = Object.values(filtros).some((v) => v !== null) || sort !== null;
  function limpar() {
    setSort(null);
    setFiltros(SEM_FILTRO());
  }

  // Total: só meses que já existem (o futuro é previsão pura).
  const reais = filtradas.filter((l) => l.tipo !== 'futuro');
  const soma = (f: (l: LinhaMes) => number) => reais.reduce((s, l) => s + f(l), 0);
  const tot = {
    chegou: soma((l) => l.chegou),
    chegouPrev: soma((l) => l.chegouPrevisto),
    gasto: soma((l) => l.gasto),
    prevGasto: soma((l) => l.gasto + l.previsaoGasto),
  };
  const totLucro = tot.chegou - tot.gasto;
  const totPrevLucro = tot.chegouPrev - tot.prevGasto;

  const paraExcel = filtradas.map((l) => ({
    Mês: l.rotulo,
    'Faturado (o que chegou)': l.tipo === 'futuro' ? '' : l.chegou,
    'Previsão de faturado': l.chegouPrevisto,
    Gasto: l.tipo === 'futuro' ? '' : l.gasto,
    'Previsão de gasto': l.gasto + l.previsaoGasto,
    Lucro: lucroDe(l) ?? '',
    'Previsão de lucro': prevLucroDe(l),
    Margem: colValue(l, 'margem'),
  }));

  const fatias = selecionado ? fatiasPorMes[selecionado] ?? [] : fatiasTotal;
  const gastoPizza = fatias.reduce((s, f) => s + f.valor, 0);

  return (
    <>
      <div className="mb-6 grid gap-4 lg:grid-cols-[1.6fr_1fr]">
        <section className="rounded-2xl border border-ninho-borda bg-white p-5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-ninho-grafite">Mês a mês: o que chegou, gasto e lucro</h2>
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
            <span className="flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: '#9F86E0' }} />Chegou</span>
            <span className="flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: 'repeating-linear-gradient(45deg,#C9B8EE 0 3px,#EDE4FB 3px 6px)' }} />Ainda vai chegar</span>
            <span className="flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: '#F3A6A6' }} />Gasto</span>
            <span className="flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: 'repeating-linear-gradient(45deg,#F3A6A6 0 3px,#FDECEC 3px 6px)' }} />Previsão de gasto</span>
            <span className="flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5 rounded-full border-2" style={{ borderColor: '#4CAF74' }} />Lucro (mês atual: previsto)</span>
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

      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-bold text-ninho-grafite">
          Mês a mês{' '}
          <span className="ml-1 rounded-pill bg-ninho-roxo-suave px-2.5 py-0.5 text-xs font-semibold text-ninho-roxo-escuro">
            {filtradas.length}
            {filtradas.length !== meses.length && ` de ${meses.length}`}
          </span>
        </h2>
        <div className="flex flex-wrap gap-2">
          {temFiltro && (
            <button
              type="button"
              onClick={limpar}
              className="rounded-pill border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-500 transition hover:bg-red-100"
            >
              ✕ Limpar
            </button>
          )}
          <ExportExcelButton rows={paraExcel} filename="ninho-mes-a-mes" sheetName="Mês a mês" />
        </div>
      </div>

      <div className="mb-2">
        <DualScrollTable minWidth={larguras.reduce((a, b) => a + b, 0)}>
          <colgroup>
            {larguras.map((w, i) => (
              <col key={i} style={{ width: w }} />
            ))}
          </colgroup>
          <thead>
            <tr className="border-b-2 border-ninho-borda text-left text-xs font-medium text-ninho-cinza">
              {CABECALHOS.map(([col, label], i) => (
                <ThSort
                  key={col}
                  col={col}
                  onResize={(e) => iniciarArraste(e, i)}
                  label={label}
                  className={PREVISAO.has(col) ? 'bg-[#FAF7FE] text-ninho-roxo-escuro' : ''}
                  filterOptions={filterOptions[col]}
                  filterSelected={filtros[col]}
                  onFilterChange={(v) => setFiltros((p) => ({ ...p, [col]: v }))}
                  sort={sort}
                  onSort={(k) => setSort((prev) => nextSort(prev, k))}
                />
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-ninho-borda [&>tr>td]:overflow-hidden [&>tr>td]:text-ellipsis">
            {filtradas.length === 0 && (
              <tr>
                <td colSpan={CABECALHOS.length} className="p-6 text-center text-ninho-cinza">
                  Nenhum mês com esses filtros.
                </td>
              </tr>
            )}
            {filtradas.map((l) => {
              const lucro = lucroDe(l);
              const prevLucro = prevLucroDe(l);
              const destaque = l.chave === mesUrl;
              return (
                <tr key={l.chave} className={`hover:bg-ninho-nuvem ${destaque ? 'bg-[#FAF7FE]' : ''} ${l.tipo === 'futuro' ? 'italic' : ''}`}>
                  <td className="whitespace-nowrap p-3 font-medium text-ninho-grafite">
                    {l.tipo === 'futuro' ? (
                      <span>{l.rotulo} <span className="text-xs font-normal text-ninho-cinza">· previsão</span></span>
                    ) : (
                      <Link href={`?mes=${l.chave}`} className="hover:underline">
                        <span className={destaque ? 'font-bold' : ''}>{l.rotulo}</span>
                        {l.tipo === 'atual' && <span className="text-xs font-normal text-ninho-cinza"> · até hoje</span>}
                      </Link>
                    )}
                  </td>
                  <td className="whitespace-nowrap p-3">{colValue(l, 'chegou')}</td>
                  <td className="whitespace-nowrap bg-[#FAF7FE] p-3 font-semibold text-ninho-roxo-escuro">{colValue(l, 'prevChegou')}</td>
                  <td className="whitespace-nowrap p-3">{colValue(l, 'gasto')}</td>
                  <td className="whitespace-nowrap bg-[#FAF7FE] p-3 font-semibold">{colValue(l, 'prevGasto')}</td>
                  <td className={`whitespace-nowrap p-3 ${cor(lucro)}`}>{colValue(l, 'lucro')}</td>
                  <td className={`whitespace-nowrap bg-[#FAF7FE] p-3 font-semibold ${cor(prevLucro)}`}>{colValue(l, 'prevLucro')}</td>
                  <td className={`whitespace-nowrap p-3 ${cor(lucro)}`}>{colValue(l, 'margem')}</td>
                </tr>
              );
            })}
          </tbody>
          {reais.length > 0 && (
            <tfoot>
              <tr className="border-t-2 border-ninho-borda bg-ninho-nuvem font-bold">
                <td className="p-3 text-xs uppercase text-ninho-cinza">
                  Total{reais.length > 1 && reais.length !== meses.filter((m) => m.tipo !== 'futuro').length ? ` (${reais.length} meses)` : ''}
                </td>
                <td className="whitespace-nowrap p-3">{formatAED(tot.chegou)}</td>
                <td className="whitespace-nowrap p-3 text-ninho-roxo-escuro">{formatAED(tot.chegouPrev)}</td>
                <td className="whitespace-nowrap p-3">{formatAED(tot.gasto)}</td>
                <td className="whitespace-nowrap p-3">{formatAED(tot.prevGasto)}</td>
                <td className={`whitespace-nowrap p-3 ${cor(totLucro)}`}>{formatAED(totLucro)}</td>
                <td className={`whitespace-nowrap p-3 ${cor(totPrevLucro)}`}>{formatAED(totPrevLucro)}</td>
                <td className={`whitespace-nowrap p-3 ${cor(totLucro)}`}>{textoPct(pct(totLucro, tot.chegou))}</td>
              </tr>
            </tfoot>
          )}
        </DualScrollTable>
      </div>
      <p className="mb-6 text-xs text-ninho-cinza">{notaPrevisao}</p>
    </>
  );
}
