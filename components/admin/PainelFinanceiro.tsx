/**
 * Peças visuais do dashboard de Faturamento e lucro (dono, 09/12/2026):
 * gráfico mês a mês (faturado × gasto, com a linha do lucro e a projeção do
 * mês atual), pizza do gasto e entradas previstas por dia. SVG puro, sem
 * dependência, renderizado no servidor. Valores em AED (dono, 09/12/2026).
 */

const ROXO = '#9F86E0';
const GASTO = '#F3A6A6';
const VERMELHO = '#E85D5D';
const VERDE = '#4CAF74';
const GRAFITE = '#1E1F25';
const CINZA = '#6B6F80';
const BORDA = '#ECE6F5';

export interface MesResultado {
  chave: string; // yyyy-mm
  rotulo: string; // "out"
  faturado: number; // bruto, AED
  projecaoExtra?: number; // ainda por chegar no mês, AED
  gasto: number; // AED
  gastoExtra?: number; // previsão de gasto até o fim do mês, AED
  lucro: number; // AED
  atual?: boolean;
}

/** "1,3 mil AED" / "332 AED". */
export function valorCurto(v: number): string {
  const sinal = v < 0 ? '−' : '';
  const a = Math.abs(v);
  return a >= 1000 ? `${sinal}${(a / 1000).toFixed(1).replace('.', ',')} mil AED` : `${sinal}${Math.round(a)} AED`;
}

function passo(max: number): number {
  const bruto = max / 3;
  const base = 10 ** Math.floor(Math.log10(Math.max(bruto, 1)));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * base >= bruto) return m * base;
  return 10 * base;
}

/** Número curto sem a moeda, para rótulo em cima da barra: "1,3 mil" / "332". */
function curto(v: number): string {
  return valorCurto(v).replace(' AED', '');
}

/**
 * Gráfico mês a mês. Com `onSelect`, cada mês vira clicável: o escolhido fica
 * em destaque e os outros apagados (igual ao gráfico de Usuários ativos).
 */
