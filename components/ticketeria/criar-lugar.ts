import { avisarLugares } from "@/components/ticketeria/lugares-mudaram";
import { createClient } from "@/lib/supabase/client";
import type { Json } from "@/lib/supabase/types";
import { fusoDoEstado } from "@/lib/ticketeria/cartaz";
import { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import type { SetorDaCasa } from "@/lib/ticketeria/costume-da-casa";
import { distribuirPorSetor, plantaDoDesenho, trocarIdDoSetor } from "@/lib/ticketeria/desenho-da-sala";
import { lerLocal, mensagemDoErroDoEvento } from "@/lib/ticketeria/eventos";
import { desenharLugar, type LugarNovo } from "@/lib/ticketeria/lugar-novo";
import { mensagemDoErroDoMapa, paraSalvar } from "@/lib/ticketeria/mapa";

export type LugarCriado = { id: string; nome: string; fuso: string; sala: string | null; setores: SetorDaCasa[]; /** Tira o lugar, se nada passou a usá-lo. */ desfazer: () => Promise<string | null> };
class Parou extends Error {}

/** Grava o lugar com o que foi contado dele: o espaço, os setores e o desenho. É tudo ou nada: se uma parte não entra, o que já tinha entrado sai. */
export async function criarLugar(organizationId: string, lugar: LugarNovo): Promise<LugarCriado | { erro: string }> {
  const lido = lerLocal({ nome: lugar.nome, endereco: lugar.endereco, cidade: lugar.cidade, uf: lugar.uf, fuso: fusoDoEstado(lugar.uf) });
  if (!lido.ok) return { erro: lido.erro };
  const t = clienteDaTicketeria(createClient()), setores: string[] = [], nascidos: SetorDaCasa[] = [];
  let id: string | null = null;
  const tirar = async (): Promise<boolean> => {
    try {
      if (setores.length && (await t.from("ticketeria_setores").delete().in("id", setores)).error) return false;
      return !id || !(await t.from("ticketeria_locais").delete().eq("id", id)).error;
    } catch { return false; } finally { avisarLugares(); }
  };
  try {
    const loja = await t.from("ticketeria_lojas").select("id").eq("organization_id", organizationId).maybeSingle();
    if (!loja.data) throw new Parou("Não achei a sua bilheteria. Recarregue a página.");
    const local = await t.from("ticketeria_locais").insert({ organization_id: organizationId, loja_id: loja.data.id, ...lido.valor }).select("id, fuso").single();
    if (local.error) throw new Parou(mensagemDoErroDoEvento(local.error));
    id = local.data.id;
    // A sala nasce sozinha com o espaço.
    const sala = (await t.from("ticketeria_salas").select("id").eq("local_id", id).eq("arquivado", false).order("ordem").limit(1)).data?.[0]?.id ?? null;
    const desenhado = desenharLugar(lugar.partes);
    let desenho = desenhado.desenho;
    for (const [ordem, s] of desenhado.setores.entries()) {
      const r = await t.from("ticketeria_setores").insert({ organization_id: organizationId, local_id: id, ...(sala ? { sala_id: sala } : {}), nome: s.nome, lugares: s.lugares, ordem }).select("id").single();
      if (r.error) throw new Parou(`${s.nome} não entrou: ${mensagemDoErroDoEvento(r.error)}`);
      setores.push(r.data.id);
      nascidos.push({ id: r.data.id, local_id: id, sala_id: sala, nome: s.nome, lugares: s.lugares, arquivado: false });
      desenho = trocarIdDoSetor(desenho, s.id, r.data.id);
    }
    // Uma área só, sem lugar marcado, não precisa de mapa: o comprador não teria o que escolher nele.
    if (sala && (desenho.blocos.length || desenho.areas.length > 1)) {
      const { error } = await t.rpc("fn_ticketeria_salvar_desenho_da_sala", {
        p_sala: sala, p_setores: distribuirPorSetor(desenho).map(p => ({ setor: p.setor, corredor: true, layout: p.layout, fileiras: paraSalvar(p.fileiras) })) as unknown as Json, p_planta: plantaDoDesenho(desenho) as unknown as Json,
      });
      if (error) throw new Parou(mensagemDoErroDoMapa(error));
    }
    avisarLugares();
    return { id, nome: lido.valor.nome, fuso: local.data.fuso, sala, setores: nascidos, desfazer: async () => ((await tirar()) ? null : `${lido.valor.nome} já está em uso e ficou nos seus espaços.`) };
  } catch (erro) {
    const saiu = await tirar();
    return { erro: `${erro instanceof Parou ? erro.message : "Sem conexão."} ${saiu ? "Nada foi criado: o que você contou continua aqui." : "Uma parte pode ter ficado nos seus espaços: confira antes de tentar de novo."}` };
  }
}
