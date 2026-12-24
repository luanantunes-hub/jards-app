import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";
import { CATEGORIAS_DO_INGRESSO, CLASSIFICACOES_INDICATIVAS, CONTAS_DO_RAZAO, MEIOS_DE_PAGAMENTO, QUEM_PAGA_A_TAXA, SITUACOES_DO_PEDIDO, TIPOS_DE_TRANSACAO, TIPOS_DO_CUPOM, SITUACOES_DO_DOMINIO, SITUACOES_DO_EVENTO, SITUACOES_DO_SITE, TEMAS_DO_SITE, ORIGENS_DA_VERSAO, TIPOS_DE_IMAGEM, SITUACOES_DO_REMETENTE, ASSINATURAS_DO_EMAIL } from "../lib/ticketeria/estados";

// lib/ticketeria/banco.ts é o tipo do banco só da Ticketeria, escrito à mão (como lib/producao/banco.ts). Este teste o compara,
// sem banco, com as migrations da Ticketeria: as mesmas tabelas, as mesmas colunas, a mesma anulabilidade, as listas fechadas
// iguais às de lib/ticketeria/estados.ts, e o que a migration da T1 promete (sem DROP; toda função revoga de public e anon).

type Coluna = { nome: string; anulavel: boolean };

async function migrationsDaTicketeria(): Promise<{ nome: string; sql: string }[]> {
  const pasta = "supabase/migrations";
  const nomes = (await readdir(pasta)).filter(nome => /_ticketeria_(lojas_site|eventos|catalogo|pagamentos|custo_do_meio|custo_real_do_pagamento|validacao_de_saque|chave_da_subconta|saque_por_conta_bancaria|troca_de_conta_de_saque|ingressos_emitidos|reembolsos|reembolso_reabrir|porta|aceite_dos_termos|cupons|lista_de_espera|assentos_mapa|assentos_compra|assentos_porta|assentos_tipo|layout_do_mapa|lugares_reservados|porta_melhor|origem_das_vendas|porta_equipe|aceite_de_novidades|acoes_de_divulgacao|saidas_e_envios|chave_publica|bilheteiros|conexoes_de_midia|google_ads|webhooks|preco_por_sessao|preco_dinamico|ga4|site_tema|historico_importado|site_versoes|site_imagens|modelo_resultado|modelo_controles|evento_slug|reembolso_pela_pagina|contatos_importados|site_aparencia|envios_whatsapp|envios_eventos|envios_fila|remetentes|meia_e_desconto|canais_da_loja|salas|setores_nome_por_sala|comecar|modelo_atraso|campanhas|avisar_pelo_servidor|evento_artista|imprensa_e_efeito_total|imprensa_monitorada|publico_comparacao|planta_da_sala|planta_fundo|planta_areas|grupos_do_mapa|salvar_desenho_da_sala|visualizacoes|pagina_de_compra|porta_em_blocos|pixels_da_loja|perguntas_na_compra|transferir_ingresso|transferir_ingresso_porta|duplicar_evento|duplicar_evento_setor_arquivado|apagar_dados_da_pessoa|conteudos)\.sql$/.test(nome)).sort();
  return Promise.all(nomes.map(async nome => ({ nome, sql: await readFile(`${pasta}/${nome}`, "utf8") })));
}

