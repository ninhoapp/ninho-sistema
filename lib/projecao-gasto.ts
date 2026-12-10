/**
 * Previsão de gasto dos anúncios até o fim do mês (regra do dono, 10/12/2026).
 *
 * Média por dia de cada anúncio = o que já foi lançado no mês ÷ os dias que
 * já passaram (o de hoje não conta: no dia 11, passaram 10 dias). No dia 1
 * ainda não passou nenhum dia, então vale a média do mês anterior.
 *
 * Previsão = média por dia × os dias que faltam depois de hoje. No último dia
 * do mês não falta nenhum: a previsão é zero.
 *
 * Tudo em AED (Despesas é em AED). Usada em Faturamento e lucro e em Despesas,
 * para as duas telas darem o mesmo número.
 */

import type { Cost } from '@/lib/painel/store';
import { canalDoCusto } from '@/lib/metrics';

export type CanalAnuncio = 'apple' | 'meta';

export const NOME_CANAL: Record<CanalAnuncio, string> = { apple: 'Apple Ads', meta: 'Meta Ads' };

export interface RitmoCanal {
  id: CanalAnuncio;
  nome: string;
  /** Já lançado no mês, AED. */
  lancado: number;
  /** Média por dia usada na previsão, AED. */
  porDia: number;
  /** De onde saiu a média, para a tela explicar. */
  base: string;
}

export interface RitmoDeGasto {
  diasNoMes: number;
  diasPassados: number;
  diasRestantes: number;
  canais: RitmoCanal[];
  /** Soma das médias por dia, AED. */
  porDia: number;
  /** Quanto ainda deve sair até o fim do mês, AED. */
  previsaoRestante: number;
}

export function diasDoMes(mes: string): number {
  const [ano, m] = mes.split('-').map(Number);
  return new Date(Date.UTC(ano, m, 0)).getUTCDate();
}

export function mesAnterior(mes: string): string {
  const [ano, m] = mes.split('-').map(Number);
  return m === 1 ? `${ano - 1}-12` : `${ano}-${String(m - 1).padStart(2, '0')}`;
}

export function mesSeguinte(mes: string): string {
  const [ano, m] = mes.split('-').map(Number);
  return m === 12 ? `${ano + 1}-01` : `${ano}-${String(m + 1).padStart(2, '0')}`;
}

export function ehAnuncioDo(canal: CanalAnuncio) {
  return (c: Cost) => c.category === 'marketing' && canalDoCusto(c) === canal;
}

function lancadoNoMes(custos: Cost[], mes: string, canal: CanalAnuncio): number {
  const doCanal = ehAnuncioDo(canal);
  return custos
    .filter((c) => c.ref_month.slice(0, 7) === mes && doCanal(c))
    .reduce((s, c) => s + Number(c.amount), 0);
}

/**
 * Ritmo do mês `mes` visto no dia `hoje` (yyyy-mm-dd, fuso do painel).
 * Mês já fechado: nada falta. Mês futuro: usa a média do mês de `hoje`.
 */
export function ritmoDeGasto(custos: Cost[], mes: string, hoje: string): RitmoDeGasto {
  const diasNoMes = diasDoMes(mes);
  const mesHoje = hoje.slice(0, 7);
  const dia = Number(hoje.slice(8, 10));
  const futuro = mes > mesHoje;
  const diasPassados = mes < mesHoje ? diasNoMes : mes === mesHoje ? dia - 1 : 0;
  const diasRestantes = mes < mesHoje ? 0 : mes === mesHoje ? diasNoMes - dia : diasNoMes;

  const canais = (['apple', 'meta'] as CanalAnuncio[]).map((id): RitmoCanal => {
    const lancado = futuro ? 0 : lancadoNoMes(custos, mes, id);
    // Base da média: o próprio mês (dias que já passaram) ou, se ainda não
    // passou nenhum, o mês anterior inteiro. Mês futuro: o ritmo de hoje.
    const ref = futuro ? ritmoDeGasto(custos, mesHoje, hoje).canais.find((c) => c.id === id) : null;
    if (ref) return { id, nome: NOME_CANAL[id], lancado, porDia: ref.porDia, base: ref.base };
    if (diasPassados > 0) {
      return {
        id, nome: NOME_CANAL[id], lancado,
        porDia: lancado / diasPassados,
        base: `Média do mês: lançado ÷ ${diasPassados} ${diasPassados === 1 ? 'dia' : 'dias'}`,
      };
    }
    const ant = mesAnterior(mes);
    return {
      id, nome: NOME_CANAL[id], lancado,
      porDia: lancadoNoMes(custos, ant, id) / diasDoMes(ant),
      base: 'Média do mês anterior (dia 1, ainda sem dia fechado)',
    };
  });
  const porDia = canais.reduce((s, c) => s + c.porDia, 0);
  return { diasNoMes, diasPassados, diasRestantes, canais, porDia, previsaoRestante: porDia * diasRestantes };
}
