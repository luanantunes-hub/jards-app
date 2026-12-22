-- As perguntas na compra: o produtor monta até 8 perguntas por evento (ticketeria_eventos.perguntas) e quem compra responde no passo dos dados, uma vez por
-- pedido. As respostas ficam no pedido (ticketeria_pedidos.respostas) junto com o texto da pergunta, gravadas só pelo servidor, uma vez, por
-- fn_ticketeria_registrar_respostas. Quem confere as respostas contra as perguntas é o servidor (lib/ticketeria/perguntas.ts), antes de reservar.
-- Aditiva e reaplicável; sem DROP.

set local lock_timeout = '10s';

alter table public.ticketeria_eventos add column if not exists perguntas jsonb not null default '[]'::jsonb;
alter table public.ticketeria_pedidos add column if not exists respostas jsonb;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'ticketeria_eventos_perguntas_check') then
    alter table public.ticketeria_eventos add constraint ticketeria_eventos_perguntas_check check (jsonb_typeof(perguntas) = 'array' and jsonb_array_length(perguntas) <= 8);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'ticketeria_pedidos_respostas_check') then
    alter table public.ticketeria_pedidos add constraint ticketeria_pedidos_respostas_check check (respostas is null or (jsonb_typeof(respostas) = 'array' and jsonb_array_length(respostas) <= 8 and length(respostas::text) <= 8000));
  end if;
end $$;

create or replace function public.fn_ticketeria_registrar_respostas(p_pedido uuid, p_respostas jsonb)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if p_respostas is null or jsonb_typeof(p_respostas) <> 'array' or jsonb_array_length(p_respostas) = 0 then
    return;
  end if;
  -- Grava uma vez só: as respostas de um pedido não mudam depois da compra.
  update public.ticketeria_pedidos set respostas = p_respostas where id = p_pedido and respostas is null;
end;
$$;

revoke execute on function public.fn_ticketeria_registrar_respostas(uuid, jsonb) from public, anon;
revoke execute on function public.fn_ticketeria_registrar_respostas(uuid, jsonb) from authenticated;
grant execute on function public.fn_ticketeria_registrar_respostas(uuid, jsonb) to service_role;

comment on column public.ticketeria_eventos.perguntas is 'Perguntas na compra: [{id, texto, tipo: texto|escolha|sim_nao, opcoes, obrigatoria}], até 8. Vazio = nenhuma.';
comment on column public.ticketeria_pedidos.respostas is 'Respostas às perguntas na compra: [{id, pergunta, resposta}], com o texto da pergunta da hora da compra. Nulo = sem respostas.';
