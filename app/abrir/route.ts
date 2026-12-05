/**
 * /abrir — ponte dos e-mails para DENTRO do app.
 *
 * Irmã de /get/ios e /get/android, com um alvo diferente: aquelas levam pra
 * LOJA (quem ainda não tem o app), esta ABRE o app de quem já tem.
 *
 * POR QUE EXISTE: o botão dos e-mails transacionais não pode apontar
 * `ninho://` direto — Gmail (web e app) e a maioria dos clientes bloqueiam
 * ou removem link de scheme customizado, e o botão não faria nada. Um link
 * https abre no navegador, e DALI o scheme funciona nas duas plataformas,
 * sem exigir Universal Links (iOS) / App Links (Android) — que são
 * configuração nativa e só valeriam a partir de um build novo.
 *
 * ⚠️ A ESCOLHA DE PLATAFORMA É NO CLIENTE, NÃO NO SERVIDOR. Tentador ler o
 * User-Agent aqui e já mandar a loja certa — mas aí a resposta varia por
 * UA, e com `Cache-Control: public` a borda serve a primeira versão gerada
 * para todo mundo: quem entrasse depois de um Android levaria a Play Store
 * no iPhone. (Aconteceu em teste.) Com o HTML idêntico para todos, o cache
 * é seguro e a decisão acontece no aparelho de quem clicou.
 *
 * `?to=` é a rota do expo-router SEM os grupos: `/(app)/baby-profile` vira
 * `baby-profile`. Allowlist em vez de sanitização — são poucos destinos
 * conhecidos, e assim ninguém monta um link do domínio do Ninho que joga a
 * pessoa em outro esquema.
 *
 * Quem manda estes links: supabase/functions/enviar-nudges (urlAbrirApp),
 * enviar-comunicado (urlAbrir) e send-caregiver-invite, no repositório
 * Ninho-expo.
 *
 * IDIOMA (25/11/2026): `?lang=en|es|ar` vem no link de quem usa o app em
 * inglês, espanhol ou árabe (árabe desde 06/12/2026, com dir="rtl"); sem
 * ele, português. Só o parâmetro da URL decide no servidor
 * (está na chave do cache). NUNCA ler Accept-Language aqui: pelo mesmo motivo
 * do User-Agent acima, a borda serviria o idioma do primeiro visitante para
 * todo mundo. Link sem `lang` (antigo) troca o texto no aparelho, pelo idioma
 * do navegador — o HTML continua o mesmo para todos.
 */
import { NextResponse } from 'next/server';

import { STORE_ANDROID_URL, STORE_IOS_URL, LANDING_URL } from '@/lib/config';
import { direcao, htmlLang, idiomaDoParametro, tr, type Idioma } from '@/lib/idioma';

const SCHEME = 'ninho://';

/** Destinos aceitos em `?to=`. Vazio = abre o app onde ele abrir.
 *  `signup` é o botão do e-mail de convite de cuidador
 *  (send-caregiver-invite): abre o cadastro com o e-mail já preenchido. */
const ROTAS = new Set(['', 'baby-profile', 'settings/subscription-plans', 'signup']);

/** Só repassa algo com cara de e-mail — nada de montar URL com texto livre. */
const EMAIL_OK = /^[^\s@"'<>]+@[^\s@"'<>]+\.[^\s@"'<>]+$/;

