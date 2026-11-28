import { requireRole } from '@/lib/auth/guard';
import { listCosts, listPerfis, listOutcomes } from '@/lib/painel/store';
import { fetchAppUsersAoVivo, fetchUsoPorUsuario } from '@/lib/app-users';
import { fetchGrupoTestePorUsuario } from '@/lib/teste-paywall';
import {
  buildOverview,
  buildPnL,
  buildRepasses,
  custoAquisicao,
  type CustoAquisicao,
  custosDoMes,
  formatBRL,
  isPagante,
  monthlyRevenueForUser,
  receitaBrutaDoMes,
  receitaBrutaTotal,
  receitaLiquidaDoMes,
  receitaLiquidaTotal,
  primeiroMesComReceita,
  taxaConversaoNascidos,
  taxaConversaoHint,
} from '@/lib/metrics';
import { DivergingBarChart, type DBar } from '@/components/admin/DivergingBarChart';
import { AssinantesTable } from '@/components/admin/AssinantesTable';
import { TEXTO_LIQUIDO, liquido, lojaDoSistema, type Loja } from '@/lib/precos';
import { aedParaBrl, formatAED, TEXTO_CAMBIO } from '@/lib/cambio';
import { PageHeader } from '@/components/admin/PageHeader';
import { StatCard } from '@/components/admin/StatCard';
import { Notice } from '@/components/admin/Notice';
import { BarChart } from '@/components/admin/BarChart';
import { MonthFilter } from '@/components/admin/MonthFilter';
import { VerticalBarChart } from '@/components/admin/VerticalBarChart';
import { bucketByMonth, mesNoPainel, ultimosMeses } from '@/lib/dashboard-charts';
import { repasseConfirmado } from '@/lib/parceiros';
import { IconCash, IconCard, IconServer, IconScale } from '@/components/admin/icons';
import { ORIGENS, ORIGEM_COR, ORIGEM_LABEL } from '@/lib/origem';
import type { AppUser } from '@/lib/app-users';

export const dynamic = 'force-dynamic';



/** Contagem por origem, na ordem de ORIGENS. Origem sem ninguém some do
 *  gráfico — exceto quando TODO mundo é zero, aí o BarChart mostra o vazio. */
function porOrigem(lista: AppUser[]) {
  return ORIGENS.map((o) => ({
    label: ORIGEM_LABEL[o],
    value: lista.filter((u) => u.origem === o).length,
    color: ORIGEM_COR[o],
  })).filter((d, _i, todos) => d.value > 0 || todos.every((t) => t.value === 0));
}

function mesValido(v: string | undefined): string {
  return v && /^\d{4}-\d{2}$/.test(v) ? v : new Date().toISOString().slice(0, 7);
}

