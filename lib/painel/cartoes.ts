/**
 * Mês de cada despesa. Sem import de servidor: a tela de Despesas usa a mesma
 * conta para mostrar "entra em dezembro" antes de lançar.
 *
 * Regra do dono (09/12/2026, migration 00214 do Ninho-expo): MÊS CALENDÁRIO,
 * igual ao faturamento. Cobrado de 1 a 31/12 é de dezembro. Sem cartão e sem
 * dia de fechamento (o ciclo de 28 a 27 da 00209 durou um dia). O banco faz a
 * mesma conta (public.mes_da_despesa); mudou aqui, mude lá.
 */

/** Mês (yyyy-mm) de uma despesa cobrada no dia `dia` (yyyy-mm-dd). */
export function mesDaDespesa(dia: string): string {
  return dia.slice(0, 7);
}

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

/** "2026-12" → "dezembro de 2026". */
export function nomeMes(mes: string): string {
  const [y, m] = mes.split('-').map(Number);
  return `${MESES[m - 1]} de ${y}`;
}
