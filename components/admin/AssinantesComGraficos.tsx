'use client';

/**
 * Assinantes em Faturamento e lucro (dono, 10/12/2026): os dois gráficos lado
 * a lado (assinantes novos e o que chegou por mês) e, embaixo, a tabela de
 * assinantes. Clicar num mês de "Assinantes novos" filtra a tabela para quem
 * assinou naquele mês; clicar de novo ou "✕ Limpar" volta (igual a Usuários
 * ativos).
 */

import { useState, type ComponentProps } from 'react';
import { VerticalBarChart } from '@/components/admin/VerticalBarChart';
import { AssinantesTable } from '@/components/admin/AssinantesTable';
import { valorCurto } from '@/components/admin/PainelFinanceiro';

type Ponto = { label: string; value: number; highlight?: boolean; key?: string };

export function AssinantesComGraficos({
  assinantesPorMes,
  chegouPorMes,
  tabela,
}: {
  assinantesPorMes: Ponto[];
  chegouPorMes: Ponto[];
  tabela: Omit<ComponentProps<typeof AssinantesTable>, 'mesAssinou' | 'onLimparMesAssinou'>;
}) {
  const [escolhido, setEscolhido] = useState<number | null>(null);
  const mesAssinou = escolhido !== null ? assinantesPorMes[escolhido]?.key ?? null : null;

  return (
    <>
      <div className="mb-8 mt-4 grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-ninho-borda bg-white p-6">
          <h2 className="mb-1 text-base font-bold text-ninho-grafite">Assinantes novos por mês (últimos 7 meses)</h2>
          <p className="mb-3 text-xs text-ninho-cinza">Toque num mês para ver só quem assinou nele na tabela abaixo.</p>
          <VerticalBarChart
            data={assinantesPorMes}
            height={140}
            onBarClick={(i) => setEscolhido((atual) => (atual === i ? null : i))}
            selecionada={escolhido}
          />
        </section>
        <section className="rounded-2xl border border-ninho-borda bg-white p-6">
          <h2 className="mb-1 text-base font-bold text-ninho-grafite">Faturado por mês · o que chegou (últimos 7 meses)</h2>
          <p className="mb-3 text-xs text-ninho-cinza">Líquido: o que entra para o Ninho, sem imposto e taxa da loja.</p>
          <VerticalBarChart data={chegouPorMes} height={140} formatValue={valorCurto} />
        </section>
      </div>

      <AssinantesTable {...tabela} mesAssinou={mesAssinou} onLimparMesAssinou={() => setEscolhido(null)} />
    </>
  );
}
