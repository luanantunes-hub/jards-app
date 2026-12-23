-- Data da captação de cada patrocínio (Salic: Dt Captação), para mostrar nos
-- projetos patrocinados e calcular o investimento trimestral.
alter table public.projeto_incentivo_patrocinios add column if not exists data_captacao date;
comment on column public.projeto_incentivo_patrocinios.data_captacao is 'Data da captação do patrocínio (Salic: Dt Captação).';
