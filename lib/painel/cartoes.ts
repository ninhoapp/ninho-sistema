/**
 * Mês de cada despesa. Sem import de servidor: a tela de Despesas usa a mesma
 * conta para mostrar "entra em dezembro" antes de lançar.
 *
 * Regra do dono (09/12/2026, migration 00209 do Ninho-expo), para TODA
 * despesa e todas as datas, sem cartão e sem dia de fechamento:
 *   • cobrado do dia 1 ao 27 → é daquele mês;
 *   • cobrado do dia 28 em diante → é do mês seguinte.
 * Ex.: dezembro vai de 28/11 a 27/12. O cartão não conta mais (o dono paga
 * pela data de vencimento); as tabelas de cartão ficam no banco só como
 * histórico. O banco faz a mesma conta (public.mes_da_despesa); mudou aqui,
 * mude lá.
 */

export const ULTIMO_DIA_DO_MES = 27;

/** Mês (yyyy-mm) de uma despesa cobrada no dia `dia` (yyyy-mm-dd): até o dia 27 é do mês, 28 em diante do seguinte. */
export function mesDaDespesa(dia: string): string {
  const [y, m, d] = dia.split('-').map(Number);
  if (d <= ULTIMO_DIA_DO_MES) return `${y}-${String(m).padStart(2, '0')}`;
  const ny = m === 12 ? y + 1 : y;
  const nm = m === 12 ? 1 : m + 1;
  return `${ny}-${String(nm).padStart(2, '0')}`;
}

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

/** "2026-12" → "dezembro de 2026". */
export function nomeMes(mes: string): string {
  const [y, m] = mes.split('-').map(Number);
  return `${MESES[m - 1]} de ${y}`;
}
