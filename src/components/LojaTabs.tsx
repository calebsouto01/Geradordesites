"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const abas = [["/loja", "Painel"], ["/loja/pedidos", "Pedidos"], ["/loja/produtos", "Produtos e estoque"], ["/loja/vitrine", "Vitrine"], ["/loja/frete", "Frete e mapa"], ["/loja/equipe", "Equipe"]] as const;

export default function LojaTabs() {
  const path = usePathname();
  return (
    <nav className="lojatabs" aria-label="Seções da loja">
      {abas.map(([href, label]) => (
        <Link key={href} href={href} className={(href === "/loja" ? path === "/loja" : path.startsWith(href)) ? "on" : ""}>{label}</Link>
      ))}
    </nav>
  );
}
