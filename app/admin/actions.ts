'use server';

import { redirect } from 'next/navigation';
import { headers } from 'next/headers';
import { ipDe } from '@/lib/atribuicao';
import {
  ERRO_MUITAS_TENTATIVAS,
  limparFalhasDeLogin,
  loginBloqueado,
  registrarFalhaDeLogin,
} from '@/lib/auth/login-limite';
import { findPerfilByLogin, getPerfil, setPassword, updatePerfil } from '@/lib/painel/store';
import { verifyPassword } from '@/lib/auth/password';
import { erroSenhaFraca } from '@/lib/auth/senha-forte';
import { idiomaDoPainel, idiomaDoParametro } from '@/lib/idioma';
import { textos } from '@/lib/i18n-consultora';
import { idiomaDaConsultora, idiomaDoLogin } from '@/lib/i18n-consultora/servidor';
import {
  setSessionCookie,
  clearSessionCookie,
  getSession,
  homeForRole,
  senhaMudou,
  versaoDaSenha,
} from '@/lib/auth/session';

export interface ActionState {
  error?: string;
  ok?: boolean;
}

export async function signIn(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const login = String(formData.get('login') || '').trim();
  const password = String(formData.get('password') || '');
  if (!login || !password) return { error: 'Preencha usuário e senha.' };

  // Trava contra adivinhação de senha (lib/auth/login-limite.ts): conta só os erros.
  const ip = ipDe(await headers());
  if (loginBloqueado(login, ip)) return { error: ERRO_MUITAS_TENTATIVAS };

  // Falha de infraestrutura (env faltando, schema não exposto, permissão) não
  // pode se disfarçar de credencial errada — são diagnósticos completamente
  // diferentes, e confundir os dois custa horas.
  let perfil;
  try {
    perfil = await findPerfilByLogin(login);
  } catch (e) {
    console.error('[admin/signIn] falha ao consultar o banco:', e);
    return {
      error:
        'Não consegui acessar o banco. Confira SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY, e se o schema "painel" está em Settings > API > Exposed schemas.',
    };
  }

  if (!perfil || !verifyPassword(password, perfil.password_hash)) {
    registrarFalhaDeLogin(login, ip);
    return { error: 'Usuário ou senha incorretos.' };
  }
  limparFalhasDeLogin(login, ip);

  await setSessionCookie({
    sub: perfil.id,
    username: perfil.username,
    role: perfil.role,
    name: perfil.display_name,
    pv: versaoDaSenha(perfil.password_hash),
  });
  // Senha provisória: troca antes de entrar (09/11/2026).
  if (perfil.trocar_senha) redirect('/admin/trocar-senha');
  redirect(homeForRole(perfil.role));
}

/**
 * Quem acabou de trocar a PRÓPRIA senha continua logado neste aparelho: o
 * cookie é reemitido com a versão nova da senha. Os outros cookies desta
 * conta (outro aparelho, ou um cookie copiado) ficam com a versão velha e
 * param de valer (lib/auth/guard.ts). Se a leitura falhar, a pessoa só
 * precisa entrar de novo com a senha nova.
 */
async function renovarCookieDepoisDaTroca(session: { sub: string; pv?: string }): Promise<void> {
  if (!session.pv) return; // cookie antigo, sem versão: segue como estava
  try {
    const p = await getPerfil(session.sub);
    if (!p) return;
    await setSessionCookie({
      sub: p.id,
      username: p.username,
      role: p.role,
      name: p.display_name,
      pv: versaoDaSenha(p.password_hash),
    });
  } catch {
    /* sem cookie novo: entra de novo com a senha nova */
  }
}

