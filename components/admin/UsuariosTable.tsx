'use client';

import { useState, useMemo, useRef, useCallback } from 'react';
import { useActionState } from 'react';
import { useFormStatus } from 'react-dom';
import {
  excluirUsuarios,
  alterarFimTrial,
  previaDosSelecionados,
  type ExclusaoState,
  type TrialState,
} from '@/app/admin/(painel)/admin-actions';
import { STATUS_ASSINANTE, STATUS_TRIAL_ATIVO, STATUS_TRIAL_EDITAVEL, type StatusConta } from '@/lib/status-conta';
import type { PreviaExclusao } from '@/lib/painel/store';
import type { SeriesPoint } from '@/lib/dashboard-charts';
import { PasswordInput } from '@/components/admin/PasswordInput';
import { applyColumnFilters } from '@/components/admin/ColumnFilter';
import { ThSort, nextSort, type SortDir } from '@/components/admin/ThSort';
import { ORIGENS, ORIGEM_LABEL, ORIGEM_COR, type Origem } from '@/lib/origem';
import { ordemPais, type Pais } from '@/lib/pais';
import type { GrupoTeste } from '@/lib/teste-paywall';
import { TESTE_STYLE } from '@/components/admin/GrupoTesteEstilo';
import { ExportExcelButton } from '@/components/admin/ExportExcelButton';
import { CopyAll } from '@/components/admin/CopyAll';
import { VerticalBarChart } from '@/components/admin/VerticalBarChart';
import { DualScrollTable } from '@/components/admin/TabelaPessoas';

export interface UsuarioRow {
  id: string;
  name: string | null;
  email: string | null;
  /** Não é coluna — só usado na busca por texto. */
  phone: string | null;
  created_at: string;
  /** Nascimento (yyyy-mm-dd) do primeiro bebê que a conta cadastrou. Null =
   *  ainda não cadastrou nenhum. Futuro = ainda não nasceu. Alimenta a
   *  coluna Idade do bebê. */
  birthDate: string | null;
  status: StatusConta;
  /** Nome de quem paga, quando o plano desta conta é herdado de outra que
   *  cuida do mesmo bebê (dono ou cuidador — quem paga cobre os demais).
   *  Null = acesso próprio. Mostrado como legenda sob o badge de Status. */
  herdadoDe: string | null;
  /** Quem trouxe a conta pelo link ou código: parceiro ou consultora (a que
   *  vale, se houver os dois). Null = veio sozinha. Mostrado como legenda sob
   *  o badge de Status, sem coluna nova (pedido do dono, 10/11/2026). */
  indicadoPor: { nome: string; tipo: 'parceiro' | 'consultora' } | null;
  /** Data em que o acesso vigente acaba — trial ou ciclo pago, já resolvida.
   *  Alimenta a coluna Dias. */
  expiraEm: string | null;
  /** Registros reais de ATIVIDADE (sono, mamada, fralda...) — regra da view
   *  `registros_reais`. Rótulo na tela: "Lançamentos". Não inclui momentos. */
  registros: number;
  /** Dias distintos COM registro — usado só no tooltip de Lançamentos. */
  diasRegistro: number;
  /** Momentos (fotos/álbum) criados pela conta — contagem própria, separada
   *  de Lançamentos de propósito (são ações de produto diferentes). */
  momentos: number;
  /** Dias distintos COM abertura do app — usado só no tooltip de Lançamentos. */
  diasAbertura: number;
  sistema: 'ios' | 'android' | 'web' | null;
  appVersion: string | null;
  /** De onde a conta veio. Apple Ads é confirmado pela Apple, conta a conta;
   *  o resto é o que a pessoa respondeu no cadastro. Ver lib/origem.ts. */
  origem: Origem;
  /** País de verdade, pelo fuso do cadastro (ver lib/pais.ts). Null = sem
   *  fuso, ou fuso que não está no mapa — aí a tela mostra o fuso cru. */
  pais: Pais | null;
  /** Fuso do cadastro — só no tooltip de País. */
  fuso: string | null;
  /** Vitrine da App Store onde a pessoa baixou, pela Apple. NÃO é onde ela
   *  está: em 05/12/2026, 6 celulares em Asia/Dubai vieram como Estados
   *  Unidos. Só no tooltip e no CSV, nunca no lugar do país. */
  lojaApple: string | null;
  /** Grupo do teste de paywall (A, B ou C); null = nunca entrou no teste. */
  teste: GrupoTeste | null;
}

const STATUS_STYLE: Record<StatusConta, string> = {
  'Free trial ativo': 'bg-ninho-roxo-suave text-ninho-roxo-escuro',
  'Free trial com cartão': 'bg-ninho-roxo-suave text-ninho-roxo-escuro',
  'Free trial B liberado': 'bg-ninho-roxo-suave text-ninho-roxo-escuro',
  'Free trial expirado': 'bg-[#FDF0E4] text-[#9A5B1E]',
  'Cancelou o teste': 'bg-[#FDF0E4] text-[#9A5B1E]',
  'Premium mensal': 'bg-[#E4F5EC] text-[#2E7D51]',
  'Premium anual': 'bg-[#E4F5EC] text-[#2E7D51]',
  'Básico mensal': 'bg-[#E4F5EC] text-[#2E7D51]',
  'Básico anual': 'bg-[#E4F5EC] text-[#2E7D51]',
  Churn: 'bg-red-50 text-red-600',
  Cadastrado: 'bg-ninho-nuvem text-ninho-cinza',
};

// Toda coluna ordena e filtra — as duas listas cobrem as 10, na mesma ordem
// em que aparecem na tabela.
type SortKey =
  | 'nome' | 'created_at' | 'idade' | 'uso' | 'registros' | 'teste' | 'status'
  | 'dias' | 'origem' | 'pais' | 'versao' | 'momentos' | 'email';

type FilterCol = SortKey;

/** Linhas desenhadas de cada vez na tabela (o resto vem no botão). */
const LINHAS_POR_VEZ = 150;

type StatKey = 'total' | 'hoje' | 'assinantes' | 'trial_ativo' | 'trial_expirado' | 'apagar';

/**
 * Conta que pode ser apagada sem perder nada (dono, 14/12/2026): o teste já
 * acabou sem pagar, nenhum lançamento nem momento, abriu o app no máximo um
 * dia, bebê já nascido e plano próprio (não herdado de quem paga).
 */
function podeApagar(r: UsuarioRow, hoje: string): boolean {
  return (
    (r.status === 'Free trial expirado' || r.status === 'Cancelou o teste') &&
    r.registros === 0 &&
    r.momentos === 0 &&
    r.diasAbertura <= 1 &&
    !!r.birthDate &&
    r.birthDate <= hoje &&
    !r.herdadoDe
  );
}

