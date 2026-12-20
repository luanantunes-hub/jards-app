import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { mensagemDoErroDoEvento } from "../lib/ticketeria/eventos";

// Duplicar evento: a cópia é um rascunho com os ingressos e os preços, sem sessões nem vendas, e só quem pode editar duplica.
const pasta = join(__dirname, "..", "supabase", "migrations");
const ultima = () => {
  const nome = readdirSync(pasta).filter(f => /_ticketeria_duplicar_evento(_setor_arquivado)?\.sql$/.test(f)).sort().at(-1)!;
  return readFileSync(join(pasta, nome), "utf8").replace(/--.*$/gm, "");
};

test("duplicar evento: roda com a permissão de quem chama e só o app logado chama", () => {
  const sql = ultima();
  assert.match(sql, /security invoker/);
  assert.doesNotMatch(sql, /security definer/);
  assert.match(sql, /revoke execute on function public\.fn_ticketeria_duplicar_evento\(uuid\) from public, anon;/);
});

test("duplicar evento: a cópia nasce em rascunho, com (cópia) no título e sem endereço repetido", () => {
  const sql = ultima();
  assert.match(sql, /' \(cópia\)', .*'rascunho', auth\.uid\(\)/);
  // O endereço (slug) fica para o banco escolher um livre: nunca copia o do original.
  assert.doesNotMatch(sql, /v_e\.slug/);
  // Cabe no limite de 200 letras do título mesmo com o " (cópia)".
  assert.match(sql, /left\(btrim\(v_e\.titulo\), 191\)/);
});

test("duplicar evento: copia ingressos e lotes, mas não sessões, vendas, cupons nem as janelas de venda", () => {
  const sql = ultima();
  assert.match(sql, /insert into public\.ticketeria_ingressos/);
  assert.match(sql, /insert into public\.ticketeria_lotes \(organization_id, ingresso_id, nome, ordem, preco_centavos, quantidade\)/);
  assert.doesNotMatch(sql, /vendas_inicio|vendas_fim/);
  assert.doesNotMatch(sql, /ticketeria_sessoes|ticketeria_pedidos|ticketeria_cupons|ticketeria_preco_dinamico/);
  // Os lotes espelhados da meia não são copiados à mão: o banco refaz a partir da inteira.
  assert.match(sql, /l\.espelho_de is null/);
  // A meia aponta para a inteira NOVA, e as meias vêm depois das inteiras.
  assert.match(sql, /v_mapa->>\(v_i\.meia_de::text\)/);
  assert.match(sql, /order by \(i\.meia_de is not null\)/);
  // Ingresso arquivado, ou de setor arquivado, fica de fora (senão o banco recusaria a cópia inteira).
  assert.match(sql, /not i\.arquivado/);
  assert.match(sql, /ticketeria_setores st where st\.id = i\.setor_id and not st\.arquivado/);
});

test("duplicar evento: o botão está na página do evento e abre a cópia", () => {
  const pagina = readFileSync(join(__dirname, "..", "app", "(dashboard)", "ingressos", "eventos", "[id]", "page.tsx"), "utf8");
  assert.match(pagina, /rpc\("fn_ticketeria_duplicar_evento", \{ p_evento: evento\.id \}\)/);
  assert.match(pagina, /router\.push\(`\/ingressos\/eventos\/\$\{data\}`\)/);
  assert.match(pagina, /<Copy size=\{13\} aria-hidden="true" className="mr-1\.5" \/> Duplicar<\/button>/);
  assert.equal(mensagemDoErroDoEvento({ message: "evento_nao_encontrado" }), "Evento não encontrado. Ele pode ter sido apagado ou você não tem acesso.");
});
