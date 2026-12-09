/**
 * O menu do painel organizado pelos setores do prédio (pedido do dono em
 * 18/10/2026: "o prédio não é uma aba a mais, o painel inteiro se organiza
 * pelos setores"). Cada aba antiga mora no setor dono dela; nenhuma tela foi
 * apagada, só mudou de lugar no menu.
 *
 * Também define os andares do prédio em corte: setores parecidos dividem o
 * mesmo andar. Pode ser importado por client components (não lê o banco).
 */

export interface AbaMenu {
  href: string;
  label: string;
}

export interface GrupoMenu {
  /** id do setor no organograma (ou 'conta' para o fim do menu). */
  id: string;
  nome: string;
  cor: string;
  /** Página do setor no prédio (equipe, atividade e mural do setor). Fica
   *  por último nas abas; o setor abre na 1ª aba de `abas`. */
  equipe?: string;
  abas: AbaMenu[];
}

export const COR_SETOR: Record<string, string> = {
  dir: '#7C5CD6', cre: '#4CAF74', fin: '#F7A83C',
  ate: '#3FB5AC', eng: '#655C7A', ven: '#A3A3AC', conta: '#9F86E0',
  par: '#E0789E', atalhos: '#FFB020',
};

/**
 * De baixo para cima. Setores relacionados dividem o andar. Em 19/10/2026 a
 * empresa foi enxugada: Crescimento juntou Marketing e Aquisição, e Produto
 * (id 'eng', para o histórico continuar) juntou Engenharia e Design.
 */
export const ANDARES: { nome: string; setores: string[] }[] = [
  { nome: 'Térreo', setores: ['ate', 'ven'] },
  { nome: '1º andar', setores: ['eng'] },
  { nome: '2º andar', setores: ['cre'] },
  { nome: 'Cobertura', setores: ['dir', 'fin'] },
];

export function andarDe(setorId: string): string {
  return ANDARES.find((a) => a.setores.includes(setorId))?.nome ?? '';
}

export const MENU_ADMIN: GrupoMenu[] = [
  // Mais usados (pedido do dono, 09/12/2026): primeira aba do menu, sempre
  // aberta, com as telas que ele mais usa. São as MESMAS telas dos setores
  // (só atalhos): a faixa de abas do topo continua sendo a do setor dono.
  {
    id: 'atalhos', nome: 'Mais usados', cor: COR_SETOR.atalhos,
    abas: [
      { href: '/admin/usuarios', label: 'Usuários ativos' },
      { href: '/admin/teste-paywall', label: 'Teste de paywall' },
      { href: '/admin/faturamento', label: 'Faturamento e lucro' },
      { href: '/admin/despesas', label: 'Despesas' },
      { href: '/admin/atendimento', label: 'Atendimento da Nina' },
    ],
  },
  {
    id: 'dir', nome: 'Diretoria', cor: COR_SETOR.dir, equipe: '/admin/empresa/dir',
    abas: [
      // A 1ª aba de cada setor é a que abre ao clicar nele; Equipe vai por
      // último (pedido do dono, 30/11/2026).
      { href: '/admin/usuarios', label: 'Usuários ativos' },
      { href: '/admin/visao-geral', label: 'Visão geral' },
      { href: '/admin/analise', label: 'Análise de dados' },
      { href: '/admin/previsao', label: 'Previsão de assinantes' },
      { href: '/admin/teste-paywall', label: 'Teste de paywall' },
    ],
  },
  {
    id: 'cre', nome: 'Crescimento', cor: COR_SETOR.cre, equipe: '/admin/empresa/cre',
    abas: [
      { href: '/admin/instagram', label: 'Instagram' },
      { href: '/admin/crescimento', label: 'KPI de crescimento' },
      // TikTok (pedido do dono, 21/11/2026): fila e números à mão, sem API.
      { href: '/admin/tiktok', label: 'TikTok' },
    ],
  },
  // Parcerias (pedido do dono, 07/11/2026): grupo próprio na coluna da
  // esquerda com consultoras de sono e parceiros. É só menu: não é setor do
  // organograma (sem equipe nem andar no prédio).
  {
    id: 'par', nome: 'Parcerias', cor: COR_SETOR.par,
    abas: [
      { href: '/admin/consultor', label: 'Consultoras de sono' },
      { href: '/admin/parceiros', label: 'Parceiros' },
      // Aba da própria tela Parceiros (16/11/2026): o dono abre isto de manhã.
      { href: '/admin/parceiros?aba=captacao', label: 'Captação de parceiro' },
      { href: '/admin/parceiro/guia', label: 'Guia do parceiro' },
    ],
  },
  {
    id: 'fin', nome: 'Financeiro', cor: COR_SETOR.fin, equipe: '/admin/empresa/fin',
    abas: [
      { href: '/admin/faturamento', label: 'Faturamento e lucro' },
      { href: '/admin/despesas', label: 'Despesas' },
      { href: '/admin/repasses', label: 'Repasses' },
    ],
  },
  {
    id: 'ate', nome: 'Atendimento', cor: COR_SETOR.ate, equipe: '/admin/empresa/ate',
    abas: [
      { href: '/admin/atendimento', label: 'Atendimento no app' },
      { href: '/admin/avaliacoes', label: 'Avaliações das lojas' },
    ],
  },
  {
    id: 'eng', nome: 'Produto', cor: COR_SETOR.eng, equipe: '/admin/empresa/eng',
    abas: [{ href: '/admin/versoes', label: 'Versões' }],
  },
  {
    id: 'ven', nome: 'Vendas', cor: COR_SETOR.ven, equipe: '/admin/empresa/ven',
    abas: [
      { href: '/admin/leads', label: 'Leads' },
      { href: '/admin/conversores', label: 'Conversores' },
      { href: '/admin/conversoes', label: 'Conversões' },
    ],
  },
  {
    id: 'conta', nome: 'Conta', cor: COR_SETOR.conta,
    abas: [
      { href: '/admin/perfis', label: 'Gerenciar perfis' },
      { href: '/admin/conta', label: 'Minha conta' },
    ],
  },
];

/** Para onde o setor leva ao ser clicado: a aba principal (a 1ª), nunca a
 *  Equipe, que é a última (pedido do dono, 30/11/2026). */
export function entradaDo(g: GrupoMenu): string | null {
  return g.abas[0]?.href ?? g.equipe ?? null;
}

/** Abas do setor na ordem da tela: as do setor e, por último, a Equipe. */
export function abasDo(g: GrupoMenu): AbaMenu[] {
  return [...g.abas, ...(g.equipe ? [{ href: g.equipe, label: 'Equipe' }] : [])];
}

/** O grupo dono de um endereço (para a faixa de abas no topo da tela). */
export function grupoDe(pathname: string): GrupoMenu | null {
  for (const g of MENU_ADMIN) {
    if (g.id === 'atalhos') continue; // atalhos não são dono de tela
    if (g.equipe && pathname === g.equipe) return g;
    if (g.abas.some((a) => pathname === a.href || pathname.startsWith(a.href + '/'))) return g;
  }
  return null;
}