export function MesAMesChart({
  meses,
  selecionado = null,
  onSelect,
}: {
  meses: MesResultado[];
  selecionado?: string | null;
  onSelect?: (chave: string) => void;
}) {
  if (meses.length === 0) return <p className="text-sm text-ninho-cinza">Sem dados ainda.</p>;
  const W = 640;
  const H = 300;
  const esq = 48;
  const topo = 26;
  const base = 272;
  const maxPos = Math.max(1, ...meses.map((m) => Math.max(m.faturado + (m.projecaoExtra ?? 0), m.gasto + (m.gastoExtra ?? 0), m.lucro)));
  const maxNeg = Math.max(0, ...meses.map((m) => -m.lucro));
  const escala = (base - topo) / (maxPos + maxNeg);
  const zero = topo + maxPos * escala;
  const y = (v: number) => zero - v * escala;
  const larg = (W - esq - 10) / meses.length;
  const barra = Math.min(40, larg / 3);
  const cx = (i: number) => esq + larg * i + larg / 2;
  const p = passo(Math.max(maxPos, maxNeg));
  const linhas: number[] = [];
  for (let v = p; v <= maxPos; v += p) linhas.push(v);
  for (let v = -p; v >= -maxNeg; v -= p) linhas.push(v);
  const apagado = (m: MesResultado) => selecionado !== null && selecionado !== m.chave;

  return (
    <svg viewBox={`0 0 ${W} ${H + 18}`} width="100%" role="img" aria-label="Faturado, gasto e lucro por mês">
      <defs>
        <pattern id="fin-hach" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="6" height="6" fill="#EDE4FB" />
          <rect width="3" height="6" fill="#C9B8EE" />
        </pattern>
        <pattern id="fin-hach-gasto" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="6" height="6" fill="#FDECEC" />
          <rect width="3" height="6" fill="#F3A6A6" />
        </pattern>
      </defs>
      {linhas.map((v) => (
        <g key={v}>
          <line x1={esq} x2={W - 6} y1={y(v)} y2={y(v)} stroke={BORDA} strokeDasharray="3 4" />
          <text x={esq - 6} y={y(v) + 3} textAnchor="end" fontSize="10" fill={CINZA}>{curto(v)}</text>
        </g>
      ))}
      <line x1={esq} x2={W - 6} y1={zero} y2={zero} stroke={GRAFITE} strokeOpacity="0.5" />
      {meses.map((m, i) => {
        const x = cx(i);
        const hf = m.faturado * escala;
        const hp = (m.projecaoExtra ?? 0) * escala;
        const hg = m.gasto * escala;
        const hge = (m.gastoExtra ?? 0) * escala;
        const sel = selecionado === m.chave;
        return (
          <g
            key={m.chave}
            opacity={apagado(m) ? 0.28 : 1}
            style={onSelect ? { cursor: 'pointer' } : undefined}
            onClick={onSelect ? () => onSelect(m.chave) : undefined}
          >
            <title>{`${m.rotulo}: chegou ${valorCurto(m.faturado)}${m.projecaoExtra ? ` (+${valorCurto(m.projecaoExtra)} a chegar)` : ''} · gasto ${valorCurto(m.gasto)}${m.gastoExtra ? ` (+${valorCurto(m.gastoExtra)} previsto)` : ''} · lucro ${valorCurto(m.lucro)}${onSelect ? (sel ? ' · clique de novo para tirar o filtro' : ' · clique para ver só este mês') : ''}`}</title>
            <rect
              x={x - larg / 2 + 3}
              y={topo - 20}
              width={larg - 6}
              height={base - topo + 40}
              rx="12"
              fill={sel ? '#F1EBFC' : m.atual ? '#FAF7FE' : 'transparent'}
              stroke={sel ? ROXO : 'none'}
            />
            <rect x={x - barra - 2} y={zero - hf} width={barra} height={Math.max(hf, 1)} rx="4" fill={ROXO} />
            {hp > 0 && <rect x={x - barra - 2} y={zero - hf - hp} width={barra} height={hp} rx="4" fill="url(#fin-hach)" />}
            <text x={x - barra / 2 - 2} y={zero - hf - hp - 5} textAnchor="middle" fontSize="10" fontWeight="600" fill="#6E54C4">
              {curto(m.faturado + (m.projecaoExtra ?? 0))}
            </text>
            <rect x={x + 2} y={zero - hg} width={barra} height={Math.max(hg, 1)} rx="4" fill={GASTO} />
            {hge > 0 && <rect x={x + 2} y={zero - hg - hge} width={barra} height={hge} rx="4" fill="url(#fin-hach-gasto)" />}
            <text x={x + barra / 2 + 2} y={zero - hg - hge - 5} textAnchor="middle" fontSize="10" fontWeight="600" fill="#C24848">
              {curto(m.gasto + (m.gastoExtra ?? 0))}
            </text>
            <text x={x} y={H + 12} textAnchor="middle" fontSize="12" fontWeight={sel ? '800' : '600'} fill={sel ? '#6E54C4' : CINZA}>
              {m.rotulo}
            </text>
          </g>
        );
      })}
      <polyline
        points={meses.map((m, i) => `${cx(i)},${y(m.lucro)}`).join(' ')}
        fill="none"
        stroke={GRAFITE}
        strokeWidth="2"
        strokeOpacity={selecionado ? 0.3 : 0.85}
        pointerEvents="none"
      />
      {meses.map((m, i) => (
        <g key={`l${m.chave}`} opacity={apagado(m) ? 0.28 : 1} pointerEvents="none">
          <circle cx={cx(i)} cy={y(m.lucro)} r="5" fill="white" stroke={m.lucro < 0 ? VERMELHO : VERDE} strokeWidth="2.5" />
          <rect
            x={cx(i) - 34}
            y={m.lucro < 0 ? y(m.lucro) + 8 : y(m.lucro) - 24}
            width="68"
            height="16"
            rx="8"
            fill={m.lucro < 0 ? '#FDECEC' : '#E8F6EE'}
          />
          <text
            x={cx(i)}
            y={m.lucro < 0 ? y(m.lucro) + 20 : y(m.lucro) - 12}
            textAnchor="middle"
            fontSize="10.5"
            fontWeight="700"
            fill={m.lucro < 0 ? VERMELHO : VERDE}
          >
            {valorCurto(m.lucro)}
          </text>
        </g>
      ))}
    </svg>
  );
}