function tabelasDoSql(sql: string): Map<string, Coluna[]> {
  const tabelas = new Map<string, Coluna[]>();
  for (const achado of sql.matchAll(/create table if not exists public\.(ticketeria_\w+) \(\n([\s\S]*?)\n\);/g)) {
    const colunas = achado[2].split("\n").map(linha => linha.trim()).filter(linha => linha !== "" && !linha.startsWith("constraint "))
      .map(linha => ({ nome: linha.split(" ")[0], anulavel: !/\bnot null\b/.test(linha) && !/\bprimary key\b/.test(linha) }));
    tabelas.set(achado[1], colunas);
  }
  // As colunas que migrations posteriores acrescentam (`alter table ... add column if not exists`), na ordem das migrations.
  for (const achado of sql.matchAll(/^alter table public\.(ticketeria_\w+) add column if not exists (\w+) ([^;\n]*);/gm)) {
    const colunas = tabelas.get(achado[1]);
    assert.ok(colunas, `alter table de ${achado[1]}, que nenhuma migration criou`);
    if (!colunas.some(coluna => coluna.nome === achado[2])) colunas.push({ nome: achado[2], anulavel: !/\bnot null\b/.test(achado[3]) });
  }
  // `alter column ... set not null`, depois de preencher a coluna que entrou anulável (a sala dos setores e das sessões).
  for (const achado of sql.matchAll(/^alter table public\.(ticketeria_\w+) alter column (\w+) set not null;/gm)) {
    const coluna = tabelas.get(achado[1])?.find(item => item.nome === achado[2]);
    assert.ok(coluna, `set not null de ${achado[1]}.${achado[2]}, que nenhuma migration criou`);
    coluna.anulavel = false;
  }
  return tabelas;
}

