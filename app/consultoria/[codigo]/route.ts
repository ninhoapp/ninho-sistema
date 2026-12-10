/**
 * Link da CONSULTORIA: www.useninho.com.br/consultoria/<codigo> (12/11/2026,
 * 00144 do app). A consultora manda para as famílias que ela atende.
 *
 * Página com a foto e o nome dela (desenho aprovado:
 * docs/design/consultora/links-divulgacao-consultoria.html, passo A):
 *  - "Baixar o Ninho grátis": vai direto para a loja certa (sem copiar nada e
 *    sem "Permitir colar": o app casa pelo IP ou pela região e hora do toque,
 *    00145). Depois do cadastro do bebê, o app pergunta se a família aprova
 *    compartilhar a rotina com a consultora.
 *  - "Já tenho o Ninho": abre ninho://consultoria/<código>
 *    (Adicionar consultora, com o código preenchido).
 *
 * LIBERADO SÓ PARA A CONTA DE TESTE DO DONO (12/11/2026): para as outras
 * consultoras vale como o link de divulgação (lib/link-consultora.ts,
 * CONSULTORIA_LIBERADA_PARA), até a versão do app com a pergunta estar na loja.
 *
 * O clique é gravado ao abrir a página, marcado com vinculo = true; a
 * comissão é a mesma do link de divulgação. Código inexistente ou consultora
 * pausada: vai para a loja sem gravar nada (não revela se o código existe).
 * iPhone dentro do Instagram/Facebook: a mesma página do link de divulgação,
 * que ensina a abrir no Safari. A resposta varia por aparelho: nunca em cache.
 *
 * Idioma (25/11/2026): `?lang=` se vier no link; senão, o do navegador de
 * quem tocou (lib/idioma.ts). "Consultora de sono" = "Asesora de sueño".
 *
 * ÁRABE (dono, 06/12/2026): consultora não aparece para quem usa o app em
 * árabe. Com idioma ar a página só diz, em árabe, que o recurso não existe
 * no app em árabe: NÃO grava o clique, NÃO grava cookie e não vincula.
 */
import { NextRequest, NextResponse } from 'next/server';
import { ehNavegadorEmbutido } from '@/lib/atribuicao';
import { escaparHtml, paginaNavegadorEmbutido } from '@/lib/atribuicao-paginas';
import { gravarCookies, lojaSemRastreio, registrarCliqueConsultora, respostaDeDivulgacao, semCache, type CliqueConsultora } from '@/lib/link-consultora';
import { htmlLang, idiomaDaRequisicao, tr, type IdiomaPainel } from '@/lib/idioma';

export const dynamic = 'force-dynamic';

