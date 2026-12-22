-- Depois de passar o ingresso (20261220230956_ticketeria_transferir_ingresso.sql):
--   - a porta mostra e acha o NOME DE QUEM RECEBEU (fn_ticketeria_conferir_ingresso, fn_ticketeria_porta_buscar e fn_ticketeria_porta_lista);
--   - o pedido com ingresso passado não pode mais ser reembolsado por quem comprou (nem pela página, nem por e-mail): o dinheiro voltaria a quem comprou e o
--     ingresso de quem recebeu seria cancelado. Um caso assim se resolve com quem organiza o evento;
--   - passar o ingresso é recusado enquanto um reembolso do pedido está em andamento.
-- Só troca o corpo das funções (os acessos continuam só do servidor). Sem DROP.

set local lock_timeout = '10s';

create or replace function public.fn_ticketeria_transferir_ingresso(p_pedido uuid, p_codigo text, p_nome text, p_email text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_alfabeto constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_nome text := btrim(regexp_replace(coalesce(p_nome, ''), '\s+', ' ', 'g'));
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_x public.ticketeria_ingressos_emitidos%rowtype;
  v_p public.ticketeria_pedidos%rowtype;
  v_s public.ticketeria_sessoes%rowtype;
  v_novo text;
  v_acesso uuid := gen_random_uuid();
begin
  if char_length(v_nome) < 2 or char_length(v_nome) > 120 then raise exception 'nome_invalido'; end if;
  if v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' or char_length(v_email) > 200 then raise exception 'email_invalido'; end if;

  -- O pedido primeiro (a mesma ordem de trava do pedido de reembolso), depois o ingresso.
  select * into v_p from public.ticketeria_pedidos where id = p_pedido for update;
  if not found then raise exception 'ingresso_nao_encontrado'; end if;
  select * into v_x from public.ticketeria_ingressos_emitidos where pedido_id = p_pedido and codigo = upper(btrim(coalesce(p_codigo, ''))) for update;
  if not found then raise exception 'ingresso_nao_encontrado'; end if;
  if v_p.situacao <> 'pago' or v_p.reembolsado_em is not null then raise exception 'pedido_nao_pago'; end if;
  if exists (select 1 from public.ticketeria_reembolsos r where r.pedido_id = v_p.id and r.situacao in ('recebido', 'estornando')) then raise exception 'reembolso_em_andamento'; end if;
  if v_x.cancelado_em is not null then raise exception 'ingresso_cancelado'; end if;
  if v_x.usado_em is not null then raise exception 'ingresso_usado'; end if;
  if v_x.transferido_em is not null then raise exception 'ja_transferido'; end if;
  if v_email = lower(v_p.comprador_email) then raise exception 'mesmo_email'; end if;
  select * into v_s from public.ticketeria_sessoes where id = v_x.sessao_id;
  if v_s.cancelada_em is not null or v_s.inicio <= now() then raise exception 'sessao_passou'; end if;

  loop
    v_novo := (select string_agg(substr(v_alfabeto, 1 + floor(random() * 32)::integer, 1), '') from generate_series(1, 10));
    exit when not exists (select 1 from public.ticketeria_ingressos_emitidos e where e.codigo = v_novo);
  end loop;

  update public.ticketeria_ingressos_emitidos
     set codigo = v_novo, titular_nome = v_nome, titular_email = v_email, transferido_em = now(), acesso = v_acesso
   where id = v_x.id;
  -- Um link de reembolso já enviado deixa de valer: o pedido agora tem ingresso de outra pessoa.
  update public.ticketeria_reembolso_links set invalidado_em = now() where pedido_id = v_p.id and usado_em is null and invalidado_em is null;

  return jsonb_build_object('acesso', v_acesso, 'titular_nome', v_nome, 'titular_email', v_email, 'comprador_nome', v_p.comprador_nome, 'ingresso', v_x.nome);
end;
$$;

create or replace function public.fn_ticketeria_conferir_ingresso(p_loja uuid, p_sessao uuid, p_codigo text, p_usuario uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_codigo text := upper(regexp_replace(coalesce(p_codigo, ''), '[^A-Za-z0-9]', '', 'g'));
  v_sessao record;
  v_ing public.ticketeria_ingressos_emitidos%rowtype;
  v_ped record;
  v_fuso text;
  v_outra record;
  v_restantes bigint;
  v_pessoa text;
begin
  select s.id, s.local_id, e.loja_id, l.fuso into v_sessao
  from public.ticketeria_sessoes s join public.ticketeria_eventos e on e.id = s.evento_id join public.ticketeria_locais l on l.id = s.local_id
  where s.id = p_sessao;
  if v_sessao.id is null or v_sessao.loja_id <> p_loja then
    raise exception 'sessao_inexistente' using errcode = 'check_violation';
  end if;
  v_fuso := v_sessao.fuso;

  select * into v_ing from public.ticketeria_ingressos_emitidos where codigo = v_codigo for update;
  -- Sem ingresso, ou de outra loja: igual (nunca mostra nada de outra organização).
  if v_ing.id is null or (select e.loja_id from public.ticketeria_sessoes s join public.ticketeria_eventos e on e.id = s.evento_id where s.id = v_ing.sessao_id) <> p_loja then
    return jsonb_build_object('tipo', 'nao_encontrado', 'codigo', v_codigo);
  end if;
  select comprador_nome into v_ped from public.ticketeria_pedidos where id = v_ing.pedido_id;
  -- Quem entra: quem recebeu o ingresso, se ele foi passado; senão quem comprou.
  v_pessoa := coalesce(v_ing.titular_nome, v_ped.comprador_nome);
  if v_ing.cancelado_em is not null then
    return jsonb_build_object('tipo', 'cancelado', 'codigo', v_codigo, 'ingresso', v_ing.nome);
  end if;
  if v_ing.sessao_id <> p_sessao then
    select e.titulo, s.inicio, l.fuso into v_outra
    from public.ticketeria_sessoes s join public.ticketeria_eventos e on e.id = s.evento_id join public.ticketeria_locais l on l.id = s.local_id where s.id = v_ing.sessao_id;
    return jsonb_build_object('tipo', 'outra_sessao', 'codigo', v_codigo, 'ingresso', v_ing.nome, 'evento', v_outra.titulo, 'sessao_inicio', v_outra.inicio, 'sessao_fuso', v_outra.fuso);
  end if;
  if v_ing.usado_em is not null then
    return jsonb_build_object('tipo', 'ja_usado', 'codigo', v_codigo, 'ingresso', v_ing.nome, 'assento', v_ing.assento_rotulo, 'comprador', v_pessoa, 'usado_em', v_ing.usado_em, 'fuso', v_fuso);
  end if;
  update public.ticketeria_ingressos_emitidos set usado_em = now(), usado_por = p_usuario where id = v_ing.id;
  select count(*) into v_restantes from public.ticketeria_ingressos_emitidos where sessao_id = p_sessao and cancelado_em is null and usado_em is null;
  return jsonb_build_object('tipo', 'pode_entrar', 'codigo', v_codigo, 'ingresso', v_ing.nome, 'assento', v_ing.assento_rotulo, 'comprador', v_pessoa, 'restantes', v_restantes);
end;
$$;

create or replace function public.fn_ticketeria_porta_buscar(p_loja uuid, p_sessao uuid, p_termo text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_sessao record;
  v_termo text := btrim(coalesce(p_termo, ''));
  v_palavras text[];
  v_achados jsonb;
  v_total bigint;
begin
  select s.id, e.loja_id, l.fuso into v_sessao
  from public.ticketeria_sessoes s join public.ticketeria_eventos e on e.id = s.evento_id join public.ticketeria_locais l on l.id = s.local_id
  where s.id = p_sessao;
  if v_sessao.id is null or v_sessao.loja_id <> p_loja then
    raise exception 'sessao_inexistente' using errcode = 'check_violation';
  end if;
  if char_length(v_termo) < 2 then
    return jsonb_build_object('fuso', v_sessao.fuso, 'achados', '[]'::jsonb, 'mais', false);
  end if;
  -- Cada palavra do termo, sem acento e em minúsculas, com os curingas do LIKE escapados.
  select array_agg(replace(replace(replace(lower(public.unaccent(w)), '\', '\\'), '%', '\%'), '_', '\_')) into v_palavras
  from regexp_split_to_table(v_termo, '\s+') w where w <> '';
  -- O nome procurado é o de quem entra: quem recebeu o ingresso, se ele foi passado; senão quem comprou.
  with achados as (
    select i.id
    from public.ticketeria_ingressos_emitidos i join public.ticketeria_pedidos p on p.id = i.pedido_id
    where i.sessao_id = p_sessao
      and not exists (select 1 from unnest(v_palavras) w where lower(public.unaccent(coalesce(i.titular_nome, p.comprador_nome))) not like '%' || w || '%' escape '\')
  )
  select count(*) into v_total from achados;
  select coalesce(jsonb_agg(jsonb_build_object(
      'codigo', x.codigo, 'ingresso', x.ingresso, 'assento', x.assento_rotulo, 'comprador', x.pessoa, 'usado_em', x.usado_em,
      'situacao', case when x.cancelado_em is not null then 'cancelado' when x.usado_em is not null then 'entrou' else 'nao_entrou' end
    ) order by x.pessoa, x.ingresso, x.created_at, x.id), '[]'::jsonb) into v_achados
  from (
    select i.codigo, i.nome as ingresso, i.assento_rotulo, coalesce(i.titular_nome, p.comprador_nome) as pessoa, i.usado_em, i.cancelado_em, i.created_at, i.id
    from public.ticketeria_ingressos_emitidos i join public.ticketeria_pedidos p on p.id = i.pedido_id
    where i.sessao_id = p_sessao
      and not exists (select 1 from unnest(v_palavras) w where lower(public.unaccent(coalesce(i.titular_nome, p.comprador_nome))) not like '%' || w || '%' escape '\')
    order by coalesce(i.titular_nome, p.comprador_nome), i.nome, i.created_at, i.id
    limit 15
  ) x;
  return jsonb_build_object('fuso', v_sessao.fuso, 'achados', v_achados, 'mais', v_total > 15);
end;
$$;

create or replace function public.fn_ticketeria_porta_lista(p_loja uuid, p_sessao uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_sessao record;
begin
  select s.id, e.loja_id, l.fuso into v_sessao
  from public.ticketeria_sessoes s join public.ticketeria_eventos e on e.id = s.evento_id join public.ticketeria_locais l on l.id = s.local_id
  where s.id = p_sessao;
  if v_sessao.id is null or v_sessao.loja_id <> p_loja then
    raise exception 'sessao_inexistente' using errcode = 'check_violation';
  end if;
  return jsonb_build_object('fuso', v_sessao.fuso, 'ingressos', coalesce((
    select jsonb_agg(jsonb_build_object(
      'comprador', x.pessoa, 'ingresso', x.nome, 'assento', x.assento_rotulo, 'usado_em', x.usado_em,
      'situacao', case when x.cancelado_em is not null then 'cancelado' when x.usado_em is not null then 'entrou' else 'nao_entrou' end
    ) order by x.pessoa, x.nome, x.assento_rotulo, x.created_at, x.id)
    from (
      select i.nome, i.assento_rotulo, i.usado_em, i.cancelado_em, i.created_at, i.id, coalesce(i.titular_nome, p.comprador_nome) as pessoa
      from public.ticketeria_ingressos_emitidos i join public.ticketeria_pedidos p on p.id = i.pedido_id
      where i.sessao_id = p_sessao order by coalesce(i.titular_nome, p.comprador_nome), i.nome, i.assento_rotulo, i.created_at, i.id limit 20000
    ) x
  ), '[]'::jsonb));
end;
$$;

create or replace function public.fn_ticketeria_pedido_para_reembolso(p_codigo text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_codigo text := upper(btrim(coalesce(p_codigo, '')));
  v_pedido public.ticketeria_pedidos%rowtype;
begin
  if v_codigo ~ '^[A-HJ-NP-Z2-9]{8}$' then
    select * into v_pedido from public.ticketeria_pedidos where codigo = v_codigo;
  elsif v_codigo ~ '^[A-HJ-NP-Z2-9]{10}$' then
    select p.* into v_pedido from public.ticketeria_ingressos_emitidos e join public.ticketeria_pedidos p on p.id = e.pedido_id where e.codigo = v_codigo;
  end if;
  if v_pedido.id is null then
    return null;
  end if;
  return jsonb_build_object(
    'id', v_pedido.id, 'organization_id', v_pedido.organization_id, 'loja_id', v_pedido.loja_id, 'codigo', v_pedido.codigo, 'comprador_nome', v_pedido.comprador_nome,
    'comprador_email', v_pedido.comprador_email, 'situacao', v_pedido.situacao, 'total_centavos', v_pedido.total_centavos, 'taxa_centavos', v_pedido.taxa_centavos,
    'produtor_centavos', v_pedido.produtor_centavos, 'custo_meio_centavos', coalesce(v_pedido.custo_meio_real_centavos, v_pedido.custo_meio_centavos), 'pago_em', v_pedido.pago_em,
    'provedor', v_pedido.provedor, 'provedor_ref', v_pedido.provedor_ref, 'reembolsado_em', v_pedido.reembolsado_em,
    'ingresso_usado', exists (select 1 from public.ticketeria_ingressos_emitidos e where e.pedido_id = v_pedido.id and e.usado_em is not null),
    'ingresso_transferido', exists (select 1 from public.ticketeria_ingressos_emitidos e where e.pedido_id = v_pedido.id and e.transferido_em is not null)
  );
end;
$$;

create or replace function public.fn_ticketeria_reembolso_link_pedir(p_pedido uuid, p_hash text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_p public.ticketeria_pedidos%rowtype;
  v_expira timestamptz;
  v_id uuid;
begin
  if p_hash is null or p_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'hash_invalido' using errcode = 'check_violation';
  end if;
  -- A linha do pedido fica travada: dois cliques juntos não furam o limite.
  select * into v_p from public.ticketeria_pedidos where id = p_pedido for update;
  if not found then
    return jsonb_build_object('ok', false, 'motivo', 'nao_encontrado');
  end if;
  if v_p.reembolsado_em is not null then
    return jsonb_build_object('ok', false, 'motivo', 'ja_reembolsado');
  end if;
  if v_p.situacao <> 'pago' or v_p.pago_em is null or v_p.provedor is distinct from 'asaas' or coalesce(v_p.provedor_ref, '') = '' or v_p.total_centavos <= 0 then
    return jsonb_build_object('ok', false, 'motivo', 'nao_elegivel');
  end if;
  if now() - v_p.pago_em > interval '7 days' then
    return jsonb_build_object('ok', false, 'motivo', 'fora_do_prazo');
  end if;
  if exists (select 1 from public.ticketeria_ingressos_emitidos e where e.pedido_id = v_p.id and e.usado_em is not null) then
    return jsonb_build_object('ok', false, 'motivo', 'ingresso_usado');
  end if;
  if exists (select 1 from public.ticketeria_ingressos_emitidos e where e.pedido_id = v_p.id and e.transferido_em is not null) then
    return jsonb_build_object('ok', false, 'motivo', 'ingresso_transferido');
  end if;
  if exists (select 1 from public.ticketeria_reembolsos r where r.pedido_id = v_p.id and r.situacao = 'estornando') then
    return jsonb_build_object('ok', false, 'motivo', 'em_andamento');
  end if;
  if exists (select 1 from public.ticketeria_reembolso_links l where l.pedido_id = v_p.id and l.created_at > now() - interval '10 minutes') then
    return jsonb_build_object('ok', false, 'motivo', 'aguarde');
  end if;
  if (select count(*) from public.ticketeria_reembolso_links l where l.pedido_id = v_p.id and l.created_at > now() - interval '24 hours') >= 5 then
    return jsonb_build_object('ok', false, 'motivo', 'muitos_pedidos');
  end if;

  -- Um link novo invalida os que ainda não foram usados.
  update public.ticketeria_reembolso_links set invalidado_em = now() where pedido_id = v_p.id and usado_em is null and invalidado_em is null;
  v_expira := least(now() + interval '48 hours', v_p.pago_em + interval '7 days');
  insert into public.ticketeria_reembolso_links (pedido_id, token_hash, pedido_em, expira_em) values (v_p.id, p_hash, now(), v_expira) returning id into v_id;
  return jsonb_build_object('ok', true, 'link_id', v_id, 'email', v_p.comprador_email, 'nome', v_p.comprador_nome, 'codigo', v_p.codigo, 'expira_em', v_expira, 'pago_em', v_p.pago_em);
end;
$$;

revoke execute on function public.fn_ticketeria_transferir_ingresso(uuid, text, text, text) from public, anon;
revoke execute on function public.fn_ticketeria_conferir_ingresso(uuid, uuid, text, uuid) from public, anon;
revoke execute on function public.fn_ticketeria_porta_buscar(uuid, uuid, text) from public, anon;
revoke execute on function public.fn_ticketeria_porta_lista(uuid, uuid) from public, anon;
revoke execute on function public.fn_ticketeria_pedido_para_reembolso(text) from public, anon;
revoke execute on function public.fn_ticketeria_reembolso_link_pedir(uuid, text) from public, anon;
revoke execute on function public.fn_ticketeria_transferir_ingresso(uuid, text, text, text) from authenticated;
revoke execute on function public.fn_ticketeria_conferir_ingresso(uuid, uuid, text, uuid) from authenticated;
revoke execute on function public.fn_ticketeria_porta_buscar(uuid, uuid, text) from authenticated;
revoke execute on function public.fn_ticketeria_porta_lista(uuid, uuid) from authenticated;
revoke execute on function public.fn_ticketeria_pedido_para_reembolso(text) from authenticated;
revoke execute on function public.fn_ticketeria_reembolso_link_pedir(uuid, text) from authenticated;
grant execute on function public.fn_ticketeria_transferir_ingresso(uuid, text, text, text) to service_role;
grant execute on function public.fn_ticketeria_conferir_ingresso(uuid, uuid, text, uuid) to service_role;
grant execute on function public.fn_ticketeria_porta_buscar(uuid, uuid, text) to service_role;
grant execute on function public.fn_ticketeria_porta_lista(uuid, uuid) to service_role;
grant execute on function public.fn_ticketeria_pedido_para_reembolso(text) to service_role;
grant execute on function public.fn_ticketeria_reembolso_link_pedir(uuid, text) to service_role;
