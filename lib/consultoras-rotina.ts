/**
 * Ninho · Contas da rotina do bebê para a área da consultora (puro, sem I/O).
 *
 * Recebe os registros de `_consultora_rotina` e devolve o resumo do dia e da
 * semana. Horário de Brasília fixo (UTC−3: o Brasil não tem horário de verão
 * desde 2019), porque as famílias do programa estão no Brasil.
 *
 * Regras (sem registro, sem número: nada é estimado):
 *  - Noite do dia D = sonos que COMEÇAM entre 18:00 de D e 06:00 de D+1.
 *  - "Dormiu à noite" = início do 1º sono dessa janela com 90 min ou mais
 *    (soneca curta no fim da tarde não conta como hora de dormir).
 *  - Sono noturno ou soneca (dono, 13/11/2026; lib/periodo-do-sono.ts, igual
 *    ao app): o que a família marcou no lançamento vale; sem marca, a noite
 *    continua depois das 06:00 quando o bebê acordou ANTES do horário de
 *    acordar de costume DELE e voltou a dormir logo (até 20–60 min).
 *  - Despertares = intervalos entre os sonos da noite, a partir da hora de dormir.
 *  - Horas até o 1º despertar = duração do 1º sono da noite.
 *  - "Acordou de manhã" no dia D = fim do último sono da noite anterior
 *    (D−1), se terminou antes das 11:00 de D.
 *  - Sonecas do dia D = sonos que começam entre a hora que acordou (ou 06:00)
 *    e a hora de dormir (ou 18:00). Janelas = acordado entre eles.
 */
import type { RegistroRotina } from '@/lib/consultoras';
import { periodosDosSonos, type PerfilDoSono, type PeriodoSono } from '@/lib/periodo-do-sono';
import { fmtHora, textos, type Idioma } from '@/lib/i18n-consultora';

export const FUSO_MS = -3 * 3600 * 1000;
const H = 3600 * 1000;
const DIA = 24 * H;

/** Meia-noite (instante UTC) do dia local yyyy-mm-dd. */
export function inicioDoDia(diaLocal: string): number {
  const [y, m, d] = diaLocal.split('-').map(Number);
  return Date.UTC(y, m - 1, d) - FUSO_MS;
}

/** yyyy-mm-dd local de um instante. */
export function diaLocalDe(ms: number): string {
  return new Date(ms + FUSO_MS).toISOString().slice(0, 10);
}

export function somarDias(diaLocal: string, n: number): string {
  return diaLocalDe(inicioDoDia(diaLocal) + n * DIA + 12 * H);
}

/** "14:05" local (pt e es); "2:05 PM" no inglês. */
export function hora(ms: number, idioma: Idioma = 'pt'): string {
  if (idioma === 'en') return fmtHora(idioma, ms + FUSO_MS, 'UTC');
  return new Date(ms + FUSO_MS).toISOString().slice(11, 16);
}

/**
 * Minutos → "1h05" ou "40 min". Igual nos três idiomas, como no app
 * (Ninho-expo, src/utils/duracao.ts: o dono quis um formato só); o idioma
 * fica na assinatura pelo contrato dos textos.
 */
