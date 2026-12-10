'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { abasDo, grupoDe, MENU_ADMIN } from '@/lib/empresa/menu';

/**
 * Faixa no topo de cada tela do admin: diz de qual setor ela é e junta as
 * abas do setor (as telas dele e, por último, a Equipe), para navegar sem
 * voltar ao menu.
 */
export function SetorTabs() {
  const pathname = usePathname();
  const atalhos = MENU_ADMIN.find((x) => x.id === 'atalhos');
  return (
    <>
      {atalhos && <Faixa nome={atalhos.nome} cor={atalhos.cor} abas={atalhos.abas} pathname={pathname} compacta />}
      <FaixaDoSetor pathname={pathname} />
    </>
  );
}

/** Acesso rápido (dono, 10/12/2026): os "Mais usados" ficam no topo de toda
 *  tela, para pular de Usuários ativos para Despesas sem abrir o menu. */
function FaixaDoSetor({ pathname }: { pathname: string }) {
  const g = grupoDe(pathname);
  if (!g || (g.abas.length === 0 && !g.equipe)) return null;
  return <Faixa nome={g.nome} cor={g.cor} abas={abasDo(g)} pathname={pathname} />;
}

function Faixa({
  nome,
  cor,
  abas,
  pathname,
  compacta = false,
}: {
  nome: string;
  cor: string;
  abas: { href: string; label: string }[];
  pathname: string;
  compacta?: boolean;
}) {
  const g = { nome, cor };
  return (
    <div className={`${compacta ? 'mb-2 border-[#FFE2A8] bg-[#FFF9EC]' : 'mb-4 border-ninho-borda bg-white'} flex flex-wrap items-center gap-2 rounded-2xl border p-2`}>
      <span className="flex items-center gap-2 px-2 text-sm font-semibold">
        <i className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: g.cor }} />
        {g.nome}
      </span>
      {abas.map((a) => {
        const on = pathname === a.href;
        return (
          <Link
            key={a.href}
            href={a.href}
            className={`rounded-pill px-3 py-1.5 text-sm font-medium transition ${
              on ? 'bg-ninho-roxo text-white' : 'text-ninho-grafite hover:bg-ninho-roxo-suave'
            }`}
          >
            {a.label}
          </Link>
        );
      })}
    </div>
  );
}