// Larguras padrão em px, na ordem das células: a primeira é a caixinha de
// seleção (que não ordena nem filtra), as outras seguem CABECALHOS.
// Nome mais estreito e Origem mais larga (pedido do dono em 25/10/2026: o
// nome trunca bem, a origem cortava "Instagram/Facebook").
// Teste trocou de lugar com Momentos (pedido do dono em 02/11/2026): a
// primeira tela, sem rolar, tem que responder a sequência de triagem —
// usa? lança? A ou B? status? quando vence? de onde veio? Momentos é
// diagnóstico de pico de lançamentos, não pergunta de triagem, e foi pro
// lugar que era do Teste.
// País entrou no lugar de Momentos, que foi pra depois de Versão (pedido do
// dono em 02/11/2026, quando a campanha do Apple Ads passou a rodar também
// nos EUA): de onde veio e de que país, lado a lado, sem rolar. Pra País
// caber na tela sem arrastar, Nome, Dias de uso, Lançamentos e Origem
// ficaram mais estreitas (mesmo pedido).
const DEFAULT_COL_WIDTHS = [40, 120, 90, 90, 65, 90, 70, 130, 70, 145, 80, 80, 90, 200];

// Fuso de quem opera o painel (Dubai), não o dos usuários: é daqui que os
// anúncios rodam, e é essa virada de dia que precisa bater com "novos
// usuários hoje". "Hoje" e as datas da tabela seguem ele, não o fuso do
// navegador de quem abre o painel nem o dos usuários (Brasil).
const TZ = 'Asia/Dubai';

function fmt(s: string | null): string {
  if (!s) return '—';
  return new Date(s).toLocaleDateString('pt-BR', {
    day: '2-digit', month: '2-digit', year: '2-digit', timeZone: TZ,
  });
}

/** Data (yyyy-mm-dd) no fuso do Brasil, pra "hoje" bater com a virada do dia. */
function tzDateString(d: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

function dias(r: UsuarioRow): number | null {
  if (!r.expiraEm) return null;
  return Math.ceil((new Date(r.expiraEm).getTime() - Date.now()) / 86400000);
}

function diasLabel(d: number | null): string {
  if (d === null) return '—';
  if (d < 0) return `${Math.abs(d)}d atrás`;
  if (d === 0) return 'Hoje';
  return `${d}d`;
}

function diasClass(d: number | null): string {
  if (d === null) return 'text-ninho-cinza';
  if (d < 0) return 'text-red-500 font-semibold';
  if (d <= 3) return 'text-red-400 font-semibold';
  if (d <= 7) return 'text-[#9A5B1E] font-medium';
  return 'text-ninho-grafite';
}

// ─── IDADE DO BEBÊ ─────────────────────────────────────────────────────
//
// Existe pra separar os dois motivos de "zero Lançamentos": o bebê ainda
// não nasceu (nada a registrar mesmo) vs. a pessoa cadastrou e sumiu. Sem
// essa coluna os dois casos ficam idênticos na tabela.
interface IdadeYMD { anos: number; meses: number; dias: number; futuro: boolean }

/** Diferença calendário (anos/meses/dias) entre hoje e o nascimento.
 *  `futuro: true` quando o nascimento ainda não chegou (data cadastrada
 *  errada, ou bebê a caminho). */
function idadeYMD(nascimentoIso: string): IdadeYMD {
  const nascimento = new Date(`${nascimentoIso}T00:00:00`);
  const agora = new Date();
  const futuro = nascimento.getTime() > agora.getTime();
  const [de, para] = futuro ? [agora, nascimento] : [nascimento, agora];

  let anos = para.getFullYear() - de.getFullYear();
  let meses = para.getMonth() - de.getMonth();
  let dd = para.getDate() - de.getDate();
  if (dd < 0) {
    meses -= 1;
    dd += new Date(para.getFullYear(), para.getMonth(), 0).getDate();
  }
  if (meses < 0) {
    anos -= 1;
    meses += 12;
  }
  return { anos, meses, dias: dd, futuro };
}

/** "1a2m", "1m4d", "5d", "-2m" (nascimento no futuro). Sem bebê cadastrado: "—". */
function idadeLabel(r: UsuarioRow): string {
  if (!r.birthDate) return '—';
  const { anos, meses, dias: dd, futuro } = idadeYMD(r.birthDate);
  let s: string;
  if (anos > 0) s = meses > 0 ? `${anos}a${meses}m` : `${anos}a`;
  else if (meses > 0) s = dd > 0 ? `${meses}m${dd}d` : `${meses}m`;
  else s = `${dd}d`;
  return futuro ? `-${s}` : s;
}

/** Vermelho só quando o nascimento está no futuro — data errada ou bebê a caminho. */
function idadeClass(r: UsuarioRow): string {
  if (r.birthDate && idadeYMD(r.birthDate).futuro) return 'text-red-500 font-semibold';
  return 'text-ninho-grafite';
}

/** Bucket do filtro: meses completos de vida (0m, 1m, 2m…). "Ainda não
 *  nasceu" e "—" (sem bebê cadastrado) não passam por aqui. */
function idadeMesesCompletos(r: UsuarioRow): number {
  const { anos, meses } = idadeYMD(r.birthDate as string);
  return anos * 12 + meses;
}

/** Valor do filtro — DE PROPÓSITO mais grosso que `idadeLabel`: 5d, 20d e
 *  28d caem todos em "0m"; 1m, 1m11d e 1m28d caem todos em "1m". A regra
 *  geral de "bater exatamente com a célula" (ver `colValue`) não vale para
 *  esta coluna. */
function idadeFilterValue(r: UsuarioRow): string {
  if (!r.birthDate) return '—';
  if (idadeYMD(r.birthDate).futuro) return 'Ainda não nasceu';
  return `${idadeMesesCompletos(r)}m`;
}

/** Ordem do filtro de Idade: "Ainda não nasceu" primeiro, depois 0m, 1m,
 *  2m… crescente, e "—" (sem bebê) por último. */
function idadeFilterOrder(v: string): number {
  if (v === 'Ainda não nasceu') return -1;
  const m = /^(\d+)m$/.exec(v);
  return m ? Number(m[1]) : Infinity;
}

/** Dias com sinal (negativo = ainda não nasceu), pra ordenar a coluna.
 *  Sem bebê cadastrado vai pro fim. */
function idadeSortValue(r: UsuarioRow): number {
  if (!r.birthDate) return Infinity;
  return (Date.now() - new Date(`${r.birthDate}T00:00:00`).getTime()) / 86400000;
}

// ─── DIAS DE USO ───────────────────────────────────────────────────────
//
// Dias distintos em que a conta ABRIU o app (evento `app_aberto`), não dias
// com lançamento. É a medida mais completa das duas: 482 das 497 contas têm
// abertura registrada contra 314 com lançamento, e em 272 casos a pessoa abre
// mais dias do que lança — quem usa e não registra só aparece nesta coluna.
//
// Lida junto com Lançamentos, separa três perfis: muito uso e muito
// lançamento (engajada), muito uso e pouco lançamento (gosta mas não virou
// hábito), pouco uso (perdida).
//
// Histórico começa em 19/08/2026, quando `app_aberto` passou a ser gravado —
// conta anterior a isso tem o número subestimado.

/** Lançamentos por dia de uso: o quanto a pessoa aproveita cada abertura. */
function intensidade(r: UsuarioRow): number | null {
  if (r.diasAbertura <= 0) return null;
  return r.registros / r.diasAbertura;
}

function usoTooltip(r: UsuarioRow): string {
  const i = intensidade(r);
  const base = `${r.diasAbertura} dia(s) abrindo o app · ${r.diasRegistro} dia(s) registrando`;
  return i === null ? base : `${base} · ${i.toFixed(1)} lançamento(s) por dia de uso`;
}

/** Destaca quem usa bastante — candidata natural a assinar. */
function usoClass(r: UsuarioRow): string {
  if (r.diasAbertura >= 7) return 'font-semibold text-ninho-roxo-escuro';
  if (r.diasAbertura >= 3) return 'font-medium text-ninho-grafite';
  if (r.diasAbertura === 0) return 'text-ninho-cinza';
  return 'text-ninho-grafite';
}

// ─── ORIGEM ────────────────────────────────────────────────────────────
//
// Por que NÃO é um campo "Meta ou Apple": só o Apple Ads é determinístico. A
// Apple confirma a instalação conta a conta (AdServices). A Meta, no iPhone
// sem permissão de rastreamento, não diz QUEM veio do anúncio — o número dela
// existe só agregado, no Gerenciador (evento Subscribe). Marcar "veio da Meta"
// por eliminação seria inventar: quem não veio do Apple Ads pode ter vindo de
// busca na loja, indicação ou post orgânico.
//
// O que resta por pessoa: Apple Ads (provado) > o que ela respondeu no
// cadastro > sem informação.

function testeTooltip(t: GrupoTeste): string {
  // Sem sorteio: desde 14/11/2026 todo iPhone novo vai direto para o C
  // (00151), o Android para o A (00141), e quem veio por link para o C (00124).
  if (!t.sorteado) return `${t.grupo} — entrou neste grupo sem sorteio (fora da comparação do teste)`;
  if (t.liberadoEm) return 'B — ficou sem cartão (30 min; 2h até 02/11) e ganhou 7 dias sem cartão; no teste continua contando no B';
  if (t.grupo === 'C') return 'C — tela de planos depois do onboarding, com X para fechar e seguir no teste do app';
  return t.grupo === 'A' ? 'A — 7 dias de teste do app, sem cartão' : 'B — tela de planos obrigatória, 7 dias grátis da loja';
}

function origemTooltip(r: UsuarioRow): string {
  if (r.origem === 'apple_ads') {
    return 'Apple Ads — confirmado pela Apple (AdServices), conta a conta';
  }
  if (r.origem === 'sem_informacao') {
    return 'Sem informação: não veio do Apple Ads e não respondeu a pergunta no cadastro. Não significa que veio da Meta.';
  }
  return `${ORIGEM_LABEL[r.origem]} — respondido pela pessoa no cadastro (mistura anúncio e orgânico)`;
}

function sistemaLabel(r: UsuarioRow): string {
  if (r.sistema === 'ios') return 'iOS';
  if (r.sistema === 'android') return 'Android';
  if (r.sistema === 'web') return 'Web';
  return '—';
}

/** Valor textual de cada coluna — é o que o filtro da setinha lista e
 *  compara. Precisa bater EXATAMENTE com o que a célula mostra, senão o
 *  usuário marca um valor no filtro e some linha que estava na tela.
 *  ÚNICA EXCEÇÃO: 'idade' filtra por bucket (ver `idadeFilterValue`), não
 *  pelo texto exato da célula. */
function colValue(r: UsuarioRow, col: FilterCol): string {
  switch (col) {
    case 'nome':       return r.name || '—';
    case 'email':      return r.email || '—';
    case 'created_at': return fmt(r.created_at);
    case 'idade':      return idadeFilterValue(r);
    case 'uso':        return String(r.diasAbertura);
    case 'status':     return r.status;
    case 'registros':  return String(r.registros);
    case 'momentos':   return String(r.momentos);
    case 'dias':       return diasLabel(dias(r));
    case 'origem':     return ORIGEM_LABEL[r.origem];
    case 'pais':       return r.pais ?? r.fuso ?? '—';
    case 'teste':      return r.teste?.grupo ?? '—';
    case 'versao':     return r.appVersion || '—';
  }
}

/** Cabeçalhos na ordem exata das células do corpo e das larguras em
 *  DEFAULT_COL_WIDTHS (deslocadas em 1 por causa da caixa de seleção).
 *  Mexer aqui exige mexer nos três. */
const CABECALHOS: [SortKey, string][] = [
  ['nome', 'Nome'],
  ['created_at', 'Criou em'],
  ['idade', 'Idade do bebê'],
  ['uso', 'Dias de uso'],
  ['registros', 'Lançamentos'],
  ['teste', 'Teste'],
  ['status', 'Status'],
  ['dias', 'Dias'],
  ['origem', 'Origem'],
  ['pais', 'País'],
  ['versao', 'Versão'],
  ['momentos', 'Momentos'],
  ['email', 'E-mail'],
];

/** Todas as colunas, na ordem da tabela. Toda uma delas ordena e filtra. */
const COLUNAS: SortKey[] = CABECALHOS.map(([c]) => c);

/** Colunas cujo filtro lista valores numéricos (ordena por número, não por
 *  texto — senão 10 vem antes de 2). */
const COLUNAS_NUMERICAS: Set<FilterCol> = new Set(['uso', 'registros', 'momentos']);

// ThSort, SortArrow e ResizeHandle vivem em components/admin/ThSort.tsx e a
// rolagem dupla em components/admin/TabelaPessoas.tsx —
// compartilhados com a tabela de Assinantes, pra ordenação e filtro se
// comportarem igual nas duas telas.

function BotaoConfirmar() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="rounded-pill bg-red-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-red-700 disabled:opacity-50"
    >
      {pending ? 'Excluindo...' : 'Excluir definitivamente'}
    </button>
  );
}

