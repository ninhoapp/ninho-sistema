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

/** Páginas pedidas ao mesmo tempo. Uma por vez, `usuarios_admin` (3.350
 *  contas = 4 páginas) levava 4 s em Usuários ativos (medido em 14/12/2026). */
const EM_PARALELO = 4;

export async function lerTudo<T>(
  nome: string,
  pagina: (de: number, ate: number) => Pagina<T>,
): Promise<{ data: T[]; error: { message: string } | null }> {
  const out: T[] = [];
  const tam = 1000;
  const t0 = Date.now();
  const fim = () => anotarTempo(`${nome} ${Date.now() - t0}ms ${out.length}`);
  // A 1ª página sozinha: tabela pequena (a maioria) custa um pedido só.
  const primeira = await pagina(0, tam - 1);
  if (primeira.error) {
    console.error(`[painel] ${nome} falhou:`, primeira.error.message);
    return { data: out, error: primeira.error };
  }
  out.push(...(primeira.data ?? []));
  if (!primeira.data || primeira.data.length < tam) return (fim(), { data: out, error: null });
  for (let de = tam; de < 500_000; de += tam * EM_PARALELO) {
    // Pede uma leva de páginas juntas; a ordem estável garante que cada linha
    // cai numa página só. Para na primeira página incompleta.
    const leva = await Promise.all(
      Array.from({ length: EM_PARALELO }, (_, k) => pagina(de + k * tam, de + (k + 1) * tam - 1)),
    );
    for (const { data, error } of leva) {
      if (error) {
        console.error(`[painel] ${nome} falhou:`, error.message);
        return { data: out, error };
      }
      out.push(...(data ?? []));
      if (!data || data.length < tam) return (fim(), { data: out, error: null });
    }
  }
  return { data: out, error: null };
}

// MEDIÇÃO PROVISÓRIA (14/12/2026) — sai no próximo commit.
export const TEMPOS: string[] = [];
export function anotarTempo(t: string) {
  TEMPOS.push(t);
  if (TEMPOS.length > 80) TEMPOS.splice(0, TEMPOS.length - 80);
}
export function iniciarTempos(): number {
  TEMPOS.length = 0;
  return Date.now();
}
