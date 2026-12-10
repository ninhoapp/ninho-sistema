'use client';

/**
 * Despesas · quanto o mês vai fechar (dono, 10/12/2026). O dono põe quanto
 * está gastando por dia em cada anúncio (vem preenchido com a média real) e
 * marca se os fixos entram; a conta mostra o total do mês na hora.
 */

import { useState } from 'react';
import { formatAED } from '@/lib/cambio';

export interface CanalProjecao {
  id: string;
  nome: string;
  cor: string;
  /** Já lançado no mês, AED. */
  lancado: number;
  /** Média por dia sugerida (AED), e de onde ela veio. */
  porDia: number;
  origemMedia: string;
}

export function DespesasProjecao({
  canais,
  fixos,
  outros,
  diasRestantes,
  rotuloMes,
}: {
  canais: CanalProjecao[];
  /** Fixos lançados para o mês (servidor, e-mail, assinaturas), AED. */
  fixos: number;
  /** O resto já lançado no mês que não é anúncio nem fixo, AED. */
  outros: number;
  diasRestantes: number;
  rotuloMes: string;
}) {
  const [porDia, setPorDia] = useState<Record<string, string>>(
    Object.fromEntries(canais.map((c) => [c.id, c.porDia.toFixed(2)])),
  );
  const [comFixos, setComFixos] = useState(true);

  const num = (v: string) => {
    const n = Number(v.replace(',', '.'));
    return Number.isFinite(n) && n >= 0 ? n : 0;
  };
  const linhas = canais.map((c) => {
    const dia = num(porDia[c.id] ?? '0');
    return { ...c, dia, falta: dia * diasRestantes, fim: c.lancado + dia * diasRestantes };
  });
  const anuncios = linhas.reduce((s, l) => s + l.fim, 0);
  const total = anuncios + outros + (comFixos ? fixos : 0);
  const porDiaTotal = linhas.reduce((s, l) => s + l.dia, 0);

  return (
    <section className="rounded-2xl border border-ninho-roxo bg-ninho-roxo-suave/40 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-ninho-grafite">Quanto {rotuloMes} vai fechar</h2>
          <p className="text-xs text-ninho-cinza">
            Gasto por dia de cada anúncio × {diasRestantes} {diasRestantes === 1 ? 'dia que falta' : 'dias que faltam'}, mais o que já foi lançado.
            Mude o valor por dia para simular.
          </p>
        </div>
        <div className="text-right">
          <p className="text-xs uppercase tracking-wide text-ninho-cinza">Fecha o mês em</p>
          <p className="text-3xl font-bold text-ninho-roxo-escuro">{formatAED(total)}</p>
          <p className="text-xs text-ninho-cinza">{formatAED(porDiaTotal)} por dia em anúncios</p>
        </div>
      </div>

      <div className="mt-4 overflow-x-auto rounded-xl border border-ninho-borda bg-white">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-ninho-borda text-[11px] uppercase tracking-wide text-ninho-cinza">
              <th className="px-3 py-2 text-left font-medium">Anúncio</th>
              <th className="px-3 py-2 text-right font-medium">Já lançado</th>
              <th className="px-3 py-2 text-right font-medium">Por dia (AED)</th>
              <th className="px-3 py-2 text-right font-medium">Até o fim do mês</th>
              <th className="px-3 py-2 text-right font-medium">Fecha em</th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => (
              <tr key={l.id} className="border-b border-ninho-borda">
                <td className="px-3 py-2">
                  <span className="flex items-center gap-2">
                    <i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: l.cor }} />
                    {l.nome}
                  </span>
                  <span className="block text-[11px] text-ninho-cinza">{l.origemMedia}</span>
                </td>
                <td className="px-3 py-2 text-right">{formatAED(l.lancado)}</td>
                <td className="px-3 py-2 text-right">
                  <input
                    inputMode="decimal"
                    value={porDia[l.id] ?? ''}
                    onChange={(e) => setPorDia((p) => ({ ...p, [l.id]: e.target.value }))}
                    className="w-24 rounded-lg border border-ninho-borda px-2 py-1 text-right text-sm outline-none focus:border-ninho-roxo"
                  />
                </td>
                <td className="px-3 py-2 text-right text-ninho-cinza">+ {formatAED(l.falta)}</td>
                <td className="px-3 py-2 text-right font-semibold">{formatAED(l.fim)}</td>
              </tr>
            ))}
            {outros > 0 && (
              <tr className="border-b border-ninho-borda">
                <td className="px-3 py-2">Outros já lançados (vídeo, uso variável)</td>
                <td className="px-3 py-2 text-right">{formatAED(outros)}</td>
                <td className="px-3 py-2" />
                <td className="px-3 py-2" />
                <td className="px-3 py-2 text-right font-semibold">{formatAED(outros)}</td>
              </tr>
            )}
            <tr className="border-b border-ninho-borda">
              <td className="px-3 py-2" colSpan={4}>
                <label className="flex cursor-pointer items-center gap-2">
                  <input type="checkbox" checked={comFixos} onChange={(e) => setComFixos(e.target.checked)} className="accent-ninho-roxo" />
                  Somar os fixos do mês (servidor, e-mail, assinaturas)
                </label>
              </td>
              <td className={`px-3 py-2 text-right font-semibold ${comFixos ? '' : 'text-ninho-cinza line-through'}`}>{formatAED(fixos)}</td>
            </tr>
            <tr className="font-bold">
              <td className="px-3 py-2" colSpan={4}>Total do mês</td>
              <td className="px-3 py-2 text-right text-ninho-roxo-escuro">{formatAED(total)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  );
}
