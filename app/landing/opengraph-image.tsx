import { imagemPrevia, OG_TAMANHO } from '@/lib/og-imagem';

export const alt = 'Ninho, o app de rotina do bebê';
export const size = OG_TAMANHO;
export const contentType = 'image/png';

export default function Image() {
  return imagemPrevia({ titulo: '“Que horas ela mamou?” O Ninho lembra por você.', rotulo: 'App de rotina do bebê' });
}
