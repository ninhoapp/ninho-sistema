/**
 * Domínio raiz — smart link por dispositivo.
 * iOS → App Store · Android → Play Store · Desktop/outro → landing.
 *
 * Enquanto as lojas não estiverem preenchidas em lib/config.ts (pré-lançamento),
 * TODO mundo cai em /landing — inclusive mobile.
 */
import { permanentRedirect, redirect } from 'next/navigation';
import { headers } from 'next/headers';
import { detectDevice, STORE_IOS_URL, STORE_ANDROID_URL } from '@/lib/config';

export const dynamic = 'force-dynamic';

export default async function Home() {
  const ua = (await headers()).get('user-agent') || '';

  // Robôs de busca e de prévia de link (Googlebot, Bing, WhatsApp, IAs…) vão
  // sempre para a landing. O Googlebot lê o site como um Android e caía na
  // Play Store, e o endereço principal do site nunca mostrava a página
  // (auditoria de SEO, 28/11/2026). 308 diz ao Google que /landing é a página.
  if (/bot|crawl|spider|slurp|facebookexternalhit|whatsapp|telegram|embedly|preview/i.test(ua)) {
    permanentRedirect('/landing');
  }

  const device = detectDevice(ua);

  if (device === 'ios' && STORE_IOS_URL) redirect(STORE_IOS_URL);
  if (device === 'android' && STORE_ANDROID_URL) redirect(STORE_ANDROID_URL);

  redirect('/landing');
}
