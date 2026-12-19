// As listas fechadas da Ticketeria: o banco confere cada uma num CHECK (supabase/migrations/*_ticketeria_lojas_site.sql).

/** `ticketeria_sites.situacao`. */
export type SituacaoDoSite = "rascunho" | "publicado";
export const SITUACOES_DO_SITE: readonly SituacaoDoSite[] = ["rascunho", "publicado"];

/** `ticketeria_site_imagens.tipo`: os tipos de imagem que a biblioteca guarda (o espaço de arquivos aceita os mesmos; sem SVG, que pode levar código). */
export type TipoDeImagem = "image/webp" | "image/jpeg" | "image/png";
export const TIPOS_DE_IMAGEM: readonly TipoDeImagem[] = ["image/webp", "image/jpeg", "image/png"];

/** `ticketeria_site_versoes.origem`: uma versão publicada ou o rascunho guardado antes de restaurar outra. */
export type OrigemDaVersao = "publicada" | "rascunho_guardado";
export const ORIGENS_DA_VERSAO: readonly OrigemDaVersao[] = ["publicada", "rascunho_guardado"];

/** `ticketeria_sites.tema`: o jeito do site todo (os cinco temas prontos de lib/ticketeria/temas.ts). */
export type TemaDoSite = "classico" | "editorial" | "moderno" | "noite" | "calor";
export const TEMAS_DO_SITE: readonly TemaDoSite[] = ["classico", "editorial", "moderno", "noite", "calor"];

/** `ticketeria_site_dominios.situacao`: aguardando o DNS, conferindo, ativo ou com erro. */
export type SituacaoDoDominio = "aguardando" | "verificando" | "ativo" | "erro";
export const SITUACOES_DO_DOMINIO: readonly SituacaoDoDominio[] = ["aguardando", "verificando", "ativo", "erro"];

/** `ticketeria_dominio_compras.situacao`: o .com comprado pelo Jards, da cobrança ao domínio no ar (ou ao fim). */
export type SituacaoDaCompraDeDominio = "cobrando" | "registrando" | "ativo" | "falhou" | "cancelado" | "expirado";
export const SITUACOES_DA_COMPRA_DE_DOMINIO: readonly SituacaoDaCompraDeDominio[] = ["cobrando", "registrando", "ativo", "falhou", "cancelado", "expirado"];

// Locais, eventos e sessões (T2, supabase/migrations/*_ticketeria_eventos.sql).

/** `ticketeria_eventos.situacao`: rascunho (só a equipe vê), publicado ou cancelado (não volta). */
export type SituacaoDoEvento = "rascunho" | "publicado" | "cancelado";
export const SITUACOES_DO_EVENTO: readonly SituacaoDoEvento[] = ["rascunho", "publicado", "cancelado"];

/** `ticketeria_eventos.classificacao`: a classificação indicativa. */
export type ClassificacaoIndicativa = "livre" | "10" | "12" | "14" | "16" | "18";
export const CLASSIFICACOES_INDICATIVAS: readonly ClassificacaoIndicativa[] = ["livre", "10", "12", "14", "16", "18"];

// O catálogo (T3, supabase/migrations/*_ticketeria_catalogo.sql).

/** `ticketeria_ingressos.categoria`. Gratuito e cortesia custam zero; as outras, mais que zero (o banco confere). */
export type CategoriaDoIngresso = "inteira" | "meia" | "social" | "gratuito" | "cortesia" | "outra";
export const CATEGORIAS_DO_INGRESSO: readonly CategoriaDoIngresso[] = ["inteira", "meia", "social", "gratuito", "cortesia", "outra"];

// O núcleo de pagamento (T4, supabase/migrations/*_ticketeria_pagamentos.sql).

/** `ticketeria_taxas.quem_paga` e `ticketeria_pedidos.quem_paga_taxa`: o comprador (por cima do preço) ou o produtor (descontada). */
export type QuemPagaATaxa = "comprador" | "produtor";
export const QUEM_PAGA_A_TAXA: readonly QuemPagaATaxa[] = ["comprador", "produtor"];

/** `ticketeria_pedidos.situacao`. A reserva vencida segue "aguardando_pagamento" com `reservado_ate` no passado. */
export type SituacaoDoPedido = "aguardando_pagamento" | "pago" | "cancelado";
export const SITUACOES_DO_PEDIDO: readonly SituacaoDoPedido[] = ["aguardando_pagamento", "pago", "cancelado"];

/** `ticketeria_transacoes.tipo`. */
export type TipoDeTransacao = "pagamento" | "estorno" | "repasse" | "ajuste";
export const TIPOS_DE_TRANSACAO: readonly TipoDeTransacao[] = ["pagamento", "estorno", "repasse", "ajuste"];

/** Como um cupom desconta: porcentagem do preço (1 a 100) ou valor fixo por ingresso, em centavos. */
export type TipoDoCupom = "percentual" | "valor";
export const TIPOS_DO_CUPOM: readonly TipoDoCupom[] = ["percentual", "valor"];

/** `ticketeria_partidas.conta`: o que o provedor recebeu (positivo), o que é do produtor e o que é do Jards (negativos). */
export type ContaDoRazao = "psp_a_receber" | "produtor" | "plataforma";
export const CONTAS_DO_RAZAO: readonly ContaDoRazao[] = ["psp_a_receber", "produtor", "plataforma"];

// O custo do meio de pagamento (T5, parte 2, supabase/migrations/*_ticketeria_custo_do_meio.sql).

/** `ticketeria_pedidos.meio` e `ticketeria_custos_meio.meio`. */
export type MeioDePagamento = "pix" | "cartao";
export const MEIOS_DE_PAGAMENTO: readonly MeioDePagamento[] = ["pix", "cartao"];

/** `ticketeria_lojas.parcelas_max`: até quantas parcelas o produtor oferece no cartão (1 = só à vista). As faixas de custo cadastradas vão até 6. */
export const PARCELAS_MAXIMAS = 6;

/** Onde está o domínio de e-mail da loja: "sem_dominio" (ainda não escolheu), "aguardando_dns" (criado no provedor, faltam os registros), "verificado" (pode enviar), "falhou". */
export type SituacaoDoRemetente = "sem_dominio" | "aguardando_dns" | "verificado" | "falhou";
export const SITUACOES_DO_REMETENTE: readonly SituacaoDoRemetente[] = ["sem_dominio", "aguardando_dns", "verificado", "falhou"];

/** A assinatura do e-mail (R$ 32,90 por mês no cartão): "nenhuma" (nunca assinou), "pendente" (checkout aberto), "ativa", "inadimplente" (cartão recusou), "cancelada". */
export type AssinaturaDoEmail = "nenhuma" | "pendente" | "ativa" | "inadimplente" | "cancelada";
export const ASSINATURAS_DO_EMAIL: readonly AssinaturaDoEmail[] = ["nenhuma", "pendente", "ativa", "inadimplente", "cancelada"];
