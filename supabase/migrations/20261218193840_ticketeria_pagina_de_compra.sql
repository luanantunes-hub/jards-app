-- A página de compra em blocos (18/12/2026): a ordem dos blocos que o comprador vê em /comprar/{sessao} (aviso, mapa, vídeo, foto,
-- perguntas frequentes e o lugar da lista de ingressos), montada pelo chat da página do evento. Nula = a página de sempre (só os ingressos).
-- Só acrescenta: coluna nula, sem mudar nada que já existe. Quem lê e valida é lib/ticketeria/pagina-de-compra.ts.
alter table public.ticketeria_eventos add column if not exists pagina_compra jsonb;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'ticketeria_eventos_pagina_compra_check') then
    alter table public.ticketeria_eventos add constraint ticketeria_eventos_pagina_compra_check
      check (pagina_compra is null or (jsonb_typeof(pagina_compra) = 'array' and jsonb_array_length(pagina_compra) <= 20 and octet_length(pagina_compra::text) <= 40000));
  end if;
end $$;
