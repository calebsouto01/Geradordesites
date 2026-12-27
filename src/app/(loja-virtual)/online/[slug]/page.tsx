import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createAnonClient } from "@/lib/supabase/anon";
import VitrineCliente from "@/components/loja-virtual/VitrineCliente";
import type { Vitrine } from "@/lib/loja/publico";

export const dynamic = "force-dynamic";

async function carregar(slug: string) {
  if (!/^[a-z0-9-]{3,40}$/.test(slug)) return null;
  const { data } = await createAnonClient().rpc("loja_vitrine", { p_slug: slug });
  return (data as Vitrine | null) ?? null;
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const v = await carregar((await params).slug);
  if (!v) return { title: "Loja não encontrada", robots: { index: false } };
  return { title: v.nome, description: v.descricao ?? `Compre direto da fábrica: ${v.nome}`, openGraph: { title: v.nome, description: v.descricao ?? undefined, type: "website", locale: "pt_BR" } };
}

export default async function PaginaLoja({ params }: { params: Promise<{ slug: string }> }) {
  const slug = (await params).slug;
  const vitrine = await carregar(slug);
  if (!vitrine) notFound();
  return <VitrineCliente slug={slug} vitrine={vitrine} />;
}
