-- Duplicar evento (20/12/2026, da comparação com o Hi.Events). Uma cópia do evento em RASCUNHO, para a temporada nova ou a turnê: título com "(cópia)",
-- descrição, imagem, classificação, artista, página de compra, porta, perguntas, e os ingressos que não estão arquivados com os seus lotes e preços.
-- A meia-entrada copiada aponta para a inteira copiada; os lotes dela vêm sozinhos (fn_ticketeria_meia_nova), como em qualquer meia.
-- NÃO copia: sessões (as datas são da temporada nova), vendas, cupons, preço dinâmico (pede aceite de novo) nem as janelas de venda dos lotes (as datas
-- eram do evento antigo; a pessoa marca as novas se quiser).
--   - `fn_ticketeria_duplicar_evento(evento)`: devolve o id do evento novo. Roda com as permissões de quem chama (security invoker): as regras de linha
--     de eventos, ingressos e lotes valem como em qualquer gravação do app, então só quem pode editar a Ticketeria da organização duplica.
-- Aditiva; sem DROP.

set local lock_timeout = '10s';

create or replace function public.fn_ticketeria_duplicar_evento(p_evento uuid)
returns uuid
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_e public.ticketeria_eventos%rowtype;
  v_novo uuid;
  v_i record;
  v_mapa jsonb := '{}'::jsonb;
  v_id uuid;
begin
  select * into v_e from public.ticketeria_eventos where id = p_evento;
  if not found then raise exception 'evento_nao_encontrado' using errcode = 'check_violation'; end if;

  insert into public.ticketeria_eventos (organization_id, loja_id, titulo, descricao, imagem_url, classificacao, artista, situacao, criado_por, pagina_compra, porta_blocos, perguntas)
  values (v_e.organization_id, v_e.loja_id, left(btrim(v_e.titulo), 191) || ' (cópia)', v_e.descricao, v_e.imagem_url, v_e.classificacao, v_e.artista, 'rascunho', auth.uid(),
          v_e.pagina_compra, v_e.porta_blocos, v_e.perguntas)
  returning id into v_novo;

  -- Primeiro os ingressos que não são meia de outro (com os seus lotes), depois as meias, que precisam da inteira nova.
  for v_i in
    select i.* from public.ticketeria_ingressos i
    where i.evento_id = p_evento and not i.arquivado
      and (i.meia_de is null or exists (select 1 from public.ticketeria_ingressos b where b.id = i.meia_de and not b.arquivado))
    order by (i.meia_de is not null), i.ordem, i.created_at, i.id
  loop
    insert into public.ticketeria_ingressos (organization_id, evento_id, setor_id, nome, categoria, descricao, limite_por_pedido, publico, ordem, meia_de)
    values (v_i.organization_id, v_novo, v_i.setor_id, v_i.nome, v_i.categoria, v_i.descricao, v_i.limite_por_pedido, v_i.publico, v_i.ordem,
            case when v_i.meia_de is null then null else (v_mapa->>(v_i.meia_de::text))::uuid end)
    returning id into v_id;
    v_mapa := v_mapa || jsonb_build_object(v_i.id::text, v_id);
    -- Os lotes próprios do ingresso (os espelhados da meia o banco refaz a partir da inteira).
    insert into public.ticketeria_lotes (organization_id, ingresso_id, nome, ordem, preco_centavos, quantidade)
    select l.organization_id, v_id, l.nome, l.ordem, l.preco_centavos, l.quantidade
    from public.ticketeria_lotes l where l.ingresso_id = v_i.id and l.espelho_de is null
    order by l.ordem, l.created_at, l.id;
  end loop;

  return v_novo;
end;
$$;

revoke execute on function public.fn_ticketeria_duplicar_evento(uuid) from public, anon;
grant execute on function public.fn_ticketeria_duplicar_evento(uuid) to authenticated, service_role;
