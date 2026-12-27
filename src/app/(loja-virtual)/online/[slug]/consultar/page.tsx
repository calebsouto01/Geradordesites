import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createAnonClient } from "@/lib/supabase/anon";
import ConsultarPedido from "@/components/loja-virtual/ConsultarPedido";
import type { Vitrine } from "@/lib/loja/publico";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Consultar pedido", robots: { index: false, follow: false } };

export default async function Pagina({ params }: { params: Promise<{ slug: string }> }) {
  const slug = (await params).slug;
  if (!/^[a-z0-9-]{3,40}$/.test(slug)) notFound();
  const { data } = await createAnonClient().rpc("loja_vitrine", { p_slug: slug });
  const v = data as Vitrine | null;
  if (!v) notFound();
  return <ConsultarPedido slug={slug} loja={v.nome} />;
}
