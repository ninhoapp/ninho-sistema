'use client';

import { useMemo, useState } from 'react';
import type { ConversaoDoDia } from '@/lib/metrics';
import { VerticalBarChart } from '@/components/admin/VerticalBarChart';

/** Abaixo disto a taxa oscila muito de um período para o outro. */
const BASE_MINIMA = 30;
const QUINZENAS_NO_GRAFICO = 8;
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

interface Faixa {
  de: string;
  ate: string;
}

function somar(dias: ConversaoDoDia[], f: Faixa) {
  let assinantes = 0;
  let naoAssinaram = 0;
  for (const d of dias) {
    if (d.dia < f.de || d.dia > f.ate) continue;
    assinantes += d.assinantes;
    naoAssinaram += d.naoAssinaram;
  }
  const base = assinantes + naoAssinaram;
  return { assinantes, base, taxa: base > 0 ? (assinantes / base) * 100 : null };
}

const pct = (v: number) => `${v.toFixed(1).replace('.', ',')}%`;
const dataBR = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const ultimoDiaDoMes = (ano: number, mes: number) => new Date(Date.UTC(ano, mes, 0)).getUTCDate();
const dois = (n: number) => String(n).padStart(2, '0');

/** Quinzena que contém o dia: 1–15 ou 16–fim do mês. */
function quinzenaDe(iso: string): Faixa & { label: string } {
  const ano = Number(iso.slice(0, 4));
  const mes = Number(iso.slice(5, 7));
  const primeira = Number(iso.slice(8, 10)) <= 15;
  const ym = `${ano}-${dois(mes)}`;
  return primeira
    ? { de: `${ym}-01`, ate: `${ym}-15`, label: `1ª ${MESES[mes - 1]}` }
    : { de: `${ym}-16`, ate: `${ym}-${dois(ultimoDiaDoMes(ano, mes))}`, label: `2ª ${MESES[mes - 1]}` };
}

