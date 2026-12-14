/**
 * Lê TODAS as linhas de uma consulta, de 1.000 em 1.000.
 *
 * O PostgREST do Supabase devolve no máximo 1.000 linhas por pedido, sem
 * avisar. Sem paginar, qualquer contagem trava em 1.000 (foi o que aconteceu
 * com "total de usuários" em out/2026, quando a base passou de 1.000 contas).
 *
 * A consulta precisa de uma ordem estável (ex.: `.order('id')`), senão a
 * mesma linha pode cair em duas páginas e outra em nenhuma.
 */
type Pagina<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>;

export async function lerTudo<T>(
  nome: string,
  pagina: (de: number, ate: number) => Pagina<T>,
): Promise<{ data: T[]; error: { message: string } | null }> {
  const out: T[] = [];
  const tam = 1000;
  const t0 = Date.now();
  for (let de = 0; de < 500_000; de += tam) {
    const { data, error } = await pagina(de, de + tam - 1);
    if (error) {
      console.error(`[painel] ${nome} falhou:`, error.message);
      return { data: out, error };
    }
    out.push(...(data ?? []));
    if (!data || data.length < tam) break;
  }
  // Tempo de cada leitura nos logs da Vercel (lentidão de Usuários ativos, 14/12/2026).
  anotarTempo(`${nome} ${Date.now() - t0}ms ${out.length} linhas`);
  return { data: out, error: null };
}

/** Tempos das leituras da última visita (medição da lentidão, 14/12/2026).
 *  Usuários ativos escreve isto num campo escondido para o admin ler. */
export const TEMPOS: string[] = [];
export function anotarTempo(t: string) {
  console.log(`[painel:tempo] ${t}`);
  TEMPOS.push(t);
  if (TEMPOS.length > 80) TEMPOS.splice(0, TEMPOS.length - 80);
}
export function iniciarTempos(): number {
  TEMPOS.length = 0;
  return Date.now();
}
