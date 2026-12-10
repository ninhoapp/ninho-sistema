import { requireRole } from '@/lib/auth/guard';
import { listCosts, listGastoDiario, type Cost } from '@/lib/painel/store';
import { canalDoCusto, custosDoMes } from '@/lib/metrics';
import { formatAED } from '@/lib/cambio';
import { mesNoPainel, rotuloMes } from '@/lib/dashboard-charts';
import { diaNoPainel } from '@/lib/projecao-receita';
import { PizzaGasto, type FatiaGasto } from '@/components/admin/PainelFinanceiro';
import { DespesasProjecao } from '@/components/admin/DespesasProjecao';
import { PageHeader } from '@/components/admin/PageHeader';
import { StatCard } from '@/components/admin/StatCard';
import { CostsManager } from '@/components/admin/CostsManager';
import { MonthFilter } from '@/components/admin/MonthFilter';
import { ConfirmButton } from '@/components/admin/ConfirmButton';
import { zerarCustosDoMes } from '@/app/admin/(painel)/admin-actions';
import { IconCash, IconServer, IconMegaphone, IconExchange } from '@/components/admin/icons';

export const dynamic = 'force-dynamic';

const CORES_APP = ['#FFB020', '#3FB5AC', '#655C7A', '#F7A83C', '#A3A3AC', '#7C5CD6'];

