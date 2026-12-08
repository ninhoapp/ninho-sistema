/**
 * Atendimento dentro do app (a Nina) — dados da aba /admin/atendimento.
 * Server-only. Tabelas no schema public (migration 00085 do Ninho-expo).
 *
 * Responder uma pendência NÃO grava direto aqui: chama a edge function
 * `atendimento` (acao "responder_pendencia"), que escreve a mensagem no tom
 * da Nina, no idioma da pessoa, e manda push + sininho. Assim a chave da
 * Anthropic e o token da Expo ficam só no Supabase.
 */
import { appDb } from '@/lib/supabase/server';
import { lerTudo } from '@/lib/supabase/paginar';

export type StatusPendencia = 'aberta' | 'respondida' | 'descartada';

export interface MensagemConversa {
  role: 'user' | 'assistant' | 'equipe';
  content: string;
  created_at: string;
}

export interface Pendencia {
  id: string;
  profile_id: string;
  resumo: string;
  categoria: string;
  idioma: 'pt' | 'en';
  status: StatusPendencia;
  resposta: string | null;
  respondida_em: string | null;
  created_at: string;
  nome: string | null;
  email: string | null;
  /** Últimas mensagens da conversa até a pendência abrir (contexto). */
  conversa: MensagemConversa[];
}

export interface Aprendizado {
  id: string;
  pergunta: string;
  resposta: string;
  ativo: boolean;
  created_at: string;
}

export interface ResumoAtendimento {
  conversasHoje: number;
  mensagensHoje: number;
  abertas: number;
  respondidas7d: number;
}

export const NOME_CATEGORIA: Record<string, string> = {
  assinatura: 'Assinatura',
  conta: 'Conta',
  cuidadores: 'Cuidadores',
  como_usar: 'Como usar',
  previsao: 'Previsão',
  bug: 'Problema no app',
  sugestao: 'Sugestão',
  outro: 'Outro',
};

/** Meia-noite de hoje em Dubai (UTC+4), como o resto do painel. */
function inicioHojeDubai(): string {
  const agora = new Date();
  const dubai = new Date(agora.getTime() + 4 * 3_600_000);
  dubai.setUTCHours(0, 0, 0, 0);
  return new Date(dubai.getTime() - 4 * 3_600_000).toISOString();
}

async function emailsDe(ids: string[]): Promise<Map<string, string | null>> {
  const db = appDb();
  const pares = await Promise.all(
    ids.map(async (id) => {
      const { data } = await db.auth.admin.getUserById(id);
      return [id, data?.user?.email ?? null] as const;
    }),
  );
  return new Map(pares);
}

export async function fetchPendencias(status: StatusPendencia[], limite = 50): Promise<Pendencia[]> {
  const db = appDb();
  const { data, error } = await db
    .from('atendimento_pendencias')
    .select('id, profile_id, resumo, categoria, idioma, status, resposta, respondida_em, created_at')
    .in('status', status)
    .order('created_at', { ascending: status.includes('aberta') })
    .limit(limite);
  if (error) throw new Error(error.message);
  const linhas = (data ?? []) as Omit<Pendencia, 'nome' | 'email' | 'conversa'>[];
  if (linhas.length === 0) return [];

  const ids = [...new Set(linhas.map((p) => p.profile_id))];
  const [perfis, emails, conversas] = await Promise.all([
    db.from('profiles').select('id, full_name').in('id', ids),
    emailsDe(ids),
    Promise.all(
      linhas.map((p) =>
        db
          .from('atendimento_mensagens')
          .select('role, content, created_at')
          .eq('profile_id', p.profile_id)
          // Até 1 minuto depois de abrir: pega a resposta da Nina que abriu.
          .lte('created_at', new Date(Date.parse(p.created_at) + 60_000).toISOString())
          .order('created_at', { ascending: false })
          .limit(8),
      ),
    ),
  ]);
  const nomes = new Map(((perfis.data ?? []) as { id: string; full_name: string | null }[]).map((p) => [p.id, p.full_name]));

  return linhas.map((p, i) => ({
    ...p,
    nome: nomes.get(p.profile_id) ?? null,
    email: emails.get(p.profile_id) ?? null,
    conversa: (((conversas[i].data ?? []) as MensagemConversa[]) ?? []).reverse(),
  }));
}