function textos(idioma: Idioma) {
  return {
    abrindo: tr(idioma, 'Abrindo o Ninho…', 'Opening Ninho…', 'Abriendo Ninho…', 'جارٍ فتح Ninho…'),
    naoAbriu: tr(idioma, 'Não abriu?', "Didn't open?", '¿No se abrió?', 'لم يُفتح؟'),
    toque: tr(idioma, 'toque aqui', 'tap here', 'toca aquí', 'اضغط هنا'),
  };
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const to = params.get('to') ?? '';
  const email = params.get('email') ?? '';
  const query = to === 'signup' && EMAIL_OK.test(email) ? `?email=${encodeURIComponent(email)}` : '';
  const deep = SCHEME + (ROTAS.has(to) ? to + query : '');
  // `lang` só escolhe o texto; nunca entra no ninho://.
  const langUrl = idiomaDoParametro(params.get('lang'));
  const idioma: Idioma = langUrl ?? 'pt';
  const tx = textos(idioma);
  // Sem `lang` na URL: o aparelho escolhe pelo idioma do navegador.
  const outros = langUrl ? null : { en: textos('en'), es: textos('es'), ar: textos('ar') };

  const html = `<!DOCTYPE html>
<html lang="${htmlLang(idioma)}" dir="${direcao(idioma)}">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="robots" content="noindex">
  <title>${tx.abrindo}</title>
  <style>
    body { margin: 0; display: flex; align-items: center; justify-content: center;
           min-height: 100svh; font-family: -apple-system, sans-serif;
           background: #F1E9FB; color: #1E1F25; text-align: center; padding: 24px; }
    p { font-size: 17px; line-height: 1.5; }
    a { color: #7C5CD6; font-weight: 600; }
  </style>
</head>
<body>
  <div>
    <p id="abrindo">${tx.abrindo}</p>
    <p style="margin-top:16px;font-size:14px;color:#6B6F80">
      <span id="naoabriu">${tx.naoAbriu}</span> <a id="toque" href="${deep}">${tx.toque}</a>
    </p>
  </div>
  <script>
    (function () {
      var outros = ${JSON.stringify(outros)};
      if (outros) {
        var l = ((navigator.languages && navigator.languages[0]) || navigator.language || '').toLowerCase();
        var es = l.indexOf('es') === 0, ar = l.indexOf('ar') === 0;
        var t = es ? outros.es : ar ? outros.ar : (l && l.indexOf('pt') !== 0 ? outros.en : null);
        if (t) {
          document.documentElement.lang = es ? 'es' : ar ? 'ar' : 'en';
          if (ar) document.documentElement.dir = 'rtl';
          document.title = t.abrindo;
          document.getElementById('abrindo').textContent = t.abrindo;
          document.getElementById('naoabriu').textContent = t.naoAbriu;
          document.getElementById('toque').textContent = t.toque;
        }
      }
      var ua = navigator.userAgent || '';
      // iPad moderno se anuncia como Mac; maxTouchPoints o entrega.
      var ios = /iphone|ipad|ipod/i.test(ua) || (/Mac/.test(ua) && navigator.maxTouchPoints > 1);
      var android = /android/i.test(ua);
      var loja = ios ? ${JSON.stringify(STORE_IOS_URL)}
               : android ? ${JSON.stringify(STORE_ANDROID_URL)}
               : ${JSON.stringify(LANDING_URL)};

      // No desktop o scheme não leva a lugar nenhum e ainda dispara um
      // diálogo do navegador — vai direto pra landing.
      if (!ios && !android) { window.location.replace(loja); return; }

      // O timer da loja é cancelado quando o app ASSUME e o navegador sai
      // de cena — senão a loja abriria por cima do app que acabou de abrir.
      var desistiu = false;
      function cancelar() { desistiu = true; }
      window.addEventListener('pagehide', cancelar);
      window.addEventListener('blur', cancelar);
      document.addEventListener('visibilitychange', function () {
        if (document.hidden) cancelar();
      });

      window.location.href = ${JSON.stringify(deep)};
      setTimeout(function () {
        if (!desistiu && !document.hidden) window.location.href = loja;
      }, 2000);
    })();
  </script>
</body>
</html>`;

  return new NextResponse(html, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      // Seguro porque o HTML não depende mais do User-Agent — só de `to`,
      // que já está na URL (e portanto na chave de cache).
      // Com e-mail na URL, nada de cache na borda: é dado pessoal.
      'Cache-Control': query ? 'private, no-store' : 'public, max-age=300',
      'X-Robots-Tag': 'noindex',
    },
  });
}
