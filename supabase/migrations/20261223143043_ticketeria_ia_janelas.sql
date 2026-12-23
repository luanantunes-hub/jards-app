-- Ticketeria: além do mês, o gasto com IA tem limite por JANELA de 6 horas e por SEMANA (pedido do dono em 23/12/2026).
-- Uma linha por organização, com a janela e a semana em curso; o mês continua em ticketeria_ia_gastos. A janela começa na primeira chamada e a seguinte só começa
-- depois que ela acaba. Os três limites são conferidos juntos, com a linha travada: ou a chamada entra em todos, ou não entra em nenhum.
-- A janela e a semana barram quando já chegaram ao limite; o mês barra antes de passar dele, porque é o que a casa paga.
-- Os limites e as horas são de lib/ticketeria/teto-da-ia.ts; quem chama é lib/ticketeria/gasto-da-ia.ts, sempre no servidor.
-- Expansão: uma tabela nova e vazia e duas funções novas. Aditiva e reaplicável; sem DROP e sem mexer em nada que já existe.

set local lock_timeout = '10s';

create table if not exists public.ticketeria_ia_janelas (
  organization_id uuid primary key references public.organizations (id) on delete cascade,
  janela_inicio timestamptz,
  janela_gasto numeric(12, 6) not null default 0,
  semana date,
  semana_gasto numeric(12, 6) not null default 0,
  updated_at timestamptz not null default now(),
  constraint ticketeria_ia_janelas_gasto_check check (janela_gasto >= 0 and semana_gasto >= 0)
);

alter table public.ticketeria_ia_janelas enable row level security;
revoke all on public.ticketeria_ia_janelas from public, anon, authenticated;
grant all on public.ticketeria_ia_janelas to service_role;

create or replace function public.fn_ticketeria_ia_abrir(
  p_organization_id uuid, p_mes date, p_semana date, p_horas integer, p_valor numeric, p_limite_janela numeric, p_limite_semana numeric, p_limite_mes numeric
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v public.ticketeria_ia_janelas%rowtype;
begin
  if p_valor is null or p_valor <= 0 or p_horas is null or p_horas <= 0 or p_semana is null or p_limite_janela is null or p_limite_semana is null or p_limite_mes is null then
    raise exception 'valor ou limite inválido';
  end if;
  insert into public.ticketeria_ia_janelas (organization_id) values (p_organization_id) on conflict do nothing;
  select * into v from public.ticketeria_ia_janelas where organization_id = p_organization_id for update;
  if v.janela_inicio is null or clock_timestamp() >= v.janela_inicio + make_interval(hours => p_horas) then
    v.janela_inicio := clock_timestamp();
    v.janela_gasto := 0;
  end if;
  if v.semana is distinct from p_semana then
    v.semana := p_semana;
    v.semana_gasto := 0;
  end if;
  if v.janela_gasto >= p_limite_janela then return jsonb_build_object('acabou', 'janela'); end if;
  if v.semana_gasto >= p_limite_semana then return jsonb_build_object('acabou', 'semana'); end if;
  if not public.fn_ticketeria_ia_reservar(p_organization_id, p_mes, p_valor, p_limite_mes) then return jsonb_build_object('acabou', 'mes'); end if;
  update public.ticketeria_ia_janelas
     set janela_inicio = v.janela_inicio, janela_gasto = v.janela_gasto + p_valor, semana = v.semana, semana_gasto = v.semana_gasto + p_valor, updated_at = now()
   where organization_id = p_organization_id;
  return jsonb_build_object('acabou', null, 'janela', v.janela_inicio);
end;
$$;

-- O acerto só mexe na janela e na semana em que a chamada entrou: se já começou outra, ela não paga a conta da anterior.
create or replace function public.fn_ticketeria_ia_fechar(p_organization_id uuid, p_mes date, p_semana date, p_janela timestamptz, p_diferenca numeric)
returns void
language sql
security invoker
set search_path = ''
as $$
  update public.ticketeria_ia_janelas
     set janela_gasto = case when janela_inicio = p_janela then greatest(0, janela_gasto + p_diferenca) else janela_gasto end,
         semana_gasto = case when semana = p_semana then greatest(0, semana_gasto + p_diferenca) else semana_gasto end,
         updated_at = now()
   where organization_id = p_organization_id;
  select public.fn_ticketeria_ia_acertar(p_organization_id, p_mes, p_diferenca);
$$;

revoke all on function public.fn_ticketeria_ia_abrir(uuid, date, date, integer, numeric, numeric, numeric, numeric) from public, anon, authenticated;
revoke all on function public.fn_ticketeria_ia_fechar(uuid, date, date, timestamptz, numeric) from public, anon, authenticated;
grant execute on function public.fn_ticketeria_ia_abrir(uuid, date, date, integer, numeric, numeric, numeric, numeric) to service_role;
grant execute on function public.fn_ticketeria_ia_fechar(uuid, date, date, timestamptz, numeric) to service_role;