/** 1º acesso com senha provisória: a pessoa cria a própria senha. */
export async function trocarSenhaProvisoria(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const session = await getSession();
  // Consultora vê no idioma dela; os outros papéis em pt (idiomaDaConsultora devolve pt).
  const ts = textos(await idiomaDaConsultora()).geral.trocarSenha;
  if (!session) return { error: ts.sessaoExpirada };
  const nova = String(formData.get('nova') || '');
  const confirma = String(formData.get('confirma') || '');
  if (nova !== confirma) return { error: ts.naoConfere };
  const perfil = await getPerfil(session.sub);
  if (!perfil || !perfil.active) return { error: ts.sessaoExpirada };
  // Esta ação não pede a senha atual, então só vale para quem está com senha
  // provisória e com o cookie do login mais recente. Sem isso, um cookie de
  // sessão sozinho trocava a senha de qualquer conta, inclusive a do admin
  // (revisão de segurança, 26/12/2026). Quem já tem senha própria troca em
  // Minha conta, que pede a senha atual.
  if (!perfil.trocar_senha || senhaMudou(session, perfil.password_hash)) {
    return { error: ts.sessaoExpirada };
  }
  const fraca = erroSenhaFraca(nova, [perfil.username, perfil.display_name, perfil.email]);
  if (fraca) return { error: fraca };
  if (verifyPassword(nova, perfil.password_hash)) return { error: ts.diferente };
  const res = await setPassword(perfil.id, nova, false);
  if (!res.ok) return { error: res.error || ts.falha };
  await renovarCookieDepoisDaTroca(session);
  redirect(homeForRole(perfil.role));
}

/** Consultora: e-mail liberado + código de 6 dígitos gerado no app. */
export async function signInConsultora(_prev: ActionState, formData: FormData): Promise<ActionState> {
  // Idioma do login (campo escondido do form: ?lang=/cookie/navegador já resolvidos na página).
  // Painel sem árabe: ?lang=ar vira inglês.
  const idioma = idiomaDoPainel(idiomaDoParametro(String(formData.get('lang') || ''))) ?? (await idiomaDoLogin());
  const tl = textos(idioma).geral.login;
  const email = String(formData.get('email') || '');
  const codigo = String(formData.get('codigo') || '');
  if (!email.trim() || !codigo.trim()) return { error: tl.preencha };
  let res;
  try {
    const { loginConsultora } = await import('@/lib/consultoras-login');
    res = await loginConsultora(email, codigo, idioma);
  } catch (e) {
    console.error('[admin/signInConsultora] falha no banco:', e);
    return { error: tl.falhaBanco };
  }
  if (!res.perfil) return { error: res.error || tl.naoEntrou };
  await setSessionCookie({
    sub: res.perfil.id,
    username: res.perfil.username,
    role: 'consultora',
    name: res.perfil.display_name,
  });
  redirect('/admin/consultora');
}

export async function signOut() {
  await clearSessionCookie();
  redirect('/admin/login');
}

export async function changeOwnPassword(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const session = await getSession();
  if (!session) return { error: 'Sessão expirada.' };

  const atual = String(formData.get('atual') || '');
  const nova = String(formData.get('nova') || '');
  const confirma = String(formData.get('confirma') || '');

  if (nova !== confirma) return { error: 'A confirmação não confere.' };

  const perfil = await getPerfil(session.sub);
  if (!perfil || !verifyPassword(atual, perfil.password_hash)) {
    return { error: 'Senha atual incorreta.' };
  }
  const fraca = erroSenhaFraca(nova, [perfil.username, perfil.display_name, perfil.email]);
  if (fraca) return { error: fraca };
  if (nova === atual) return { error: 'A nova senha tem que ser diferente da atual.' };

  const res = await setPassword(perfil.id, nova);
  if (!res.ok) return { error: res.error || 'Falha ao salvar.' };
  await renovarCookieDepoisDaTroca(session);
  return { ok: true };
}

export async function updateOwnPix(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const session = await getSession();
  if (!session) return { error: 'Sessão expirada.' };
  const pix = String(formData.get('pix_key') || '').trim();
  const res = await updatePerfil(session.sub, { pix_key: pix || null });
  if (!res.ok) return { error: res.error || 'Falha ao salvar.' };
  return { ok: true };
}
