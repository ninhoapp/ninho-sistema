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
import { AssinantesTable } from '@/components/admin/AssinantesTable';
import { TEXTO_LIQUIDO, liquido, lojaDoSistema, type Loja } from '@/lib/precos';
import { aedParaBrl, BRL_POR_AED, formatAED, TEXTO_CAMBIO } from '@/lib/cambio';
import { PageHeader } from '@/components/admin/PageHeader';
import { StatCard } from '@/components/admin/StatCard';
import { Notice } from '@/components/admin/Notice';
import { BarChart } from '@/components/admin/BarChart';
import { MonthFilter } from '@/components/admin/MonthFilter';
import { VerticalBarChart } from '@/components/admin/VerticalBarChart';
import { bucketByMonth, mesesEntre, mesNoPainel, rotuloMes } from '@/lib/dashboard-charts';
import { canalDoCusto } from '@/lib/metrics';
import { cobrancasPrevistas, diaNoPainel, somaPrevista } from '@/lib/projecao-receita';
import {
  BarraProjecao,
  EntradasPorDia,
  MesAMesChart,
  PizzaGasto,
  type MesResultado,
} from '@/components/admin/PainelFinanceiro';
import Link from 'next/link';
import { repasseConfirmado } from '@/lib/parceiros';
import { ORIGENS, ORIGEM_COR, ORIGEM_LABEL } from '@/lib/origem';
import type { AppUser } from '@/lib/app-users';

export const dynamic = 'force-dynamic';

