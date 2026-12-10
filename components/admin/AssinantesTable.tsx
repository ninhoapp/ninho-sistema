'use client';

import { useMemo, useState } from 'react';
import type { AppUser } from '@/lib/app-users';
import { applyColumnFilters } from '@/components/admin/ColumnFilter';
import { ThSort, nextSort, type SortState } from '@/components/admin/ThSort';
import { ExportExcelButton } from '@/components/admin/ExportExcelButton';
import { CopyAll } from '@/components/admin/CopyAll';
import { DualScrollTable, useLargurasColunas } from '@/components/admin/TabelaPessoas';
import {
  formatDate,
  priceForUser,
  planoLabel,
  cicloDoUsuario,
  receitaNoMes,
} from '@/lib/metrics';
import { BRL_POR_AED, formatAED } from '@/lib/cambio';
import { mesNoPainel, rotuloMes } from '@/lib/dashboard-charts';

// Financeiro em AED (dono, 09/12/2026): preço da loja (R$) convertido.
const formatBRL = (brl: number) => formatAED(brl / BRL_POR_AED);
import { FATOR_LIQUIDO, LOJA_LABEL, TEXTO_LIQUIDO, liquido, type Loja } from '@/lib/precos';
import { ORIGEM_COR, ORIGEM_LABEL } from '@/lib/origem';
import type { GrupoTeste } from '@/lib/teste-paywall';
import { TESTE_STYLE } from '@/components/admin/GrupoTesteEstilo';

// Toda coluna ordena e filtra — mesma regra da tela de Usuários ativos.
type Col = 'nome' | 'grupo' | 'email' | 'plano' | 'origem' | 'cobrado' | 'entrou' | 'assinou' | 'renova' | 'cadastro';

const CABECALHOS: [Col, string][] = [
  ['nome', 'Nome'],
  ['assinou', 'Assinou em'],
  ['grupo', 'Grupo'],
  ['plano', 'Plano'],
  ['origem', 'Origem'],
  ['cobrado', 'Valor cobrado'],
  ['entrou', 'Entrou (líquido)'],
  ['renova', 'Renova em'],
  ['cadastro', 'Cadastro'],
  ['email', 'E-mail'],
];

const COLUNAS: Col[] = CABECALHOS.map(([c]) => c);

/** Largura inicial de cada coluna, na ordem de CABECALHOS (dá para arrastar). */
const LARGURAS = [170, 100, 90, 130, 185, 120, 140, 100, 100, 210];

/** Colunas cujo filtro ordena por número, não por texto — senão "R$ 9,90"
 *  viria depois de "R$ 129,90" na lista. */
const COLUNAS_NUMERICAS: Set<Col> = new Set(['cobrado', 'entrou']);

/** Dica do selo. Aqui a cor é sempre a do grupo, com ou sem sorteio: desde
 *  14/11/2026 (00151) todo iPhone novo entra no C sem sorteio, e o dono quer
 *  ver de qual grupo veio cada conversão. */
function grupoDica(t: GrupoTeste | undefined): string {
  if (!t) return 'Sem grupo: não passou pelo teste de paywall';
  if (t.liberadoEm) return 'B: caiu no B, ficou sem cartão e ganhou os 7 dias do app';
  return t.sorteado ? `${t.grupo}: caiu neste grupo no sorteio` : `${t.grupo}: entrou neste grupo sem sorteio`;
}

/**
 * Quem está pagando hoje.
 *
 * DUAS colunas de dinheiro, que respondem perguntas diferentes:
 *   "Valor cobrado"    = preço de tabela, o que a loja tira do cartão do
 *                        cliente por cobrança (anual = o ano inteiro). BRUTO,
 *                        porque é o preço anunciado.
 *   "Entrou (líquido)" = o que de fato caiu pra você no mês selecionado: valor
 *                        cheio da cobrança menos imposto e taxa da loja, e R$ 0,00 nos
 *                        meses sem cobrança. É esta coluna que soma no caixa.
 */
