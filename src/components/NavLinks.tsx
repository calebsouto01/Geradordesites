"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

type Item = readonly [href: string, label: string, icon: string, short: string];
type Grupo = { id: string; titulo: string; icone: string; itens: readonly Item[] };

// Cada produto fica no seu grupo, para separar visualmente o que é de cada um.
const GRUPOS: readonly Grupo[] = [
  {
    id: "gerador", titulo: "Gerador de Sites", icone: "✦",
    itens: [
      ["/", "Início", "◎", "Início"],
      ["/aprovacoes", "Aprovações", "✓", "Aprovar"],
      ["/social", "Social media", "◈", "Social"],
      ["/busca", "Prospecção", "⌕", "Prospecção"],
      ["/sites", "Criar site", "✦", "Sites"],
      ["/funil", "Sites e vendas", "▦", "Sites"],
      ["/agenda", "Agenda", "▣", "Agenda"],
      ["/scripts", "Scripts de ligação", "☏", "Scripts"],
      ["/agentes", "Agentes de IA", "✧", "Agentes"],
      ["/operador", "Operador", "◔", "Operador"],
      ["/empresa", "Minha empresa", "⌂", "Empresa"],
    ],
  },
  {
    id: "loja", titulo: "Loja e fábrica", icone: "▤",
    itens: [
      ["/loja", "Painel da loja", "▤", "Loja"],
      ["/loja/pedidos", "Pedidos", "▥", "Pedidos"],
      ["/loja/produtos", "Produtos e estoque", "▧", "Produtos"],
      ["/loja/vitrine", "Vitrine (loja própria)", "◫", "Vitrine"],
      ["/loja/frete", "Frete e mapa", "◎", "Frete"],
      ["/loja/equipe", "Equipe", "☺", "Equipe"],
    ],
  },
];

const ativo = (path: string, href: string) => (href === "/" ? path === "/" : href === "/loja" ? path === "/loja" : path.startsWith(href));
const doGrupo = (path: string, g: Grupo) => (g.id === "loja" ? path.startsWith("/loja") : !path.startsWith("/loja"));

export default function NavLinks({ pendentes = 0 }: { pendentes?: number }) {
  const path = usePathname();
  // Abre o grupo da página atual; a pessoa pode abrir ou fechar cada um.
  const [manual, setManual] = useState<Record<string, boolean>>({});

  return (
    <nav className="menu">
      {GRUPOS.map((g) => {
        const aberto = manual[g.id] ?? doGrupo(path, g);
        return (
          <div key={g.id} className={`navgroup ${doGrupo(path, g) ? "atual" : ""}`}>
            <button type="button" className="navgrouphead" aria-expanded={aberto} onClick={() => setManual({ ...manual, [g.id]: !aberto })}>
              <span className="ico">{g.icone}</span><span>{g.titulo}</span><span className="chev" aria-hidden>{aberto ? "▾" : "▸"}</span>
              {g.id === "gerador" && !aberto && pendentes > 0 && <span className="navcount" aria-label={`${pendentes} pendentes`}>{pendentes > 99 ? "99+" : pendentes}</span>}
            </button>
            <div className={`navgroupbody ${aberto ? "" : "fechado"}`}>
              {g.itens.map(([href, label, icon, short]) => (
                <Link key={href} href={href} className={`navlink ${ativo(path, href) ? "on" : ""}`}>
                  <span className="ico">{icon}</span><span className="lbl">{label}</span><span className="lbs">{short}</span>
                  {href === "/aprovacoes" && pendentes > 0 && <span className="navcount" aria-label={`${pendentes} pendentes`}>{pendentes > 99 ? "99+" : pendentes}</span>}
                </Link>
              ))}
            </div>
          </div>
        );
      })}
    </nav>
  );
}
