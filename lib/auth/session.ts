/**
 * Ninho · Sessão do painel
 *
 * Cookie httpOnly assinado por HMAC-SHA256 (sem dependência externa).
 * Payload: { sub, username, role, name }. Validade 7 dias.
 * Server-only (usa next/headers + crypto).
 *
 * Papéis: 'admin', 'conversor' e 'influencer' (parceiro com link rastreável,
 * desde 05/11/2026 — mesmo sistema do SOMI). A comissão do conversor sai dos
 * leads que ele marca como convertido (lead_outcomes); a do parceiro, das
 * contas atribuídas ao código dele (public.indicacao_parceiro).
 *
 * 'consultora' (07/11/2026): consultora de sono do programa. Entra com e-mail +
 * código de 6 dígitos gerado no app (sem senha); o perfil do painel é criado
 * no 1º login e fica em public.consultoras.painel_perfil_id.
 */
import { cookies } from 'next/headers';
import { createHmac, timingSafeEqual } from 'crypto';

export const SESSION_COOKIE = 'ninho_admin_session';
const MAX_AGE = 60 * 60 * 24 * 7; // 7 dias

export type Role = 'admin' | 'conversor' | 'influencer' | 'consultora';

export interface SessionData {
  sub: string; // id do perfil na tabela do painel
  username: string;
  role: Role;
  name: string;
  exp: number; // epoch seconds
  /**
   * "Versão" da senha no momento do login (auditoria, 10/11/2026). Trocou a
   * senha, a versão muda e o cookie antigo deixa de valer (lib/auth/guard.ts).
   * Cookies emitidos antes disso não têm o campo e seguem valendo até vencer.
   */
  pv?: string;
}

function secret(): string {
  const s = process.env.SESSION_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (s) return s;
  // Em produção NUNCA cai no segredo fixo: ele está no código, e com ele
  // qualquer pessoa montaria um cookie de admin (auditoria, 10/11/2026).
  // Sem segredo configurado, o painel recusa a sessão em vez de aceitar.
  if (process.env.NODE_ENV === 'production') {
    throw new Error('SESSION_SECRET (ou SUPABASE_SERVICE_ROLE_KEY) não está definida: o painel não assina sessão sem ela.');
  }
  return 'ninho-dev-secret';
}

function b64url(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function sign(payload: string): string {
  return b64url(createHmac('sha256', secret()).update(payload).digest());
}

/**
 * Marca curta e assinada da senha atual. Não revela nada da senha: é um HMAC
 * (com o segredo do painel) do hash guardado no banco.
 */
export function versaoDaSenha(passwordHash: string | null | undefined): string {
  if (!passwordHash) return '';
  return sign(`pv:${passwordHash}`).slice(0, 16);
}

/** true = o cookie foi emitido com outra senha (trocaram depois do login). */
export function senhaMudou(s: SessionData, passwordHash: string | null | undefined): boolean {
  return !!s.pv && versaoDaSenha(passwordHash) !== s.pv;
}

export function serializeSession(data: Omit<SessionData, 'exp'>): string {
  const payload: SessionData = { ...data, exp: Math.floor(Date.now() / 1000) + MAX_AGE };
  const body = b64url(JSON.stringify(payload));
  return `${body}.${sign(body)}`;
}

export function parseSession(token: string | undefined): SessionData | null {
  if (!token) return null;
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  const expected = sign(body);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(
      Buffer.from(body.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString()
    ) as SessionData;
    if (!data.exp || data.exp < Math.floor(Date.now() / 1000)) return null;
    return data;
  } catch {
    return null;
  }
}

/** Lê a sessão atual (Server Component / Server Action). */
export async function getSession(): Promise<SessionData | null> {
  return parseSession((await cookies()).get(SESSION_COOKIE)?.value);
}

export async function setSessionCookie(data: Omit<SessionData, 'exp'>) {
  (await cookies()).set(SESSION_COOKIE, serializeSession(data), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: MAX_AGE,
  });
}

export async function clearSessionCookie() {
  (await cookies()).delete(SESSION_COOKIE);
}

/** Rota destino conforme papel. */
export function homeForRole(role: Role): string {
  // Dono (02/12/2026): o painel abre em Usuários ativos, a tela que ele mais usa.
  if (role === 'admin') return '/admin/usuarios';
  if (role === 'influencer') return '/admin/parceiro';
  if (role === 'consultora') return '/admin/consultora';
  return '/admin/conversor';
}