/** Resposta a um e-mail do Ninho (migration 00210 do Ninho-expo): a Nina lê e
 *  descadastra, abre pendência ou só registra. */
export interface EmailRecebido {
  id: string;
  recebido_em: string;
  de: string;
  assunto: string | null;
  texto: string | null;
  decisao: 'descadastrou' | 'pendencia' | 'registrado' | 'sem_conta' | 'automatico' | 'erro';
  resumo: string | null;
  nome: string | null;
}

export const NOME_DECISAO_EMAIL: Record<EmailRecebido['decisao'], string> = {
  descadastrou: 'Pediu para parar · descadastrada',
  pendencia: 'Virou pergunta para você',
  registrado: 'Só registrado',
  sem_conta: 'Sem conta no app',
  automatico: 'Resposta automática',
  erro: 'Erro · veja',
};

/** null = a migration 00210 ainda não foi aplicada (a seção não aparece). */
export async function fetchEmailsRecebidos(limite = 30): Promise<EmailRecebido[] | null> {
  const db = appDb();
  const { data, error } = await db
    .from('atendimento_emails')
    .select('id, recebido_em, de, assunto, texto, decisao, resumo, profile_id')
    .order('recebido_em', { ascending: false })
    .limit(limite);
  if (error) return null;
  const linhas = (data ?? []) as (Omit<EmailRecebido, 'nome'> & { profile_id: string | null })[];
  const ids = [...new Set(linhas.map((l) => l.profile_id).filter((x): x is string => !!x))];
  const perfis = ids.length ? await db.from('profiles').select('id, full_name').in('id', ids) : { data: [] };
  const nomes = new Map(((perfis.data ?? []) as { id: string; full_name: string | null }[]).map((p) => [p.id, p.full_name]));
  return linhas.map(({ profile_id, ...l }) => ({ ...l, nome: profile_id ? nomes.get(profile_id) ?? null : null }));
}

export async function fetchAprendizados(): Promise<Aprendizado[]> {
  const { data, error } = await appDb()
    .from('atendimento_aprendizado')
    .select('id, pergunta, resposta, ativo, created_at')
    .order('created_at', { ascending: false })
    .limit(300);
  if (error) throw new Error(error.message);
  return (data ?? []) as Aprendizado[];
}

/** Pendências abertas e a mais antiga — para o alerta vermelho no topo do painel. */
export async function fetchAlertaAtendimento(): Promise<{ abertas: number; maisAntiga: string | null }> {
  const { data, error } = await appDb()
    .from('atendimento_pendencias')
    .select('created_at')
    .eq('status', 'aberta')
    .order('created_at', { ascending: true });
  if (error) throw new Error(error.message);
  const linhas = (data ?? []) as { created_at: string }[];
  return { abertas: linhas.length, maisAntiga: linhas[0]?.created_at ?? null };
}

export async function fetchResumoAtendimento(): Promise<ResumoAtendimento> {
  const db = appDb();
  const hoje = inicioHojeDubai();
  const seteDias = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const [msgsHoje, abertas, respondidas] = await Promise.all([
    lerTudo<{ id: string; profile_id: string }>('atendimento hoje', (de, ate) =>
      db.from('atendimento_mensagens').select('id, profile_id').eq('role', 'user').gte('created_at', hoje).order('id').range(de, ate),
    ),
    db.from('atendimento_pendencias').select('id', { count: 'exact', head: true }).eq('status', 'aberta'),
    db
      .from('atendimento_pendencias')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'respondida')
      .gte('respondida_em', seteDias),
  ]);
  const linhas = msgsHoje.data;
  return {
    conversasHoje: new Set(linhas.map((l) => l.profile_id)).size,
    mensagensHoje: linhas.length,
    abertas: abertas.count ?? 0,
    respondidas7d: respondidas.count ?? 0,
  };
}

