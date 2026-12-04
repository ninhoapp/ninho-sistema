import { pct } from '@/lib/teste-paywall';
import { HORAS_ATIVO, MINIMO_DECIDIDOS_BD, MINUTOS_RESPONDENDO, type TesteBD } from '@/lib/teste-bd';
import { Notice } from '@/components/admin/Notice';

/** Seção "Teste B × D" (pedido do dono, 04/12/2026): o funil do B à
 *  esquerda e o do D à direita, cada um terminando na conversão
 *  (assinaram ÷ quem já decidiu). Números de fetchTesteBD(). */

const COR_B = '#F7A83C';
const COR_D = '#E2709F';

const quandoDubai = (iso: string) =>
  new Intl.DateTimeFormat('pt-BR', { timeZone: 'Asia/Dubai', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
    .format(new Date(iso))
    .replace(',', '');

function Degrau({
  rotulo,
  valor,
  base,
  cor,
  nota,
  ramo = false,
}: {
  rotulo: string;
  valor: number;
  base: number;
  cor: string;
  nota?: string;
  ramo?: boolean;
}) {
  const largura = base > 0 ? Math.max((valor / base) * 100, valor > 0 ? 4 : 0) : 0;
  return (
    <div className={ramo ? 'ml-6 border-l-2 border-dashed border-ninho-borda pl-3' : ''}>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-sm font-semibold text-ninho-grafite">{rotulo}</span>
        <span className="text-right">
          <span className="text-lg font-bold text-ninho-grafite">{valor}</span>
          <span className="ml-2 text-xs text-ninho-cinza">{base > 0 ? `${pct(valor, base)} dos direcionados` : '—'}</span>
        </span>
      </div>
      <div className="mt-1.5 h-7 overflow-hidden rounded-lg bg-ninho-nuvem">
        <div className="h-full rounded-lg transition-all" style={{ width: `${largura}%`, background: ramo ? `${cor}80` : cor }} />
      </div>
      {nota && <p className="mt-1 text-xs text-ninho-cinza">{nota}</p>}
    </div>
  );
}

function Seta({ texto }: { texto?: string }) {
  return (
    <div className="flex items-center gap-2 py-1.5 pl-3 text-xs text-ninho-cinza">
      <span className="text-base leading-none">↓</span>
      {texto && <span>{texto}</span>}
    </div>
  );
}

function Conversao({ assinaram, decididos, cor, cartaoAssinaram, cartaoDecididos, aindaNoTeste }: {
  assinaram: number; decididos: number; cor: string; cartaoAssinaram: number; cartaoDecididos: number; aindaNoTeste: number;
}) {
  return (
    <div className="mt-4 rounded-2xl p-4" style={{ background: `${cor}1F` }}>
      <div className="text-xs font-semibold uppercase tracking-wide text-ninho-grafite">Saída final · conversão</div>
      <div className="mt-1 flex items-baseline gap-3">
        <span className="text-3xl font-black text-ninho-grafite">{decididos > 0 ? pct(assinaram, decididos) : '—'}</span>
        <span className="text-sm text-ninho-grafite">
          {assinaram} assinaram de {decididos} que já decidiram
        </span>
      </div>
      <p className="mt-1 text-xs text-ninho-cinza">
        {aindaNoTeste > 0 ? `${aindaNoTeste} ainda nos dias grátis (ficam fora da conta até decidir). ` : ''}
        Quem pôs o cartão e já decidiu: {cartaoDecididos > 0 ? `${pct(cartaoAssinaram, cartaoDecididos)} pagaram (${cartaoAssinaram} de ${cartaoDecididos})` : 'ninguém ainda'}.
      </p>
      {decididos < MINIMO_DECIDIDOS_BD && (
        <p className="mt-1 text-xs font-semibold text-state-warning">
          Amostra pequena: {decididos} de {MINIMO_DECIDIDOS_BD} decididos para comparar com segurança.
        </p>
      )}
    </div>
  );
}

export function FunilBDSecao({ t }: { t: TesteBD }) {
  const { b, d } = t;
  const dias = t.dias;
  const convB = b.decididos > 0 ? b.assinaram / b.decididos : null;
  const convD = d.decididos > 0 ? d.assinaram / d.decididos : null;
  const lider =
    convB == null || convD == null ? null : convB === convD ? 'empate' : convB > convD ? 'B' : 'D';
  const seguro = b.decididos >= MINIMO_DECIDIDOS_BD && d.decididos >= MINIMO_DECIDIDOS_BD;

  return (
    <section className="mb-8">
      <h2 className="mb-1 text-base font-bold text-ninho-grafite">Teste B × D</h2>
      <p className="mb-4 text-sm text-ninho-cinza">
        Só quem caiu no grupo pelo sorteio, 1 para 1, no mesmo período.
        {t.inicio ? ` Desde ${quandoDubai(t.inicio)} (Dubai), ${dias} ${dias === 1 ? 'dia' : 'dias'}.` : ''}
        {t.modo ? ` Modo do sorteio agora: ${t.modo}.` : ''}
      </p>

      {t.migracaoPendente && (
        <Notice tone="warn">
          A migration <b>00205</b> do Ninho-expo ainda não foi aplicada: sem ela o banco não marca quem é do B novo (perguntas).
        </Notice>
      )}
      {!t.migracaoPendente && !t.inicio && (
        <Notice>
          O teste ainda não começou: nenhum B novo foi sorteado. Ele começa quando o modo do sorteio virar <b>BD</b> (só com o build 61 na loja).
          {t.bForaDoSorteio > 0 ? ` ${t.bForaDoSorteio} conta(s) de teste já passaram pelo B e ficam fora da conta.` : ''}
        </Notice>
      )}

      {t.inicio && (
        <div className={`mb-4 rounded-2xl border p-4 text-sm ${seguro ? 'border-ninho-roxo-suave bg-ninho-roxo-suave text-ninho-roxo-escuro' : 'border-ninho-borda bg-white text-ninho-grafite'}`}>
          {lider == null
            ? 'Ainda não há ninguém que já decidiu nos dois lados: a conversão aparece quando os primeiros períodos grátis acabarem (7 dias).'
            : lider === 'empate'
              ? `Empate até agora: ${pct(b.assinaram, b.decididos)} nos dois.`
              : `Na frente até agora: grupo ${lider} (B ${pct(b.assinaram, b.decididos)} × D ${pct(d.assinaram, d.decididos)}).`}
          {lider != null && !seguro && ' Ainda é cedo para decidir: espere pelo menos 50 decididos em cada lado.'}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        {/* ── B ── */}
        <div className="rounded-2xl border border-ninho-borda bg-white p-5">
          <div className="mb-4 flex items-center gap-2">
            <span className="inline-block h-3 w-3 rounded-sm" style={{ background: COR_B }} />
            <h3 className="text-sm font-bold text-ninho-grafite">B · perguntas + planos sem X</h3>
          </div>
          <Degrau rotulo="Direcionados para o B" valor={b.direcionados} base={b.direcionados} cor={COR_B} />
          <Seta texto={b.direcionados - b.chegaramAosPlanos - b.respondendoAgora > 0 ? `${b.direcionados - b.chegaramAosPlanos - b.respondendoAgora} desistiram nas perguntas` : undefined} />
          <Degrau
            rotulo="Chegaram aos planos (terminaram as perguntas)"
            valor={b.chegaramAosPlanos}
            base={b.direcionados}
            cor={COR_B}
            nota={b.respondendoAgora > 0 ? `${b.respondendoAgora} respondendo agora (entraram há menos de ${MINUTOS_RESPONDENDO} min).` : undefined}
          />
          <Seta texto={b.chegaramAosPlanos > 0 ? `${pct(b.cartao, b.chegaramAosPlanos)} de quem viu os planos pôs o cartão` : undefined} />
          <Degrau
            rotulo="Puseram o cartão (seguiram)"
            valor={b.cartao}
            base={b.direcionados}
            cor={COR_B}
            nota={[
              b.saiuSemCartao > 0 ? `${b.saiuSemCartao} saíram sem cartão pelo X, depois dos 4 min` : '',
              b.presosNosPlanos > 0 ? `${b.presosNosPlanos} nos planos agora, esperando os 4 min` : '',
              b.cartaoNoTeste > 0 ? `${b.cartaoNoTeste} com cartão ainda nos 7 dias grátis` : '',
            ].filter(Boolean).join(' · ') || undefined}
          />
          <Seta />
          <Degrau rotulo="Assinaram" valor={b.assinaram} base={b.direcionados} cor={COR_B} />
          <Conversao assinaram={b.assinaram} decididos={b.decididos} cor={COR_B} cartaoAssinaram={b.cartaoAssinaram} cartaoDecididos={b.cartaoDecididos} aindaNoTeste={b.direcionados - b.decididos} />
        </div>

        {/* ── D ── */}
        <div className="rounded-2xl border border-ninho-borda bg-white p-5">
          <div className="mb-4 flex items-center gap-2">
            <span className="inline-block h-3 w-3 rounded-sm" style={{ background: COR_D }} />
            <h3 className="text-sm font-bold text-ninho-grafite">D · vídeo + planos com X em 7 s</h3>
          </div>
          <Degrau rotulo="Direcionados para o D" valor={d.direcionados} base={d.direcionados} cor={COR_D} />
          <Seta />
          <Degrau
            rotulo="Puseram o cartão"
            valor={d.cartao}
            base={d.direcionados}
            cor={COR_D}
            nota={d.cartaoNoTeste > 0 ? `${d.cartaoNoTeste} ainda nos 7 dias grátis da loja` : undefined}
          />
          <Degrau
            rotulo="Sem cartão, mas lançando"
            valor={d.semCartaoAtivos}
            base={d.direcionados}
            cor={COR_D}
            ramo
            nota={`Fecharam no X e lançaram algo nas últimas ${HORAS_ATIVO} h · ${d.semCartao} sem cartão no total, ${d.semCartao - d.semCartaoAtivos} parados.`}
          />
          <Seta />
          <Degrau
            rotulo="Assinaram"
            valor={d.assinaram}
            base={d.direcionados}
            cor={COR_D}
            nota={d.assinaramSemCartao > 0 ? `${d.assinaramSemCartao} assinaram sem ter passado pelo teste da loja (depois, pelo app).` : undefined}
          />
          <Conversao assinaram={d.assinaram} decididos={d.decididos} cor={COR_D} cartaoAssinaram={d.cartaoAssinaram} cartaoDecididos={d.cartaoDecididos} aindaNoTeste={d.direcionados - d.decididos} />
        </div>
      </div>
      {(t.dForaDoSorteio > 0 || t.bForaDoSorteio > 0) && (
        <p className="mt-2 text-xs text-ninho-cinza">
          Fora da conta no período: {t.dForaDoSorteio} no D sem sorteio (bebê que ainda não nasceu ou conta de teste)
          {t.bForaDoSorteio > 0 ? ` e ${t.bForaDoSorteio} conta(s) de teste no B` : ''}.
        </p>
      )}
    </section>
  );
}
