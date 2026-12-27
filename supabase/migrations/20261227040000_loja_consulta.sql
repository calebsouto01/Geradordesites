-- Consulta do pedido pelo cliente: busca por número + telefone ou e-mail, e histórico de etapas no acompanhamento.

-- Só o servidor (chave de serviço) chama, depois de limitar por IP. Devolve o código secreto se o contato confere.
create function public.loja_buscar_pedido(p_slug text, p_numero int, p_contato text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v public.loja_config%rowtype; r public.loja_pedidos%rowtype; v_dig text; v_ok boolean;
begin
  select * into v from public.loja_config where slug = p_slug;
  if not found or p_numero is null or p_numero <= 0 or nullif(btrim(coalesce(p_contato, '')), '') is null then return null; end if;
  select * into r from public.loja_pedidos where dono_id = v.dono_id and numero = p_numero;
  if not found then return null; end if;
  v_dig := regexp_replace(p_contato, '\D', '', 'g');
  v_ok := (position('@' in p_contato) > 0 and r.cliente_email is not null and lower(btrim(r.cliente_email)) = lower(btrim(p_contato)))
       or (char_length(v_dig) >= 8 and r.cliente_telefone is not null and right(regexp_replace(r.cliente_telefone, '\D', '', 'g'), 11) = right(v_dig, 11));
  if not v_ok then return null; end if;
  return jsonb_build_object('token', r.token, 'numero', r.numero);
end $$;
revoke all on function public.loja_buscar_pedido(text, int, text) from public, anon, authenticated;
grant execute on function public.loja_buscar_pedido(text, int, text) to service_role;

-- Acompanhamento: agora com o histórico de etapas (só a etapa e a data; as notas internas não saem).
create or replace function public.loja_pedido_status(p_slug text, p_token uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v public.loja_config%rowtype; r public.loja_pedidos%rowtype;
begin
  select * into v from public.loja_config where slug = p_slug;
  if not found then return null; end if;
  select * into r from public.loja_pedidos where token = p_token and dono_id = v.dono_id;
  if not found then return null; end if;
  return jsonb_build_object(
    'loja', v.nome, 'whatsapp', v.whatsapp, 'instrucoes_pagamento', v.instrucoes_pagamento,
    'numero', r.numero, 'status', r.status, 'cliente_nome', r.cliente_nome, 'rastreio', r.rastreio,
    'subtotal_centavos', r.subtotal_centavos, 'frete_centavos', r.frete_centavos, 'desconto_centavos', r.desconto_centavos, 'total_centavos', r.total_centavos,
    'endereco', r.endereco, 'cidade', r.cidade, 'uf', r.uf, 'created_at', r.created_at,
    'itens', coalesce((select jsonb_agg(jsonb_build_object('nome', i.nome, 'quantidade', i.quantidade, 'preco_centavos', i.preco_centavos) order by i.id)
                       from public.loja_pedido_itens i where i.pedido_id = r.id), '[]'::jsonb),
    'etapas', coalesce((select jsonb_agg(jsonb_build_object('status', e.status, 'em', e.created_at) order by e.created_at, e.id)
                        from public.loja_pedido_eventos e where e.pedido_id = r.id), '[]'::jsonb));
end $$;
