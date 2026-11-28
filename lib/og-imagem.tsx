/**
 * Imagem de prévia (1200×630) que aparece quando alguém compartilha um link do
 * site no WhatsApp, Instagram, Facebook ou X. Auditoria de SEO, 28/11/2026: a
 * landing usava um print em pé (600×1303), que essas redes cortam, e os guias
 * não tinham imagem nenhuma.
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';

export const OG_TAMANHO = { width: 1200, height: 630 };

let logoCache: string | null = null;
async function logo(): Promise<string> {
  if (!logoCache) {
    const png = await readFile(join(process.cwd(), 'public/brand/ninho-logo-limpo.png'));
    logoCache = `data:image/png;base64,${png.toString('base64')}`;
  }
  return logoCache;
}

export async function imagemPrevia({ titulo, rotulo }: { titulo: string; rotulo: string }) {
  const src = await logo();
  const tamanhoTitulo = titulo.length > 70 ? 52 : titulo.length > 45 ? 60 : 68;
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '64px 72px',
          background: 'linear-gradient(135deg, #F1E9FB 0%, #EDE4FB 55%, #DCCDF7 100%)',
          color: '#1E1F25',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} width={84} height={84} alt="" style={{ borderRadius: 20 }} />
          <div style={{ display: 'flex', fontSize: 40, fontWeight: 700, color: '#7C5CD6' }}>Ninho</div>
          <div
            style={{
              display: 'flex',
              marginLeft: 12,
              padding: '8px 20px',
              borderRadius: 999,
              background: '#FFFFFF',
              fontSize: 24,
              color: '#6B6F80',
            }}
          >
            {rotulo}
          </div>
        </div>
        <div style={{ display: 'flex', fontSize: tamanhoTitulo, fontWeight: 700, lineHeight: 1.15, maxWidth: 1000 }}>
          {titulo}
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 26, color: '#3D3849' }}>
          <div style={{ display: 'flex' }}>Mamada, sono e fralda num toque · iPhone e Android</div>
          <div style={{ display: 'flex', color: '#7C5CD6', fontWeight: 700 }}>useninho.com.br</div>
        </div>
      </div>
    ),
    OG_TAMANHO,
  );
}
