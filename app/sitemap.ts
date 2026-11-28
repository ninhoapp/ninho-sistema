import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/config';
import { GUIAS } from '@/lib/guias';

// Datas reais de mudança (auditoria de SEO, 28/11/2026): antes ia a hora da
// visita, e o Google passa a ignorar datas que mudam sempre. Troque
// LANDING_ATUALIZADA quando o texto da landing mudar.
const LANDING_ATUALIZADA = '2026-11-28';

export default function sitemap(): MetadataRoute.Sitemap {
  const guiaAtualizado = GUIAS.map((g) => g.atualizado).sort().at(-1) ?? LANDING_ATUALIZADA;
  return [
    { url: `${SITE_URL}/landing`, lastModified: new Date(LANDING_ATUALIZADA), changeFrequency: 'weekly', priority: 1 },
    { url: `${SITE_URL}/guia`, lastModified: new Date(guiaAtualizado), changeFrequency: 'weekly', priority: 0.8 },
    ...GUIAS.map((g) => ({
      url: `${SITE_URL}/guia/${g.slug}`,
      lastModified: new Date(g.atualizado),
      changeFrequency: 'monthly' as const,
      priority: 0.7,
    })),
    { url: `${SITE_URL}/sejaparceiro`, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${SITE_URL}/landing/sejaconsultor`, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${SITE_URL}/suporte`, changeFrequency: 'monthly', priority: 0.4 },
    { url: `${SITE_URL}/privacidade`, changeFrequency: 'yearly', priority: 0.2 },
    { url: `${SITE_URL}/termos`, changeFrequency: 'yearly', priority: 0.2 },
  ];
}
