"use client";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { Papel } from "./types";

// Fábrica e função do usuário atual. Quem faz parte de uma equipe usa a fábrica dela; os demais, a própria conta.
export function useLoja() {
  const [supabase] = useState(createClient);
  const [ctx, setCtx] = useState<{ donoId: string; papel: Papel } | null>(null);
  const [erro, setErro] = useState(false);
  useEffect(() => {
    (async () => {
      const { data, error } = await supabase.rpc("minha_loja");
      const l = Array.isArray(data) ? data[0] : null;
      if (error || !l) { setErro(true); return; }
      setCtx({ donoId: l.dono_id as string, papel: l.papel as Papel });
    })();
  }, [supabase]);
  return { supabase, donoId: ctx?.donoId ?? null, papel: ctx?.papel ?? null, pronto: ctx !== null, erro };
}