/**
 * Preço da API da Anthropic por modelo, em US$ por milhão de tokens — tabela
 * oficial, conferida em 19/10/2026. Cada resposta grava o modelo que a gerou
 * (coluna `modelo`, ex. "claude-haiku-5-5 · atendimento-…"), então o custo
 * antigo continua certo depois de uma troca. Modelo novo na função
 * `atendimento`: acrescente aqui.
 * Cache: leitura custa 0,1× a entrada; escrita, 1,25× (cache de 5 min, o do
 * Sonnet) ou 2× (cache de 1 hora, o do Haiku).
 */
const PRECOS_USD_POR_MILHAO: Record<string, { entrada: number; saida: number; cacheLido: number; cacheCriado: number }> = {
  'claude-haiku-5-5': { entrada: 0.1, saida: 0.5, cacheLido: 0.01, cacheCriado: 0.2 },
  'claude-sonnet-5': { entrada: 2, saida: 10, cacheLido: 0.2, cacheCriado: 2.5 },
};

function precoDo(modelo: string | null) {
  const id = (modelo ?? '').split(' ')[0];
  // Sem modelo (respostas da primeira versão) = Sonnet, o único usado antes.
  return PRECOS_USD_POR_MILHAO[id] ?? PRECOS_USD_POR_MILHAO['claude-sonnet-5'];
}

export interface CustoAtendimento {
  dias: number;
  respostas: number;
  pessoas: number;
  usd: number;
  /** Média por resposta da Nina, em US$. */
  usdPorResposta: number | null;
}

/** Custo REAL da Nina no período: soma os tokens gravados em cada resposta. */
export async function fetchCustoAtendimento(dias: number): Promise<CustoAtendimento> {
  const desde = new Date(Date.now() - dias * 86_400_000).toISOString();
  type Linha = {
    id: string;
    profile_id: string;
    tokens_entrada: number;
    tokens_saida: number;
    tokens_cache_lido: number;
    tokens_cache_criado: number;
    modelo: string | null;
  };
  const { data, error } = await lerTudo<Linha>('custo atendimento', (de, ate) =>
    appDb()
      .from('atendimento_mensagens')
      .select('id, profile_id, tokens_entrada, tokens_saida, tokens_cache_lido, tokens_cache_criado, modelo')
      .neq('role', 'user')
      .gte('created_at', desde)
      .order('id')
      .range(de, ate),
  );
  if (error) throw new Error(error.message);
  let usd = 0;
  let respostas = 0;
  for (const l of data) {
    const p = precoDo(l.modelo);
    const custo =
      (l.tokens_entrada * p.entrada + l.tokens_saida * p.saida + l.tokens_cache_lido * p.cacheLido + l.tokens_cache_criado * p.cacheCriado) /
      1_000_000;
    if (custo > 0) respostas += 1;
    usd += custo;
  }
  return {
    dias,
    respostas,
    pessoas: new Set(data.map((l) => l.profile_id)).size,
    usd,
    usdPorResposta: respostas > 0 ? usd / respostas : null,
  };
}

async function chamarAtendimento<T>(corpo: Record<string, unknown>): Promise<T> {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY não definidas.');
  const res = await fetch(`${url}/functions/v1/atendimento`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(corpo),
    cache: 'no-store',
  });
  const json = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(json.error ?? `Função respondeu ${res.status}`);
  return json;
}

/** Chama a edge function, que entrega a resposta na conversa da pessoa.
 *  `texto_pronto`: a resposta é o rascunho que o dono aprovou e vai como está. */
