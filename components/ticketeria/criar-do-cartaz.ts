import { createClient } from "@/lib/supabase/client";
import { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import { nomeDaMeia, nomeDoProximoLote } from "@/lib/ticketeria/catalogo";
import { chaveDoLugar, chaveDoSetor, fusoDoEstado, planoDoEvento, type Casa, type EventoLido } from "@/lib/ticketeria/cartaz";
import { lerEvento, lerLocal, lerSessao, mensagemDoErroDoEvento } from "@/lib/ticketeria/eventos";
import { salaDaSessao } from "@/lib/ticketeria/salas";
import { garantirLoja } from "@/components/ticketeria/FolhasDosEventos";
import { horaDoFim } from "@/components/ticketeria/RascunhoDoEvento";

class Parou extends Error {}
type Resposta = { error: { code?: string; message?: string } | null };

/**
 * Grava os eventos conferidos do cartaz, em rascunho: o espaço novo, os setores, o evento, as sessões e os ingressos. É tudo ou nada: se uma parte não entra, o que já
 * tinha entrado sai, para a pessoa não achar metade de um evento depois.
 */
export async function criarDoCartaz(eventos: readonly EventoLido[], casa: Casa, imagem: string, { organizationId, nomeDaOrganizacao }: { organizationId: string; nomeDaOrganizacao: string }): Promise<{ eventos: string[] } | { erro: string }> {
  const t = clienteDaTicketeria(createClient());
  const loja = await garantirLoja(t, organizationId, nomeDaOrganizacao);
  if (typeof loja !== "string") return loja;
  // Na volta, primeiro os eventos (levam sessões e ingressos), depois os setores e por fim os espaços: um segura o outro no banco.
  const criados: string[] = [], setoresNovos: string[] = [], espacosNovos: string[] = [];
  const certo = <T extends Resposta>(r: T): T => { if (r.error) throw new Parou(mensagemDoErroDoEvento(r.error)); return r; };
  const espacos = new Map<string, { id: string; fuso: string }>(), setores = new Map<string, string>();
  try {
    for (const e of eventos) {
      const plano = planoDoEvento(e, casa);
      const lido = lerEvento({ titulo: e.titulo, descricao: e.descricao, imagem, classificacao: e.classificacao ?? "", artista: e.artista });
      if (!lido.ok) throw new Parou(lido.erro);
      // O espaço: o cadastrado, ou um novo (uma vez só, mesmo citado por vários eventos).
      const chave = chaveDoLugar(e.lugar), conhecido = casa.espacos.find(x => x.id === e.lugar.id);
      let espaco = conhecido ? { id: conhecido.id, fuso: conhecido.fuso } : espacos.get(chave);
      if (!espaco && e.lugar.nome && (plano.sessoes.length || plano.ingressos.length)) {
        const l = lerLocal({ nome: e.lugar.nome, endereco: e.lugar.endereco, cidade: e.lugar.cidade, uf: e.lugar.uf, fuso: fusoDoEstado(e.lugar.uf) });
        if (!l.ok) throw new Parou(l.erro);
        const novo = certo(await t.from("ticketeria_locais").insert({ organization_id: organizationId, loja_id: loja, ...l.valor }).select("id, fuso").single()).data!;
        espacosNovos.push(novo.id);
        espaco = novo;
        espacos.set(chave, novo);
      }
      const evento = certo(await t.from("ticketeria_eventos").insert({ organization_id: organizationId, loja_id: loja, ...lido.valor }).select("id").single()).data!.id;
      criados.push(evento);
      if (!espaco) continue;
      const sala = conhecido ? salaDaSessao(casa.salas, conhecido.id, e.lugar.sala) : "", daSala = sala ? { sala_id: sala } : {}, { id: local, fuso } = espaco;
      const linhas = plano.sessoes.map(s => {
        const l = lerSessao({ dia: s.dia, hora: s.hora, fim: e.duracao ? horaDoFim(s.hora, e.duracao) : "", portas: "" }, fuso);
        if (!l.ok) throw new Parou(l.erro);
        return { organization_id: organizationId, evento_id: evento, local_id: local, ...daSala, ...l.valor };
      });
      if (linhas.length) certo(await t.from("ticketeria_sessoes").insert(linhas));
      let ordem = 0;
      for (const p of plano.ingressos) {
        const nomeDoSetor = "nome" in p.setor ? p.setor.nome : "";
        let setor = "id" in p.setor ? p.setor.id : setores.get(`${local} ${chaveDoSetor(nomeDoSetor)}`);
        if (!setor) {
          const novo = certo(await t.from("ticketeria_setores").insert({ organization_id: organizationId, local_id: local, ...daSala, nome: nomeDoSetor, lugares: p.lugares }).select("id").single()).data!.id;
          setoresNovos.push(novo);
          setores.set(`${local} ${chaveDoSetor(nomeDoSetor)}`, novo);
          setor = novo;
        }
        const gratis = p.centavos === 0, base = { organization_id: organizationId, evento_id: evento, setor_id: setor };
        const inteira = certo(await t.from("ticketeria_ingressos").insert({ ...base, nome: gratis ? "Gratuito" : "Inteira", categoria: gratis ? "gratuito" : "inteira", ordem: ordem++ }).select("id").single()).data!.id;
        certo(await t.from("ticketeria_lotes").insert({ organization_id: organizationId, ingresso_id: inteira, ordem: 0, nome: nomeDoProximoLote(0), preco_centavos: p.centavos, quantidade: p.lugares }));
        // A meia é o desconto da inteira: o banco espelha o lote.
        if (p.meia && !gratis) certo(await t.from("ticketeria_ingressos").insert({ ...base, nome: nomeDaMeia("Inteira"), categoria: "meia", ordem: ordem++, meia_de: inteira }));
      }
    }
    return { eventos: criados };
  } catch (erro) {
    let sobrou = false;
    for (const [tabela, ids] of [["ticketeria_eventos", criados], ["ticketeria_setores", setoresNovos], ["ticketeria_locais", espacosNovos]] as const) {
      if (!ids.length) continue;
      try { if ((await t.from(tabela).delete().in("id", ids)).error) sobrou = true; } catch { sobrou = true; }
    }
    const motivo = erro instanceof Parou ? erro.message : "Sem conexão.";
    return { erro: `${motivo} ${sobrou ? "Uma parte pode ter ficado na lista: confira antes de tentar de novo." : "Nada foi criado."}` };
  }
}