function tabelasDoTipo(ts: string): Map<string, Coluna[]> {
  const tabelas = new Map<string, Coluna[]>();
  for (const achado of ts.matchAll(/^ {6}(ticketeria_\w+): \{\n {8}Row: \{\n([\s\S]*?)\n {8}\};/gm)) {
    tabelas.set(achado[1], achado[2].split("\n").map(linha => {
      const m = /^\s+(\w+): (.+);$/.exec(linha);
      assert.ok(m, `linha que o teste não entende em ${achado[1]}: ${linha}`);
      return { nome: m[1], anulavel: / \| null$/.test(m[2]) };
    }));
  }
  return tabelas;
}

test("lib/ticketeria/banco.ts tem as tabelas e as colunas da migration, com a mesma anulabilidade", async () => {
  const migrations = await migrationsDaTicketeria();
  assert.equal(migrations.length, 79, "achou as migrations da T1 a T5, a do custo real, a do cadeado, a da chave da subconta, a da conta de saques, a da troca dela a dos ingressos emitidos a dos reembolsos, a de reabrir um reembolso, a da porta, a do aceite dos termos, a dos cupons, a da lista de espera a do mapa dos assentos a da compra com lugares, a do lugar na porta a da porta melhor, a da origem das vendas e a do link da equipe e a das ações de divulgação e a das contas da bilheteria e a da chave pública e a das conexões de mídia e a do Google Ads e a do GA4 e a do histórico importado e a do resultado do modelo e a do endereço do evento e a do reembolso pela página e a dos controles do modelo e a da aparência do site e a do envio por WhatsApp e a dos eventos dos e-mails de divulgação e a da fila dos envios e a da meia como desconto da inteira e a dos canais da loja e a das salas e a do nome do setor por sala e a do Começar (o perfil da loja) e a da planta da sala e a do fundo da planta e a das áreas em pé e a das mesas e camarotes e a do salvar o desenho da sala e a das visualizações do Início e a da página de compra e a da porta em blocos e a dos pixels da loja e a das perguntas na compra e as duas de passar o ingresso e as duas de duplicar evento e a de apagar os dados de quem comprou");
  const doSql = tabelasDoSql(migrations.map(m => m.sql).join("\n"));
  const doTipo = tabelasDoTipo(await readFile("lib/ticketeria/banco.ts", "utf8"));
  assert.deepEqual([...doTipo.keys()].sort(), [...doSql.keys()].sort(), "as mesmas tabelas");
  assert.deepEqual([...doSql.keys()].sort(), ["ticketeria_acoes_divulgacao", "ticketeria_anonimizacoes", "ticketeria_assentos", "ticketeria_bilheteiros", "ticketeria_campanhas", "ticketeria_campanhas_diaria", "ticketeria_chaves_publicas", "ticketeria_conexoes_midia", "ticketeria_contas_asaas", "ticketeria_contatos_importados", "ticketeria_conteudo_itens", "ticketeria_conteudos", "ticketeria_cupons", "ticketeria_custos_meio", "ticketeria_datas_de_pico", "ticketeria_envio_comparacao", "ticketeria_envio_destinatarios", "ticketeria_envios", "ticketeria_espera", "ticketeria_eventos", "ticketeria_historico_gasto", "ticketeria_historico_vendas", "ticketeria_importacoes", "ticketeria_imprensa_achados", "ticketeria_ingressos", "ticketeria_ingressos_emitidos", "ticketeria_locais", "ticketeria_lojas", "ticketeria_lotes", "ticketeria_midia_diaria", "ticketeria_mmm_canais", "ticketeria_mmm_execucoes", "ticketeria_notificacoes_provedor", "ticketeria_partidas", "ticketeria_pedido_assentos", "ticketeria_pedido_itens", "ticketeria_pedidos", "ticketeria_picos_descartados", "ticketeria_porta_desfeitas", "ticketeria_porta_links", "ticketeria_preco_dinamico", "ticketeria_preco_dinamico_estado", "ticketeria_preco_dinamico_historico", "ticketeria_precos_da_sessao", "ticketeria_precos_historico", "ticketeria_preferencias", "ticketeria_reembolso_links", "ticketeria_reembolsos", "ticketeria_remetentes", "ticketeria_saidas", "ticketeria_salas", "ticketeria_sessoes", "ticketeria_setores", "ticketeria_site_dominios", "ticketeria_site_imagens", "ticketeria_site_paginas", "ticketeria_site_versoes", "ticketeria_sites", "ticketeria_taxas", "ticketeria_transacoes", "ticketeria_transferencias_autorizadas", "ticketeria_trocas_de_conta", "ticketeria_validacoes_saque", "ticketeria_veiculos_acompanhados", "ticketeria_visitas_diarias", "ticketeria_visualizacoes", "ticketeria_webhook_entregas", "ticketeria_webhooks"]);
  const porNome = (colunas: Coluna[] | undefined) => [...(colunas ?? [])].sort((x, y) => x.nome.localeCompare(y.nome));
  for (const [tabela, colunas] of doSql) assert.deepEqual(porNome(doTipo.get(tabela)), porNome(colunas), `colunas de ${tabela}`);
});

test("as listas fechadas do banco são as de lib/ticketeria/estados.ts", async () => {
  const sql = (await migrationsDaTicketeria()).map(m => m.sql).join("\n");
  const lista = (restricao: string, coluna = "situacao") => {
    const m = new RegExp(`constraint ${restricao} check \\((?:${coluna} is null or )?${coluna} in \\(([^)]*)\\)\\)`).exec(sql);
    assert.ok(m, restricao);
    return [...m[1].matchAll(/'([^']*)'/g)].map(x => x[1]);
  };
  assert.deepEqual(lista("ticketeria_sites_situacao_check"), [...SITUACOES_DO_SITE]);
  assert.deepEqual(lista("ticketeria_sites_tema_check", "tema"), [...TEMAS_DO_SITE]);
  assert.deepEqual(lista("ticketeria_site_versoes_origem_check", "origem"), [...ORIGENS_DA_VERSAO]);
  assert.deepEqual(lista("ticketeria_site_imagens_tipo_check", "tipo"), [...TIPOS_DE_IMAGEM]);
  assert.deepEqual(lista("ticketeria_site_dominios_situacao_check"), [...SITUACOES_DO_DOMINIO]);
  assert.deepEqual(lista("ticketeria_eventos_situacao_check"), [...SITUACOES_DO_EVENTO]);
  assert.deepEqual(lista("ticketeria_eventos_classificacao_check", "classificacao"), [...CLASSIFICACOES_INDICATIVAS]);
  assert.deepEqual(lista("ticketeria_ingressos_categoria_check", "categoria"), [...CATEGORIAS_DO_INGRESSO]);
  assert.deepEqual(lista("ticketeria_pedidos_situacao_check"), [...SITUACOES_DO_PEDIDO]);
  assert.deepEqual(lista("ticketeria_taxas_quem_paga_check", "quem_paga"), [...QUEM_PAGA_A_TAXA]);
  assert.deepEqual(lista("ticketeria_pedidos_quem_paga_check", "quem_paga_taxa"), [...QUEM_PAGA_A_TAXA]);
  assert.deepEqual(lista("ticketeria_transacoes_tipo_check", "tipo"), [...TIPOS_DE_TRANSACAO]);
  assert.deepEqual(lista("ticketeria_partidas_conta_check", "conta"), [...CONTAS_DO_RAZAO]);
  assert.deepEqual(lista("ticketeria_cupons_tipo_check", "tipo"), [...TIPOS_DO_CUPOM]);
  assert.deepEqual(lista("ticketeria_custos_meio_meio_check", "meio"), [...MEIOS_DE_PAGAMENTO]);
  assert.deepEqual(lista("ticketeria_pedidos_meio_check", "meio"), [...MEIOS_DE_PAGAMENTO]);
  assert.deepEqual(lista("ticketeria_remetentes_situacao_check"), [...SITUACOES_DO_REMETENTE]);
  assert.deepEqual(lista("ticketeria_remetentes_assinatura_check", "assinatura"), [...ASSINATURAS_DO_EMAIL]);
});

test("as migrations da loja, do site e dos eventos não apagam nada e toda função revoga de public e anon", async () => {
  for (const migration of await migrationsDaTicketeria()) {
  // A única restrição que uma migration da Ticketeria pode trocar: a lista de provedores de mídia (recriada na mesma migration, com mais um provedor).
  const semComentarios = migration.sql.replace(/--.*$/gm, "").replace(/alter table public\.ticketeria_conexoes_midia drop constraint ticketeria_conexoes_midia_provedor_check;/g, "");
  // As únicas exceções: trocar a regra (check) do canal dos envios e a da situação dos destinatários, que não apagam dado.
  assert.doesNotMatch(semComentarios.replace(/alter table public\.ticketeria_envios drop constraint if exists ticketeria_envios_canal_check;/g, "").replace(/alter table public\.ticketeria_envio_destinatarios drop constraint if exists ticketeria_envio_destinatarios_situacao_check;/g, "").replace(/alter table public\.ticketeria_setores drop constraint if exists ticketeria_setores_nome_key;/g, ""), /\bdrop\s+(table|function|policy|trigger|column|constraint)\b/i, "sem DROP");
  const funcoes = [...semComentarios.matchAll(/create or replace function public\.(\w+)\(([^)]*)\)/g)].map(m => m[1]);
  assert.ok(funcoes.length >= 1 || !/create (or replace )?function/i.test(semComentarios), `${migration.nome}: leu as funções (migration só de coluna não tem função)`);
  for (const funcao of funcoes) assert.match(semComentarios, new RegExp(`revoke execute on function public\\.${funcao}\\([^)]*\\) from public, anon`), `${funcao} revoga de public e anon`);
  assert.doesNotMatch(semComentarios, /grant [^;]*delete[^;]* on public\.ticketeria_lojas\b/, "a loja não se apaga pelo navegador");
  if (migration.nome.endsWith("_ticketeria_lojas_site.sql")) assert.match(semComentarios, /grant select on public\.ticketeria_site_dominios to authenticated;/, "o navegador só lê os domínios");
  }
});

test("a migration que tira os ingressos da Produção apaga só o que é de site, plateia, convidados, porta e borderô", async () => {
  const pasta = "supabase/migrations";
  const nome = (await readdir(pasta)).find(arquivo => /_producao_sem_ingressos\.sql$/.test(arquivo));
  assert.ok(nome, "achou a migration");
  const sql = (await readFile(`${pasta}/${nome}`, "utf8")).replace(/--.*$/gm, "");
  const apagadas = [...sql.matchAll(/drop (table|function) if exists public\.(\w+)/g)].map(m => m[2]);
  assert.equal(apagadas.length, 34, "14 tabelas e 20 funções");
  for (const objeto of apagadas) assert.match(objeto, /^(producao|fn_producao)_(site|credencia|convidad|porta|setor|bordero)/, `${objeto} é de ingresso ou do site`);
  assert.doesNotMatch(sql, /\bcascade\b/i, "sem cascade: o que dependesse delas faria o drop falhar em voz alta");
});
