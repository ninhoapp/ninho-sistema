/**
 * País de uma conta, pelo fuso que o celular declarou no cadastro
 * (`profiles.timezone`).
 *
 * Antes daqui só saíam três respostas — Brasil, EUA e "Outro" — e por isso
 * quem mora fora desses dois aparecia no painel sem país nenhum (dono,
 * 05/12/2026). O dado do fuso sempre foi bom: 3034 de 3034 contas têm fuso
 * e todas as que caíam em "Outro" tinham fuso de um país de verdade
 * (conferido no banco em 05/12/2026). O que escondia o país era o rótulo.
 *
 * Agora devolve o país de verdade, de qualquer lugar do mundo, pelo mapa
 * completo da tzdata em `fusos-paises.ts`.
 *
 * O que isto NÃO é: a loja em que a pessoa compra. A `country_or_region` do
 * Apple Ads é a vitrine da App Store, não onde o celular está — conferido em
 * 05/12/2026: das 904 contas com país da Apple, 893 batem com o fuso e as 6
 * que a Apple chama de "US" têm o celular em `Asia/Dubai`. As duas perguntas
 * são diferentes; o painel mostra as duas em colunas separadas e nenhuma
 * sobrescreve a outra.
 */
import { PAIS_POR_FUSO } from './fusos-paises';

/** Nome do país em português. Texto livre: vem do Intl, não de uma lista nossa. */
export type Pais = string;

export type PaisInfo = {
  /** ISO 3166-1 alfa-2, ex. 'BR'. */
  iso: string;
  /** Nome em pt-BR, ex. 'Emirados Árabes Unidos'. */
  nome: string;
  /** Bandeira em emoji, ex. '🇦🇪'. Fora do painel: o Windows do dono não
   *  desenha emoji de bandeira, então a tabela mostra só o nome. */
  bandeira: string;
};

const nomes = new Intl.DisplayNames(['pt-BR'], { type: 'region' });
const cache = new Map<string, PaisInfo>();

/** Bandeira em emoji a partir do ISO (dois indicadores regionais). */
function bandeira(iso: string): string {
  return String.fromCodePoint(
    ...[...iso.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65),
  );
}

export function paisDoIso(iso: string | null | undefined): PaisInfo | null {
  if (!iso || !/^[A-Za-z]{2}$/.test(iso)) return null;
  const chave = iso.toUpperCase();
  const pronto = cache.get(chave);
  if (pronto) return pronto;
  const info: PaisInfo = {
    iso: chave,
    // Se o Intl não conhecer o código, fica o próprio código em vez de um chute.
    nome: nomes.of(chave) ?? chave,
    bandeira: bandeira(chave),
  };
  cache.set(chave, info);
  return info;
}

/**
 * País do fuso. Devolve null quando não há fuso ou quando o fuso não está no
 * mapa — a tela mostra o fuso cru nesse caso, nunca um país chutado.
 */
export function paisDoFuso(fuso: string | null | undefined): PaisInfo | null {
  if (!fuso) return null;
  return paisDoIso(PAIS_POR_FUSO[fuso] ?? null);
}

/** Brasil primeiro, depois alfabético — a ordem que o dono usa para ler a tabela. */
export function ordemPais(nome: Pais | null | undefined): string {
  if (!nome) return '￿';
  if (nome === 'Brasil') return '\u0000';
  return nome;
}