export function AssinantesTable({
  rows,
  mes,
  grupos,
  lojas,
  mesAssinou = null,
  onLimparMesAssinou,
}: {
  rows: AppUser[];
  /** Mês escolhido no gráfico "Assinantes novos por mês" (yyyy-mm): só quem
   *  assinou nele (dono, 10/12/2026). */
  mesAssinou?: string | null;
  onLimparMesAssinou?: () => void;
  mes: string;
  /** Loja de cada conta (pelo aparelho). Quem não está aqui conta como Apple. */
  lojas: Record<string, Loja>;
  /** Grupo do teste de paywall por conta; quem não está aqui não tem grupo. */
  grupos: Record<string, GrupoTeste>;
}) {
  const { larguras, iniciarArraste } = useLargurasColunas(LARGURAS);
  // Pedido do dono (19/11/2026): a tela abre sempre com quem assinou mais
  // recente em cima. Sem ordenação escolhida, volta a esta, não à da consulta.
  const [sort, setSort] = useState<SortState<Col> | null>({ key: 'assinou', dir: 'desc' });
  const [colFilters, setColFilters] = useState<Record<Col, Set<string> | null>>(
    () => Object.fromEntries(COLUNAS.map((c) => [c, null])) as Record<Col, Set<string> | null>
  );

  // Caixa LÍQUIDO da conta no mês — já sem a taxa da loja.
  const lojaDe = (u: AppUser): Loja => lojas[u.id] ?? 'apple';
  const entrouLiquido = (u: AppUser) => liquido(receitaNoMes(u, mes), lojaDe(u));

  /** Texto de cada coluna. Precisa bater EXATAMENTE com o que a célula mostra,
   *  senão o usuário marca um valor no filtro e some linha que estava na tela. */
  function colValue(u: AppUser, col: Col): string {
    switch (col) {
      case 'nome':     return u.name || '—';
      case 'grupo':    return grupos[u.id]?.grupo ?? '—';
      case 'email':    return u.email || '—';
      case 'plano':    return planoLabel(u);
      case 'origem':   return ORIGEM_LABEL[u.origem];
      case 'cobrado':  return formatBRL(priceForUser(u));
      case 'entrou':   return formatBRL(entrouLiquido(u));
      case 'assinou':  return formatDate(u.assinouEm);
      case 'renova':   return formatDate(u.current_period_end);
      case 'cadastro': return formatDate(u.created_at);
    }
  }

  /** Valor de ordenação: número onde é número, data onde é data — ordenar pelo
   *  texto poria "10/11" antes de "02/12" e "R$ 9,90" depois de "R$ 129,90". */
  function sortValue(u: AppUser, col: Col): number | string {
    switch (col) {
      case 'nome':     return (u.name ?? '').toLowerCase();
      case 'grupo':    return grupos[u.id]?.grupo ?? 'Z';
      case 'email':    return (u.email ?? '').toLowerCase();
      case 'plano':    return planoLabel(u);
      case 'origem':   return ORIGEM_LABEL[u.origem];
      case 'cobrado':  return priceForUser(u);
      case 'entrou':   return entrouLiquido(u);
      case 'assinou':  return u.assinouEm ? new Date(u.assinouEm).getTime() : -Infinity;
      case 'renova':   return u.current_period_end ? new Date(u.current_period_end).getTime() : -Infinity;
      case 'cadastro': return new Date(u.created_at).getTime();
    }
  }

  const filterOptions = useMemo(() => {
    const out = {} as Record<Col, string[]>;
    for (const col of COLUNAS) {
      const vals = Array.from(new Set(rows.map((r) => colValue(r, col))));
      if (COLUNAS_NUMERICAS.has(col)) {
        // Ordena pelo valor real por trás do texto formatado.
        const porTexto = new Map(rows.map((r) => [colValue(r, col), sortValue(r, col) as number]));
        vals.sort((a, b) => (porTexto.get(a) ?? 0) - (porTexto.get(b) ?? 0));
      } else {
        vals.sort((a, b) => a.localeCompare(b, 'pt-BR'));
      }
      out[col] = vals;
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, mes, grupos]);

  const filtradas = useMemo(() => {
    const base = mesAssinou ? rows.filter((u) => u.assinouEm && mesNoPainel(u.assinouEm) === mesAssinou) : rows;
    const r = applyColumnFilters([...base], colFilters, colValue);

    const ordem: SortState<Col> = sort ?? { key: 'assinou', dir: 'desc' };
    r.sort((a, b) => {
      const va = sortValue(a, ordem.key);
      const vb = sortValue(b, ordem.key);
      const cmp =
        typeof va === 'number' && typeof vb === 'number'
          ? va - vb
          : String(va).localeCompare(String(vb), 'pt-BR');
      return ordem.dir === 'asc' ? cmp : -cmp;
    });
    return r;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, colFilters, sort, mes, grupos, mesAssinou]);

  const totalLiquido = filtradas.reduce((s, u) => s + entrouLiquido(u), 0);
  const totalBruto = filtradas.reduce((s, u) => s + receitaNoMes(u, mes), 0);

  const paraExcel = filtradas.map((u) => ({
    Nome: u.name || '',
    'Assinou em': u.assinouEm ? new Date(u.assinouEm).toLocaleDateString('pt-BR') : '',
    Grupo: grupos[u.id]?.grupo ?? '',
    Plano: planoLabel(u),
    Ciclo: cicloDoUsuario(u),
    Origem: ORIGEM_LABEL[u.origem],
    'Campanha Apple Ads': u.appleAdsCampaignId ?? '',
    'Valor cobrado (bruto)': priceForUser(u),
    [`Entrou em ${mes} (bruto)`]: receitaNoMes(u, mes),
    [`Entrou em ${mes} (líquido)`]: entrouLiquido(u),
    'Renova em': u.current_period_end
      ? new Date(u.current_period_end).toLocaleDateString('pt-BR')
      : '',
    Cadastro: new Date(u.created_at).toLocaleDateString('pt-BR'),
    'E-mail': u.email || '',
  }));

  const emails = filtradas.map((u) => u.email).filter((e): e is string => Boolean(e));
  const temFiltro = Object.values(colFilters).some((v) => v !== null) || sort !== null || mesAssinou !== null;

  function limpar() {
    onLimparMesAssinou?.();
    setSort(null);
    setColFilters(
      Object.fromEntries(COLUNAS.map((c) => [c, null])) as Record<Col, Set<string> | null>
    );
  }

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-bold text-ninho-grafite">
          Assinantes{' '}
          <span className="ml-1 rounded-pill bg-ninho-roxo-suave px-2.5 py-0.5 text-xs font-semibold text-ninho-roxo-escuro">
            {filtradas.length}
            {filtradas.length !== rows.length && ` de ${rows.length}`}
          </span>
          {mesAssinou && (
            <span className="ml-2 rounded-pill bg-ninho-roxo px-2.5 py-0.5 text-xs font-semibold text-white">
              Assinaram em {rotuloMes(mesAssinou)}
            </span>
          )}
        </h2>
        <div className="flex flex-wrap gap-2">
          {temFiltro && (
            <button
              type="button"
              onClick={limpar}
              className="rounded-pill border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-500 transition hover:bg-red-100"
            >
              ✕ Limpar
            </button>
          )}
          <CopyAll label="Copiar e-mails" values={emails} />
          <ExportExcelButton rows={paraExcel} filename="ninho-assinantes" sheetName="Assinantes" />
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="rounded-2xl border border-ninho-borda bg-white p-8 text-center text-sm text-ninho-cinza">
          Nenhum assinante ainda. Quando alguém pagar, aparece aqui.
        </div>
      ) : (
        <DualScrollTable minWidth={larguras.reduce((a, b) => a + b, 0)}>
            <colgroup>
              {larguras.map((w, i) => (
                <col key={i} style={{ width: w }} />
              ))}
            </colgroup>
            <thead>
              <tr className="border-b-2 border-ninho-borda text-left text-xs font-medium text-ninho-cinza">
                {CABECALHOS.map(([col, label], i) => (
                  <ThSort
                    key={col}
                    col={col}
                    onResize={(e) => iniciarArraste(e, i)}
                    label={col === 'entrou' ? `Entrou em ${mes} (líq.)` : label}
                    filterOptions={filterOptions[col]}
                    filterSelected={colFilters[col]}
                    onFilterChange={(v) => setColFilters((p) => ({ ...p, [col]: v }))}
                    sort={sort}
                    onSort={(k) => setSort((prev) => nextSort(prev, k))}
                  />
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-ninho-borda [&>tr>td]:overflow-hidden [&>tr>td]:text-ellipsis">
              {filtradas.length === 0 && (
                <tr>
                  <td colSpan={CABECALHOS.length} className="p-6 text-center text-ninho-cinza">
                    Sem assinantes com esses filtros.
                  </td>
                </tr>
              )}
              {filtradas.map((u) => {
                const grupo = grupos[u.id];
                const anual = cicloDoUsuario(u) === 'anual';
                const caixa = entrouLiquido(u);
                return (
                  <tr key={u.id} className="hover:bg-ninho-nuvem">
                    <td className="p-3 font-medium text-ninho-grafite">{u.name || '—'}</td>
                    <td className="whitespace-nowrap p-3 text-ninho-cinza">
                      {formatDate(u.assinouEm)}
                    </td>
                    <td className="p-3" title={grupoDica(grupo)}>
                      {grupo ? (
                        <span
                          className={`inline-block rounded-pill px-2 py-0.5 text-xs font-semibold ${TESTE_STYLE[grupo.grupo]}`}
                        >
                          {grupo.grupo}
                        </span>
                      ) : (
                        <span className="text-ninho-cinza">—</span>
                      )}
                    </td>
                    <td className="p-3">
                      <span
                        className={`whitespace-nowrap rounded-pill px-2.5 py-1 text-[11px] font-semibold ${
                          u.plan === 'basico'
                            ? 'bg-ninho-nuvem text-ninho-grafite'
                            : 'bg-ninho-roxo-suave text-ninho-roxo-escuro'
                        }`}
                      >
                        {planoLabel(u)}
                      </span>
                    </td>
                    <td
                      className="whitespace-nowrap p-3 text-ninho-grafite"
                      title={u.appleAdsCampaignId ? `Campanha ${u.appleAdsCampaignId} no Apple Ads` : undefined}
                    >
                      <span
                        className="mr-1.5 inline-block h-2 w-2 rounded-full align-middle"
                        style={{ background: ORIGEM_COR[u.origem] }}
                      />
                      {ORIGEM_LABEL[u.origem]}
                      {u.appleAdsCampaignId && (
                        <span className="ml-1 text-[11px] text-ninho-cinza">#{u.appleAdsCampaignId}</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap p-3 text-ninho-grafite">
                      {formatBRL(priceForUser(u))}
                      <span className="ml-1 text-[11px] text-ninho-cinza">
                        {anual ? '/ano' : '/mês'}
                      </span>
                    </td>
                    <td
                      className={`whitespace-nowrap p-3 tabular-nums ${
                        caixa > 0 ? 'font-semibold text-ninho-grafite' : 'text-ninho-cinza'
                      }`}
                      title={
                        caixa > 0
                          ? `Cobrança de ${formatBRL(receitaNoMes(u, mes))} na ${LOJA_LABEL[lojaDe(u)]}: chega ${String(FATOR_LIQUIDO[lojaDe(u)] * 100).replace('.', ',')}%`
                          : `Sem cobrança em ${mes} — ${anual ? 'o anual cobra uma vez por ano' : 'assinou depois, ou a próxima cobrança ainda não chegou'}`
                      }
                    >
                      {formatBRL(caixa)}
                    </td>
                    <td className="whitespace-nowrap p-3 text-ninho-cinza">
                      {formatDate(u.current_period_end)}
                    </td>
                    <td className="whitespace-nowrap p-3 text-ninho-cinza">
                      {formatDate(u.created_at)}
                    </td>
                    <td className="p-3 text-ninho-cinza">{u.email || '—'}</td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-ninho-borda bg-ninho-nuvem">
                <td colSpan={6} className="p-3 text-xs font-semibold uppercase text-ninho-cinza">
                  Entrou em {mes}
                </td>
                <td colSpan={4} className="p-3 font-bold text-ninho-roxo-escuro">
                  {formatBRL(totalLiquido)}{' '}
                  <span className="font-medium text-ninho-cinza">
                    líquido · {formatBRL(totalBruto)} bruto
                  </span>
                </td>
              </tr>
            </tfoot>
        </DualScrollTable>
      )}

      <p className="mt-3 text-xs text-ninho-cinza">
        Toda coluna ordena (clique no título: crescente → decrescente → sem ordem), filtra (seta ▾) e muda de largura (arraste a borda do cabeçalho).{' '}
        <strong>Valor cobrado</strong> é o preço de tabela, o que sai do cartão do cliente — no
        anual, o ano inteiro. <strong>Entrou</strong> é o que caiu pra você no mês: o que chega
        depois de imposto e taxa da loja ({TEXTO_LIQUIDO}), e R$ 0,00 nos meses sem cobrança.{' '}
        <strong>Assinou em</strong> vem da primeira compra verificada, não da data de cadastro.{' '}
        <strong>Origem</strong>: Apple Ads é confirmado pela Apple (o número é a campanha); o resto é
        o que a pessoa respondeu no cadastro.{' '}
        <strong>Grupo</strong>: o grupo do teste de paywall em que a pessoa está, com ou sem sorteio
        (passe o mouse para ver qual foi o caso; quem caiu no B e foi liberado sem cartão continua
        como B). "—" = não passou pelo teste.
      </p>
    </>
  );
}