export async function responderPendencia(input: {
  pendencia_id: string;
  resposta: string;
  texto_pronto?: boolean;
  ensinar: boolean;
  pergunta_geral?: string;
  resposta_geral?: string;
}): Promise<{ mensagem?: string; push?: { enviados: number; erro?: string } }> {
  return chamarAtendimento({ acao: 'responder_pendencia', ...input });
}

export interface RascunhoNina {
  mensagem: string;
  pergunta_geral: string;
  resposta_geral: string;
}

/** A Nina entende a instrução do dono e devolve o rascunho. Não envia nada. */
export async function rascunharPendencia(pendencia_id: string, instrucao: string): Promise<RascunhoNina> {
  return chamarAtendimento<RascunhoNina>({ acao: 'rascunhar_pendencia', pendencia_id, instrucao });
}

export async function descartarPendencia(id: string): Promise<void> {
  const { error } = await appDb().from('atendimento_pendencias').update({ status: 'descartada' }).eq('id', id).eq('status', 'aberta');
  if (error) throw new Error(error.message);
}

export async function adicionarAprendizado(pergunta: string, resposta: string): Promise<void> {
  const { error } = await appDb().from('atendimento_aprendizado').insert({ pergunta, resposta });
  if (error) throw new Error(error.message);
}

export async function alternarAprendizado(id: string, ativo: boolean): Promise<void> {
  const { error } = await appDb().from('atendimento_aprendizado').update({ ativo }).eq('id', id);
  if (error) throw new Error(error.message);
}

