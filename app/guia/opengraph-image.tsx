import { imagemPrevia, OG_TAMANHO } from '@/lib/og-imagem';

export const alt = 'Guia do Ninho para pais de recém-nascido';
export const size = OG_TAMANHO;
export const contentType = 'image/png';

export default function Image() {
  return imagemPrevia({ titulo: 'Guia para pais de recém-nascido: sono, mamada e fralda', rotulo: 'Guia para pais' });
}