function BotaoSalvarTrial() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="rounded-pill bg-ninho-roxo px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-ninho-roxo-escuro disabled:opacity-50"
    >
      {pending ? 'Salvando...' : 'Salvar nova data'}
    </button>
  );
}

/** Dá pra mexer no fim do trial? Só em conta de trial COM acesso próprio —
 *  quem herda de outra conta não tem trial que valha, e mexer aqui não mudaria
 *  o que a pessoa enxerga no app. */
function podeEditarTrial(r: UsuarioRow): boolean {
  return STATUS_TRIAL_EDITAVEL.includes(r.status) && !r.herdadoDe;
}

/** ISO → yyyy-mm-dd no fuso de São Paulo, que é onde a data é gravada
 *  (23:59:59-03:00). Converter por outro fuso faria o campo abrir mostrando
 *  o dia anterior. */
function dateInputValue(iso: string | null): string {
  if (!iso) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(iso));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function UsuariosTable({
  rows,
  usuariosPorDia,
  usuariosPorMes,
  conversao,
  apagadas = 0,
}: {
  rows: UsuarioRow[];
  usuariosPorDia?: SeriesPoint[];
  usuariosPorMes?: SeriesPoint[];
  /** Taxa de conversão (bebês já nascidos) — card informativo, não filtra. */
  conversao?: { valor: string; hint: string };
  /** Contas já apagadas (painel.contas_apagadas): somam no card "Total que já
   *  veio", que é a base da taxa de conversão. */
  apagadas?: number;
}) {
  const [busca, setBusca] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [colWidths, setColWidths] = useState<number[]>(DEFAULT_COL_WIDTHS);
  const dragRef = useRef<{ col: number; startX: number; startW: number } | null>(null);

  const startResize = useCallback((e: React.MouseEvent, col: number) => {
    e.preventDefault();
    dragRef.current = { col, startX: e.clientX, startW: colWidths[col] };
    function onMove(ev: MouseEvent) {
      if (!dragRef.current) return;
      const { col: c, startX, startW } = dragRef.current;
      setColWidths((prev) => {
        const next = [...prev];
        next[c] = Math.max(40, startW + ev.clientX - startX);
        return next;
      });
    }
    function onUp() {
      dragRef.current = null;
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    }
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  }, [colWidths]);

  const [sort, setSort] = useState<{ key: SortKey; dir: SortDir } | null>(null);
  const [colFilters, setColFilters] = useState<Record<FilterCol, Set<string> | null>>(
    () => Object.fromEntries(COLUNAS.map((c) => [c, null])) as Record<FilterCol, Set<string> | null>
  );
  const [statFilter, setStatFilter] = useState<StatKey>('total');

  const [sel, setSel] = useState<Set<string>>(new Set());
  const [confirmando, setConfirmando] = useState(false);
  const [state, action] = useActionState<ExclusaoState, FormData>(excluirUsuarios, {});

  // Edição do fim do trial pela célula "Dias".
  const [editandoTrial, setEditandoTrial] = useState<UsuarioRow | null>(null);
  const [trialState, trialAction] = useActionState<TrialState, FormData>(alterarFimTrial, {});

  function setColFilter(col: FilterCol, next: Set<string> | null) {
    setColFilters((prev) => ({ ...prev, [col]: next }));
  }

  const hojeStr = useMemo(() => tzDateString(new Date()), []);

  const statCounts = useMemo(
    () => ({
      total: rows.length,
      hoje: rows.filter((r) => tzDateString(new Date(r.created_at)) === hojeStr).length,
      assinantes: rows.filter((r) => STATUS_ASSINANTE.includes(r.status)).length,
      trial_ativo: rows.filter((r) => STATUS_TRIAL_ATIVO.includes(r.status)).length,
      trial_expirado: rows.filter((r) => r.status === 'Free trial expirado').length,
      apagar: rows.filter((r) => podeApagar(r, hojeStr)).length,
    }),
    [rows, hojeStr]
  );

  const statCards: { key: StatKey; label: string; value: number }[] = [
    { key: 'total', label: 'Total hoje', value: statCounts.total },
    { key: 'hoje', label: 'Novos usuários hoje', value: statCounts.hoje },
    { key: 'assinantes', label: 'Assinantes', value: statCounts.assinantes },
    { key: 'trial_ativo', label: 'Trial ativo', value: statCounts.trial_ativo },
    { key: 'trial_expirado', label: 'Trial expirado', value: statCounts.trial_expirado },
    { key: 'apagar', label: 'Podem apagar', value: statCounts.apagar },
  ];

  /** Opções do filtro de cada coluna, derivadas das linhas de verdade —
   *  assim nenhuma lista fica desatualizada quando surge um valor novo. */
  const filterOptions = useMemo(() => {
    const out = {} as Record<FilterCol, string[]>;
    for (const col of COLUNAS) {
      const vals = Array.from(new Set(rows.map((r) => colValue(r, col))));
      if (col === 'idade') {
        vals.sort((a, b) => idadeFilterOrder(a) - idadeFilterOrder(b));
      } else if (COLUNAS_NUMERICAS.has(col)) {
        vals.sort((a, b) => Number(a) - Number(b));
      } else {
        vals.sort((a, b) => a.localeCompare(b, 'pt-BR'));
      }
      out[col] = vals;
    }
    return out;
  }, [rows]);

  function toggleSort(key: SortKey) {
    setSort((prev) => nextSort(prev, key));
  }

  function limpar() {
    setBusca('');
    setDateFrom('');
    setDateTo('');
    setSort(null);
    setColFilters(
      Object.fromEntries(COLUNAS.map((c) => [c, null])) as Record<FilterCol, Set<string> | null>
    );
    setStatFilter('total');
  }

  const filteredRows = useMemo(() => {
    let r = [...rows];

    if (statFilter === 'hoje') r = r.filter((u) => tzDateString(new Date(u.created_at)) === hojeStr);
    if (statFilter === 'assinantes') r = r.filter((u) => STATUS_ASSINANTE.includes(u.status));
    if (statFilter === 'trial_ativo') r = r.filter((u) => STATUS_TRIAL_ATIVO.includes(u.status));
    if (statFilter === 'trial_expirado') r = r.filter((u) => u.status === 'Free trial expirado');
    if (statFilter === 'apagar') r = r.filter((u) => podeApagar(u, hojeStr));

    if (busca.trim()) {
      const q = busca.trim().toLowerCase();
      r = r.filter(
        (u) =>
          u.name?.toLowerCase().includes(q) ||
          u.email?.toLowerCase().includes(q) ||
          u.phone?.includes(q) ||
          u.indicadoPor?.nome.toLowerCase().includes(q)
      );
    }

    if (dateFrom) r = r.filter((u) => tzDateString(new Date(u.created_at)) >= dateFrom);
    if (dateTo) r = r.filter((u) => tzDateString(new Date(u.created_at)) <= dateTo);

    r = applyColumnFilters(r, colFilters, colValue);

    if (sort) {
      r.sort((a, b) => {
        let cmp = 0;
        switch (sort.key) {
          case 'nome': cmp = (a.name ?? '').localeCompare(b.name ?? '', 'pt-BR'); break;
          case 'email': cmp = (a.email ?? '').localeCompare(b.email ?? '', 'pt-BR'); break;
          case 'created_at': cmp = new Date(a.created_at).getTime() - new Date(b.created_at).getTime(); break;
          case 'idade': cmp = idadeSortValue(a) - idadeSortValue(b); break;
          case 'uso': cmp = a.diasAbertura - b.diasAbertura; break;
          case 'status': cmp = a.status.localeCompare(b.status, 'pt-BR'); break;
          case 'registros': cmp = a.registros - b.registros; break;
          case 'momentos': cmp = a.momentos - b.momentos; break;
          case 'dias': cmp = (dias(a) ?? Infinity) - (dias(b) ?? Infinity); break;
          // Ordena pela ordem de ORIGENS (pagos primeiro, "sem informação" por
          // último), não alfabética — é a leitura útil do canal.
          case 'origem': cmp = ORIGENS.indexOf(a.origem) - ORIGENS.indexOf(b.origem); break;
          // Brasil primeiro, depois alfabético; sem país no fim.
          case 'pais': cmp = ordemPais(a.pais).localeCompare(ordemPais(b.pais), 'pt-BR'); break;
          case 'teste': cmp = (a.teste?.grupo ?? 'Z').localeCompare(b.teste?.grupo ?? 'Z'); break;
          case 'versao': cmp = (a.appVersion ?? '').localeCompare(b.appVersion ?? '', 'pt-BR'); break;
        }
        return sort.dir === 'asc' ? cmp : -cmp;
      });
    }

    return r;
  }, [rows, busca, dateFrom, dateTo, colFilters, sort, statFilter, hojeStr]);

  const hasColFilter = Object.values(colFilters).some((v) => v !== null);
  // Barra escolhida nos gráficos = o filtro de datas bate exatamente com ela.
  const fimDoMes = (ym: string) => {
    const [y, m] = ym.split('-').map(Number);
    return `${ym}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`;
  };
  const diaEscolhido = (() => {
    if (!dateFrom || dateFrom !== dateTo) return null;
    const i = (usuariosPorDia ?? []).findIndex((p) => p.key === dateFrom);
    return i >= 0 ? i : null;
  })();
  const mesEscolhido = (() => {
    if (!dateFrom || !dateTo) return null;
    const i = (usuariosPorMes ?? []).findIndex((p) => p.key && dateFrom === `${p.key}-01` && dateTo === fimDoMes(p.key));
    return i >= 0 ? i : null;
  })();
  function filtrarDatas(de: string, ate: string, jaEscolhida: boolean) {
    if (jaEscolhida) {
      setDateFrom('');
      setDateTo('');
    } else {
      setDateFrom(de);
      setDateTo(ate);
    }
  }
  function clicarDia(i: number) {
    const k = usuariosPorDia?.[i]?.key;
    if (k) filtrarDatas(k, k, diaEscolhido === i);
  }
  function clicarMes(i: number) {
    const k = usuariosPorMes?.[i]?.key;
    if (k) filtrarDatas(`${k}-01`, fimDoMes(k), mesEscolhido === i);
  }

  const hasFilter = busca || sort || hasColFilter || statFilter !== 'total' || dateFrom || dateTo;

  // Só as primeiras linhas vão para a tela (dono, 14/12/2026: com 3.350
  // contas a página pesava 9,5 MB e levava até 15 s para abrir). Cards,
  // filtros, seleção, e-mails e Excel continuam usando TODAS as linhas
  // filtradas; mudou filtro ou ordem, volta para as primeiras.
  const [mostrar, setMostrar] = useState({ de: filteredRows, n: LINHAS_POR_VEZ });
  const nNaTela = mostrar.de === filteredRows ? mostrar.n : LINHAS_POR_VEZ;
  const linhasNaTela = filteredRows.length > nNaTela ? filteredRows.slice(0, nNaTela) : filteredRows;
  const faltam = filteredRows.length - linhasNaTela.length;

  // A seleção só vale pra quem está VISÍVEL — filtrou, sai da conta (e da
  // exclusão). Sem isso dava pra apagar alguém que já nem está na tela.
  const visiveisIds = useMemo(() => new Set(filteredRows.map((r) => r.id)), [filteredRows]);
  const ids = useMemo(() => Array.from(sel).filter((id) => visiveisIds.has(id)), [sel, visiveisIds]);

  // Impacto somado dos selecionados, pra confirmação ser concreta. Buscado só
  // ao abrir a confirmação — calcular pra todo mundo no carregamento da tela
  // era uma RPC por usuário e deixava a página lenta.
  const [impacto, setImpacto] = useState<PreviaExclusao | null>(null);
  const [impactoErro, setImpactoErro] = useState(false);

  function abrirConfirmacao() {
    setConfirmando(true);
    setImpacto(null);
    setImpactoErro(false);
    previaDosSelecionados(ids).then(setImpacto, () => setImpactoErro(true));
  }

  function toggle(id: string) {
    setSel((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }

  function toggleTodos() {
    setSel(ids.length === filteredRows.length ? new Set() : new Set(filteredRows.map((u) => u.id)));
  }

  // Exporta exatamente o que está na tela (já filtrado/ordenado), não a lista bruta.
  const exportRows = useMemo(
    () =>
      filteredRows.map((r) => ({
        Nome: r.name || '',
        'Criou em': fmt(r.created_at),
        'Idade do bebê': idadeLabel(r),
        'Dias de uso': r.diasAbertura,
        Lançamentos: r.registros,
        'Lançamentos por dia de uso': intensidade(r)?.toFixed(1) ?? '',
        'Teste de paywall': r.teste ? testeTooltip(r.teste) : '',
        Status: r.status,
        'Herdado de': r.herdadoDe || '',
        'Veio por': r.indicadoPor ? `${r.indicadoPor.nome} (${r.indicadoPor.tipo})` : '',
        Dias: diasLabel(dias(r)),
        Origem: ORIGEM_LABEL[r.origem],
        País: r.pais ?? '',
        Fuso: r.fuso ?? '',
        'Loja da Apple': r.lojaApple ?? '',
        Sistema: r.sistema ? sistemaLabel(r) : '',
        Versão: r.appVersion || '',
        Momentos: r.momentos,
        'E-mail': r.email || '',
      })),
    [filteredRows]
  );

  const TABLE_MIN_W = colWidths.reduce((a, b) => a + b, 0);

  // Sucesso: limpa a seleção e mostra o que de fato aconteceu.
  if (state.ok && state.resumo && confirmando) {
    return (
      <div className="rounded-2xl border border-ninho-borda bg-white p-6">
        <p className="text-sm font-semibold text-ninho-grafite">
          {state.resumo.usuarios}{' '}
          {state.resumo.usuarios === 1 ? 'usuário excluído' : 'usuários excluídos'}.
        </p>
        <p className="mt-1 text-sm text-ninho-cinza">
          {state.resumo.bebesApagados}{' '}
          {state.resumo.bebesApagados === 1 ? 'bebê apagado' : 'bebês apagados'}
          {state.resumo.bebesTransferidos > 0 &&
            `, ${state.resumo.bebesTransferidos} transferido(s) para outro cuidador`}
          .
        </p>
        <button
          onClick={() => window.location.reload()}
          className="mt-4 rounded-pill bg-ninho-roxo px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-ninho-roxo-escuro"
        >
          Atualizar lista
        </button>
      </div>
    );
  }

  return (
    <div>
      {/* ── Cards clicáveis (filtro rápido) ──────────────────────────── */}
      <section className="mb-4 grid grid-cols-2 gap-4 md:grid-cols-4 xl:grid-cols-8">
        {/* Dois totais (dono, 14/12/2026): contas apagadas saem do "Total hoje"
            mas continuam aqui, que é a base da taxa de conversão. */}
        <div className="rounded-2xl border border-ninho-borda bg-white p-5">
          <p className="text-xs uppercase tracking-wide text-ninho-cinza">Total que já veio</p>
          <p className="mt-1 text-3xl font-bold text-ninho-roxo-escuro">{rows.length + apagadas}</p>
          <p className="mt-1 text-[10px] text-ninho-cinza">
            {apagadas > 0 ? `${apagadas} já apagadas` : 'Todas as contas até hoje'}
          </p>
        </div>
        {statCards.map(({ key, label, value }) => {
          const active = statFilter === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => setStatFilter(active ? 'total' : key)}
              className={[
                'rounded-2xl border p-5 text-left transition-all',
                active
                  ? 'border-ninho-roxo bg-ninho-roxo-suave ring-2 ring-ninho-roxo'
                  : 'border-ninho-borda bg-white hover:border-ninho-roxo hover:bg-ninho-roxo-suave',
              ].join(' ')}
            >
              <p className="text-xs uppercase tracking-wide text-ninho-cinza">{label}</p>
              <p className="mt-1 text-3xl font-bold text-ninho-roxo-escuro">{value}</p>
              {active && key !== 'total' && (
                <p className="mt-1 text-xs text-ninho-roxo-escuro">filtro ativo</p>
              )}
            </button>
          );
        })}
        {conversao && (
          <div className="rounded-2xl border border-ninho-roxo bg-ninho-roxo-suave p-5">
            <p className="text-xs uppercase tracking-wide text-ninho-cinza">Taxa de conversão</p>
            <p className="mt-1 text-3xl font-bold text-ninho-roxo-escuro">{conversao.valor}</p>
            <p className="mt-1 text-[10px] text-ninho-cinza">{conversao.hint}</p>
          </div>
        )}
      </section>

      {/* ── Novos usuários (dia/mês) ─────────────────────────────────── */}
      {/* Clicar numa barra filtra a tabela por aquele dia ou mês (usa o
          mesmo "Criou entre" de baixo); clicar de novo tira o filtro. */}
      {(usuariosPorDia?.length || usuariosPorMes?.length) ? (
        <div className="mb-6 grid gap-6 lg:grid-cols-2">
          <section className="rounded-2xl border border-ninho-borda bg-white p-6">
            <h2 className="mb-4 text-base font-bold text-ninho-grafite">
              Usuários novos por dia (hoje e os 7 dias antes)
            </h2>
            <VerticalBarChart data={usuariosPorDia ?? []} height={140} onBarClick={clicarDia} selecionada={diaEscolhido} />
            <p className="mt-2 text-[11px] text-ninho-cinza">Clique num dia para ver só quem entrou nele. O 1º dia é o de quem tem o teste de 7 dias vencendo hoje.</p>
          </section>
          <section className="rounded-2xl border border-ninho-borda bg-white p-6">
            <h2 className="mb-4 text-base font-bold text-ninho-grafite">
              Usuários novos por mês (últimos 7 meses)
            </h2>
            <VerticalBarChart data={usuariosPorMes ?? []} height={140} onBarClick={clicarMes} selecionada={mesEscolhido} />
            <p className="mt-2 text-[11px] text-ninho-cinza">Clique num mês para ver só quem entrou nele.</p>
          </section>
        </div>
      ) : null}

      {/* ── Painel de filtros ─────────────────────────────────────────── */}
      <section className="mb-4 rounded-2xl border border-ninho-borda bg-white p-4">
        {/* Linha 0: filtro por data de cadastro */}
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <span className="whitespace-nowrap text-xs font-medium text-ninho-cinza">Criou entre:</span>
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="rounded-pill border border-ninho-borda px-3 py-1.5 text-xs text-ninho-grafite focus:border-ninho-roxo focus:outline-none"
          />
          <span className="text-xs text-ninho-cinza">e</span>
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="rounded-pill border border-ninho-borda px-3 py-1.5 text-xs text-ninho-grafite focus:border-ninho-roxo focus:outline-none"
          />
          {(dateFrom || dateTo) && (
            <button
              type="button"
              onClick={() => { setDateFrom(''); setDateTo(''); }}
              className="text-xs text-ninho-cinza hover:text-red-500"
            >
              ✕ limpar datas
            </button>
          )}
        </div>

        {/* Linha 1: busca + ações */}
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <div className="relative min-w-[200px] flex-1">
            <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-ninho-cinza">
              <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                <circle cx="11" cy="11" r="8" />
                <path d="M21 21l-4.35-4.35" />
              </svg>
            </span>
            <input
              type="text"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar por nome, e-mail ou WhatsApp..."
              className="w-full rounded-pill border border-ninho-borda py-2 pl-9 pr-4 text-sm text-ninho-grafite placeholder:text-ninho-cinza focus:border-ninho-roxo focus:outline-none"
            />
          </div>

          {hasFilter && (
            <button
              type="button"
              onClick={limpar}
              className="rounded-pill border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-500 transition hover:bg-red-100"
            >
              ✕ Limpar tudo
            </button>
          )}

          <CopyAll
            label="Copiar e-mails"
            values={filteredRows.map((r) => r.email).filter((e): e is string => Boolean(e))}
          />
          <ExportExcelButton rows={exportRows} filename="ninho-usuarios" sheetName="Usuários" />

          <span className="ml-auto text-xs text-ninho-cinza">
            {filteredRows.length} de {rows.length} usuário{rows.length !== 1 ? 's' : ''}
          </span>
        </div>

        <p className="text-xs text-ninho-cinza">
          Toda coluna ordena (clique no título) e filtra (seta ▾ no cabeçalho). Listas com muitos
          valores têm busca dentro do filtro.
        </p>
      </section>

      {/* ── Barra de seleção ──────────────────────────────────────────── */}
      {ids.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-ninho-roxo bg-ninho-roxo-suave px-5 py-3">
          <span className="text-sm font-medium text-ninho-roxo-escuro">
            {ids.length} {ids.length === 1 ? 'usuário selecionado' : 'usuários selecionados'}
          </span>
          <div className="flex gap-2">
            <button
              onClick={() => setSel(new Set())}
              className="rounded-pill border border-ninho-roxo px-4 py-2 text-xs font-medium text-ninho-roxo-escuro transition hover:bg-white"
            >
              Limpar seleção
            </button>
            <button
              onClick={abrirConfirmacao}
              className="rounded-pill bg-red-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-red-700"
            >
              Excluir {ids.length === 1 ? 'usuário' : 'usuários'}
            </button>
          </div>
        </div>
      )}

      {confirmando && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="max-h-full w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6">
            <h2 className="text-lg font-bold text-ninho-grafite">
              Excluir {ids.length} {ids.length === 1 ? 'usuário' : 'usuários'}?
            </h2>
            <p className="mt-2 text-sm text-ninho-cinza">
              Isso é definitivo e não tem desfazer. Não é só a conta — some tudo que estiver
              vinculado a ela.
            </p>

            <div className="mt-4 rounded-xl bg-ninho-nuvem p-4 text-sm">
              <p className="mb-2 font-semibold text-ninho-grafite">O que vai ser apagado:</p>
              {impactoErro ? (
                <p className="text-red-600">
                  Não foi possível calcular o impacto agora. A exclusão ainda apaga bebês, rotina
                  e fotos vinculados a essas contas.
                </p>
              ) : !impacto ? (
                <p className="text-ninho-cinza">Calculando…</p>
              ) : (
                <>
                  <ul className="flex flex-col gap-1 text-ninho-cinza">
                    <li>
                      <strong className="text-ninho-grafite">{impacto.bebes_exclusivos}</strong>{' '}
                      {impacto.bebes_exclusivos === 1 ? 'bebê' : 'bebês'} — com rotina, vacinas,
                      crescimento, consultas e álbuns
                    </li>
                    <li>
                      <strong className="text-ninho-grafite">{impacto.registros}</strong> registros
                      de rotina
                    </li>
                    <li>
                      <strong className="text-ninho-grafite">{impacto.fotos}</strong> fotos
                    </li>
                  </ul>
                  {impacto.bebes_transferidos > 0 && (
                    <p className="mt-3 border-t border-ninho-borda pt-3 text-ninho-grafite">
                      <strong>{impacto.bebes_transferidos}</strong>{' '}
                      {impacto.bebes_transferidos === 1 ? 'bebê' : 'bebês'} não{' '}
                      {impacto.bebes_transferidos === 1 ? 'será apagado' : 'serão apagados'}: tem
                      outro cuidador na conta e a posse passa para ele.
                    </p>
                  )}
                </>
              )}
            </div>

            <form action={action} className="mt-5 flex flex-col gap-3">
              <input type="hidden" name="ids" value={ids.join(',')} />
              {state.error && (
                <div className="rounded-xl bg-red-50 p-3 text-sm text-red-600">{state.error}</div>
              )}
              <label className="text-xs text-ninho-cinza">
                Digite sua senha de administrador para confirmar
                <div className="mt-1">
                  <PasswordInput name="senha" placeholder="Sua senha" autoComplete="current-password" />
                </div>
              </label>
              <div className="flex flex-wrap gap-2">
                <BotaoConfirmar />
                <button
                  type="button"
                  onClick={() => setConfirmando(false)}
                  className="rounded-pill border border-ninho-borda px-5 py-2.5 text-sm font-medium text-ninho-cinza transition hover:border-ninho-roxo hover:text-ninho-roxo"
                >
                  Cancelar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Mudar fim do trial ────────────────────────────────────────── */}
      {editandoTrial && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="max-h-full w-full max-w-md overflow-y-auto rounded-2xl bg-white p-6">
            {trialState.ok && trialState.novaData ? (
              <>
                <h2 className="text-lg font-bold text-ninho-grafite">Trial atualizado</h2>
                <p className="mt-2 text-sm text-ninho-cinza">
                  O trial de <strong className="text-ninho-grafite">{editandoTrial.name || editandoTrial.email}</strong>{' '}
                  agora vale até{' '}
                  <strong className="text-ninho-grafite">
                    {new Date(`${trialState.novaData}T12:00:00`).toLocaleDateString('pt-BR')}
                  </strong>
                  .
                </p>
                <button
                  onClick={() => window.location.reload()}
                  className="mt-4 rounded-pill bg-ninho-roxo px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-ninho-roxo-escuro"
                >
                  Atualizar lista
                </button>
              </>
            ) : (
              <>
                <h2 className="text-lg font-bold text-ninho-grafite">Mudar fim do trial</h2>
                <p className="mt-2 text-sm text-ninho-cinza">
                  <strong className="text-ninho-grafite">{editandoTrial.name || 'Sem nome'}</strong>
                  {editandoTrial.email && ` · ${editandoTrial.email}`}
                </p>

                <div className="mt-4 rounded-xl bg-ninho-nuvem p-4 text-sm">
                  <p className="text-ninho-cinza">
                    Hoje: <strong className="text-ninho-grafite">{editandoTrial.status}</strong>,
                    acaba em{' '}
                    <strong className="text-ninho-grafite">{fmt(editandoTrial.expiraEm)}</strong>{' '}
                    ({diasLabel(dias(editandoTrial))}).
                  </p>
                </div>

                <form action={trialAction} className="mt-5 flex flex-col gap-3">
                  <input type="hidden" name="id" value={editandoTrial.id} />

                  {trialState.error && (
                    <div className="rounded-xl bg-red-50 p-3 text-sm text-red-600">
                      {trialState.error}
                    </div>
                  )}

                  <label className="text-xs text-ninho-cinza">
                    Nova data de fim do trial
                    <input
                      type="date"
                      name="data"
                      required
                      defaultValue={dateInputValue(editandoTrial.expiraEm)}
                      className="mt-1 w-full rounded-xl border border-ninho-borda px-3 py-2 text-sm text-ninho-grafite focus:border-ninho-roxo focus:outline-none"
                    />
                    <span className="mt-1 block text-[11px] text-ninho-cinza">
                      Vale até o fim desse dia no horário de Brasília (23:59).
                    </span>
                  </label>

                  <label className="text-xs text-ninho-cinza">
                    Digite sua senha de administrador para confirmar
                    <div className="mt-1">
                      <PasswordInput
                        name="senha"
                        placeholder="Sua senha"
                        autoComplete="current-password"
                      />
                    </div>
                  </label>

                  <div className="flex flex-wrap gap-2">
                    <BotaoSalvarTrial />
                    <button
                      type="button"
                      onClick={() => setEditandoTrial(null)}
                      className="rounded-pill border border-ninho-borda px-5 py-2.5 text-sm font-medium text-ninho-cinza transition hover:border-ninho-roxo hover:text-ninho-roxo"
                    >
                      Cancelar
                    </button>
                  </div>
                </form>
              </>
            )}
          </div>
        </div>
      )}

      {/* ── Tabela com scrollbar dupla ────────────────────────────────── */}
      <section>
        <DualScrollTable minWidth={TABLE_MIN_W}>
          <colgroup>
            {colWidths.map((w, i) => (
              <col key={i} style={{ width: w }} />
            ))}
          </colgroup>
          <thead>
            <tr className="border-b-2 border-ninho-borda text-left text-xs font-medium text-ninho-cinza">
              <th className="border-r border-ninho-borda p-3">
                <input
                  type="checkbox"
                  checked={filteredRows.length > 0 && ids.length === filteredRows.length}
                  onChange={toggleTodos}
                  aria-label="Selecionar todos"
                  className="accent-ninho-roxo"
                />
              </th>
              {/* Uma fonte só pro cabeçalho: toda coluna ordena e filtra, sem
                  exceção escrita à mão que possa ficar pra trás. */}
              {CABECALHOS.map(([col, label], i) => (
                <ThSort
                  key={col}
                  col={col}
                  label={label}
                  onResize={(e) => startResize(e, i + 1)}
                  filterOptions={filterOptions[col]}
                  filterSelected={colFilters[col]}
                  onFilterChange={(v) => setColFilter(col, v)}
                  sort={sort}
                  onSort={toggleSort}
                />
              ))}
            </tr>
          </thead>
          <tbody>
            {filteredRows.length === 0 && (
              <tr>
                <td colSpan={CABECALHOS.length + 1} className="p-6 text-center text-ninho-cinza">
                  {rows.length === 0
                    ? 'Nenhum usuário cadastrado ainda.'
                    : 'Sem usuários com esses filtros.'}
                </td>
              </tr>
            )}
            {linhasNaTela.map((r) => {
              const d = dias(r);
              const marcado = sel.has(r.id);
              return (
                <tr
                  key={r.id}
                  className={`border-b border-ninho-borda transition-colors ${
                    marcado ? 'bg-ninho-roxo-suave/40' : 'hover:bg-ninho-nuvem'
                  }`}
                >
                  {/* A ordem daqui tem que espelhar CABECALHOS e DEFAULT_COL_WIDTHS. */}
                  <td className="p-3">
                    <input
                      type="checkbox"
                      checked={marcado}
                      onChange={() => toggle(r.id)}
                      aria-label={`Selecionar ${r.name || r.email || 'usuário'}`}
                      className="accent-ninho-roxo"
                    />
                  </td>
                  <td className="p-3">
                    <div className="truncate font-medium text-ninho-grafite" title={r.name ?? undefined}>
                      {r.name || '—'}
                    </div>
                  </td>
                  <td className="overflow-hidden p-3 text-ninho-cinza">
                    <div className="truncate">{fmt(r.created_at)}</div>
                  </td>
                  <td className={`overflow-hidden p-3 tabular-nums ${idadeClass(r)}`}>
                    <div className="truncate">{idadeLabel(r)}</div>
                  </td>
                  <td
                    className={`overflow-hidden p-3 text-right tabular-nums ${usoClass(r)}`}
                    title={usoTooltip(r)}
                  >
                    {r.diasAbertura}
                  </td>
                  <td
                    className="overflow-hidden p-3 text-right font-medium tabular-nums text-ninho-grafite"
                    title={`${r.diasRegistro} dia(s) registrando · ${r.diasAbertura} dia(s) abrindo o app`}
                  >
                    {r.registros}
                  </td>
                  <td className="overflow-hidden p-3">
                    {r.teste ? (
                      <span
                        className={`inline-block rounded-pill px-2 py-0.5 text-xs font-semibold ${
                          r.teste.sorteado ? TESTE_STYLE[r.teste.grupo] : 'bg-ninho-nuvem text-ninho-cinza'
                        }`}
                        title={testeTooltip(r.teste)}
                      >
                        {r.teste.grupo}
                      </span>
                    ) : (
                      <span className="text-ninho-cinza">—</span>
                    )}
                  </td>
                  <td className="overflow-hidden p-3">
                    <span className={`rounded-pill px-2 py-0.5 text-xs ${STATUS_STYLE[r.status]}`}>
                      {r.status}
                    </span>
                    {r.herdadoDe && (
                      <div className="mt-1 truncate text-[10px] text-ninho-cinza" title={`Herdado de ${r.herdadoDe}`}>
                        ↳ herdado de {r.herdadoDe}
                      </div>
                    )}
                    {r.indicadoPor && (
                      <div
                        className="mt-1 truncate text-[10px] font-semibold text-ninho-roxo-escuro"
                        title={`Veio pelo link ou código ${r.indicadoPor.tipo === 'consultora' ? 'da consultora' : 'do parceiro'} ${r.indicadoPor.nome}`}
                      >
                        ↳ via {r.indicadoPor.nome} · {r.indicadoPor.tipo}
                      </div>
                    )}
                  </td>
                  <td className={`overflow-hidden p-3 tabular-nums ${diasClass(d)}`}>
                    {podeEditarTrial(r) ? (
                      <button
                        type="button"
                        onClick={() => setEditandoTrial(r)}
                        title="Clique para mudar o fim do trial"
                        className="w-full truncate rounded px-1 text-left underline decoration-dotted underline-offset-4 transition hover:bg-ninho-roxo-suave hover:text-ninho-roxo-escuro"
                      >
                        {diasLabel(d)}
                      </button>
                    ) : (
                      <div className="truncate">{diasLabel(d)}</div>
                    )}
                  </td>
                  <td className="overflow-hidden p-3">
                    <span
                      className="inline-flex max-w-full items-center gap-1.5 rounded-pill bg-ninho-nuvem px-2 py-0.5 text-xs font-medium text-ninho-grafite"
                      title={origemTooltip(r)}
                    >
                      <i
                        className="inline-block h-2 w-2 shrink-0 rounded-full"
                        style={{ background: ORIGEM_COR[r.origem] }}
                      />
                      <span className="truncate">{ORIGEM_LABEL[r.origem]}</span>
                    </span>
                  </td>
                  <td
                    className="overflow-hidden p-3 text-ninho-grafite"
                    title={[
                      r.fuso ? `Pelo fuso do cadastro: ${r.fuso}` : 'Sem fuso no cadastro',
                      // A loja só aparece quando diz outra coisa que o fuso —
                      // aí ela explica a diferença em vez de confundir.
                      r.lojaApple && r.lojaApple !== r.pais
                        ? `Baixou na loja da Apple de: ${r.lojaApple}`
                        : null,
                    ]
                      .filter(Boolean)
                      .join('\n')}
                  >
                    <div className="truncate">
                      {r.pais ? (
                        r.pais
                      ) : (
                        // Sem país, mostra o fuso cru: é o dado que existe,
                        // melhor que "Outro" ou um chute.
                        <span className="font-mono text-xs text-ninho-cinza">{r.fuso ?? '—'}</span>
                      )}
                    </div>
                  </td>
                  <td
                    className="overflow-hidden p-3 text-ninho-cinza"
                    title={r.sistema ? sistemaLabel(r) : undefined}
                  >
                    <div className="truncate font-mono text-xs">{r.appVersion || '—'}</div>
                  </td>
                  <td className="overflow-hidden p-3 text-right font-medium tabular-nums text-ninho-grafite">
                    {r.momentos}
                  </td>
                  <td className="p-3">
                    <div className="truncate text-ninho-grafite" title={r.email ?? undefined}>
                      {r.email || '—'}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </DualScrollTable>
        {faltam > 0 && (
          <div className="mt-3 flex flex-wrap items-center justify-center gap-2 text-sm">
            <span className="text-ninho-cinza">
              Mostrando {linhasNaTela.length} de {filteredRows.length}
            </span>
            <button
              type="button"
              onClick={() => setMostrar({ de: filteredRows, n: nNaTela + 500 })}
              className="rounded-pill border border-ninho-borda bg-white px-4 py-1.5 font-semibold text-ninho-roxo-escuro hover:border-ninho-roxo"
            >
              Mostrar mais {Math.min(500, faltam)}
            </button>
            <button
              type="button"
              onClick={() => setMostrar({ de: filteredRows, n: filteredRows.length })}
              className="rounded-pill border border-ninho-borda bg-white px-4 py-1.5 font-semibold text-ninho-roxo-escuro hover:border-ninho-roxo"
            >
              Mostrar todas
            </button>
          </div>
        )}
      </section>

      <p className="mt-3 text-xs text-ninho-cinza">
        <strong>Idade do bebê:</strong> do primeiro bebê que a conta cadastrou. Vermelho e negativo
        (ex.: -2m) = data de nascimento no futuro. "—" = conta sem bebê cadastrado ainda. O filtro
        agrupa por mês completo de vida (5d/20d/28d caem em "0m", 1m/1m11d/1m28d caem em "1m") — é
        mais grosso de propósito que o texto da célula.{' '}
        <strong>Dias de uso:</strong> dias distintos em que a conta abriu o app. Lida junto com
        Lançamentos separa quem gosta mas não criou hábito (abre muito, registra pouco) de quem
        engajou de verdade — o tooltip traz os lançamentos por dia de uso. Roxo = 7 dias ou mais.
        Só há histórico a partir de 19/08/2026, quando o app começou a registrar abertura.{' '}
        <strong>Lançamentos:</strong> registros reais de ATIVIDADE do bebê — sono, mamada, fralda,
        comida, remédio (regra da view <code>registros_reais</code>). Não inclui momentos.{' '}
        <strong>Momentos:</strong> fotos/álbum criados pela conta, contados à parte — as duas
        colunas juntas explicam de onde vem um pico de lançamentos (rotina de verdade vs. importar
        fotos de uma vez).{' '}
        <strong>Origem:</strong> só <em>Apple Ads</em> é provado — a Apple confirma a instalação
        conta a conta. As demais são o que a pessoa respondeu no cadastro e misturam anúncio com
        orgânico. <em>Sem informação</em> não quer dizer "veio da Meta": no iPhone sem permissão de
        rastreamento a Meta não informa quem veio do anúncio, só o total no Gerenciador.{' '}
        <strong>Versão</strong> vem do aparelho mais recente com push token (o sistema está no
        tooltip): fica vazia pra quem recusou notificações.{' '}
        <strong>Teste:</strong> grupo do teste de paywall (passe o mouse para o detalhe). Cinza = entrou
        sem sorteio (desde 14/11 todo iPhone novo vai direto para o C e o Android para o A). "—" = nunca entrou no teste (só existe a partir da
        versão 1.0.6).
      </p>
    </div>
  );
}
