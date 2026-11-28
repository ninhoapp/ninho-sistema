import { GUIAS, guiaPorSlug } from '@/lib/guias';
import { imagemPrevia, OG_TAMANHO } from '@/lib/og-imagem';

export const alt = 'Guia do Ninho para pais de recém-nascido';
export const size = OG_TAMANHO;
export const contentType = 'image/png';

export function generateStaticParams() {
  return GUIAS.map((g) => ({ slug: g.slug }));
}

export default async function Image(props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params;
  const g = guiaPorSlug(slug);
  return imagemPrevia({ titulo: g?.pergunta ?? 'Guia para pais de recém-nascido', rotulo: 'Guia para pais' });
}
