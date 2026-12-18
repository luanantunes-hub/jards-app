-- Ticketeria: as VISUALIZAÇÕES do Início (pedido do dono em 18/12/2026), como o histórico de um assistente, guardadas no banco
-- para valerem em qualquer computador. São de cada pessoa, em cada loja:
--   - uma visualização CRIADA perguntando guarda a receita (lib/ticketeria/paineis.ts, tipo Receita) e o título;
--   - uma visualização PRONTA (do catálogo, ex.: "hoje", "vendas") só ganha linha quando a pessoa a arquiva;
--   - arquivar não apaga: `arquivada` tira da lista do menu e o grupo "Arquivadas" devolve.
-- Só o servidor lê e grava (/api/ticketeria/lojas/{id}/visualizacoes), como as outras tabelas novas da Ticketeria.
-- Expansão: uma tabela nova e vazia. Aditiva e reaplicável; sem DROP.

set local lock_timeout = '10s';

create table if not exists public.ticketeria_visualizacoes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  loja_id uuid not null references public.ticketeria_lojas (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  pronta text,
  titulo text,
  receita jsonb,
  arquivada boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ticketeria_visualizacoes_tipo_check check ((pronta is null) <> (receita is null)),
  constraint ticketeria_visualizacoes_pronta_check check (pronta is null or char_length(pronta) between 1 and 40),
  constraint ticketeria_visualizacoes_titulo_check check (titulo is null or char_length(titulo) between 1 and 80),
  constraint ticketeria_visualizacoes_receita_check check (receita is null or (jsonb_typeof(receita) = 'object' and pg_column_size(receita) <= 8000))
);

create unique index if not exists ticketeria_visualizacoes_pronta_key on public.ticketeria_visualizacoes (loja_id, user_id, pronta) where pronta is not null;
create index if not exists ticketeria_visualizacoes_lista_idx on public.ticketeria_visualizacoes (loja_id, user_id, created_at desc);

alter table public.ticketeria_visualizacoes enable row level security;
revoke all on public.ticketeria_visualizacoes from public, anon, authenticated;
grant all on public.ticketeria_visualizacoes to service_role;
