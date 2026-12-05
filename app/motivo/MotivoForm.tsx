'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { descadastrar, registrarMotivo } from './actions';
import { MOTIVOS, type CodigoMotivo } from './opcoes';
import { type Idioma, linkPrivacidade, tr } from '@/lib/idioma';

const botao =
  'w-full rounded-2xl border-[1.5px] px-4 py-3 text-[15px] font-bold transition active:scale-[0.98] disabled:opacity-50';

/**
 * Quem tocou num botão do e-mail chega com `inicial`: o motivo é gravado
 * sozinho ao abrir a página. É de propósito que isso acontece aqui no
 * navegador e não no GET: os filtros de e-mail (Outlook, antivírus) abrem os
 * links para conferir e gravariam todas as opções. Eles não rodam este código.
 */
export function MotivoForm({ token, inicial, idioma }: { token: string; inicial: CodigoMotivo | null; idioma: Idioma }) {
  const t = (pt: string, en: string, es: string, ar: string) => tr(idioma, pt, en, es, ar);
  const [motivo, setMotivo] = useState<CodigoMotivo | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [texto, setTexto] = useState('');
  const [textoEnviado, setTextoEnviado] = useState(false);
  const [pendente, start] = useTransition();
  const automatico = useRef(false);

  const escolher = (codigo: CodigoMotivo) => {
    setErro(null);
    start(async () => {
      const r = await registrarMotivo(token, codigo);
      if (r.ok) setMotivo(codigo);
      else setErro(r.erro === 'link' ? t('Este link não é mais válido.', 'This link is no longer valid.', 'Este enlace ya no es válido.', 'هذا الرابط لم يعد صالحًا.') : t('Não deu para salvar. Tente de novo.', "Couldn't save. Please try again.", 'No se pudo guardar. Inténtalo de nuevo.', 'تعذّر الحفظ. حاول مرة أخرى.'));
    });
  };

  useEffect(() => {
    if (inicial && !automatico.current) {
      automatico.current = true;
      escolher(inicial);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inicial]);

  const enviarTexto = () => {
    if (!motivo || !texto.trim()) return;
    start(async () => {
      const r = await registrarMotivo(token, motivo, texto);
      if (r.ok) setTextoEnviado(true);
      else setErro(t('Não deu para salvar. Tente de novo.', "Couldn't save. Please try again.", 'No se pudo guardar. Inténtalo de nuevo.', 'تعذّر الحفظ. حاول مرة أخرى.'));
    });
  };

  if (motivo) {
    const rotulo = MOTIVOS.find((m) => m.codigo === motivo);
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-xl font-extrabold text-ninho-grafite">{t('Obrigado por responder!', 'Thanks for answering!', '¡Gracias por responder!', 'شكرًا على ردّك!')}</h1>
        <p className="text-[15px] leading-relaxed text-ninho-cinza">
          {t('Sua resposta:', 'Your answer:', 'Tu respuesta:', 'إجابتك:')} <strong className="text-ninho-roxo-escuro">{rotulo ? t(rotulo.pt, rotulo.en, rotulo.es, rotulo.ar) : ''}</strong>.{' '}
          {t('Ela vai direto para a equipe do Ninho.', 'It goes straight to the Ninho team.', 'Llega directo al equipo de Ninho.', 'تصل مباشرةً إلى فريق Ninho.')}
        </p>
        {textoEnviado ? (
          <p className="rounded-2xl bg-ninho-roxo-suave p-3 text-sm text-ninho-roxo-escuro">{t('Recebemos. Obrigado por contar.', 'Got it. Thanks for telling us.', 'Lo recibimos. Gracias por contarnos.', 'وصلتنا رسالتك. شكرًا على إخبارنا.')}</p>
        ) : (
          <>
            <label className="text-sm font-semibold text-ninho-grafite" htmlFor="texto">
              {t('Quer contar mais? (opcional)', 'Want to tell us more? (optional)', '¿Quieres contarnos más? (opcional)', 'هل تودّ إخبارنا بالمزيد؟ (اختياري)')}
            </label>
            <textarea
              id="texto"
              rows={4}
              maxLength={1000}
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              placeholder={t('Por exemplo: qual função faltou, o que não funcionou…', 'For example: which feature was missing, what didn’t work…', 'Por ejemplo: qué función faltó, qué no funcionó…', 'مثلًا: ما الميزة الناقصة، وما الذي لم يعمل…')}
              className="w-full rounded-2xl border border-ninho-borda bg-white px-4 py-3 text-sm text-ninho-grafite outline-none focus:border-ninho-roxo"
            />
            {/* Darck, 15/11/2026: texto livre pode virar dado sensível (LGPD art. 11). */}
            <p className="text-xs leading-relaxed text-ninho-cinza">
              {t(
                'Não escreva dados de saúde do bebê aqui. Sua resposta fica com a equipe do Ninho por 12 meses.',
                "Please don't include your baby's health information here. Your answer is kept by the Ninho team for 12 months.",
                'No escribas aquí datos de salud de tu bebé. El equipo de Ninho guarda tu respuesta por 12 meses.',
                'يُرجى عدم كتابة بيانات صحية عن طفلك هنا. يحتفظ فريق Ninho بإجابتك لمدة 12 شهرًا.',
              )}{' '}
              <a href={linkPrivacidade(idioma)} className="underline">
                {t('Política de Privacidade', 'Privacy Policy', 'Política de privacidad', 'سياسة الخصوصية')}
              </a>
            </p>
            <button
              type="button"
              onClick={enviarTexto}
              disabled={pendente || !texto.trim()}
              className="rounded-full bg-ninho-roxo px-6 py-3 text-sm font-semibold text-white transition hover:bg-ninho-roxo-escuro disabled:opacity-50"
            >
              {pendente ? t('Enviando...', 'Sending...', 'Enviando...', 'جارٍ الإرسال...') : t('Enviar', 'Send', 'Enviar', 'إرسال')}
            </button>
          </>
        )}
        <button type="button" onClick={() => setMotivo(null)} className="text-sm font-semibold text-ninho-roxo hover:underline">
          {t('Trocar minha resposta', 'Change my answer', 'Cambiar mi respuesta', 'تغيير إجابتي')}
        </button>
        {erro && <p className="text-sm text-red-600">{erro}</p>}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <h1 className="text-xl font-extrabold text-ninho-grafite">{t('Por que você não assinou o Ninho?', "Why didn't you subscribe to Ninho?", '¿Por qué no te suscribiste a Ninho?', 'لماذا لم تشترك في Ninho؟')}</h1>
      <p className="mb-2 text-[15px] leading-relaxed text-ninho-cinza">
        {t('Toque na opção que mais tem a ver com você.', 'Tap the option that fits best.', 'Toca la opción que más tenga que ver contigo.', 'اختر الإجابة الأقرب إليك.')}
      </p>
      {MOTIVOS.map((m) => (
        <button
          key={m.codigo}
          type="button"
          disabled={pendente}
          onClick={() => escolher(m.codigo)}
          className={`${botao} border-ninho-roxo bg-white text-ninho-roxo-escuro hover:bg-ninho-roxo-suave`}
        >
          {pendente && inicial === m.codigo ? t('Salvando...', 'Saving...', 'Guardando...', 'جارٍ الحفظ...') : t(m.pt, m.en, m.es, m.ar)}
        </button>
      ))}
      {erro && <p className="text-sm text-red-600">{erro}</p>}
    </div>
  );
}

/** Descadastro pelo link do rodapé: pede um toque (os filtros de e-mail
 *  abrem o link sozinhos e descadastrariam a pessoa sem ela querer). */
export function SairForm({ token, idioma }: { token: string; idioma: Idioma }) {
  const t = (pt: string, en: string, es: string, ar: string) => tr(idioma, pt, en, es, ar);
  const [feito, setFeito] = useState<boolean | null>(null);
  const [pendente, start] = useTransition();

  if (feito) {
    return (
      <div className="flex flex-col gap-3">
        <h1 className="text-xl font-extrabold text-ninho-grafite">{t('Pronto', 'Done', 'Listo', 'تم')}</h1>
        <p className="text-[15px] leading-relaxed text-ninho-cinza">
          {t(
            'Você não vai mais receber e-mails nem lembretes por push do Ninho. Para voltar a receber, abra o app e ligue as notificações.',
            "You won't get emails or push reminders from Ninho anymore. To turn them back on, open the app and enable notifications.",
            'Ya no vas a recibir correos ni recordatorios push de Ninho. Para volver a recibirlos, abre la app y activa las notificaciones.',
            'لن تصلك بعد الآن رسائل بريد إلكتروني أو تذكيرات من Ninho. لاستلامها من جديد، افتح التطبيق وفعّل الإشعارات.',
          )}
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-extrabold text-ninho-grafite">{t('Parar de receber e-mails do Ninho?', 'Stop getting emails from Ninho?', '¿Dejar de recibir correos de Ninho?', 'إيقاف رسائل البريد الإلكتروني من Ninho؟')}</h1>
      <p className="text-[15px] leading-relaxed text-ninho-cinza">
        {t('Isso também desliga os lembretes por push do app.', 'This also turns off push reminders from the app.', 'Esto también apaga los recordatorios push de la app.', 'سيؤدي ذلك أيضًا إلى إيقاف تذكيرات التطبيق.')}
      </p>
      <button
        type="button"
        disabled={pendente}
        onClick={() => start(async () => setFeito((await descadastrar(token)).ok))}
        className="rounded-full bg-ninho-roxo px-6 py-3 text-sm font-semibold text-white transition hover:bg-ninho-roxo-escuro disabled:opacity-50"
      >
        {pendente ? t('Salvando...', 'Saving...', 'Guardando...', 'جارٍ الحفظ...') : t('Sim, parar de receber', 'Yes, stop', 'Sí, dejar de recibir', 'نعم، إيقاف الاستلام')}
      </button>
      {feito === false && <p className="text-sm text-red-600">{t('Este link não é mais válido.', 'This link is no longer valid.', 'Este enlace ya no es válido.', 'هذا الرابط لم يعد صالحًا.')}</p>}
    </div>
  );
}