function quinzenaAnterior(f: Faixa): string {
  const d = new Date(`${f.de}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

export function ConversaoPorPeriodo({
  dias,
  hoje,
  taxaGeral,
}: {
  dias: ConversaoDoDia[];
  /** Hoje no fuso de Dubai, AAAA-MM-DD. */
  hoje: string;
  taxaGeral: number;
}) {
  const primeiroDia = dias[0]?.dia ?? hoje;
  const ano = Number(hoje.slice(0, 4));
  const mes = Number(hoje.slice(5, 7));
  const mesAtual = `${ano}-${dois(mes)}`;
  const anoAnt = mes === 1 ? ano - 1 : ano;
  const mesAnt = mes === 1 ? 12 : mes - 1;
  const mesPassado = `${anoAnt}-${dois(mesAnt)}`;
  const trintaDias = new Date(`${hoje}T00:00:00Z`);
  trintaDias.setUTCDate(trintaDias.getUTCDate() - 29);

  const atalhos: (Faixa & { label: string })[] = [
    { label: 'Este mês', de: `${mesAtual}-01`, ate: hoje },
    { label: 'Mês passado', de: `${mesPassado}-01`, ate: `${mesPassado}-${dois(ultimoDiaDoMes(anoAnt, mesAnt))}` },
    { label: 'Últimos 30 dias', de: trintaDias.toISOString().slice(0, 10), ate: hoje },
    { label: 'Desde o início', de: primeiroDia, ate: hoje },
  ];

  const [faixa, setFaixa] = useState<Faixa>(atalhos[1]);
  const r = useMemo(() => somar(dias, faixa), [dias, faixa]);

  // Últimas quinzenas até a de hoje, da mais antiga para a mais nova.
  const quinzenas = useMemo(() => {
    const lista: (Faixa & { label: string })[] = [];
    let q = quinzenaDe(hoje);
    while (lista.length < QUINZENAS_NO_GRAFICO && q.ate >= primeiroDia) {
      lista.unshift(q);
      q = quinzenaDe(quinzenaAnterior(q));
    }
    return lista.map((q) => ({ ...q, ...somar(dias, q) }));
  }, [dias, hoje, primeiroDia]);

  const selecionada = quinzenas.findIndex((q) => q.de === faixa.de && q.ate === faixa.ate);
  const invertida = faixa.de > faixa.ate;

  return (
    <div className="rounded-2xl border border-ninho-borda bg-white p-5">
      <h2 className="text-base font-bold text-ninho-grafite">Taxa de conversão por período</h2>
      <p className="mb-4 mt-1 text-xs text-ninho-cinza">
        Escolha as datas: entra quem teve o <strong>teste grátis terminado</strong> nesse período,
        ou seja, quem chegou na hora de decidir. A taxa mostra quantos desses assinaram. Serve para
        comparar antes e depois de uma mudança.
      </p>

      <div className="mb-4 flex flex-wrap items-end gap-2">
        {atalhos.map((a) => {
          const ativo = a.de === faixa.de && a.ate === faixa.ate;
          return (
            <button
              key={a.label}
              type="button"
              onClick={() => setFaixa({ de: a.de, ate: a.ate })}
              className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                ativo
                  ? 'border-ninho-roxo-escuro bg-ninho-roxo-escuro text-white'
                  : 'border-ninho-borda text-ninho-grafite hover:bg-ninho-nuvem'
              }`}
            >
              {a.label}
            </button>
          );
        })}
        <label className="ml-auto flex flex-col text-[11px] font-semibold text-ninho-cinza">
          De
          <input
            type="date"
            value={faixa.de}
            max={hoje}
            onChange={(e) => e.target.value && setFaixa((f) => ({ ...f, de: e.target.value }))}
            className="mt-0.5 rounded-lg border border-ninho-borda px-2 py-1 text-sm text-ninho-grafite"
          />
        </label>
        <label className="flex flex-col text-[11px] font-semibold text-ninho-cinza">
          Até
          <input
            type="date"
            value={faixa.ate}
            max={hoje}
            onChange={(e) => e.target.value && setFaixa((f) => ({ ...f, ate: e.target.value }))}
            className="mt-0.5 rounded-lg border border-ninho-borda px-2 py-1 text-sm text-ninho-grafite"
          />
        </label>
      </div>

      <div className="mb-6 grid gap-4 sm:grid-cols-[auto_1fr] sm:items-center">
        <div className="rounded-2xl bg-ninho-nuvem px-6 py-4 text-center">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-ninho-cinza">
            {dataBR(faixa.de)} a {dataBR(faixa.ate)}
          </p>
          <p className="mt-1 text-4xl font-bold text-ninho-grafite">
            {invertida || r.taxa === null ? '—' : pct(r.taxa)}
          </p>
        </div>
        <div className="space-y-1 text-sm text-ninho-grafite">
          {invertida ? (
            <p>A data &quot;De&quot; está depois da data &quot;Até&quot;.</p>
          ) : r.taxa === null ? (
            <p>Ninguém terminou o teste nesse período.</p>
          ) : (
            <>
              <p>
                <strong>{r.assinantes}</strong> assinaram de <strong>{r.base}</strong> que terminaram
                o teste no período.
              </p>
              <p className="text-ninho-cinza">
                Taxa geral (desde o início): {pct(taxaGeral)} ·{' '}
                <span
                  className={
                    r.taxa - taxaGeral >= 0 ? 'font-semibold text-state-success' : 'font-semibold text-red-600'
                  }
                >
                  {r.taxa - taxaGeral >= 0 ? '+' : ''}
                  {(r.taxa - taxaGeral).toFixed(1).replace('.', ',')} ponto
                  {Math.abs(r.taxa - taxaGeral) >= 2 ? 's' : ''}
                </span>
              </p>
            </>
          )}
          {!invertida && r.taxa !== null && r.base < BASE_MINIMA && (
            <p className="text-xs text-amber-700">
              Poucos casos ({r.base}): uma ou duas assinaturas mudam muito a taxa.
            </p>
          )}
        </div>
      </div>

      <h3 className="mb-2 text-sm font-bold text-ninho-grafite">Por quinzena (fim do teste)</h3>
      <VerticalBarChart
        data={quinzenas.map((q, i) => ({
          label: q.label,
          value: q.taxa ?? 0,
          color: '#59B287',
          highlight: i === quinzenas.length - 1,
        }))}
        formatValue={(v) => (v > 0 ? pct(v) : '—')}
        selecionada={selecionada >= 0 ? selecionada : null}
        onBarClick={(i) => {
          const q = quinzenas[i];
          setFaixa(i === selecionada ? atalhos[1] : { de: q.de, ate: q.ate });
        }}
      />
      <div className="mt-1 flex gap-1 px-3 sm:gap-3 sm:px-5">
        {quinzenas.map((q) => (
          <p key={q.de} className="min-w-0 flex-1 text-center text-[10px] text-ninho-cinza">
            {q.base > 0 ? `${q.assinantes}/${q.base}` : '—'}
          </p>
        ))}
      </div>
      <p className="mt-2 text-xs text-ninho-cinza">
        1ª = dias 1 a 15, 2ª = dia 16 ao fim do mês. Embaixo de cada barra: assinaram / terminaram o
        teste. Tracejada = quinzena de hoje, ainda em andamento. Clique numa barra para ver o
        detalhe dela acima. Mesma regra da taxa geral: só bebês com 4+ dias de vida, sem plano
        herdado; assinante é quem assina hoje (quem assinou e cancelou conta como não assinou).
      </p>
    </div>
  );
}
