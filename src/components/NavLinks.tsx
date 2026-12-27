"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const items = [
  ["/", "Início", "◎", "Início"],
  ["/aprovacoes", "Aprovações", "✓", "Aprovar"],
  ["/loja", "Loja e fábrica", "▤", "Loja"],
  ["/social", "Social media", "◈", "Social"],
  ["/busca", "Prospecção", "⌕", "Prospecção"],
  ["/sites", "Criar site", "✦", "Sites"],
  ["/funil", "Sites e vendas", "▦", "Sites"],
  ["/agenda", "Agenda", "▣", "Agenda"],
  ["/scripts", "Scripts de ligação", "☏", "Scripts"],
  ["/agentes", "Agentes de IA", "✧", "Agentes"],
  ["/operador", "Operador", "◔", "Operador"],
  ["/empresa", "Minha empresa", "⌂", "Empresa"],
] as const;

export default function NavLinks({ pendentes = 0 }: { pendentes?: number }) {
  const path = usePathname();
  return (
    <nav className="menu">
      {items.map(([href, label, icon, short]) => (
        <Link key={href} href={href} className={`navlink ${(href === "/" ? path === "/" : path.startsWith(href)) ? "on" : ""}`}>
          <span className="ico">{icon}</span><span className="lbl">{label}</span><span className="lbs">{short}</span>
          {href === "/aprovacoes" && pendentes > 0 && <span className="navcount" aria-label={`${pendentes} pendentes`}>{pendentes > 99 ? "99+" : pendentes}</span>}
        </Link>
      ))}
    </nav>
  );
}
