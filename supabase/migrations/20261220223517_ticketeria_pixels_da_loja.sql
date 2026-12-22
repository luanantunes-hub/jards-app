-- Os pixels de anúncio da loja (Meta, TikTok e Google): o produtor cola o código de cada rede uma vez, e as páginas públicas de compra e de ingressos
-- avisam a rede quando alguém vê o evento, começa a compra e paga. Só somando: uma coluna nova, vazia por padrão.
-- A trava só aceita códigos no formato de cada rede, porque eles entram nos scripts das páginas públicas (nada de texto livre ali).

alter table public.ticketeria_lojas add column if not exists pixels jsonb not null default '{}'::jsonb;

do $$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.ticketeria_lojas'::regclass and conname = 'ticketeria_lojas_pixels_check') then
    alter table public.ticketeria_lojas add constraint ticketeria_lojas_pixels_check check (
      jsonb_typeof(pixels) = 'object'
      and (pixels - array['meta', 'tiktok', 'google']) = '{}'::jsonb
      and (not pixels ? 'meta' or (pixels->>'meta') ~ '^[0-9]{10,20}$')
      and (not pixels ? 'tiktok' or (pixels->>'tiktok') ~ '^[A-Z0-9]{10,30}$')
      and (not pixels ? 'google' or (pixels->>'google') ~ '^(G|AW|GT|DC|GTM)-[A-Z0-9]{4,20}$')
    );
  end if;
end $$;

comment on column public.ticketeria_lojas.pixels is 'Pixels de anúncio da loja: {"meta": "123…", "tiktok": "C4AB…", "google": "G-…" ou "GTM-…"}. Vazio = nenhum. Só carregam nas páginas públicas depois que o comprador aceita.';
