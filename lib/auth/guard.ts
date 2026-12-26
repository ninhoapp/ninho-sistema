/**
 * Guardas de sessão para Server Components / Server Actions do painel.
 * Server-only.
 *
 * ┌─────────────────────────────────────────────────────────────────────────┐
 * │ ESTA É A ÚNICA PROTEÇÃO DO /admin — e é suficiente.                     │
 * │                                                                          │
 * │ Não existe middleware.ts neste projeto, de propósito. Middleware roda    │
 * │ no Edge Runtime, e o bundler do Edge na Vercel não resolve o alias `@/`, │
 * │ o que quebrava o deploy com "The Edge Function middleware is             │
 * │ referencing unsupported modules". O middleque só checava a PRESENÇA do   │
 * │ cookie e redirecionava — exatamente o que requireSession() faz aqui,     │
 * │ só que melhor: aqui a assinatura HMAC é de fato verificada.              │
 * │                                                                          │
 * │ Cobertura: todas as rotas do painel vivem sob app/admin/(painel)/, cujo  │
 * │ layout chama requireSession() antes de renderizar qualquer coisa.        │
 * │ /admin/login é público por definição e /admin só redireciona.            │
 * │                                                                          │
 * │ Se for criar rota nova em /admin, ela PRECISA ficar dentro de (painel)   │
 * │ ou chamar requireSession() explicitamente.                               │
 * └─────────────────────────────────────────────────────────────────────────┘
 */
import { cache } from 'react';
import { redirect } from 'next/navigation';
import { getSession, senhaMudou, type Role, type SessionData } from '@/lib/auth/session';

// Next 16: cookies() é assíncrono, então as guardas também são. SEMPRE use
// `await requireRole(...)`: sem o await o redirect não para a tela nem a ação.
export async function requireSession(): Promise<SessionData> {
  const s = await getSession();
  if (!s) redirect('/admin/login');
  return s;
}

export async function requireRole(roles: Role | Role[]): Promise<SessionData> {
  const s = await requireSession();
  const allowed = Array.isArray(roles) ? roles : [roles];
  if (!allowed.includes(s.role)) {
    // Cada papel cai na sua própria home se tentar acessar outra área.
    redirect('/admin');
  }
  // Admin: o cookie sozinho não basta (revisão de segurança, 26/12/2026).
  // Antes só as TELAS conferiam a senha no banco; as ações (excluir, mudar
  // trial, criar perfil...) aceitavam um cookie copiado por até 7 dias, mesmo
  // depois de trocar a senha. Agora toda tela e toda ação do admin confere.
  if (s.role === 'admin') await conferirSenhaDoAdmin(s);
  return s;
}

/**
 * Sessão válida E perfil ainda ativo no banco, com o papel do banco.
 *
 * O cookie vale 7 dias e só prova quem a pessoa ERA. Parceiro (influencer) é
 * gente de fora: desativar ou excluir precisa cortar o acesso na hora, não
 * daqui a uma semana (mesma correção que o SOMI já fez no guard dele).
 * Use em toda tela e ação que um parceiro ou conversor acessa.
 */
export async function requireSessionAtiva(roles?: Role | Role[]): Promise<SessionData> {
  const s = await requireSession();
  const { getPerfil } = await import('@/lib/painel/store');
  const perfil = await getPerfil(s.sub);
  if (!perfil || !perfil.active) redirect('/admin/login?erro=sessao');
  // Trocaram a senha depois deste login: o cookie antigo não vale mais.
  if (senhaMudou(s, perfil.password_hash)) redirect('/admin/login?erro=sessao');
  // Senha provisória (criada pelo dono): troca obrigatória antes de qualquer tela.
  if (perfil.trocar_senha) redirect('/admin/trocar-senha');
  const atual: SessionData = { ...s, role: perfil.role, username: perfil.username, name: perfil.display_name };
  if (roles) {
    const allowed = Array.isArray(roles) ? roles : [roles];
    if (!allowed.includes(atual.role)) redirect('/admin');
  }
  return atual;
}

/**
 * Admin: o cookie deixa de valer quando a senha muda (auditoria, 10/11/2026).
 *
 * Antes, um cookie de admin copiado continuava abrindo o painel por até 7 dias
 * mesmo depois de trocar a senha. Agora o layout do painel confere, a cada
 * tela, se a senha do login ainda é a mesma, se o perfil está ativo e se
 * continua admin.
 *
 * Se o banco piscar, NÃO derruba ninguém (mesma decisão do layout: o painel
 * não trava por causa do banco). Cookie sem `pv` (emitido antes desta
 * mudança) segue valendo até vencer, em no máximo 7 dias.
 *
 * Desde 26/12/2026 roda também nas AÇÕES: requireRole chama esta conferência
 * para o admin. Para derrubar na hora TODAS as sessões de todo mundo, troque
 * SESSION_SECRET na Vercel.
 */
export async function conferirSenhaDoAdmin(s: SessionData): Promise<void> {
  if (!s.pv) return;
  const linha = await lerPerfilDoAdmin(s.sub);
  if (linha === 'falhou') return;
  if (!linha || !linha.active || linha.role !== 'admin' || senhaMudou(s, linha.password_hash)) {
    redirect('/admin/login?erro=sessao');
  }
}

// Tipo com nome: `as typeof linha` virava `null` (o TS já estreitou a
// variável) e quebrava o build com "never".
type LinhaPerfil = { password_hash: string; active: boolean; role: Role };

/**
 * Uma leitura por pedido: o layout e a tela (ou a ação) chamam a conferência
 * no mesmo pedido, e o `cache` do React faz as duas dividirem a mesma
 * consulta. 'falhou' = o banco não respondeu (não derruba ninguém).
 */
const lerPerfilDoAdmin = cache(async (sub: string): Promise<LinhaPerfil | null | 'falhou'> => {
  try {
    const { painelDb } = await import('@/lib/supabase/server');
    const { data, error } = await painelDb()
      .from('perfis')
      .select('password_hash, active, role')
      .eq('id', sub)
      .maybeSingle();
    if (error) return 'falhou';
    return data as LinhaPerfil | null;
  } catch {
    return 'falhou';
  }
});
