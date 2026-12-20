-- Passar o ingresso para outra pessoa (pedido do dono em 20/12/2026, da comparação com o Hi.Events). Quem comprou, na página do pedido, passa um ingresso
-- para alguém (nome e e-mail). O ingresso ganha um CÓDIGO NOVO (o antigo deixa de valer na porta na hora, porque a porta confere o código online) e
-- uma página só dele (`acesso`), que vai por e-mail para o novo titular. Quem comprou deixa de ver o código desse ingresso.
--   - `fn_ticketeria_transferir_ingresso(pedido, código, nome, e-mail)`: só do servidor. Pedido pago e não reembolsado, ingresso não usado, não cancelado e
--     ainda não passado; sessão por vir e não cancelada. Uma vez só por ingresso.
--   - `fn_ticketeria_ingresso_do_titular(acesso)`: o que a página do novo titular mostra. Só do servidor.
--   - `fn_ticketeria_ingressos_do_pedido`: passa a dizer para quem cada ingresso foi passado, e não mostra mais o código dele a quem comprou.
-- Aditiva e reaplicável; sem DROP.

set local lock_timeout = '10s';

alter table public.ticketeria_ingressos_emitidos add column if not exists titular_nome text;
alter table public.ticketeria_ingressos_emitidos add column if not exists titular_email text;
alter table public.ticketeria_ingressos_emitidos add column if not exists transferido_em timestamptz;
alter table public.ticketeria_ingressos_emitidos add column if not exists acesso uuid;

create unique index if not exists ticketeria_ingressos_emitidos_acesso_key on public.ticketeria_ingressos_emitidos (acesso) where acesso is not null;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'ticketeria_ingressos_emitidos_titular_check') then
    alter table public.ticketeria_ingressos_emitidos add constraint ticketeria_ingressos_emitidos_titular_check check (
      (transferido_em is null and titular_nome is null and titular_email is null and acesso is null)
      or (transferido_em is not null and char_length(titular_nome) between 2 and 120 and char_length(titular_email) between 5 and 200 and acesso is not null)
    );
  end if;
end $$;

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

  select * into v_x from public.ticketeria_ingressos_emitidos where pedido_id = p_pedido and codigo = upper(btrim(coalesce(p_codigo, ''))) for update;
  if not found then raise exception 'ingresso_nao_encontrado'; end if;
  select * into v_p from public.ticketeria_pedidos where id = p_pedido;
  if v_p.situacao <> 'pago' or v_p.reembolsado_em is not null then raise exception 'pedido_nao_pago'; end if;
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

  return jsonb_build_object('acesso', v_acesso, 'titular_nome', v_nome, 'titular_email', v_email, 'comprador_nome', v_p.comprador_nome, 'ingresso', v_x.nome);
end;
$$;

create or replace function public.fn_ticketeria_ingresso_do_titular(p_acesso uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_x public.ticketeria_ingressos_emitidos%rowtype;
  v_p public.ticketeria_pedidos%rowtype;
  v_ev record;
begin
  select * into v_x from public.ticketeria_ingressos_emitidos where acesso = p_acesso;
  if not found then return null; end if;
  select * into v_p from public.ticketeria_pedidos where id = v_x.pedido_id;
  select e.titulo as evento, e.loja_id, s.inicio, l.nome as local_nome, l.cidade, l.uf, l.fuso, s.cancelada_em
    into v_ev
    from public.ticketeria_sessoes s
    join public.ticketeria_eventos e on e.id = s.evento_id
    join public.ticketeria_locais l on l.id = s.local_id
    where s.id = v_x.sessao_id;
  return jsonb_build_object(
    'loja_id', v_ev.loja_id, 'evento', v_ev.evento, 'inicio', v_ev.inicio, 'fuso', v_ev.fuso, 'local', v_ev.local_nome, 'cidade', v_ev.cidade, 'uf', v_ev.uf,
    'sessao_cancelada', v_ev.cancelada_em is not null, 'titular_nome', v_x.titular_nome, 'comprador_nome', v_p.comprador_nome,
    'ingresso', jsonb_build_object('codigo', v_x.codigo, 'nome', v_x.nome, 'assento', v_x.assento_rotulo, 'usado', v_x.usado_em is not null,
      'cancelado', v_x.cancelado_em is not null or v_p.situacao <> 'pago')
  );
end;
$$;

-- A página e o e-mail de quem comprou: o ingresso passado aparece com o nome de quem recebeu e SEM o código (que agora é do novo titular).
create or replace function public.fn_ticketeria_ingressos_do_pedido(p_pedido uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_ped public.ticketeria_pedidos%rowtype;
  v_ev record;
begin
  select * into v_ped from public.ticketeria_pedidos where id = p_pedido and situacao = 'pago';
  if not found then
    return null;
  end if;
  select e.titulo as evento, s.inicio, l.nome as local_nome, l.cidade, l.uf, l.fuso, s.cancelada_em
    into v_ev
    from public.ticketeria_sessoes s
    join public.ticketeria_eventos e on e.id = s.evento_id
    join public.ticketeria_locais l on l.id = s.local_id
    where s.id = v_ped.sessao_id;
  return jsonb_build_object(
    'pedido_id', v_ped.id, 'codigo', v_ped.codigo, 'comprador_nome', v_ped.comprador_nome,
    'evento', v_ev.evento, 'inicio', v_ev.inicio, 'fuso', v_ev.fuso, 'local', v_ev.local_nome, 'cidade', v_ev.cidade, 'uf', v_ev.uf, 'sessao_cancelada', v_ev.cancelada_em is not null,
    'ingressos', coalesce((select jsonb_agg(jsonb_build_object('codigo', case when x.transferido_em is null then x.codigo end, 'nome', x.nome, 'assento', x.assento_rotulo, 'preco_centavos', x.preco_centavos,
                                                              'usado', x.usado_em is not null, 'cancelado', x.cancelado_em is not null, 'transferido_para', x.titular_nome) order by x.created_at, x.id)
                           from public.ticketeria_ingressos_emitidos x where x.pedido_id = v_ped.id), '[]'::jsonb)
  );
end;
$$;

revoke execute on function public.fn_ticketeria_transferir_ingresso(uuid, text, text, text) from public, anon;
revoke execute on function public.fn_ticketeria_transferir_ingresso(uuid, text, text, text) from authenticated;
revoke execute on function public.fn_ticketeria_ingresso_do_titular(uuid) from public, anon;
revoke execute on function public.fn_ticketeria_ingresso_do_titular(uuid) from authenticated;
revoke execute on function public.fn_ticketeria_ingressos_do_pedido(uuid) from public, anon;
revoke execute on function public.fn_ticketeria_ingressos_do_pedido(uuid) from authenticated;
grant execute on function public.fn_ticketeria_transferir_ingresso(uuid, text, text, text) to service_role;
grant execute on function public.fn_ticketeria_ingresso_do_titular(uuid) to service_role;
grant execute on function public.fn_ticketeria_ingressos_do_pedido(uuid) to service_role;

comment on column public.ticketeria_ingressos_emitidos.titular_nome is 'Para quem o ingresso foi passado (nulo = continua com quem comprou).';
comment on column public.ticketeria_ingressos_emitidos.acesso is 'O endereço secreto da página do novo titular (/ingresso/{acesso}); nulo se o ingresso não foi passado.';