function iniciais(nome: string): string {
  const p = nome.trim().split(/\s+/).filter(Boolean);
  return ((p[0]?.[0] ?? '') + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase() || 'N';
}

/** Quem usa árabe: o recurso não existe no app em árabe. Sem link e sem vínculo. */
function paginaSemConsultoriaAr(): string {
  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="robots" content="noindex">
<title>Ninho</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:"Noto Naskh Arabic","Geeza Pro","Segoe UI",Tahoma,sans-serif;background:#F5F1FB;color:#1E1F25;min-height:100svh;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:32px 22px;text-align:center}
.marca{display:flex;align-items:center;gap:8px;font-weight:800;font-size:17px;color:#24164F;margin-bottom:22px}
.marca img{width:34px;height:34px;border-radius:11px;background:#fff;padding:3px}
p{font-size:16px;line-height:1.8;max-width:340px}
</style>
</head>
<body>
<div class="marca"><img src="/brand/ninho-logo-limpo.png" alt="">Ninho</div>
<p>ميزة المتابعة مع مستشارة النوم غير متاحة في تطبيق Ninho باللغة العربية.</p>
</body>
</html>`;
}

/** Página da consultora. Nunca recebe árabe (ver GET): o 5º texto do tr é o inglês. */
function pagina(c: CliqueConsultora, idioma: IdiomaPainel): string {
  const { consultora, device, destino } = c;
  const t = (pt: string, en: string, es: string) => tr(idioma, pt, en, es, en);
  const nome = (consultora.nome ?? '').trim() || t('Sua consultora', 'Your sleep consultant', 'Tu asesora');
  const prim = nome.split(/\s+/)[0] || nome;
  const app = `ninho://consultoria/${encodeURIComponent(consultora.codigo)}`;
  const foto = consultora.foto_url
    ? `<img class="foto" src="${escaparHtml(consultora.foto_url)}" alt="">`
    : `<div class="foto ini">${escaparHtml(iniciais(nome))}</div>`;
  const celular = device === 'ios' || device === 'android';
  const botoes = celular
    ? `<a id="baixar" class="btn prim" href="${escaparHtml(destino)}">${t('Baixar o Ninho grátis', 'Download Ninho for free', 'Descargar Ninho gratis')}</a>
  <a class="btn sec" href="${escaparHtml(app)}">${t('Já tenho o Ninho', 'I already have Ninho', 'Ya tengo Ninho')}</a>`
    : `<p class="pc">${t('Abra este link no celular para baixar o Ninho.', 'Open this link on your phone to download Ninho.', 'Abre este enlace en tu celular para descargar Ninho.')}</p>`;
  return `<!DOCTYPE html>
<html lang="${htmlLang(idioma)}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="robots" content="noindex">
<title>${t(`${escaparHtml(prim)} te convidou para o Ninho`, `${escaparHtml(prim)} invited you to Ninho`, `${escaparHtml(prim)} te invitó a Ninho`)}</title>
<meta property="og:title" content="${t(`${escaparHtml(nome)} te convidou para o Ninho`, `${escaparHtml(nome)} invited you to Ninho`, `${escaparHtml(nome)} te invitó a Ninho`)}">
<meta property="og:description" content="${t(
    'Sua consultora de sono acompanha a rotina do seu bebê pelo Ninho.',
    "Your sleep consultant follows your baby's routine through Ninho.",
    'Tu asesora de sueño acompaña la rutina de tu bebé con Ninho.',
  )}">
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;background:linear-gradient(180deg,#F1E7FF 0%,#FBF8FF 46%,#fff 100%);color:#1E1F25;min-height:100svh;display:flex;flex-direction:column;align-items:center;padding:36px 22px 28px;text-align:center}
.marca{display:flex;align-items:center;gap:8px;font-weight:800;font-size:17px;color:#24164F}
.marca img{width:34px;height:34px;border-radius:11px;background:#fff;padding:3px;box-shadow:0 4px 12px -4px rgba(110,70,200,.4)}
.wrap{width:100%;max-width:380px;display:flex;flex-direction:column;align-items:center;flex:1}
.av{position:relative;margin-top:30px}
.foto{width:104px;height:104px;border-radius:50%;object-fit:cover;display:block;box-shadow:0 10px 26px -12px rgba(60,30,120,.5)}
.ini{background:#3E9D70;color:#fff;font-size:36px;font-weight:800;display:flex;align-items:center;justify-content:center}
.ok{position:absolute;right:-2px;bottom:-2px;width:28px;height:28px;border-radius:50%;background:#4CAF74;color:#fff;font-size:16px;font-weight:900;display:flex;align-items:center;justify-content:center;box-shadow:0 0 0 3px #fff}
.nome{font-size:20px;font-weight:800;color:#24164F;margin-top:14px}
.papel{font-size:13px;font-weight:700;color:#2F8A55;margin-top:2px}
h1{font-size:25px;line-height:1.2;font-weight:800;letter-spacing:-.4px;color:#24164F;margin-top:24px}
.sub{font-size:15px;line-height:1.55;color:#5c5870;margin-top:10px}
.acoes{width:100%;margin-top:auto;padding-top:30px}
.btn{display:block;width:100%;text-align:center;font-weight:800;font-size:16px;padding:16px;border-radius:999px;text-decoration:none;margin-top:10px}
.prim{background:linear-gradient(135deg,#A46DFF,#8C5CF8);color:#fff;box-shadow:0 12px 22px -10px rgba(140,92,248,.8)}
.sec{background:#fff;color:#1E1F25;box-shadow:inset 0 0 0 1.5px #E6E0F0}
.rodape{font-size:12px;color:#8a86a0;margin-top:14px;line-height:1.5}
.rodape b{color:#24164F;letter-spacing:.06em}
.nota{font-size:12.5px;color:#6B6F80;margin-top:10px;line-height:1.5}
.pc{font-size:15px;font-weight:700;color:#7C5CD6;background:#F1EBFC;border-radius:16px;padding:14px}
</style>
</head>
<body>
<div class="wrap">
  <div class="marca"><img src="/brand/ninho-logo-limpo.png" alt="">Ninho</div>
  <div class="av">${foto}<span class="ok">✓</span></div>
  <div class="nome">${escaparHtml(nome)}</div>
  <div class="papel">${t('Consultora de sono', 'Sleep consultant', 'Asesora de sueño')}</div>
  <h1>${t(
    `A ${escaparHtml(prim)} vai acompanhar a rotina do seu bebê pelo Ninho`,
    `${escaparHtml(prim)} will follow your baby's routine through Ninho`,
    `${escaparHtml(prim)} va a acompañar la rutina de tu bebé con Ninho`,
  )}</h1>
  <p class="sub">${t(
    'Baixe o app e cadastre o bebê. No final, confirme que quer compartilhar a rotina com ela. Nada de mandar print.',
    'Download the app and add your baby. At the end, confirm you want to share the routine with her. No more sending screenshots.',
    'Descarga la app y registra a tu bebé. Al final, confirma que quieres compartir la rutina con ella. Sin mandar capturas de pantalla.',
  )}</p>
  <div class="acoes">
  ${botoes}
  <p class="rodape">${t(
    `Até 7 dias grátis. Código da ${escaparHtml(prim)}:`,
    `7 free days. ${escaparHtml(prim)}'s code:`,
    `Hasta 7 días gratis. Código de ${escaparHtml(prim)}:`,
  )} <b>${escaparHtml(consultora.codigo)}</b></p>
  </div>
</div>
</body>
</html>`;
}

export async function GET(req: NextRequest, props: { params: Promise<{ codigo: string }> }) {
  const params = await props.params;
  const ua = req.headers.get('user-agent') || '';
  // Árabe ANTES de registrar o clique: nada de clique, cookie ou vínculo.
  const idiomaPedido = idiomaDaRequisicao(req);
  if (idiomaPedido === 'ar') {
    return semCache(new NextResponse(paginaSemConsultoriaAr(), { headers: { 'Content-Type': 'text/html; charset=utf-8' } }));
  }
  const idioma: IdiomaPainel = idiomaPedido;
  const clique = await registrarCliqueConsultora(req, params.codigo, { vinculo: true, rotulo: 'consultoria' });
  if (!clique) return semCache(NextResponse.redirect(lojaSemRastreio(ua), 302));
  // Ainda não liberado para esta consultora (CONSULTORIA_LIBERADA_PARA): vale
  // como o link de divulgação, sem página e sem pergunta no app.
  if (!clique.vinculo) return respostaDeDivulgacao(req, clique);
  const html = (corpo: string) => new NextResponse(corpo, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
  const res =
    clique.device === 'ios' && ehNavegadorEmbutido(ua)
      ? html(paginaNavegadorEmbutido(clique.destino, clique.copiar, idioma))
      : html(pagina(clique, idioma));
  gravarCookies(res, clique.consultora.codigo, clique.clickId);
  return semCache(res);
}