export function dur(min: number, idioma: Idioma = 'pt'): string {
  void idioma;
  const m = Math.max(0, Math.round(min));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`;
}

export interface Sono {
  a: number;
  b: number;
  emAndamento: boolean;
}

function sonos(regs: RegistroRotina[], agora: number): Sono[] {
  return regs
    .filter((r) => r.tipo === 'sleep')
    .map((r) => {
      const a = new Date(r.inicio).getTime();
      // Sono sem fim: só vale como "em andamento" se começou nas últimas 24 h.
      const aberto = !r.fim;
      const b = r.fim ? new Date(r.fim).getTime() : agora - a < DIA ? agora : NaN;
      return { a, b, emAndamento: aberto && !Number.isNaN(b) };
    })
    .filter((s) => !Number.isNaN(s.b) && s.b > s.a)
    .sort((x, y) => x.a - y.a);
}

export interface Noite {
  /** Dia D da noite (que começa na noite de D). */
  dia: string;
  dormiu: number | null;
  /** Fim do último sono da noite, se antes das 11:00 de D+1. */
  acordou: number | null;
  primeiroTrechoMin: number | null;
  despertares: number | null;
  totalMin: number | null;
  segmentos: Sono[];
  /**
   * Os segmentos QUEBRADOS nos despertares anotados dentro de cada sono
   * (00157). É o que a faixa da noite desenha, para o despertar virar brecha
   * (dono, 17/11/2026). `segmentos` continua sendo um item por registro.
   */
  trechos: Sono[];
  /** As brechas de acordado dentro de um mesmo registro de sono. */
  brechas: { a: number; b: number | null }[];
}

/** Despertares anotados dentro de um sono, lidos sem confiar no formato. */
export function despertaresDoSono(r: RegistroRotina): { a: number; b: number | null }[] {
  const v = r.detalhe?.despertares;
  if (!Array.isArray(v)) return [];
  const out: { a: number; b: number | null }[] = [];
  for (const item of v.slice(0, 40)) {
    const d = item as { de?: string; ate?: string | null };
    const a = d?.de ? new Date(d.de).getTime() : NaN;
    if (!Number.isFinite(a)) continue;
    const b = d?.ate ? new Date(d.ate).getTime() : null;
    if (b !== null && (!Number.isFinite(b) || b < a || b - a > 16 * H)) continue;
    out.push({ a, b });
  }
  return out.sort((x, y) => x.a - y.a);
}

/** Quebra cada segmento nas brechas que caem dentro dele. */
export function quebrarNosDespertares(
  seg: Sono[],
  porInicio: Map<number, { a: number; b: number | null }[]>,
): { trechos: Sono[]; brechas: { a: number; b: number | null }[] } {
  const trechos: Sono[] = [];
  const brechas: { a: number; b: number | null }[] = [];
  for (const s of seg) {
    const dentro = (porInicio.get(s.a) ?? []).filter((d) => d.a > s.a && d.a < s.b);
    let cursor = s.a;
    for (const d of dentro) {
      if (d.a > cursor) trechos.push({ a: cursor, b: d.a, emAndamento: false });
      brechas.push(d);
      const volta = d.b ?? s.b;
      if (volta > cursor) cursor = volta;
    }
    if (s.b > cursor) trechos.push({ a: cursor, b: s.b, emAndamento: s.emAndamento });
  }
  return { trechos, brechas };
}

/** Sono noturno ou soneca de cada sono (chave: início em ms), pela regra única. */
const cachePeriodos = new WeakMap<RegistroRotina[], { periodos: Map<number, PeriodoSono>; perfil: PerfilDoSono }>();
export function periodosDaRotina(regs: RegistroRotina[], agora: number): { periodos: Map<number, PeriodoSono>; perfil: PerfilDoSono } {
  const guardado = cachePeriodos.get(regs);
  if (guardado) return guardado;
  const lista = regs
    .filter((r) => r.tipo === 'sleep')
    .map((r) => {
      const p = r.detalhe?.periodo;
      return {
        id: String(new Date(r.inicio).getTime()),
        a: new Date(r.inicio).getTime(),
        b: r.fim ? new Date(r.fim).getTime() : null,
        periodo: p === 'noite' || p === 'soneca' ? (p as PeriodoSono) : null,
      };
    })
    .filter((x) => Number.isFinite(x.a));
  const r = periodosDosSonos(lista, agora, minutoDoDia);
  const out = { periodos: new Map([...r.periodos].map(([k, v]) => [Number(k), v] as [number, PeriodoSono])), perfil: r.perfil };
  cachePeriodos.set(regs, out);
  return out;
}

export function noiteDe(regs: RegistroRotina[], dia: string, agora: number): Noite {
  const ini = inicioDoDia(dia);
  const janelaA = ini + 18 * H;
  const janelaB = ini + 30 * H; // 06:00 de D+1
  const lista = sonos(regs, agora);
  const { periodos } = periodosDaRotina(regs, agora);
  // A família marcou "soneca": não entra na noite, mesmo na janela.
  const todos = lista.filter((s) => s.a >= janelaA && s.a < janelaB && periodos.get(s.a) !== 'soneca');
  // A noite começa no 1º sono que a regra única chamou de noturno. Até
  // 05/12/2026 o painel exigia 90 min aqui, e só ele: o app não tem essa
  // regra, e as duas telas davam contas de soneca diferentes (dono, 05/12/2026).
  const iDormiu = todos.length ? 0 : -1;
  if (iDormiu < 0) {
    return { dia, dormiu: null, acordou: null, primeiroTrechoMin: null, despertares: null, totalMin: null, segmentos: [], trechos: [], brechas: [] };
  }
  const seg = todos.slice(iDormiu);
  // Voltou a dormir depois das 06:00 e a regra diz sono noturno (acordou
  // antes do horário de costume e voltou logo, ou a família marcou): ainda é
  // a mesma noite.
  for (const s of lista) {
    const ult = seg[seg.length - 1];
    if (s.a < janelaB || s.a <= ult.a) continue;
    if (ult.emAndamento || s.a < ult.b || periodos.get(s.a) !== 'noite' || s.a - ult.b > 3 * H) break;
    seg.push(s);
  }
  const ultimo = seg[seg.length - 1];
  const acordou = !ultimo.emAndamento && ultimo.b < ini + 35 * H ? ultimo.b : null;
  // Despertares anotados dentro de cada sono (00157): quebram o desenho e
  // entram na conta, como já acontece no app.
  const porInicio = new Map<number, { a: number; b: number | null }[]>();
  for (const r of regs) {
    if (r.tipo !== 'sleep') continue;
    const d = despertaresDoSono(r);
    if (d.length) porInicio.set(new Date(r.inicio).getTime(), d);
  }
  const { trechos, brechas } = quebrarNosDespertares(seg, porInicio);
  const primeiro = trechos[0] ?? seg[0];
  return {
    dia,
    dormiu: seg[0].a,
    acordou,
    primeiroTrechoMin: primeiro.emAndamento ? null : (primeiro.b - primeiro.a) / 60000,
    despertares: Math.max(seg.length - 1, trechos.length - 1),
    totalMin: seg.reduce((s, x) => s + (x.b - x.a), 0) / 60000,
    segmentos: seg,
    trechos,
    brechas,
  };
}

export interface ResumoDia {
  dia: string;
  temRegistro: boolean;
  acordou: number | null;
  /** Noite que começa neste dia. */
  noite: Noite;
  /** Noite anterior (a que termina na manhã deste dia). */
  noiteAnterior: Noite;
  sonecas: { a: number; b: number; min: number; emAndamento: boolean }[];
  /** Acordado entre: acordou→1ª soneca, entre sonecas, última→dormir. */
  janelas: { de: number; ate: number; min: number; rotulo: string }[];
  sonecasMin: number;
  mamadas: number;
  ml: number;
  fraldas: number;
  comidas: number;
  /** Para a linha de 24 h. */
  blocos: { tipo: 'noite' | 'soneca' | 'andamento'; a: number; b: number }[];
  marcas: { tipo: 'mamada' | 'fralda' | 'comida'; t: number }[];
  registros: RegistroRotina[];
}

export function resumoDoDia(regs: RegistroRotina[], dia: string, agora: number, idioma: Idioma = 'pt'): ResumoDia {
  const tj = textos(idioma).rotina.janela;
  const ini = inicioDoDia(dia);
  const fimDia = ini + DIA;
  const noiteAnterior = noiteDe(regs, somarDias(dia, -1), agora);
  const noite = noiteDe(regs, dia, agora);
  const acordou = noiteAnterior.acordou;

  const desde = acordou ?? ini + 6 * H;
  const ate = noite.dormiu ?? ini + 18 * H;
  const noturnos = new Set([...noiteAnterior.segmentos, ...noite.segmentos].map((s) => s.a));
  const sonecas = sonos(regs, agora)
    .filter((s) => s.a >= desde && s.a < ate && !noturnos.has(s.a))
    .map((s) => ({ a: s.a, b: s.b, min: (s.b - s.a) / 60000, emAndamento: s.emAndamento }));

  const janelas: ResumoDia['janelas'] = [];
  let cursor: number | null = acordou;
  sonecas.forEach((s, i) => {
    if (cursor !== null && s.a > cursor) {
      janelas.push({ de: cursor, ate: s.a, min: (s.a - cursor) / 60000, rotulo: i === 0 ? tj.acordouPrimeira : tj.entre(i) });
    }
    cursor = s.emAndamento ? null : s.b;
  });
  if (cursor !== null && noite.dormiu !== null && noite.dormiu > cursor) {
    janelas.push({ de: cursor, ate: noite.dormiu, min: (noite.dormiu - cursor) / 60000, rotulo: sonecas.length ? tj.ultimaNoite : tj.acordouNoite });
  }

  const doDia = regs.filter((r) => {
    const t = new Date(r.inicio).getTime();
    return t >= ini && t < fimDia;
  });
  const mamadas = doDia.filter((r) => r.tipo === 'feeding');
  const ml = mamadas.reduce((s, r) => s + (Number((r.detalhe as { ml?: number }).ml) || 0), 0);

  const blocos: ResumoDia['blocos'] = [];
  for (const s of sonos(regs, agora)) {
    if (s.b <= ini || s.a >= fimDia) continue;
    const ehNoite = noturnos.has(s.a);
    blocos.push({ tipo: s.emAndamento ? 'andamento' : ehNoite ? 'noite' : 'soneca', a: Math.max(s.a, ini), b: Math.min(s.b, fimDia) });
  }
  const marcas: ResumoDia['marcas'] = doDia
    .filter((r) => r.tipo !== 'sleep')
    .map((r) => ({ tipo: r.tipo === 'feeding' ? 'mamada' : r.tipo === 'diaper' ? 'fralda' : 'comida', t: new Date(r.inicio).getTime() }));

  const registros = regs
    .filter((r) => {
      const a = new Date(r.inicio).getTime();
      const b = r.fim ? new Date(r.fim).getTime() : a;
      return b >= ini && a < fimDia;
    })
    .sort((x, y) => y.inicio.localeCompare(x.inicio));

  return {
    dia,
    temRegistro: registros.length > 0,
    acordou,
    noite,
    noiteAnterior,
    sonecas,
    janelas,
    sonecasMin: sonecas.reduce((s, x) => s + x.min, 0),
    mamadas: mamadas.length,
    ml,
    fraldas: doDia.filter((r) => r.tipo === 'diaper').length,
    comidas: doDia.filter((r) => r.tipo === 'food').length,
    blocos,
    marcas,
    registros,
  };
}

/** Rótulo e detalhe de um registro, em linguagem simples. */
export function descreverRegistro(
  r: RegistroRotina,
  agora: number,
  periodo?: PeriodoSono,
  idioma: Idioma = 'pt',
): { titulo: string; detalhe: string; cor: string } {
  const t = textos(idioma).rotina.registro;
  const d = r.detalhe as Record<string, string | number | undefined>;
  const a = new Date(r.inicio).getTime();
  const b = r.fim ? new Date(r.fim).getTime() : null;
  if (r.tipo === 'sleep') {
    const min = ((b ?? agora) - a) / 60000;
    // Sono noturno ou soneca pela regra única (13/11/2026); sem o período, "Sono".
    const nome = periodo === 'noite' ? t.sonoNoturno : periodo === 'soneca' ? t.soneca : t.sono;
    return { titulo: b ? nome : t.dormindo, detalhe: `${hora(a, idioma)}${b ? ` – ${hora(b, idioma)}` : t.emAndamento} · ${dur(min, idioma)}`, cor: '#9F86E0' };
  }
  if (r.tipo === 'feeding') {
    if (r.subtipo === 'bottle') {
      return { titulo: t.mamadeira, detalhe: [d.ml ? `${d.ml} ml` : null, d.leite ? String(d.leite) : null].filter(Boolean).join(' · ') || t.semQuantidade, cor: '#F38BA0' };
    }
    const lado = d.lado === 'left' ? t.ladoEsquerdo : d.lado === 'right' ? t.ladoDireito : d.lado === 'both' ? t.ladoAmbos : d.lado ? t.ladoOutro(String(d.lado)) : null;
    return { titulo: t.peito, detalhe: [lado, d.minutos ? `${d.minutos} min` : null].filter(Boolean).join(' · ') || '—', cor: '#E85D6A' };
  }
  if (r.tipo === 'diaper') {
    const f = d.fralda === 'wet' ? t.xixi : d.fralda === 'dirty' ? t.coco : d.fralda === 'mixed' ? t.xixiCoco : d.fralda === 'dry' ? t.seca : '—';
    return { titulo: t.fralda, detalhe: f, cor: '#8CC63F' };
  }
  const refeicao = d.refeicao === 'lanche' ? t.lanche : d.refeicao === 'refeicao' ? t.refeicao : null;
  return { titulo: t.comida, detalhe: [refeicao, d.comida, d.quantidade].filter(Boolean).join(' · ') || '—', cor: '#F5A33B' };
}

/** Idade em meses (calendário), a partir de yyyy-mm-dd. */
export function idadeMeses(nascimento: string | null, hojeDia: string): number | null {
  if (!nascimento) return null;
  const [y1, m1, d1] = nascimento.slice(0, 10).split('-').map(Number);
  const [y2, m2, d2] = hojeDia.split('-').map(Number);
  let m = (y2 - y1) * 12 + (m2 - m1);
  if (d2 < d1) m--;
  return m;
}

// ═══ v3 (desenho aprovado em 08/11/2026: docs/design/consultora/v3.html) ═══
// O dia vai "do acordar ao acordar": acordou em D → sonecas e janelas → dormiu
// em D → noite → acordou em D+1. Sem registro, sem número.

export interface DiaV3 {
  dia: string;
  temRegistro: boolean;
  /** Acordou na manhã de D (fim da noite anterior). */
  acordou: number | null;
  /** Dormiu na noite de D. */
  dormiu: number | null;
  /** Acordou na manhã de D+1 (fim da noite de D). */
  acordouSeguinte: number | null;
  sonecas: ResumoDia['sonecas'];
  sonecasMin: number;
  janelas: ResumoDia['janelas'];
  /** Da última soneca (ou do acordar) até dormir, em minutos. */
  janelaAntesDeDormir: number | null;
  fimUltimaSoneca: number | null;
  noite: Noite;
  /** A noite só conta nas médias se tem dormir e acordar. */
  noiteCompleta: boolean;
  /** Intervalos acordado dentro da noite. */
  despertaresLista: { a: number; b: number; min: number }[];
  /** Mamadas entre dormir e acordar. */
  mamadasMadrugada: number[];
  /** Mamadas do dia (do acordar ao dormir). */
  mamadasDia: number[];
  /** Sonecas do dia + a noite seguinte. */
  sono24: number | null;
  resumo: ResumoDia;
}

export function diaV3(regs: RegistroRotina[], dia: string, agora: number, idioma: Idioma = 'pt'): DiaV3 {
  const r = resumoDoDia(regs, dia, agora, idioma);
  const n = r.noite;
  const fimUltimaSoneca = r.sonecas.length ? r.sonecas[r.sonecas.length - 1].b : null;
  const inicioJanela = fimUltimaSoneca ?? r.acordou;
  const janelaAntesDeDormir = n.dormiu !== null && inicioJanela !== null && n.dormiu > inicioJanela ? (n.dormiu - inicioJanela) / 60000 : null;
  const despertaresLista = n.segmentos.slice(1).map((s, i) => ({ a: n.segmentos[i].b, b: s.a, min: (s.a - n.segmentos[i].b) / 60000 }));
  const mamadas = regs.filter((x) => x.tipo === 'feeding').map((x) => new Date(x.inicio).getTime());
  const fimNoite = n.acordou ?? (n.dormiu !== null ? Math.min(agora, inicioDoDia(dia) + 35 * H) : null);
  const mamadasMadrugada = n.dormiu !== null && fimNoite !== null ? mamadas.filter((t) => t >= n.dormiu! && t <= fimNoite) : [];
  const ini = r.acordou ?? inicioDoDia(dia) + 6 * H;
  const fimDia = n.dormiu ?? inicioDoDia(dia) + 20 * H;
  const mamadasDia = mamadas.filter((t) => t >= ini && t < fimDia);
  const noiteCompleta = n.dormiu !== null && n.acordou !== null;
  return {
    dia,
    temRegistro: r.temRegistro,
    acordou: r.acordou,
    dormiu: n.dormiu,
    acordouSeguinte: n.acordou,
    sonecas: r.sonecas,
    sonecasMin: r.sonecasMin,
    janelas: r.janelas,
    janelaAntesDeDormir,
    fimUltimaSoneca,
    noite: n,
    noiteCompleta,
    despertaresLista,
    mamadasMadrugada,
    mamadasDia,
    sono24: noiteCompleta ? r.sonecasMin + (n.totalMin ?? 0) : null,
    resumo: r,
  };
}

/** Minutos desde a meia-noite local (para comparar horários de dias diferentes). */
export function minutoDoDia(t: number): number {
  const d = new Date(t + FUSO_MS);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}

/** Hora de dormir em minutos, com o que passa da meia-noite somado a 24h (00:30 → 24:30). */
export function minutoDaNoite(t: number): number {
  const m = minutoDoDia(t);
  return m < 12 * 60 ? m + 1440 : m;
}

/** "06:15" de minutos (aceita > 1440); "6:15 AM" no inglês. */
export function hhmm(min: number, idioma: Idioma = 'pt'): string {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  if (idioma === 'en') return fmtHora(idioma, Date.UTC(2000, 0, 1, Math.floor(m / 60), m % 60), 'UTC');
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

function media(xs: number[]): number | null {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
}

/** Chave estável de cada faixa de horário (não muda com o idioma). */
export type ChaveFaixa = 'acordou' | 'soneca1' | 'soneca2' | 'soneca3' | 'dormiu';

export interface FaixaHorario {
  /** Para achar a faixa no código use esta, não o rótulo (que é traduzido). */
  chave: ChaveFaixa;
  rotulo: string;
  /** Um valor por dia (minutos, ver minutoDoDia/minutoDaNoite) ou null. */
  valores: (number | null)[];
  min: number | null;
  max: number | null;
  /** Variação max − min, em minutos. */
  variacao: number | null;
  /** Variou 1h ou mais: o desenho marca em laranja. */
  irregular: boolean;
  /** Em quantos dias apareceu (ex.: a 3ª soneca). */
  dias: number;
}

export interface SemanaV3 {
  dias: DiaV3[];
  /** Médias só com noites completas / dias com registro. */
  noiteMed: number | null;
  despertaresMed: number | null;
  blocoMed: number | null;
  sonecasPorDia: number | null;
  sonecasMinMed: number | null;
  sono24Med: number | null;
  noitesCompletas: number;
  /** Os 2 dias com as melhores noites (mais sono, depois maior 1º bloco). */
  melhores: string[];
  /** Maior janela acordado da semana (minutos). */
  maiorJanela: number | null;
  horarios: FaixaHorario[];
}

function faixa(chave: ChaveFaixa, rotulo: string, valores: (number | null)[]): FaixaHorario {
  const v = valores.filter((x): x is number => x !== null);
  const min = v.length ? Math.min(...v) : null;
  const max = v.length ? Math.max(...v) : null;
  const variacao = min !== null && max !== null ? max - min : null;
  return { chave, rotulo, valores, min, max, variacao, irregular: (variacao ?? 0) >= 60, dias: v.length };
}

/** `n` dias terminando em `ultimoDia` (inclusive). */
export function semanaV3(regs: RegistroRotina[], ultimoDia: string, agora: number, n = 7, idioma: Idioma = 'pt'): SemanaV3 {
  const tf = textos(idioma).rotina.faixa;
  const dias = Array.from({ length: n }, (_, i) => diaV3(regs, somarDias(ultimoDia, i - (n - 1)), agora, idioma));
  const completas = dias.filter((d) => d.noiteCompleta);
  const comDia = dias.filter((d) => d.temRegistro && d.acordou !== null && d.dormiu !== null);
  const melhores = [...completas]
    .sort((a, b) => (b.noite.totalMin ?? 0) - (a.noite.totalMin ?? 0) || (b.noite.primeiroTrechoMin ?? 0) - (a.noite.primeiroTrechoMin ?? 0))
    .slice(0, 2)
    .map((d) => d.dia);
  const todasJanelas = dias.flatMap((d) => d.janelas.map((j) => j.min));
  const sonecaN = (k: number) => dias.map((d) => (d.sonecas[k] ? minutoDoDia(d.sonecas[k].a) : null));
  return {
    dias,
    noiteMed: media(completas.map((d) => d.noite.totalMin ?? 0)),
    despertaresMed: media(completas.map((d) => d.noite.despertares ?? 0)),
    blocoMed: media(completas.map((d) => d.noite.primeiroTrechoMin).filter((x): x is number => x !== null)),
    sonecasPorDia: media(comDia.map((d) => d.sonecas.length)),
    sonecasMinMed: media(comDia.map((d) => d.sonecasMin)),
    sono24Med: media(dias.map((d) => d.sono24).filter((x): x is number => x !== null)),
    noitesCompletas: completas.length,
    melhores,
    maiorJanela: todasJanelas.length ? Math.max(...todasJanelas) : null,
    horarios: [
      faixa('acordou', tf.acordou, dias.map((d) => (d.acordou !== null ? minutoDoDia(d.acordou) : null))),
      faixa('soneca1', tf.soneca1, sonecaN(0)),
      faixa('soneca2', tf.soneca2, sonecaN(1)),
      faixa('soneca3', tf.soneca3, sonecaN(2)),
      faixa('dormiu', tf.dormiu, dias.map((d) => (d.dormiu !== null ? minutoDaNoite(d.dormiu) : null))),
    ].filter((f) => f.dias > 0),
  };
}

/** "De costume" do próprio bebê: a semana antes do dia, para comparar o dia. */
export function costumeAntes(regs: RegistroRotina[], dia: string, agora: number, idioma: Idioma = 'pt'): SemanaV3 {
  return semanaV3(regs, somarDias(dia, -1), agora, 7, idioma);
}

/** Texto curto de uma faixa: "06:15–06:50" (ou um horário só). */
export function faixaTxt(f: FaixaHorario | undefined, idioma: Idioma = 'pt'): string | null {
  if (!f || f.min === null || f.max === null) return null;
  return f.min === f.max ? hhmm(f.min, idioma) : `${hhmm(f.min, idioma)}–${hhmm(f.max, idioma)}`;
}

// ── Evolução do sono (dono, 12/11/2026) ───────────────────
// Liberada só para algumas contas enquanto o dono confere (igual ao app,
// src/features/consultora/liberacao.ts). Para todas: EVOLUCAO_PARA_TODAS = true.
const EVOLUCAO_PARA_TODAS = false;
const EVOLUCAO_CONTAS = new Set(['joana.oliveira85@yahoo.com.br', 'ninhoap00@gmail.com', 'ninhoapp00@gmail.com', 'mailsonoliveira41@gmail.com']);
export function evolucaoLiberada(email: string | null | undefined): boolean {
  return EVOLUCAO_PARA_TODAS || EVOLUCAO_CONTAS.has((email ?? '').trim().toLowerCase());
}

// Um dia por linha, todas de 18h da véspera às 18h do dia (noite anterior +
// sonecas do dia), para ver o sono se organizando. Igual ao app
// (src/features/consultora/logic.ts, evolucaoDoSono).
export interface LinhaEvolucao {
  dia: string;
  sonos: { tipo: 'noite' | 'soneca'; de: number; ate: number }[];
  mamadas: number[];
  totalMin: number | null;
  despertares: number | null;
}

export function evolucaoSono(regs: RegistroRotina[], ultimoDia: string, dias: number, agora: number): LinhaEvolucao[] {
  const todos = sonos(regs, agora);
  const { periodos } = periodosDaRotina(regs, agora);
  const mamadas = regs.filter((r) => r.tipo === 'feeding').map((r) => new Date(r.inicio).getTime());
  const out: LinhaEvolucao[] = [];
  for (let i = dias - 1; i >= 0; i--) {
    const dia = somarDias(ultimoDia, -i);
    const ini = inicioDoDia(dia) - 6 * H;
    const fim = ini + DIA;
    const pos = (t: number) => Math.max(0, Math.min(1, (t - ini) / DIA));
    let total = 0;
    const linha: LinhaEvolucao['sonos'] = [];
    for (const s of todos) {
      const a = Math.max(s.a, ini);
      const b = Math.min(s.b, fim);
      if (b <= a) continue;
      total += (b - a) / 60000;
      linha.push({ tipo: periodos.get(s.a) === 'noite' ? 'noite' : 'soneca', de: pos(a), ate: pos(b) });
    }
    const n = noiteDe(regs, somarDias(dia, -1), agora);
    out.push({
      dia,
      sonos: linha,
      mamadas: mamadas.filter((t) => t >= ini && t < fim).map(pos),
      totalMin: linha.length ? Math.round(total) : null,
      despertares: n.dormiu !== null ? n.despertares : null,
    });
  }
  return out;
}
