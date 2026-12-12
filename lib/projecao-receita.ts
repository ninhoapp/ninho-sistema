/**
 * Projeção de faturamento (pedido do dono, 09/12/2026): o que ainda vai
 * entrar, dia a dia, se ninguém cancelar.
 *
 *  • Renovação: quem é assinante hoje e renova no período (mesma derivação
 *    de `mesesComCobranca`: primeira compra + um ciclo de cada vez).
 *  • Cartão na loja: quem está nos dias grátis da loja com o cartão e ainda
 *    não cancelou. A 1ª cobrança é no fim dos dias grátis (`testeLojaAte`);
 *    se for mensal, as renovações seguintes dentro do período também entram.
 *
 * Quem cancela o teste ou tira o cartão sai de `emTesteLoja`, e quem cancela
 * a assinatura deixa de ser pagante: a projeção se atualiza sozinha.
 * Server-only, sem I/O.
 */
import type { AppUser } from '@/lib/app-users';
import { cicloDoUsuario, isPagante, priceForUser, tierDoUsuario } from '@/lib/metrics';
import { liquido, precoDe, type Loja } from '@/lib/precos';

export type TipoPrevisto = 'renovacao' | 'cartao';

export interface CobrancaPrevista {
  /** yyyy-mm-dd, no fuso do painel. */
  dia: string;
  bruto: number;
  liquido: number;
  tipo: TipoPrevisto;
}

const TZ = 'Asia/Dubai';

/** Data (yyyy-mm-dd) de um instante no fuso do painel (o mesmo de dashboard-charts). */
export function diaNoPainel(d: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

function proxima(d: Date, anual: boolean): Date {
  const n = new Date(d);
  if (anual) n.setFullYear(n.getFullYear() + 1);
  else n.setMonth(n.getMonth() + 1);
  return n;
}

/**
 * Cobranças previstas com instante em (desde, ate]. `desde` normalmente é
 * agora: o que já foi cobrado está em `receitaBrutaDoMes`.
 */
export function cobrancasPrevistas(
  users: AppUser[],
  desde: Date,
  ate: Date,
  lojaDe: (u: AppUser) => Loja,
): CobrancaPrevista[] {
  const out: CobrancaPrevista[] = [];
  const t0 = desde.getTime();
  const t1 = ate.getTime();
  const push = (u: AppUser, quando: Date, bruto: number, tipo: TipoPrevisto) => {
    out.push({ dia: diaNoPainel(quando), bruto, liquido: liquido(bruto, lojaDe(u)), tipo });
  };

  for (const u of users) {
    if (u.contaDoDono) continue;
    const anual = cicloDoUsuario(u) === 'anual';

    if (isPagante(u) && u.assinouEm) {
      const preco = priceForUser(u);
      let d = new Date(u.assinouEm);
      for (let i = 0; i < 240 && d.getTime() <= t1; i++) {
        if (d.getTime() > t0) push(u, d, preco, 'renovacao');
        d = proxima(d, anual);
      }
      continue;
    }

    if (u.emTesteLoja && u.testeLojaAte) {
      // Assina no fim dos dias grátis: preço de tabela daquele dia.
      const preco = precoDe(tierDoUsuario(u), cicloDoUsuario(u), new Date(u.testeLojaAte).toISOString(), u.ofertaUnica);
      let d = new Date(u.testeLojaAte);
      // Já passou do fim e ainda não virou pagante: a loja cobra a qualquer
      // momento, conta como agora.
      if (d.getTime() <= t0) d = new Date(t0 + 1);
      for (let i = 0; i < 240 && d.getTime() <= t1; i++) {
        push(u, d, preco, i === 0 ? 'cartao' : 'renovacao');
        d = proxima(d, anual);
      }
    }
  }
  return out.sort((a, b) => a.dia.localeCompare(b.dia));
}

/** Soma por tipo. */
export function somaPrevista(lista: CobrancaPrevista[]) {
  const soma = (t?: TipoPrevisto) => {
    const l = t ? lista.filter((c) => c.tipo === t) : lista;
    return {
      bruto: l.reduce((s, c) => s + c.bruto, 0),
      liquido: l.reduce((s, c) => s + c.liquido, 0),
      cobrancas: l.length,
    };
  };
  return { total: soma(), renovacao: soma('renovacao'), cartao: soma('cartao') };
}
