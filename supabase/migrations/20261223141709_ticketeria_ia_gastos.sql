-- Ticketeria: o GASTO COM IA de cada casa no mês (pedido do dono em 23/12/2026: ninguém passa do que paga; quem chega lá é convidado ao plano de R$ 160).
-- Uma linha por organização e mês. A reserva é uma instrução só: soma se couber no limite, recusa se não couber, mesmo com dois pedidos ao mesmo tempo.
-- Os limites e o cálculo do custo são de lib/ticketeria/teto-da-ia.ts; quem chama é lib/ticketeria/gasto-da-ia.ts, sempre no servidor.
-- Expansão: uma tabela nova e vazia e duas funções novas. Aditiva e reaplicável; sem DROP e sem mexer em nada que já existe.

set local lock_timeout = '10s';

create table if not exists public.ticketeria_ia_gastos (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  mes date not null,
  gasto_reais numeric(12, 6) not null default 0,
  chamadas integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (organization_id, mes),
  constraint ticketeria_ia_gastos_mes_check check (extract(day from mes) = 1),
  constraint ticketeria_ia_gastos_gasto_check check (gasto_reais >= 0)
);

alter table public.ticketeria_ia_gastos enable row level security;
revoke all on public.ticketeria_ia_gastos from public, anon, authenticated;
grant all on public.ticketeria_ia_gastos to service_role;

create or replace function public.fn_ticketeria_ia_reservar(p_organization_id uuid, p_mes date, p_valor numeric, p_limite numeric)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if p_valor is null or p_valor <= 0 or p_limite is null then
    raise exception 'valor ou limite inválido';
  end if;
  insert into public.ticketeria_ia_gastos (organization_id, mes) values (p_organization_id, p_mes) on conflict do nothing;
  update public.ticketeria_ia_gastos
     set gasto_reais = gasto_reais + p_valor, chamadas = chamadas + 1, updated_at = now()
   where organization_id = p_organization_id and mes = p_mes and gasto_reais + p_valor <= p_limite;
  return found;
end;
$$;

create or replace function public.fn_ticketeria_ia_acertar(p_organization_id uuid, p_mes date, p_diferenca numeric)
returns void
language sql
security invoker
set search_path = ''
as $$
  update public.ticketeria_ia_gastos
     set gasto_reais = greatest(0, gasto_reais + p_diferenca), updated_at = now()
   where organization_id = p_organization_id and mes = p_mes;
$$;

revoke all on function public.fn_ticketeria_ia_reservar(uuid, date, numeric, numeric) from public, anon, authenticated;
revoke all on function public.fn_ticketeria_ia_acertar(uuid, date, numeric) from public, anon, authenticated;
grant execute on function public.fn_ticketeria_ia_reservar(uuid, date, numeric, numeric) to service_role;
grant execute on function public.fn_ticketeria_ia_acertar(uuid, date, numeric) to service_role;