/** Fatias da pizza: cada anúncio separado e o resto agrupado pelo nome. */
function fatiasDe(lista: Cost[]): FatiaGasto[] {
  const soma = (f: (c: Cost) => boolean) => lista.filter(f).reduce((t, c) => t + Number(c.amount), 0);
  const ehAnuncio = (c: Cost) => c.category === 'marketing';
  const fatias: FatiaGasto[] = [
    { label: 'Apple Ads', valor: soma((c) => ehAnuncio(c) && canalDoCusto(c) === 'apple'), cor: '#9F86E0' },
    { label: 'Meta Ads', valor: soma((c) => ehAnuncio(c) && canalDoCusto(c) === 'meta'), cor: '#3D8BFF' },
    { label: 'Outros de marketing (vídeo, criativo)', valor: soma((c) => ehAnuncio(c) && canalDoCusto(c) === 'outros'), cor: '#E0789E' },
  ];
  const porNome = new Map<string, number>();
  for (const c of lista.filter((c) => !ehAnuncio(c))) {
    // "Supabase, fatura X de 10/11" e "Supabase" viram a mesma fatia.
    const nome = c.label.trim().split(/,|\(|\s[-–]\s/)[0].trim();
    porNome.set(nome, (porNome.get(nome) ?? 0) + Number(c.amount));
  }
  const app = [...porNome.entries()].sort((a, b) => b[1] - a[1]);
  app.slice(0, 5).forEach(([nome, valor], i) => fatias.push({ label: nome, valor, cor: CORES_APP[i] }));
  const resto = app.slice(5).reduce((t, [, v]) => t + v, 0);
  if (resto > 0) fatias.push({ label: 'Outros do app', valor: resto, cor: '#C7CCD6' });
  return fatias.sort((a, b) => b.valor - a.valor);
}

function mesValido(v: string | undefined): string {
  return v && /^\d{4}-\d{2}$/.test(v) ? v : new Date().toISOString().slice(0, 7);
}

export default async function DespesasPage(props: { searchParams: Promise<{ mes?: string }> }) {
  const searchParams = await props.searchParams;
  await requireRole('admin');
  const mes = mesValido(searchParams.mes);
  const custos = await listCosts();

  const doMes = custosDoMes(custos, mes);
  // Fixos ficam lançados para os meses seguintes: separa o que já aconteceu
  // (até o mês atual) do que está só programado.
  const mesAtual = mesNoPainel(new Date());
  const tudo = custosDoMes(custos.filter((c) => c.ref_month.slice(0, 7) <= mesAtual));
  const programado = custosDoMes(custos.filter((c) => c.ref_month.slice(0, 7) > mesAtual));
  const marketing = custos
    .filter((c) => c.category === 'marketing' && c.ref_month.slice(0, 7) === mes)
    .reduce((s, c) => s + Number(c.amount), 0);

  const doMesLista = custos.filter((c) => c.ref_month.slice(0, 7) === mes);
  const ateHoje = custos.filter((c) => c.ref_month.slice(0, 7) <= mesAtual);

  // Dias do mês (fuso do painel): passados até hoje e os que faltam.
  const agora = new Date();
  const hoje = diaNoPainel(agora);
  const [ano, mesN] = mes.split('-').map(Number);
  const diasNoMes = new Date(Date.UTC(ano, mesN, 0)).getUTCDate();
  const ehAtual = mes === mesAtual;
  const diasPassados = ehAtual ? Number(hoje.slice(8, 10)) : mes < mesAtual ? diasNoMes : 0;
  const diasRestantes = ehAtual ? diasNoMes - diasPassados : 0;

  const soma = (lista: Cost[], f: (c: Cost) => boolean) => lista.filter(f).reduce((t, c) => t + Number(c.amount), 0);
  const ehApple = (c: Cost) => c.category === 'marketing' && canalDoCusto(c) === 'apple';
  const ehMeta = (c: Cost) => c.category === 'marketing' && canalDoCusto(c) === 'meta';
  const appleMes = soma(doMesLista, ehApple);
  const metaMes = soma(doMesLista, ehMeta);
  const fixosMes = soma(doMesLista, (c) => c.kind === 'fixo' && !ehApple(c) && !ehMeta(c));
  const outrosMes = doMes.total - appleMes - metaMes - fixosMes;
  const mediaDia = (v: number) => (diasPassados > 0 ? v / diasPassados : 0);

  // Média por dia que vem preenchida na simulação. Meta: últimos 7 dias
  // fechados (painel.gasto_diario). Apple: notas cobradas nos últimos 30 dias.
  const menosDias = (n: number) => diaNoPainel(new Date(agora.getTime() - n * 86_400_000));
  const metaDias = (await listGastoDiario('meta_ads', menosDias(8))).filter((d) => d.dia < hoje).slice(-7);
  const metaPorDia = metaDias.length ? metaDias.reduce((t, d) => t + d.valor, 0) / metaDias.length : mediaDia(metaMes);
  const desde30 = menosDias(30);
  const apple30 = soma(custos, (c) => ehApple(c) && !!c.data_cobranca && c.data_cobranca.slice(0, 10) > desde30 && c.data_cobranca.slice(0, 10) <= hoje);
  const applePorDia = apple30 > 0 ? apple30 / 30 : mediaDia(appleMes);

  return (
    <>
      <PageHeader
        title="Despesas"
        subtitle="Custos de operar o Ninho, todos em AED (custo em US$ ou R$ entra convertido para AED). Cada despesa conta no mês da data da cobrança (mês calendário, igual ao faturamento). Marketing fica separado de App porque é ele que vira CAC."
        right={<MonthFilter value={mes} />}
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label={`Total · ${rotuloMes(mes)}`} value={formatAED(doMes.total)} hint={ehAtual ? `Lançado até hoje (${hoje.slice(8, 10)}/${hoje.slice(5, 7)})` : 'Mês fechado'} accent icon={<IconCash />} />
        <StatCard
          label="Média por dia no mês"
          value={diasPassados > 0 ? formatAED(doMes.total / diasPassados) : '—'}
          hint={diasPassados > 0 ? `Apple ${formatAED(mediaDia(appleMes))} · Meta ${formatAED(mediaDia(metaMes))} por dia (${diasPassados} dias)` : 'Mês ainda não começou'}
          compactHint
          icon={<IconExchange />}
        />
        <StatCard label="Anúncios no mês" value={formatAED(marketing)} hint={`Apple ${formatAED(appleMes)} · Meta ${formatAED(metaMes)} · base do CAC`} compactHint icon={<IconMegaphone />} />
        <StatCard label="Fixos no mês" value={formatAED(doMes.fixos)} hint={`Variáveis ${formatAED(doMes.variaveis)}`} compactHint icon={<IconServer />} />
      </div>

      {ehAtual && (
        <div className="mb-6">
          <DespesasProjecao
            rotuloMes={rotuloMes(mes)}
            diasRestantes={diasRestantes}
            fixos={fixosMes}
            outros={outrosMes}
            canais={[
              { id: 'apple', nome: 'Apple Ads', cor: '#9F86E0', lancado: appleMes, porDia: applePorDia, origemMedia: apple30 > 0 ? 'Média: notas da Apple dos últimos 30 dias' : 'Média do mês até hoje' },
              { id: 'meta', nome: 'Meta Ads', cor: '#3D8BFF', lancado: metaMes, porDia: metaPorDia, origemMedia: metaDias.length ? `Média dos últimos ${metaDias.length} dias` : 'Média do mês até hoje' },
            ]}
          />
        </div>
      )}

      <div className="mb-6 grid gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border border-ninho-borda bg-white p-5">
          <h2 className="text-sm font-bold text-ninho-grafite">Onde mais gastou · {rotuloMes(mes)}</h2>
          <p className="text-xs text-ninho-cinza">Gasto {formatAED(doMes.total)}</p>
          <PizzaGasto fatias={fatiasDe(doMesLista)} formatar={formatAED} />
        </section>
        <section className="rounded-2xl border border-ninho-borda bg-white p-5">
          <h2 className="text-sm font-bold text-ninho-grafite">Onde mais gastou · todo o período</h2>
          <p className="text-xs text-ninho-cinza">Gasto {formatAED(tudo.total)} até {rotuloMes(mesAtual)}</p>
          <PizzaGasto fatias={fatiasDe(ateHoje)} formatar={formatAED} />
        </section>
      </div>

      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-ninho-cinza">
          Acumulado até {mesAtual}: <strong>{formatAED(tudo.total)}</strong>
          {programado.total > 0 && (
            <> · programado para os próximos meses: {formatAED(programado.total)}</>
          )}
        </p>
        {doMesLista.length > 0 && (
          <ConfirmButton
            action={zerarCustosDoMes}
            hidden={{ mes }}
            label={`Zerar despesas de ${mes}`}
            message={`Apagar as ${doMesLista.length} despesas de ${mes}? Não tem desfazer.`}
          />
        )}
      </div>

      <CostsManager custos={custos} mesFiltro={mes} />
    </>
  );
}
