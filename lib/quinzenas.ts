/** Quinzenas do painel: 1ª = dias 1 a 15, 2ª = dia 16 ao fim do mês. Datas AAAA-MM-DD. */
import type { ConversaoDoDia } from '@/lib/metrics';

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

export interface Faixa {
  de: string;
  ate: string;
}

export const dois = (n: number) => String(n).padStart(2, '0');
export const ultimoDiaDoMes = (ano: number, mes: number) => new Date(Date.UTC(ano, mes, 0)).getUTCDate();

/** Quinzena que contém o dia. */
export function quinzenaDe(iso: string): Faixa & { label: string } {
  const ano = Number(iso.slice(0, 4));
  const mes = Number(iso.slice(5, 7));
  const primeira = Number(iso.slice(8, 10)) <= 15;
  const ym = `${ano}-${dois(mes)}`;
  return primeira
    ? { de: `${ym}-01`, ate: `${ym}-15`, label: `1ª ${MESES[mes - 1]}` }
    : { de: `${ym}-16`, ate: `${ym}-${dois(ultimoDiaDoMes(ano, mes))}`, label: `2ª ${MESES[mes - 1]}` };
}

/** Dia anterior ao começo da faixa (para andar uma quinzena para trás). */
export function diaAntes(f: Faixa): string {
  const d = new Date(`${f.de}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

/** As últimas `n` quinzenas até a de hoje, da mais antiga para a mais nova. */
export function ultimasQuinzenas(hoje: string, n: number, primeiroDia = '0000-00-00') {
  const lista: (Faixa & { label: string })[] = [];
  let q = quinzenaDe(hoje);
  while (lista.length < n && q.ate >= primeiroDia) {
    lista.unshift(q);
    q = quinzenaDe(diaAntes(q));
  }
  return lista;
}

/** Soma os dias da faixa: assinaram ÷ decidiram (taxa da Visão geral). */
export function somarConversao(dias: ConversaoDoDia[], f: Faixa) {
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