export interface FatiaGasto {
  label: string;
  valor: number;
  cor: string;
}

export function PizzaGasto({ fatias, formatar }: { fatias: FatiaGasto[]; formatar: (v: number) => string }) {
  const lista = fatias.filter((f) => f.valor > 0);
  const total = lista.reduce((s, f) => s + f.valor, 0);
  if (total === 0) return <p className="text-sm text-ninho-cinza">Sem gasto lançado.</p>;
  const r = 80;
  const circ = 2 * Math.PI * r;
  const offs = lista.map((_, i) => lista.slice(0, i).reduce((acc, f) => acc + (f.valor / total) * circ, 0));
  const anuncios = lista.filter((f) => /Apple|Meta/.test(f.label)).reduce((s, f) => s + f.valor, 0);
  return (
    <div>
      <svg viewBox="0 0 220 220" className="mx-auto my-2 block w-44" role="img" aria-label="Gasto por tipo">
        <g transform="rotate(-90 110 110)">
          {lista.map((f, i) => {
            const d = (f.valor / total) * circ;
            return (
              <circle key={f.label} r={r} cx="110" cy="110" fill="none" stroke={f.cor} strokeWidth="36"
                strokeDasharray={`${d} ${circ - d}`} strokeDashoffset={-offs[i]} />
            );
          })}
        </g>
        <text x="110" y="104" textAnchor="middle" fontSize="13" fill={CINZA}>Anúncios</text>
        <text x="110" y="126" textAnchor="middle" fontSize="22" fontWeight="700" fill={GRAFITE}>
          {Math.round((anuncios / total) * 100)}%
        </text>
      </svg>
      <ul className="divide-y divide-ninho-borda text-sm">
        {lista.map((f) => (
          <li key={f.label} className="flex items-center justify-between gap-3 py-2">
            <span className="flex items-center gap-2">
              <i className="inline-block h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: f.cor }} />
              {f.label}
            </span>
            <span className="whitespace-nowrap text-ninho-cinza">
              {Math.round((f.valor / total) * 1000) / 10}% · {formatar(f.valor)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Barras por dia do que ainda deve entrar (bruto). */
export function EntradasPorDia({ dias }: { dias: { dia: string; valor: number }[] }) {
  if (dias.length === 0) return <p className="text-sm text-ninho-cinza">Nada previsto até o fim do mês.</p>;
  const W = 300;
  const H = 130;
  const max = Math.max(...dias.map((d) => d.valor), 1);
  const larg = W / dias.length;
  const b = Math.max(3, Math.min(14, larg - 4));
  const marca = Math.max(1, Math.ceil(dias.length / 6));
  return (
    <svg viewBox={`0 0 ${W} ${H + 16}`} width="100%" role="img" aria-label="Entradas previstas por dia">
      <line x1="0" x2={W} y1={H} y2={H} stroke={BORDA} />
      {dias.map((d, i) => {
        const h = (d.valor / max) * (H - 18);
        const x = i * larg + (larg - b) / 2;
        return (
          <g key={d.dia}>
            <rect x={x} y={H - h} width={b} height={Math.max(h, d.valor > 0 ? 2 : 0)} rx="3" fill="#C9B8EE">
              <title>{`${d.dia.slice(8, 10)}/${d.dia.slice(5, 7)}: ${valorCurto(d.valor)}`}</title>
            </rect>
            {(i % marca === 0 || i === dias.length - 1) && (
              <text x={x + b / 2} y={H + 12} textAnchor="middle" fontSize="9" fill={CINZA}>{d.dia.slice(8, 10)}</text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

/** Barra empilhada: já cobrado × cartões × renovações. */
export function BarraProjecao({ partes }: { partes: { valor: number; cor: string }[] }) {
  const total = partes.reduce((s, p) => s + p.valor, 0) || 1;
  return (
    <div className="my-3 flex h-3 overflow-hidden rounded-full bg-ninho-nuvem">
      {partes.map((p, i) => (
        <span key={i} style={{ width: `${(p.valor / total) * 100}%`, background: p.cor }} />
      ))}
    </div>
  );
}
