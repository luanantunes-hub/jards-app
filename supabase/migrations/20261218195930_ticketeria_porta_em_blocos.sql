-- A porta em blocos (18/12/2026): o que a equipe da entrada vê em /ingressos/porta e no link da equipe, na ordem que a pessoa quer
-- (aviso para a equipe, lembrete por tipo de ingresso, lista do que conferir antes de abrir, o leitor e as últimas entradas), montada
-- pelo chat da página do evento. Nula = a porta de sempre (o leitor e as últimas entradas).
-- Só acrescenta: coluna nula, sem mudar nada que já existe. Quem lê e valida é lib/ticketeria/porta-blocos.ts.
alter table public.ticketeria_eventos add column if not exists porta_blocos jsonb;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'ticketeria_eventos_porta_blocos_check') then
    alter table public.ticketeria_eventos add constraint ticketeria_eventos_porta_blocos_check
      check (porta_blocos is null or (jsonb_typeof(porta_blocos) = 'array' and jsonb_array_length(porta_blocos) <= 20 and octet_length(porta_blocos::text) <= 20000));
  end if;
end $$;
