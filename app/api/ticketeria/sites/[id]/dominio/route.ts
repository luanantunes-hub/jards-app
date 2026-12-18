// /api/ticketeria/sites/{id}/dominio (desenho da PD12.1b, na Ticketeria desde a T1): o domínio da pessoa no site da loja.
//
//   POST   { dominio }  cadastra o domínio no site (e no projeto da Vercel) e devolve os registros de DNS a criar
//   PUT    { id }       confere o DNS e a posse; se estiver tudo certo, o domínio fica ativo e o site abre nele
//   DELETE { id }       tira o domínio do site e da Vercel
//
// Quem chama precisa editar a Ticketeria da organização do site (as regras do banco valem na leitura do site). A escrita na tabela de
// domínios é só aqui, com a chave de serviço: o navegador não escreve nela. O domínio só vira ativo com as três provas juntas: a
// Vercel o verificou, o DNS aponta para ela, e o TXT de posse com o código está no DNS (sem a posse, ninguém publica um site
// no domínio de outra pessoa só por cadastrá-lo primeiro). O .com comprado pelo Jards (compra_id) já tem a posse provada e não se
// tira por aqui: para deixar de usar, a pessoa para a renovação (rota ./compra).

import { randomBytes } from "node:crypto";
import type { NextRequest } from "next/server";
import { autorizarSite, corpoDe, ehUuid } from "@/lib/ticketeria/autorizar-site";
import { conferirDominioDoSite } from "@/lib/ticketeria/dominio-compra-servidor";
import { resposta } from "@/lib/ticketeria/pagamento/autorizar-loja";
import { lerDominio, registrosDeDns } from "@/lib/ticketeria/site";
import { cadastrarDominioNaVercel, configDaVercel, removerDominioDaVercel, situacaoNaVercel } from "@/lib/ticketeria/vercel-dominios";

const autorizar = (_req: NextRequest, rota: { params: Promise<{ id: string }> }) => autorizarSite(rota, { chave: "site-dominio", max: 20 });
export async function POST(req: NextRequest, rota: { params: Promise<{ id: string }> }) {
  const auth = await autorizar(req, rota);
  if ("erro" in auth) return auth.erro;
  const { site, user, admin } = auth;
  const leitura = lerDominio(String((await corpoDe(req)).dominio ?? ""));
  if (!leitura.ok) return resposta({ error: leitura.erro }, 422);
  const config = configDaVercel();
  if (!config) return resposta({ error: "nao_configurado", mensagem: "A conexão de domínios ainda não foi configurada no servidor do Jards. Fale com o suporte." }, 503);

  const { data: existente } = await admin.from("ticketeria_site_dominios").select("id, site_id, situacao, token_verificacao").eq("dominio", leitura.dominio).maybeSingle();
  if (existente && existente.site_id === site.id) return resposta({ id: existente.id, dominio: leitura.dominio, situacao: existente.situacao, token: existente.token_verificacao, registros: registrosDeDns(leitura.dominio, existente.token_verificacao) });
  if (existente?.situacao === "ativo") return resposta({ error: "Este domínio já está em uso por outro site." }, 409);
  const { data: compraViva } = await admin.from("ticketeria_dominio_compras").select("site_id").eq("dominio", leitura.dominio).in("situacao", ["cobrando", "registrando", "ativo"]).maybeSingle();
  if (compraViva && compraViva.site_id !== site.id) return resposta({ error: "Este domínio já está em uso por outro site." }, 409);
  // Um cadastro que nunca ficou ativo não dá direito ao domínio: quem prova a posse primeiro, fica com ele.
  if (existente) await admin.from("ticketeria_site_dominios").delete().eq("id", existente.id);

  const cadastro = await cadastrarDominioNaVercel(config, leitura.dominio);
  if (!cadastro.ok) return resposta({ error: cadastro.erro }, 502);
  const token = randomBytes(16).toString("hex");
  const { data: criado, error } = await admin.from("ticketeria_site_dominios")
    .insert({ organization_id: site.organization_id, site_id: site.id, dominio: leitura.dominio, situacao: "aguardando", token_verificacao: token, criado_por: user.id })
    .select("id").single();
  if (error || !criado) return resposta({ error: "Não foi possível guardar o domínio. Tente de novo." }, 500);
  const estado = await situacaoNaVercel(config, leitura.dominio).catch(() => null);
  return resposta({ id: criado.id, dominio: leitura.dominio, situacao: "aguardando", token, registros: registrosDeDns(leitura.dominio, token, estado?.apontar) }, 201);
}

export async function PUT(req: NextRequest, rota: { params: Promise<{ id: string }> }) {
  const auth = await autorizar(req, rota);
  if ("erro" in auth) return auth.erro;
  const { site, admin } = auth;
  const id = String((await corpoDe(req)).id ?? "");
  if (!ehUuid(id)) return resposta({ error: "dominio_invalido" }, 400);
  const config = configDaVercel();
  if (!config) return resposta({ error: "nao_configurado", mensagem: "A conexão de domínios ainda não foi configurada no servidor do Jards. Fale com o suporte." }, 503);
  const { data: registro } = await admin.from("ticketeria_site_dominios").select("id, dominio, token_verificacao, compra_id").eq("id", id).eq("site_id", site.id).maybeSingle();
  if (!registro) return resposta({ error: "dominio_nao_encontrado" }, 404);

  const conferido = await conferirDominioDoSite(auth.servico, config, registro);
  return resposta({ id: registro.id, dominio: registro.dominio, situacao: conferido.situacao, pendencias: conferido.pendencias, registros: registrosDeDns(registro.dominio, registro.token_verificacao, conferido.apontar) });
}

export async function DELETE(req: NextRequest, rota: { params: Promise<{ id: string }> }) {
  const auth = await autorizar(req, rota);
  if ("erro" in auth) return auth.erro;
  const { site, admin } = auth;
  const id = String((await corpoDe(req)).id ?? "");
  if (!ehUuid(id)) return resposta({ error: "dominio_invalido" }, 400);
  const { data: registro } = await admin.from("ticketeria_site_dominios").select("id, dominio, compra_id").eq("id", id).eq("site_id", site.id).maybeSingle();
  if (!registro) return resposta({ error: "dominio_nao_encontrado" }, 404);
  if (registro.compra_id) return resposta({ error: "dominio_comprado", mensagem: "Este domínio foi comprado pelo Jards. Para deixar de usar, pare a renovação." }, 409);
  const config = configDaVercel();
  if (config && !(await removerDominioDaVercel(config, registro.dominio))) return resposta({ error: "Não foi possível tirar o domínio do servidor agora. Tente de novo." }, 502);
  await admin.from("ticketeria_site_dominios").delete().eq("id", registro.id);
  return resposta({ ok: true });
}