export default async function FaturamentoPage(props: { searchParams: Promise<{ mes?: string }> }) {
  const searchParams = await props.searchParams;
  await requireRole('admin');
  const mes = mesValido(searchParams.mes);

  const [users, custos, perfis, outcomes, grupoTeste, uso] = await Promise.all([
    fetchAppUsersAoVivo(),
    listCosts(),
    listPerfis(),
    listOutcomes(),
    fetchGrupoTestePorUsuario(),
    fetchUsoPorUsuario(),
  ]);
  // Líquido REAL (dono, 28/11/2026): cada conta com o fator da loja dela —
  // Apple tira imposto + 15% (chega 74,3%); Google, por ora, 85%. Ver
  // FATOR_LIQUIDO em lib/precos.ts.
  const lojaDe = (u: AppUser): Loja => lojaDoSistema(uso.get(u.id)?.sistema);

  const m = buildOverview(users);
  // Despesas fixas ficam lançadas para os meses seguintes (Resend e Supabase
  // até 2027). No "todo o período" só entra o que já aconteceu: até o mês
  // atual. Sem esse corte o acumulado somava 12 meses futuros (11/2026: R$ 8,4
  // mil em vez de R$ 3,6 mil).
  const mesAtual = mesNoPainel(new Date());
  const custosAteHoje = custos.filter((c) => c.ref_month.slice(0, 7) <= mesAtual);
  const cacMes = custoAquisicao(custos, users, mes);
  const cacTodo = custoAquisicao(custosAteHoje, users);
  const conversao = taxaConversaoNascidos(users);
  const repasses = buildRepasses(perfis, users, outcomes);

  // REGIME DE CAIXA: o que a loja cobrou NESTE mês. O anual entra inteiro no
  // mês da compra e some nos onze seguintes — é assim que o dinheiro chega.
  // Note que isto roda sobre `users`, não só sobre os pagantes de hoje: quem
  // cancelou depois de pagar ainda pôs dinheiro no caixa naquele mês.
  const receitaBruta = receitaBrutaDoMes(users, mes);
  const receitaLiquida = receitaLiquidaDoMes(users, mes, lojaDe);
  // Parceiros (influenciadores): comissão das cobranças do mês (competência),
  // a mesma conta da tela Repasses. Entra no lucro como mais um repasse.
  const parceirosConf = perfis.filter((p) => p.role === 'influencer').map((p) => ({ perfil: p, conf: repasseConfirmado(p, users) }));
  const comoRepasse = (perfil: (typeof perfis)[number], valor: number) => ({
    perfil, convertidos: 0, pagantes: 0, trials: 0, consolidado: valor, previsao: 0,
  });
  const repassesMes = repasses.concat(parceirosConf.map((x) => comoRepasse(x.perfil, x.conf.porCompetencia[mes] ?? 0)));
  const repassesAcum = repasses.concat(parceirosConf.map((x) => comoRepasse(x.perfil, x.conf.total)));
  const pnl = buildPnL(receitaLiquida, custos, repassesMes, mes);

  // Acumulado desde a primeira cobrança até hoje. `buildPnL` sem mês soma
  // todas as despesas que recebe — por isso recebe só as até o mês atual.
  const receitaBrutaAcum = receitaBrutaTotal(users);
  const receitaLiquidaAcum = receitaLiquidaTotal(users, lojaDe);
  const pnlAcum = buildPnL(receitaLiquidaAcum, custosAteHoje, repassesAcum);
  const desdeMes = primeiroMesComReceita(users);

  // MRR continua existindo ao lado, como leitura de recorrência: é o que se
  // esperaria receber num mês típico, com o anual diluído.
  const mrrLiquido = users
    .filter(isPagante)
    .reduce((s, u) => s + liquido(monthlyRevenueForUser(u), lojaDe(u)), 0);

  const pagantes = users.filter(isPagante);
  // Pôs o cartão no teste da loja e ainda não pagou: não é assinante.
  const emTesteLoja = users.filter((u) => u.emTesteLoja).length;
  const mensais = pagantes.filter((u) => u.plan_interval !== 'anual').length;
  const anuais = pagantes.filter((u) => u.plan_interval === 'anual').length;

  // Quem virou assinante NO MÊS selecionado (primeira compra verificada) —
  // é o recorte que responde "qual anúncio está trazendo assinante agora".
  const assinaramNoMes = pagantes.filter((u) => u.assinouEm?.slice(0, 7) === mes);
  const semOrigem = pagantes.filter((u) => u.origem === 'sem_informacao').length;

  // Gráficos por mês (últimos 7, igual ao de usuários novos): quantos
  // assinaram em cada mês (primeira compra — inclui quem depois cancelou,
  // porque naquele mês virou assinante) e quanto a loja cobrou no mês.
  const assinantesPorMes = bucketByMonth(
    users.filter((u) => u.assinouEm && (isPagante(u) || u.estado === 'churn')).map((u) => u.assinouEm as string),
    7,
  );
  const receitaPorMes = ultimosMeses(7).map((mm) => ({
    label: mm.label,
    value: receitaBrutaDoMes(users, mm.key),
    highlight: mm.atual,
  }));

  // Valor curto pro gráfico ("R$ 494", "R$ 1,5 mil"): com 7 barras lado a
  // lado no celular, "R$ 1.493,50" não cabe e quebraria no meio do número.
  const brlCurto = (v: number) =>
    v >= 1000 ? `R$ ${(v / 1000).toFixed(1).replace('.', ',')} mil` : `R$ ${Math.round(v)}`;

  // Resultado dos últimos 6 meses — agora com receita REAL por mês, porque
  // cada cobrança tem data. Antes isto repetia a receita de hoje em todos os
  // meses, e só os custos variavam.
  const [anoRef, mesRef] = mes.split('-').map(Number);
  const seisMeses: DBar[] = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(anoRef, mesRef - 1 - i, 1);
    const chave = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const c = custosDoMes(custos, chave);
    // Despesas em AED → R$ antes de tirar da receita.
    const resultado = receitaLiquidaDoMes(users, chave, lojaDe) - aedParaBrl(c.total);
    seisMeses.push({
      label: d.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', ''),
      value: resultado,
      highlight: chave === mes,
    });
  }

  return (
    <>
      <PageHeader
        title="Faturamento e lucro"
        subtitle={`Receita por caixa: conta o que a loja cobrou no mês. O anual entra inteiro no mês da compra e zera nos onze seguintes. Líquido = o que chega ao Ninho: ${TEXTO_LIQUIDO}. Despesas são lançadas em AED e convertidas para R$: ${TEXTO_CAMBIO}.`}
        right={<MonthFilter value={mes} />}
      />

      {m.pagantes === 0 && (
        <Notice tone="warn">
          Nenhum pagante ainda, então receita e lucro estão zerados. Isso é o número real, não uma
          falha: a cobrança ainda não foi implementada no app. Quando entrar, ela deve gravar em{' '}
          <code>public.subscriptions</code> e estes valores passam a existir sozinhos.
        </Notice>
      )}

      <h2 className="mb-3 text-base font-bold text-ninho-grafite">
        Todo o período{' '}
        {desdeMes && (
          <span className="font-normal text-ninho-cinza">· desde {desdeMes}</span>
        )}
      </h2>
      <div className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard
          label="Receita bruta"
          value={formatBRL(receitaBrutaAcum)}
          hint="Tudo que a loja já cobrou"
          compactHint
          icon={<IconCash />}
        />
        <StatCard
          label="Receita líquida"
          value={formatBRL(receitaLiquidaAcum)}
          hint={`Bruto ${formatBRL(receitaBrutaAcum)} · imposto e taxa da loja já tirados`}
          accent
          icon={<IconCard />}
        />
        <StatCard
          label="Custo total"
          value={formatBRL(pnlAcum.custoTotal)}
          hint="Despesas (AED → R$) + repasses"
          compactHint
          icon={<IconServer />}
        />
        <StatCard
          label="Lucro"
          value={formatBRL(pnlAcum.lucro)}
          hint={`Margem ${pnlAcum.margem.toFixed(1)}%`}
          danger={pnlAcum.lucro < 0}
          icon={<IconScale />}
        />
        <StatCard
          label="Taxa de conversão"
          value={`${conversao.taxa.toFixed(1)}%`}
          hint={taxaConversaoHint(conversao)}
          compactHint
          accent
        />
      </div>

      <h2 className="mb-3 text-base font-bold text-ninho-grafite">Este mês · {mes}</h2>
      <div className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Receita bruta"
          value={formatBRL(receitaBruta)}
          hint={`Cobranças de ${mes}`}
          compactHint
          icon={<IconCash />}
        />
        <StatCard
          label="Receita líquida"
          value={formatBRL(receitaLiquida)}
          hint={`Bruto ${formatBRL(receitaBruta)} · imposto e taxa da loja já tirados`}
          accent
          icon={<IconCard />}
        />
        <StatCard
          label="Custo total"
          value={formatBRL(pnl.custoTotal)}
          hint={`Despesas ${formatAED(custosDoMes(custos, mes).total)} em R$ + repasses`}
          icon={<IconServer />}
        />
        <StatCard
          label="Lucro"
          value={formatBRL(pnl.lucro)}
          hint={`Margem ${pnl.margem.toFixed(1)}%`}
          danger={pnl.lucro < 0}
          icon={<IconScale />}
        />
      </div>

      <div className="mb-8 grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-ninho-borda bg-white p-6">
          <h2 className="mb-4 text-base font-bold text-ninho-grafite">
            Assinantes novos por mês (últimos 7 meses)
          </h2>
          <VerticalBarChart data={assinantesPorMes} height={140} />
        </section>
        <section className="rounded-2xl border border-ninho-borda bg-white p-6">
          <h2 className="mb-4 text-base font-bold text-ninho-grafite">
            Receita bruta por mês (últimos 7 meses)
          </h2>
          <VerticalBarChart
            data={receitaPorMes}
            height={140}
            formatValue={brlCurto}
          />
        </section>
      </div>

      <h2 className="mb-3 text-base font-bold text-ninho-grafite">Custo de aquisição (AED por assinante novo)</h2>
      <div className="mb-2 grid gap-4 lg:grid-cols-2">
        {([
          ['Todo o período', cacTodo],
          [`Este mês · ${mes}`, cacMes],
        ] as [string, CustoAquisicao][]).map(([titulo, c]) => (
          <div key={titulo}>
            <p className="mb-2 text-xs font-semibold text-ninho-cinza">{titulo}</p>
            <div className="grid gap-4 sm:grid-cols-3">
              <StatCard
                label="Total"
                value={c.total != null ? formatAED(c.total) : '—'}
                hint={`${formatAED(c.gasto)} em marketing ÷ ${c.assinantes} assinantes`}
                compactHint
                accent
              />
              <StatCard
                label="Apple Ads"
                value={c.apple != null ? formatAED(c.apple) : '—'}
                hint={`${formatAED(c.gastoApple)} ÷ ${c.assinantesApple} confirmados pela Apple`}
                compactHint
              />
              <StatCard
                label="Meta (melhor caso)"
                value={c.meta != null ? formatAED(c.meta) : '—'}
                hint={`${formatAED(c.gastoMeta)} ÷ ${c.assinantesNaoApple} que não vieram da Apple`}
                compactHint
              />
            </div>
          </div>
        ))}
      </div>
      <p className="mb-8 text-xs text-ninho-cinza">
        Gasto = custos de <strong>marketing</strong> lançados em Despesas (tudo em AED) (pelo nome: "Apple…" vai para a Apple; "Meta",
        "Instagram" ou "Facebook" vai para a Meta; o resto, como vídeo, só entra no total). <strong>Total</strong> divide por
        todos os assinantes novos, inclusive orgânicos. <strong>Meta</strong> é o melhor caso: a Meta não diz quem veio do
        anúncio, então divide por todos que não vieram da Apple (inclui orgânicos). O custo real da Meta é maior. Despesa lançada atrasada
        muda o número do mês.
      </p>

      <h2 className="mb-3 text-base font-bold text-ninho-grafite">Assinantes</h2>
      <div className="mb-2 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard
          label="Assinantes"
          value={m.pagantes}
          hint={emTesteLoja > 0 ? `Só quem pagou. Fora: ${emTesteLoja} nos dias grátis da loja` : 'Só quem pagou'}
          compactHint
        />
        <StatCard label="Mensais" value={mensais} />
        <StatCard label="Anuais" value={anuais} />
        <StatCard
          label="MRR líquido"
          value={formatBRL(mrrLiquido)}
          hint="Recorrência, anual diluído por 12"
          compactHint
        />
        <StatCard label="Repasses do mês" value={formatBRL(pnl.repasses)} />
      </div>

      <p className="mb-8 text-xs text-ninho-cinza">
        <strong>Receita bruta</strong> é caixa: só entra no mês em que a loja cobrou.{' '}
        <strong>MRR</strong> é recorrência: dilui o anual por 12 para mostrar o que se espera num mês
        típico. Os dois são certos e respondem perguntas diferentes — por isso ficam lado a lado.
      </p>

      <h2 className="mb-3 text-base font-bold text-ninho-grafite">De onde vêm os assinantes</h2>
      <div className="mb-2 grid gap-4 lg:grid-cols-2">
        <div>
          <p className="mb-2 text-xs font-semibold text-ninho-cinza">
            Assinaram em {mes} · {assinaramNoMes.length}
          </p>
          <BarChart data={porOrigem(assinaramNoMes)} />
        </div>
        <div>
          <p className="mb-2 text-xs font-semibold text-ninho-cinza">
            Todos os assinantes ativos · {pagantes.length}
          </p>
          <BarChart data={porOrigem(pagantes)} />
        </div>
      </div>
      <p className="mb-8 text-xs text-ninho-cinza">
        <strong>Apple Ads</strong> é confirmado pela própria Apple, assinante por assinante.{' '}
        <strong>Instagram/Facebook</strong> e as demais são o que a pessoa respondeu no cadastro —
        inclui anúncio e post orgânico. O resultado por campanha da Meta fica no Gerenciador de
        Anúncios (coluna Assinaturas).
        {semOrigem > 0 && (
          <>
            {' '}
            <strong>Sem informação</strong> ({semOrigem}): quem assinou antes da medição existir ou
            ainda não abriu a versão nova do app.
          </>
        )}
      </p>

      <h2 className="mb-3 text-base font-bold text-ninho-grafite">
        Para onde vai o dinheiro — {mes}
      </h2>
      <div className="mb-8">
        <BarChart
          data={[
            { label: 'Receita líquida', value: receitaLiquida, color: '#59B287' },
            { label: 'Custos fixos', value: pnl.custosFixos, color: '#9F86E0' },
            { label: 'Custos variáveis', value: pnl.custosVariaveis, color: '#7DB7F0' },
            { label: 'Repasses', value: pnl.repasses, color: '#F5C24E' },
            {
              label: pnl.lucro >= 0 ? 'Lucro' : 'Prejuízo',
              value: Math.abs(pnl.lucro),
              color: pnl.lucro >= 0 ? '#4CAF74' : '#E85D5D',
            },
          ]}
          formatValue={formatBRL}
        />
      </div>

      <h2 className="mb-3 text-base font-bold text-ninho-grafite">Resultado — últimos 6 meses</h2>
      <div className="mb-8">
        <DivergingBarChart bars={seisMeses} />
      </div>

      <AssinantesTable
        rows={pagantes}
        mes={mes}
        lojas={Object.fromEntries(pagantes.map((u) => [u.id, lojaDe(u)]))}
        grupos={Object.fromEntries(
          pagantes.flatMap((u) => {
            const g = grupoTeste.get(u.id);
            return g ? [[u.id, g]] : [];
          }),
        )}
      />
    </>
  );
}