// Financeiro em AED (dono, 09/12/2026). As contas continuam em R$ por dentro
// (a loja cobra em R$); a tela converte tudo pelo câmbio do painel.
const paraAed = (brl: number) => brl / BRL_POR_AED;
const emAed = (brl: number) => formatAED(paraAed(brl));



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
  // ── Dashboard mês a mês (dono, 09/12/2026) ─────────────────────────────
  // Mês CALENDÁRIO para tudo: receita pelo mês da cobrança da loja, despesa
  // pelo mês da data da cobrança (migration 00214).
  const repassesDoMes = (chave: string) =>
    repasses.concat(parceirosConf.map((x) => comoRepasse(x.perfil, x.conf.porCompetencia[chave] ?? 0)));
  const primeiroCusto = custosAteHoje.map((c) => c.ref_month.slice(0, 7)).sort()[0] ?? mesAtual;
  const inicio = [desdeMes ?? mesAtual, primeiroCusto].sort()[0];
  const chavesMeses = mesesEntre(inicio, mesAtual);
  const resultados = chavesMeses.map((chave) => {
    const bruto = receitaBrutaDoMes(users, chave);
    const liq = receitaLiquidaDoMes(users, chave, lojaDe);
    const r = buildPnL(liq, custos, repassesDoMes(chave), chave);
    return { chave, bruto, liq, gasto: r.custoTotal, lucro: r.lucro };
  });

  // Projeção: o que ainda entra até o fim do mês atual e no mês seguinte, se
  // ninguém cancelar (renovações + quem está com cartão nos dias grátis).
  const agora = new Date();
  const [anoAtual, mesNum] = mesAtual.split('-').map(Number);
  // Fim do mês no fuso do painel (Dubai, UTC+4).
  const fimDoMes = (ano: number, m: number) => new Date(Date.UTC(ano, m, 1) - 4 * 3600_000 - 1);
  const fimAtual = fimDoMes(anoAtual, mesNum);
  const fimProx = fimDoMes(anoAtual, mesNum + 1);
  const mesProx = mesesEntre(mesAtual, diaNoPainel(new Date(fimProx.getTime())).slice(0, 7))[1] ?? mesAtual;
  const prevAtualLista = cobrancasPrevistas(users, agora, fimAtual, lojaDe);
  const prevAtual = somaPrevista(prevAtualLista);
  const prevProx = somaPrevista(cobrancasPrevistas(users, fimAtual, fimProx, lojaDe));
  const atualRes = resultados.find((r) => r.chave === mesAtual) ?? { chave: mesAtual, bruto: 0, liq: 0, gasto: 0, lucro: 0 };
  const projBruto = atualRes.bruto + prevAtual.total.bruto;
  const projLiq = atualRes.liq + prevAtual.total.liquido;
  const projLucro = projLiq - atualRes.gasto;
  const fixosProx = aedParaBrl(custosDoMes(custos, mesProx).total);

  // Entradas previstas por dia, de amanhã ao fim do mês.
  const hojeDia = diaNoPainel(agora);
  const diasRestantes: { dia: string; valor: number }[] = [];
  for (let d = Number(hojeDia.slice(8, 10)); d <= Number(diaNoPainel(fimAtual).slice(8, 10)); d++) {
    const dia = `${mesAtual}-${String(d).padStart(2, '0')}`;
    diasRestantes.push({ dia, valor: paraAed(prevAtualLista.filter((c) => c.dia === dia).reduce((s, c) => s + c.bruto, 0)) });
  }

  const graficoMeses: MesResultado[] = resultados.map((r) => ({
    chave: r.chave,
    rotulo: rotuloMes(r.chave).split('/')[0],
    faturado: paraAed(r.bruto),
    projecaoExtra: r.chave === mesAtual ? paraAed(prevAtual.total.bruto) : 0,
    gasto: paraAed(r.gasto),
    lucro: paraAed(r.chave === mesAtual ? projLucro : r.lucro),
    atual: r.chave === mesAtual,
  }));

  // Para onde foi o dinheiro (todo o período, em R$).
  const somaAed = (f: (c: (typeof custos)[number]) => boolean) =>
    aedParaBrl(custosAteHoje.filter(f).reduce((s, c) => s + Number(c.amount), 0));
  const fatias = [
    { label: 'Apple Ads', valor: somaAed((c) => c.category === 'marketing' && canalDoCusto(c) === 'apple'), cor: '#9F86E0' },
    { label: 'Meta Ads', valor: somaAed((c) => c.category === 'marketing' && canalDoCusto(c) === 'meta'), cor: '#3D8BFF' },
    { label: 'Outros de marketing (vídeo, criativo)', valor: somaAed((c) => c.category === 'marketing' && canalDoCusto(c) === 'outros'), cor: '#E0789E' },
    { label: 'App (servidor, e-mail, build, IA)', valor: somaAed((c) => c.category === 'app'), cor: '#FFB020' },
    { label: 'Repasses', valor: pnlAcum.repasses, cor: '#C7CCD6' },
  ];

  const selRes = resultados.find((r) => r.chave === mes);
  const selBruto = selRes?.bruto ?? receitaBruta;
  const selLiq = selRes?.liq ?? receitaLiquida;
  const ehAtual = mes === mesAtual;
  const margem = (lucro: number, rec: number) => (rec > 0 ? `${Math.round((lucro / rec) * 100)}%` : '—');

  return (
    <>
      <PageHeader
        title="Faturamento e lucro"
        subtitle={`Tudo em AED: a receita das lojas (em R$) é convertida pelo câmbio do painel. Receita por caixa: conta o que a loja cobrou no mês. O anual entra inteiro no mês da compra e zera nos onze seguintes. Líquido = o que chega ao Ninho: ${TEXTO_LIQUIDO}. Câmbio: ${TEXTO_CAMBIO}. Mês calendário para receita e despesa.`}
        right={<MonthFilter value={mes} />}
      />

      {m.pagantes === 0 && (
        <Notice tone="warn">
          Nenhum pagante ainda, então receita e lucro estão zerados. Isso é o número real, não uma
          falha: a cobrança ainda não foi implementada no app. Quando entrar, ela deve gravar em{' '}
          <code>public.subscriptions</code> e estes valores passam a existir sozinhos.
        </Notice>
      )}

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Cartao
          rotulo={`Faturado · todo o período`}
          valor={emAed(receitaBrutaAcum)}
          dica={`${desdeMes ? `Desde ${rotuloMes(desdeMes)} · ` : ''}chegou ${emAed(receitaLiquidaAcum)} · gasto ${emAed(pnlAcum.custoTotal)}`}
        />
        <Cartao
          rotulo="Lucro · todo o período"
          valor={emAed(pnlAcum.lucro)}
          ruim={pnlAcum.lucro < 0}
          dica={`Chegou ${emAed(receitaLiquidaAcum)} − gasto ${emAed(pnlAcum.custoTotal)}`}
        />
        <Cartao
          rotulo={`Faturado · ${rotuloMes(mes)}`}
          valor={emAed(selBruto)}
          destaque
          dica={ehAtual ? `Já cobrado até hoje (${hojeDia.slice(8, 10)}/${hojeDia.slice(5, 7)})` : `Chegou ${emAed(selLiq)}`}
          projecao={ehAtual ? { valor: emAed(projBruto), texto: 'se ninguém cancelar' } : undefined}
        />
        <Cartao
          rotulo={`Lucro · ${rotuloMes(mes)}`}
          valor={emAed(pnl.lucro)}
          ruim={pnl.lucro < 0}
          dica={`Chegou ${emAed(selLiq)} − gasto ${emAed(pnl.custoTotal)}`}
          projecao={ehAtual ? { valor: emAed(projLucro), texto: 'com o gasto lançado até hoje', ruim: projLucro < 0 } : undefined}
        />
      </div>

      <div className="mb-6 grid gap-4 lg:grid-cols-[1.6fr_1fr]">
        <section className="rounded-2xl border border-ninho-borda bg-white p-5">
          <h2 className="text-sm font-bold text-ninho-grafite">Mês a mês: faturado, gasto e lucro</h2>
          <div className="mb-1 mt-2 flex flex-wrap gap-4 text-xs text-ninho-cinza">
            <span className="flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: '#9F86E0' }} />Faturado</span>
            <span className="flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: 'repeating-linear-gradient(45deg,#C9B8EE 0 3px,#EDE4FB 3px 6px)' }} />Ainda vai entrar (mês atual)</span>
            <span className="flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: '#F3A6A6' }} />Gasto</span>
            <span className="flex items-center gap-1.5"><i className="inline-block h-0.5 w-3" style={{ background: '#1E1F25' }} />Lucro (mês atual: projetado)</span>
          </div>
          <MesAMesChart meses={graficoMeses} />
        </section>
        <section className="rounded-2xl border border-ninho-borda bg-white p-5">
          <h2 className="text-sm font-bold text-ninho-grafite">Para onde foi o dinheiro · todo o período</h2>
          <p className="text-xs text-ninho-cinza">Gasto {emAed(pnlAcum.custoTotal)}</p>
          <PizzaGasto fatias={fatias} formatar={emAed} />
        </section>
      </div>

      <h2 className="mb-2 text-sm font-bold text-ninho-grafite">
        Mês a mês <span className="font-normal text-ninho-cinza">· clique num mês para ver os detalhes dele</span>
      </h2>
      <div className="mb-6 overflow-x-auto rounded-2xl border border-ninho-borda bg-white px-3">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-ninho-borda text-[11px] uppercase tracking-wide text-ninho-cinza">
              <th className="px-2 py-2.5 text-left font-medium">Mês</th>
              <th className="px-2 py-2.5 text-right font-medium">Faturado</th>
              <th className="px-2 py-2.5 text-right font-medium">Chegou</th>
              <th className="px-2 py-2.5 text-right font-medium">Gasto</th>
              <th className="px-2 py-2.5 text-right font-medium">Lucro</th>
              <th className="px-2 py-2.5 text-right font-medium">Margem</th>
            </tr>
          </thead>
          <tbody>
            {resultados.map((r) => (
              <tr key={r.chave} className={`border-b border-ninho-borda ${r.chave === mes ? 'bg-[#FAF7FE]' : ''}`}>
                <td className="px-2 py-2.5">
                  <Link href={`?mes=${r.chave}`} className="hover:underline">
                    <span className={r.chave === mes ? 'font-bold' : ''}>{rotuloMes(r.chave)}</span>
                    {r.chave === mesAtual && <span className="text-ninho-cinza"> · até hoje</span>}
                  </Link>
                </td>
                <td className="px-2 py-2.5 text-right">{emAed(r.bruto)}</td>
                <td className="px-2 py-2.5 text-right">{emAed(r.liq)}</td>
                <td className="px-2 py-2.5 text-right">{emAed(r.gasto)}</td>
                <td className={`px-2 py-2.5 text-right ${r.lucro < 0 ? 'text-red-600' : 'text-green-700'}`}>{emAed(r.lucro)}</td>
                <td className={`px-2 py-2.5 text-right ${r.lucro < 0 ? 'text-red-600' : 'text-green-700'}`}>{margem(r.lucro, r.liq)}</td>
              </tr>
            ))}
            <tr className="border-b border-ninho-borda italic text-ninho-cinza">
              <td className="px-2 py-2.5">{rotuloMes(mesAtual)} · projeção</td>
              <td className="px-2 py-2.5 text-right">{emAed(projBruto)}</td>
              <td className="px-2 py-2.5 text-right">{emAed(projLiq)}</td>
              <td className="px-2 py-2.5 text-right">{emAed(atualRes.gasto)} até hoje</td>
              <td className={`px-2 py-2.5 text-right ${projLucro < 0 ? 'text-red-600' : 'text-green-700'}`}>{emAed(projLucro)}</td>
              <td className="px-2 py-2.5 text-right">{margem(projLucro, projLiq)}</td>
            </tr>
            <tr className="border-b border-ninho-borda italic text-ninho-cinza">
              <td className="px-2 py-2.5">{rotuloMes(mesProx)} · previsão</td>
              <td className="px-2 py-2.5 text-right">{emAed(prevProx.total.bruto)}</td>
              <td className="px-2 py-2.5 text-right">{emAed(prevProx.total.liquido)}</td>
              <td className="px-2 py-2.5 text-right">{emAed(fixosProx)} fixos + anúncios</td>
              <td className="px-2 py-2.5 text-right">—</td>
              <td className="px-2 py-2.5 text-right">—</td>
            </tr>
            <tr className="font-bold">
              <td className="px-2 py-2.5">Total</td>
              <td className="px-2 py-2.5 text-right">{emAed(receitaBrutaAcum)}</td>
              <td className="px-2 py-2.5 text-right">{emAed(receitaLiquidaAcum)}</td>
              <td className="px-2 py-2.5 text-right">{emAed(pnlAcum.custoTotal)}</td>
              <td className={`px-2 py-2.5 text-right ${pnlAcum.lucro < 0 ? 'text-red-600' : 'text-green-700'}`}>{emAed(pnlAcum.lucro)}</td>
              <td className={`px-2 py-2.5 text-right ${pnlAcum.lucro < 0 ? 'text-red-600' : 'text-green-700'}`}>{margem(pnlAcum.lucro, receitaLiquidaAcum)}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <h2 className="mb-2 text-sm font-bold text-ninho-grafite">
        {rotuloMes(mesAtual)}: o que já entrou e o que ainda vai entrar
      </h2>
      <div className="mb-8 grid gap-4 lg:grid-cols-[1.6fr_1fr]">
        <section className="rounded-2xl border border-ninho-borda bg-white p-5">
          <h3 className="text-sm font-bold text-ninho-grafite">Faturado do mês, se ninguém cancelar</h3>
          <BarraProjecao partes={[
            { valor: atualRes.bruto, cor: '#9F86E0' },
            { valor: prevAtual.cartao.bruto, cor: '#C9B8EE' },
            { valor: prevAtual.renovacao.bruto, cor: '#E5DBF8' },
          ]} />
          <ul className="divide-y divide-ninho-borda text-sm">
            <li className="flex justify-between gap-3 py-2"><span>✅ Já cobrado (até {hojeDia.slice(8, 10)}/{hojeDia.slice(5, 7)})</span><span>{emAed(atualRes.bruto)}</span></li>
            <li className="flex justify-between gap-3 py-2"><span>💳 Teste com cartão na loja que cobra até o fim do mês ({prevAtual.cartao.cobrancas})</span><span>{emAed(prevAtual.cartao.bruto)}</span></li>
            <li className="flex justify-between gap-3 py-2"><span>🔁 Renovações até o fim do mês ({prevAtual.renovacao.cobrancas})</span><span>{emAed(prevAtual.renovacao.bruto)}</span></li>
            <li className="flex justify-between gap-3 py-2 font-bold"><span>Projeção do mês</span><span>{emAed(projBruto)}</span></li>
          </ul>
          <p className="mt-2 text-xs text-ninho-cinza">
            Chega ao Ninho {emAed(projLiq)} (sem imposto e taxa da loja). Quem cancela o teste, tira o cartão
            ou cancela a assinatura sai da conta na hora; quem é cobrado passa de &quot;vai entrar&quot; para &quot;já cobrado&quot;.
          </p>
        </section>
        <section className="rounded-2xl border border-ninho-borda bg-white p-5">
          <h3 className="text-sm font-bold text-ninho-grafite">Próximos dias</h3>
          <p className="mb-2 text-xs text-ninho-cinza">Quanto deve entrar por dia, até o fim do mês</p>
          <EntradasPorDia dias={diasRestantes} />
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
      <div className="mb-2 grid gap-4 sm:grid-cols-3 lg:grid-cols-6">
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
          value={emAed(mrrLiquido)}
          hint="Recorrência, anual diluído por 12"
          compactHint
        />
        <StatCard label="Repasses do mês" value={emAed(pnl.repasses)} />
        <StatCard
          label="Taxa de conversão"
          value={`${conversao.taxa.toFixed(1)}%`}
          hint={taxaConversaoHint(conversao)}
          compactHint
          accent
        />
      </div>
      <section className="mb-2 mt-4 rounded-2xl border border-ninho-borda bg-white p-6">
        <h2 className="mb-4 text-base font-bold text-ninho-grafite">Assinantes novos por mês (últimos 7 meses)</h2>
        <VerticalBarChart data={assinantesPorMes} height={140} />
      </section>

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

function Cartao({
  rotulo,
  valor,
  dica,
  destaque = false,
  ruim = false,
  projecao,
}: {
  rotulo: string;
  valor: string;
  dica: string;
  destaque?: boolean;
  ruim?: boolean;
  projecao?: { valor: string; texto: string; ruim?: boolean };
}) {
  const caixa = ruim ? 'border-red-200 bg-red-50' : destaque ? 'border-ninho-roxo bg-ninho-roxo-suave' : 'border-ninho-borda bg-white';
  return (
    <div className={`rounded-2xl border p-5 ${caixa}`}>
      <p className="text-xs uppercase tracking-wide text-ninho-cinza">{rotulo}</p>
      <p className={`mt-1 text-3xl font-bold ${ruim ? 'text-red-600' : 'text-ninho-roxo-escuro'}`}>{valor}</p>
      <p className="mt-1 text-xs text-ninho-cinza">{dica}</p>
      {projecao && (
        <p className="mt-3 border-t border-dashed border-ninho-roxo/40 pt-2 text-xs text-ninho-grafite">
          Projeção do mês:{' '}
          <b className={projecao.ruim ? 'text-red-600' : 'text-ninho-roxo-escuro'}>{projecao.valor}</b>
          <br />
          {projecao.texto}
        </p>
      )}
    </div>
  );
}
