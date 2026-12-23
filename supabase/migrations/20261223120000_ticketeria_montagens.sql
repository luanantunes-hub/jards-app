-- Ticketeria: a MONTAGEM das telas (pedido do dono em 23/12/2026: "inteiro desmontável e montável como um lego"). Quais peças cada pessoa vê em cada tela, em que
-- ordem, e os dados do Início que ela trouxe para lá. É de cada pessoa, em cada loja; sem linha = a tela de sempre.
-- Quem lê e confere é lib/ticketeria/montagem.ts (a peça fixa de cada tela volta sozinha, se faltar).
-- Só o servidor lê e grava (/api/ticketeria/lojas/{id}/montagens), como ticketeria_visualizacoes.
-- Expansão: uma tabela nova e vazia. Aditiva e reaplicável; sem DROP e sem mexer em nada que já existe.

set local lock_timeout = '10s';

create table if not exists public.ticketeria_montagens (
  loja_id uuid not null references public.ticketeria_lojas (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  tela text not null,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  montagem jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (loja_id, user_id, tela),
  constraint ticketeria_montagens_tela_check check (char_length(tela) between 1 and 40),
  constraint ticketeria_montagens_montagem_check check (jsonb_typeof(montagem) = 'array' and jsonb_array_length(montagem) <= 40 and octet_length(montagem::text) <= 20000)
);

alter table public.ticketeria_montagens enable row level security;
revoke all on public.ticketeria_montagens from public, anon, authenticated;
grant all on public.ticketeria_montagens to service_role;
