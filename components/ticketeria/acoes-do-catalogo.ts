// Grava no banco o que o chat entendeu na aba Ingressos (lib/ticketeria/chat-dos-ingressos.ts), com o "Desfazer" de cada mudança.
// Usado por components/ticketeria/ChatDoEvento.tsx. Apagar um ingresso não tem Desfazer (leva a meia, os lotes, os cupons e a lista
// de espera dele): o chat pede um "sim" antes.

import { createClient } from "@/lib/supabase/client";
import { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import { partesNoFuso, quandoDaSessao } from "@/lib/ticketeria/eventos";
import { ROTULO_DA_CATEGORIA, lerIngresso, lerLote, mensagemDoErroDoCatalogo, nomeDaMeia, nomeDoProximoLote, podeTerMeia, precoParaMostrar, publicoPorPadrao, semPreco } from "@/lib/ticketeria/catalogo";
import type { AcaoDoCatalogo, Momento } from "@/lib/ticketeria/chat-dos-ingressos";
import type { DadosDoCatalogo, IngressoDoCatalogo, LoteDoCatalogo } from "@/components/ticketeria/CatalogoDoEvento";

export type ResultadoDoCatalogo = { texto: string; desfazer?: () => Promise<string | null> } | { aviso: string } | { confirmar: { tipo: "apagar-ingresso"; id: string; nome: string } };

const t = () => clienteDaTicketeria(createClient());
const reais = (centavos: number) => (centavos / 100).toFixed(2).replace(".", ",");
const erro = (e: { code?: string; message?: string } | null) => (e ? mensagemDoErroDoCatalogo(e) : null);

/** O lote como lerLote o lê: os campos de hoje, trocados pelo que a frase pediu. */
function camposDoLote(lote: LoteDoCatalogo | null, fuso: string, muda: { nome?: string; preco?: number; quantidade?: number; inicio?: Momento | null; fim?: Momento | null }) {
  const de = (iso: string | null) => (iso ? partesNoFuso(iso, fuso) : { dia: "", hora: "" });
  const ini = muda.inicio !== undefined ? (muda.inicio ? { dia: muda.inicio.dia, hora: muda.inicio.hora ?? "" } : { dia: "", hora: "" }) : de(lote?.vendas_inicio ?? null);
  const fim = muda.fim !== undefined ? (muda.fim ? { dia: muda.fim.dia, hora: muda.fim.hora ?? "23:59" } : { dia: "", hora: "" }) : de(lote?.vendas_fim ?? null);
  return {
    nome: muda.nome ?? lote?.nome ?? "", preco: reais(muda.preco ?? lote?.preco_centavos ?? 0), quantidade: String(muda.quantidade ?? lote?.quantidade ?? ""),
    inicioDia: ini.dia, inicioHora: ini.hora, fimDia: fim.dia, fimHora: fim.hora,
  };
}

export async function executarNoCatalogo(a: AcaoDoCatalogo, d: DadosDoCatalogo, ctx: { organizationId: string; eventoId: string }): Promise<ResultadoDoCatalogo> {
  const ingressoDe = (id: string) => d.ingressos.find(i => i.id === id) ?? null;
  const setorDe = (id: string) => d.setores.find(s => s.id === id) ?? null;
  const fusoDe = (i: IngressoDoCatalogo) => d.locais.find(l => l.id === setorDe(i.setor_id)?.local_id)?.fuso ?? "America/Sao_Paulo";
  const lotesDe = (id: string) => d.lotes.filter(l => l.ingresso_id === id).sort((x, y) => x.ordem - y.ordem);

  switch (a.tipo) {
    case "novo-ingresso": {
      const setor = setorDe(a.setor);
      const leitura = lerIngresso({ nome: a.nome, categoria: a.categoria, limite: String(a.limite ?? 10), publico: publicoPorPadrao(a.categoria) });
      if (!leitura.ok) return { aviso: leitura.erro };
      const quantidade = a.quantidade ?? setor?.lugares ?? null;
      if (!quantidade) return { aviso: "Diga quantos por sessão: \"200 por sessão\"." };
      const lote = lerLote({ nome: nomeDoProximoLote(0), preco: semPreco(a.categoria) ? "" : reais(a.preco ?? 0), quantidade: String(quantidade), inicioDia: "", inicioHora: "", fimDia: "", fimHora: "" }, a.categoria, "America/Sao_Paulo");
      if (!lote.ok) return { aviso: lote.erro };
      const ordem = d.ingressos.length;
      const criado = await t().from("ticketeria_ingressos").insert({ organization_id: ctx.organizationId, evento_id: ctx.eventoId, setor_id: a.setor, ordem, ...leitura.valor }).select("id").single();
      if (criado.error || !criado.data) return { aviso: erro(criado.error) ?? "Não deu para criar o ingresso." };
      const id = criado.data.id;
      const desfazer = async () => erro((await t().from("ticketeria_ingressos").delete().eq("id", id)).error);
      const l = await t().from("ticketeria_lotes").insert({ organization_id: ctx.organizationId, ingresso_id: id, ordem: 0, ...lote.valor });
      if (l.error) { await desfazer(); return { aviso: erro(l.error)! }; }
      if (a.meia && podeTerMeia(a.categoria)) {
        const m = await t().from("ticketeria_ingressos").insert({ organization_id: ctx.organizationId, evento_id: ctx.eventoId, setor_id: a.setor, nome: nomeDaMeia(leitura.valor.nome), categoria: "meia", ordem: ordem + 1, limite_por_pedido: leitura.valor.limite_por_pedido, publico: leitura.valor.publico, meia_de: id });
        if (m.error) { await desfazer(); return { aviso: erro(m.error)! }; }
      }
      return { texto: `Ingresso novo: ${leitura.valor.nome} na ${setor?.nome ?? "setor"} · ${precoParaMostrar(lote.valor.preco_centavos)} · ${quantidade} por sessão${a.meia ? " · com meia" : ""}`, desfazer };
    }
    case "mudar-ingresso": {
      const i = ingressoDe(a.ingresso);
      if (!i) return { aviso: "Não achei esse ingresso." };
      const leitura = lerIngresso({ nome: a.nome ?? i.nome, categoria: i.categoria, limite: String(a.limite ?? i.limite_por_pedido), publico: a.publico ?? i.publico });
      if (!leitura.ok) return { aviso: leitura.erro };
      const antes = { setor_id: i.setor_id, nome: i.nome, categoria: i.categoria, limite_por_pedido: i.limite_por_pedido, publico: i.publico };
      const { error } = await t().from("ticketeria_ingressos").update({ setor_id: a.setor ?? i.setor_id, ...leitura.valor }).eq("id", i.id);
      if (error) return { aviso: erro(error)! };
      // A meia: criar, tirar do arquivo ou arquivar (o banco espelha os lotes da inteira e a faz seguir o setor, o limite e o público).
      const meia = d.ingressos.find(x => x.meia_de === i.id) ?? null;
      let voltarMeia: (() => Promise<{ error: { code?: string; message?: string } | null }>) | null = null;
      if (a.meia === true && !meia) {
        const m = await t().from("ticketeria_ingressos").insert({ organization_id: ctx.organizationId, evento_id: ctx.eventoId, setor_id: a.setor ?? i.setor_id, nome: nomeDaMeia(leitura.valor.nome), categoria: "meia", ordem: d.ingressos.length, limite_por_pedido: leitura.valor.limite_por_pedido, publico: leitura.valor.publico, meia_de: i.id }).select("id").single();
        if (m.error || !m.data) return { aviso: erro(m.error) ?? "Não deu para pôr a meia." };
        const id = m.data.id;
        voltarMeia = async () => t().from("ticketeria_ingressos").delete().eq("id", id);
      } else if (a.meia !== undefined && meia && meia.arquivado === a.meia) {
        const m = await t().from("ticketeria_ingressos").update({ arquivado: !a.meia }).eq("id", meia.id);
        if (m.error) return { aviso: erro(m.error)! };
        voltarMeia = async () => t().from("ticketeria_ingressos").update({ arquivado: a.meia! }).eq("id", meia.id);
      } else if (a.meia !== undefined && Object.keys(a).length === 3) {
        return { aviso: a.meia ? "Já tem meia." : "Não tem meia." };
      }
      const partes = [
        a.nome ? `nome ${leitura.valor.nome} (antes: ${i.nome})` : null,
        a.limite ? `até ${leitura.valor.limite_por_pedido} por pedido (antes: ${i.limite_por_pedido})` : null,
        a.publico !== undefined ? (a.publico ? "aparece ao público" : "não aparece ao público") : null,
        a.setor ? `na ${setorDe(a.setor)?.nome ?? "setor"} (antes: ${setorDe(i.setor_id)?.nome ?? "—"})` : null,
        a.meia !== undefined ? (a.meia ? "com meia" : "sem meia") : null,
      ].filter(Boolean);
      return {
        texto: `${i.nome}: ${partes.join(" · ")}`,
        desfazer: async () => {
          if (voltarMeia) { const r = await voltarMeia(); if (r.error) return erro(r.error); }
          return erro((await t().from("ticketeria_ingressos").update(antes).eq("id", i.id)).error);
        },
      };
    }
    case "apagar-ingresso": {
      const i = ingressoDe(a.ingresso);
      return i ? { confirmar: { tipo: "apagar-ingresso", id: i.id, nome: i.nome } } : { aviso: "Não achei esse ingresso." };
    }
    case "novo-lote": {
      const i = ingressoDe(a.ingresso);
      if (!i) return { aviso: "Não achei esse ingresso." };
      const anteriores = lotesDe(i.id);
      const ultimo = anteriores[anteriores.length - 1] ?? null;
      const campos = camposDoLote(null, fusoDe(i), {
        nome: a.nome ?? nomeDoProximoLote(anteriores.length), preco: a.preco ?? ultimo?.preco_centavos ?? 0,
        quantidade: a.quantidade ?? ultimo?.quantidade ?? setorDe(i.setor_id)?.lugares, inicio: a.inicio, fim: a.fim,
      });
      const leitura = lerLote(campos, i.categoria, fusoDe(i));
      if (!leitura.ok) return { aviso: leitura.erro };
      const criado = await t().from("ticketeria_lotes").insert({ organization_id: ctx.organizationId, ingresso_id: i.id, ordem: anteriores.length, ...leitura.valor }).select("id").single();
      if (criado.error || !criado.data) return { aviso: erro(criado.error) ?? "Não deu para criar o lote." };
      const id = criado.data.id;
      return { texto: `Lote novo: ${i.nome} · ${leitura.valor.nome} · ${precoParaMostrar(leitura.valor.preco_centavos)} · ${leitura.valor.quantidade} por sessão`, desfazer: async () => erro((await t().from("ticketeria_lotes").delete().eq("id", id)).error) };
    }
    case "mudar-lote": {
      const lote = d.lotes.find(l => l.id === a.lote);
      const i = lote ? ingressoDe(lote.ingresso_id) : null;
      if (!lote || !i) return { aviso: "Não achei esse lote." };
      if (a.preco !== undefined && semPreco(i.categoria) && a.preco > 0) return { aviso: `${ROTULO_DA_CATEGORIA[i.categoria]} não tem preço.` };
      const leitura = lerLote(camposDoLote(lote, fusoDe(i), a), i.categoria, fusoDe(i));
      if (!leitura.ok) return { aviso: leitura.erro };
      const antes = { nome: lote.nome, preco_centavos: lote.preco_centavos, quantidade: lote.quantidade, vendas_inicio: lote.vendas_inicio, vendas_fim: lote.vendas_fim };
      const { error } = await t().from("ticketeria_lotes").update(leitura.valor).eq("id", lote.id);
      if (error) return { aviso: erro(error)! };
      const v = leitura.valor;
      const quando = (iso: string | null) => (iso ? quandoDaSessao(iso, fusoDe(i)) : null);
      const partes = [
        a.nome ? `nome ${v.nome}` : null,
        a.preco !== undefined ? `${precoParaMostrar(v.preco_centavos)} (antes: ${precoParaMostrar(lote.preco_centavos)})` : null,
        a.quantidade !== undefined ? `${v.quantidade} por sessão (antes: ${lote.quantidade})` : null,
        a.inicio !== undefined ? (v.vendas_inicio ? `abre ${quando(v.vendas_inicio)}` : "abre ao publicar") : null,
        a.fim !== undefined ? (v.vendas_fim ? `até ${quando(v.vendas_fim)}` : "até a sessão") : null,
      ].filter(Boolean);
      return { texto: `${i.nome} · ${lote.nome}: ${partes.join(" · ")}`, desfazer: async () => erro((await t().from("ticketeria_lotes").update(antes).eq("id", lote.id)).error) };
    }
    case "apagar-lote": {
      const lote = d.lotes.find(l => l.id === a.lote);
      const i = lote ? ingressoDe(lote.ingresso_id) : null;
      if (!lote || !i) return { aviso: "Não achei esse lote." };
      const precos = d.precos.filter(p => p.lote_id === lote.id);
      const { error } = await t().from("ticketeria_lotes").delete().eq("id", lote.id);
      if (error) return { aviso: erro(error)! };
      return {
        texto: `Apagado: ${i.nome} · ${lote.nome}`,
        desfazer: async () => {
          const r = await t().from("ticketeria_lotes").insert({ organization_id: ctx.organizationId, ingresso_id: i.id, ordem: lote.ordem, nome: lote.nome, preco_centavos: lote.preco_centavos, quantidade: lote.quantidade, vendas_inicio: lote.vendas_inicio, vendas_fim: lote.vendas_fim }).select("id").single();
          if (r.error || !r.data) return erro(r.error) ?? "Não deu para trazer o lote de volta.";
          if (precos.length) { const p = await t().from("ticketeria_precos_da_sessao").insert(precos.map(x => ({ organization_id: ctx.organizationId, sessao_id: x.sessao_id, lote_id: r.data!.id, preco_centavos: x.preco_centavos }))); if (p.error) return erro(p.error); }
          return null;
        },
      };
    }
    case "preco-da-sessao": {
      const lote = d.lotes.find(l => l.id === a.lote);
      const i = lote ? ingressoDe(lote.ingresso_id) : null;
      if (!lote || !i) return { aviso: "Não achei esse lote." };
      if (i.meia_de || semPreco(i.categoria)) return { aviso: "Esse ingresso não tem preço próprio por sessão." };
      const sessao = d.sessoes.find(s => !s.cancelada_em && partesNoFuso(s.inicio, fusoDe(i)).dia === a.dia);
      if (!sessao) return { aviso: "Não há sessão nesse dia." };
      const antigo = d.precos.find(p => p.lote_id === lote.id && p.sessao_id === sessao.id)?.preco_centavos ?? null;
      const gravar = async (preco: number | null) => erro((preco === null
        ? await t().from("ticketeria_precos_da_sessao").delete().eq("sessao_id", sessao.id).eq("lote_id", lote.id)
        : await t().from("ticketeria_precos_da_sessao").upsert({ organization_id: ctx.organizationId, sessao_id: sessao.id, lote_id: lote.id, preco_centavos: preco }, { onConflict: "sessao_id,lote_id" })).error);
      if (a.preco !== null && (a.preco <= 0 || a.preco > 10_000_000)) return { aviso: "Escreva o preço em reais, como 50 ou 25,50." };
      const falhou = await gravar(a.preco);
      if (falhou) return { aviso: falhou };
      const dia = quandoDaSessao(sessao.inicio, fusoDe(i));
      return { texto: a.preco === null ? `${lote.nome} em ${dia}: volta ao preço do lote (${precoParaMostrar(lote.preco_centavos)})` : `${lote.nome} em ${dia}: ${precoParaMostrar(a.preco)} (o lote segue ${precoParaMostrar(lote.preco_centavos)})`, desfazer: () => gravar(antigo) };
    }
  }
}

/** Apagar o ingresso depois do "sim". */
export async function apagarIngresso(id: string): Promise<string | null> {
  return erro((await t().from("ticketeria_ingressos").delete().eq("id", id)).error);
}