export async function excluirAprendizado(id: string): Promise<void> {
  const { error } = await appDb().from('atendimento_aprendizado').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

// ── Resgate: por que não assinaram (ENG-007, migration 00097 do Ninho-expo) ──
// A Nina puxa conversa com quem terminou o teste e não assinou; o motivo que
// ela entendeu chega aqui e no alerta do topo do painel até o dono marcar
// como visto. Antes da migration a tabela não existe: tudo volta vazio.

export const NOME_MOTIVO: Record<string, string> = {
  preco: 'Preço',
  funcionalidade: 'Falta um recurso',
  problema: 'Algo não funcionou',
  nao_precisa: 'Não precisa mais',
  sem_tempo: 'Sem tempo',
  outro_app: 'Usa outro app',
  nao_quer_contato: 'Não quer contato',
  // Resgate v2 (ENG-008, migration 00125): conversa de cartão recusado.
  pagamento: 'Vai resolver o pagamento',
  so_testando: 'Só queria testar',
  desistiu: 'Não quer continuar',
  outro: 'Outro',
};

/** Tipos de conversa que a Nina puxa (00125). Antes dela, tudo é "não assinou". */
export type TipoResgate = 'nao_assinou' | 'cartao_recusado';

export const NOME_TIPO_RESGATE: Record<TipoResgate, string> = {
  nao_assinou: 'Não assinou',
  cartao_recusado: 'Cartão recusado',
};

/** Botão de um toque que a pessoa tocou embaixo da mensagem da Nina. */
export const NOME_RESPOSTA_RAPIDA: Record<string, string> = {
  preco: 'Achei caro',
  funcionalidade: 'Faltou uma função',
  problema: 'Algo não funcionou',
  nao_precisa: 'Não preciso mais',
  outro: 'Outro motivo',
  resolver: 'Quero resolver o pagamento',
  so_testando: 'Só queria testar',
  desistiu: 'Não quero continuar',
};

export interface Resgate {
  id: string;
  profile_id: string;
  /** 00125. Sem a coluna, vem 'nao_assinou'. */
  tipo: TipoResgate;
  resposta_rapida: string | null;
  push_enviada_em: string | null;
  lembrete_em: string | null;
  /** Assinou (ou a cobrança passou) depois da conversa. Não prova causa. */
  converteu_em: string | null;
  registros: number;
  app_version: string | null;
  iniciado_em: string;
  respondeu_em: string | null;
  motivo: string | null;
  motivo_resumo: string | null;
  motivo_em: string | null;
  codigo_oferecido: string | null;
  visto_pelo_dono_em: string | null;
  teste: boolean;
  /** 00138: "se isso for corrigido, você voltaria?" (sim, talvez, nao). */
  voltaria: Voltaria | null;
  voltaria_resumo: string | null;
  /** 00138: marcado pelo dono para investigar, com nota. */
  investigar: boolean;
  nota_dono: string | null;
  /** 00156. Sem a coluna, vem 'nina'. */
  canal: 'nina' | 'email';
  nome: string | null;
  email: string | null;
}

export type Voltaria = 'sim' | 'talvez' | 'nao';

export const NOME_VOLTARIA: Record<Voltaria, string> = {
  sim: 'Voltaria',
  talvez: 'Talvez voltasse',
  nao: 'Não voltaria',
};

export interface ResumoTipoResgate {
  iniciados: number;
  responderam: number;
  comMotivo: number;
  /** Assinaram (ou a cobrança passou) depois da conversa. */
  converteram: number;
  /** Receberam a push (só o cartão recusado manda push). */
  pushes: number;
}

export interface ResumoResgate {
  iniciados: number;
  responderam: number;
  comMotivo: number;
  codigos: number;
  porMotivo: Record<string, number>;
  /** Chave do "não assinou". null = a migration 00097 não foi aplicada. */
  ativo: boolean | null;
  /** Chave do cartão recusado. null = a migration 00125 não foi aplicada. */
  cartaoAtivo: boolean | null;
  porTipo: Record<TipoResgate, ResumoTipoResgate>;
}

const COLUNAS_RESGATE_V1 =
  'id, profile_id, registros, app_version, iniciado_em, respondeu_em, motivo, motivo_resumo, motivo_em, codigo_oferecido, visto_pelo_dono_em, teste';
const COLUNAS_RESGATE_V2 = `${COLUNAS_RESGATE_V1}, tipo, resposta_rapida, push_enviada_em, lembrete_em, converteu_em`;
const COLUNAS_RESGATE = `${COLUNAS_RESGATE_V2}, voltaria, voltaria_resumo, investigar, nota_dono`;
/** 00156: canal 'nina' (conversa no app) ou 'email' (pergunta por e-mail). */
const COLUNAS_RESGATE_CANAL = `${COLUNAS_RESGATE}, canal`;

type LinhaResgate = Omit<Resgate, 'nome' | 'email'>;

/** Antes da 00125 as colunas novas não existem: preenche com o padrão. */
function normalizar(linhas: unknown[] | null): LinhaResgate[] {
  return ((linhas ?? []) as Partial<LinhaResgate>[]).map(
    (l) =>
      ({
        tipo: 'nao_assinou',
        resposta_rapida: null,
        push_enviada_em: null,
        lembrete_em: null,
        converteu_em: null,
        voltaria: null,
        voltaria_resumo: null,
        investigar: false,
        nota_dono: null,
        canal: 'nina',
        ...l,
      }) as LinhaResgate,
  );
}

async function comNomes(linhas: LinhaResgate[]): Promise<Resgate[]> {
  if (linhas.length === 0) return [];
  const ids = [...new Set(linhas.map((l) => l.profile_id))];
  const [{ data: perfis }, emails] = await Promise.all([
    appDb().from('profiles').select('id, full_name').in('id', ids),
    emailsDe(ids),
  ]);
  const nomes = new Map(((perfis ?? []) as { id: string; full_name: string | null }[]).map((p) => [p.id, p.full_name]));
  return linhas.map((l) => ({ ...l, nome: nomes.get(l.profile_id) ?? null, email: emails.get(l.profile_id) ?? null }));
}

/** Motivos novos (ainda não vistos) para a faixa do topo do painel. */
export async function fetchAlertaResgate(): Promise<{ novos: number; ultimos: Resgate[] }> {
  const consultar = (colunas: string) =>
    appDb()
      .from('atendimento_resgates')
      .select(colunas, { count: 'exact' })
      .not('motivo', 'is', null)
      .neq('motivo', 'nao_quer_contato')
      .is('visto_pelo_dono_em', null)
      .order('motivo_em', { ascending: false })
      .limit(3);
  let r = await consultar(COLUNAS_RESGATE_CANAL);
  if (r.error) r = await consultar(COLUNAS_RESGATE);
  if (r.error) r = await consultar(COLUNAS_RESGATE_V2);
  if (r.error) r = await consultar(COLUNAS_RESGATE_V1);
  if (r.error) return { novos: 0, ultimos: [] };
  return { novos: r.count ?? 0, ultimos: await comNomes(normalizar(r.data)) };
}

export async function fetchResgates(limite = 60): Promise<Resgate[]> {
  const consultar = (colunas: string) =>
    appDb().from('atendimento_resgates').select(colunas).order('iniciado_em', { ascending: false }).limit(limite);
  let r = await consultar(COLUNAS_RESGATE_CANAL);
  if (r.error) r = await consultar(COLUNAS_RESGATE);
  if (r.error) r = await consultar(COLUNAS_RESGATE_V2);
  if (r.error) r = await consultar(COLUNAS_RESGATE_V1);
  if (r.error) return [];
  return comNomes(normalizar(r.data));
}

/** Filtros da página /admin/atendimento/resgates (pedido do dono, 11/11/2026). */
export interface FiltroResgates {
  tipo?: TipoResgate;
  /** Código do motivo, "sem_motivo" ou vazio (todos). */
  motivo?: string;
  /** sim, talvez, nao, "sem_resposta" ou vazio (todos). */
  voltaria?: string;
  /** respondeu, nao_respondeu ou vazio. */
  situacao?: string;
  investigar?: boolean;
  /** Dias para trás (pela data da conversa). 0 = tudo. */
  dias?: number;
  /** Busca no resumo do motivo, na condição e na nota. */
  busca?: string;
  /** Inclui as conversas de teste da equipe. */
  testes?: boolean;
}

/** Tudo o que a Nina já coletou, filtrado. Lê até 2.000 linhas (o público é
 *  de dezenas por mês); o filtro de texto roda aqui, não no banco. */
export async function fetchResgatesFiltrados(f: FiltroResgates): Promise<Resgate[]> {
  const consultar = (colunas: string) => {
    let q = appDb().from('atendimento_resgates').select(colunas).order('iniciado_em', { ascending: false }).limit(2000);
    if (!f.testes) q = q.eq('teste', false);
    if (f.dias && f.dias > 0) q = q.gte('iniciado_em', new Date(Date.now() - f.dias * 86_400_000).toISOString());
    return q;
  };
  let r = await consultar(COLUNAS_RESGATE_CANAL);
  if (r.error) r = await consultar(COLUNAS_RESGATE);
  if (r.error) r = await consultar(COLUNAS_RESGATE_V2);
  if (r.error) r = await consultar(COLUNAS_RESGATE_V1);
  if (r.error) return [];
  const busca = (f.busca ?? '').trim().toLowerCase();
  const linhas = normalizar(r.data).filter((l) => {
    if (f.tipo && l.tipo !== f.tipo) return false;
    if (f.motivo === 'sem_motivo' ? Boolean(l.motivo) : f.motivo && l.motivo !== f.motivo) return false;
    if (f.voltaria === 'sem_resposta' ? Boolean(l.voltaria) : f.voltaria && l.voltaria !== f.voltaria) return false;
    if (f.situacao === 'respondeu' && !l.respondeu_em) return false;
    if (f.situacao === 'nao_respondeu' && l.respondeu_em) return false;
    if (f.investigar && !l.investigar) return false;
    if (busca && ![l.motivo_resumo, l.voltaria_resumo, l.nota_dono].some((t) => (t ?? '').toLowerCase().includes(busca))) return false;
    return true;
  });
  return comNomes(linhas);
}

/** A conversa de cada resgate (da mensagem da Nina em diante), por id do resgate. */
export async function fetchConversasDosResgates(linhas: Resgate[]): Promise<Map<string, MensagemConversa[]>> {
  const mapa = new Map<string, MensagemConversa[]>();
  if (linhas.length === 0) return mapa;
  const ids = [...new Set(linhas.map((l) => l.profile_id))];
  const desde = linhas.reduce((min, l) => (l.iniciado_em < min ? l.iniciado_em : min), linhas[0].iniciado_em);
  const { data } = await appDb()
    .from('atendimento_mensagens')
    .select('profile_id, role, content, created_at')
    .in('profile_id', ids)
    .gte('created_at', desde)
    .order('created_at', { ascending: true })
    .limit(5000);
  const msgs = (data ?? []) as { profile_id: string; role: string; content: string; created_at: string }[];
  for (const l of linhas) {
    mapa.set(
      l.id,
      msgs
        .filter((m) => m.profile_id === l.profile_id && m.created_at >= l.iniciado_em)
        .slice(0, 40)
        .map((m) => ({ role: m.role, content: m.content, created_at: m.created_at }) as MensagemConversa),
    );
  }
  return mapa;
}

/** Marca (ou desmarca) para investigar e guarda a nota do dono. */
export async function salvarInvestigacao(id: string, investigar: boolean, nota: string): Promise<void> {
  const { error } = await appDb()
    .from('atendimento_resgates')
    .update({ investigar, investigar_em: investigar ? new Date().toISOString() : null, nota_dono: nota.trim().slice(0, 2000) || null })
    .eq('id', id);
  if (error) throw new Error(error.message);
}

export async function fetchResumoResgate(): Promise<ResumoResgate> {
  const db = appDb();
  const ler = (colunas: string) => db.from('atendimento_resgates').select(colunas).eq('teste', false);
  const [v2, { data: cfg }] = await Promise.all([
    ler('respondeu_em, motivo, codigo_oferecido, tipo, converteu_em, push_enviada_em'),
    db.from('nina_resgate_config').select('*').eq('id', true).maybeSingle(),
  ]);
  const lido = v2.error ? await ler('respondeu_em, motivo, codigo_oferecido') : v2;
  const linhas = normalizar(lido.data);
  const porMotivo: Record<string, number> = {};
  for (const l of linhas) if (l.motivo) porMotivo[l.motivo] = (porMotivo[l.motivo] ?? 0) + 1;
  const doTipo = (tipo: TipoResgate): ResumoTipoResgate => {
    const t = linhas.filter((l) => l.tipo === tipo);
    return {
      iniciados: t.length,
      responderam: t.filter((l) => l.respondeu_em).length,
      comMotivo: t.filter((l) => l.motivo && l.motivo !== 'nao_quer_contato').length,
      converteram: t.filter((l) => l.converteu_em).length,
      pushes: t.filter((l) => l.push_enviada_em).length,
    };
  };
  const c = cfg as { ativo?: boolean; cartao_ativo?: boolean } | null;
  return {
    iniciados: linhas.length,
    responderam: linhas.filter((l) => l.respondeu_em).length,
    comMotivo: linhas.filter((l) => l.motivo).length,
    codigos: linhas.filter((l) => l.codigo_oferecido).length,
    porMotivo,
    ativo: c?.ativo ?? null,
    cartaoAtivo: c?.cartao_ativo ?? null,
    porTipo: { nao_assinou: doTipo('nao_assinou'), cartao_recusado: doTipo('cartao_recusado') },
  };
}

export async function marcarResgateVisto(id: string | null): Promise<void> {
  let q = appDb().from('atendimento_resgates').update({ visto_pelo_dono_em: new Date().toISOString() }).is('visto_pelo_dono_em', null);
  q = id ? q.eq('id', id) : q.not('motivo', 'is', null);
  const { error } = await q;
  if (error) throw new Error(error.message);
}
