"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { avisouTeto } from "@/components/ticketeria/TetoDaIA";
import { createClient } from "@/lib/supabase/client";
import { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import { hojeEmBrasilia } from "@/lib/ticketeria/comecar";
import { MAX_PAGINAS, conferirCartaz, type Casa, type EventoLido } from "@/lib/ticketeria/cartaz";
import type { CartazDaIA } from "@/lib/ticketeria/cartaz-formato";
import { ErroDaImagem, prepararPaginas, type ImagemPreparada } from "@/lib/ticketeria/imagens-navegador";

export type LeituraDoCartaz = { passo: "lendo"; nome: string; foto: string | null } | { passo: "erro"; nome: string; foto: string | null; erro: string }
  | { passo: "lido"; nome: string; foto: string; pagina: ImagemPreparada; arte: boolean; eventos: EventoLido[]; casa: Casa; jaTem: { id: string; titulo: string }[] };

/** Os espaços, as salas e os setores da casa, para achar no cadastro o que o cartaz cita. */
async function lerCasa(organizationId: string): Promise<{ casa: Casa; jaTem: { id: string; titulo: string }[] }> {
  const t = clienteDaTicketeria(createClient());
  const [l, sa, st, ev] = await Promise.all([
    t.from("ticketeria_locais").select("id, nome, cidade, fuso, arquivado").eq("organization_id", organizationId).order("nome"),
    t.from("ticketeria_salas").select("id, local_id, nome, ordem, arquivado").eq("organization_id", organizationId).order("ordem"),
    t.from("ticketeria_setores").select("id, local_id, sala_id, nome, lugares, arquivado").eq("organization_id", organizationId),
    t.from("ticketeria_eventos").select("id, titulo").eq("organization_id", organizationId).neq("situacao", "cancelado"),
  ]);
  for (const r of [l, sa, st, ev]) if (r.error) throw new ErroDaImagem("Não foi possível ler os seus espaços. Tente de novo.");
  return { casa: { espacos: l.data ?? [], salas: sa.data ?? [], setores: st.data ?? [] }, jaTem: ev.data ?? [] };
}

/** Mostrar em vez de descrever: um arquivo escolhido, solto na página ou colado vira os eventos escritos nele, para conferir. Nada é gravado aqui. */
export function useCartaz({ lojaId, organizationId, ligado }: { lojaId: string | null; organizationId: string | null; /** Aceita soltar e colar na página inteira. */ ligado: boolean }) {
  const [leitura, setLeitura] = useState<LeituraDoCartaz | null>(null);
  const [arrastando, setArrastando] = useState(false);
  const ultimo = useRef<File | null>(null), vez = useRef(0), pedido = useRef<AbortController | null>(null), foto = useRef<string | null>(null);
  const soltarFoto = () => { if (foto.current) URL.revokeObjectURL(foto.current); foto.current = null; };

  const fechar = useCallback(() => { vez.current++; pedido.current?.abort(); soltarFoto(); setLeitura(null); }, []);
  useEffect(() => () => { vez.current++; pedido.current?.abort(); soltarFoto(); }, []);

  const ler = useCallback(async (arquivo: File) => {
    if (!lojaId || !organizationId) return;
    const minha = ++vez.current;
    pedido.current?.abort();
    const corta = new AbortController();
    pedido.current = corta;
    ultimo.current = arquivo;
    soltarFoto();
    const nome = arquivo.name, vale = () => minha === vez.current;
    setLeitura({ passo: "lendo", nome, foto: null });
    const parar = (erro: string) => { if (vale()) setLeitura({ passo: "erro", nome, foto: foto.current, erro }); };
    try {
      const paginas = await prepararPaginas(arquivo, MAX_PAGINAS);
      if (!vale()) return;
      foto.current = URL.createObjectURL(paginas[0].blob);
      setLeitura({ passo: "lendo", nome, foto: foto.current });
      const form = new FormData();
      paginas.forEach((p, i) => form.append("pagina", p.blob, `pagina-${i + 1}`));
      const [r, dados] = await Promise.all([fetch(`/api/ticketeria/lojas/${lojaId}/cartaz`, { method: "POST", body: form, signal: corta.signal }), lerCasa(organizationId)]);
      if (!vale()) return;
      const j = r.ok ? ((await r.json()) as { lido?: CartazDaIA; nada?: true; teto?: boolean; aviso?: string }) : { aviso: r.status === 403 ? "Você não pode criar eventos nesta casa." : "Não deu para ler agora. Tente de novo." };
      if (!vale()) return;
      if (avisouTeto(j, "")) { soltarFoto(); setLeitura(null); return; }
      if (j.aviso) { parar(j.aviso); return; }
      const eventos = j.lido ? conferirCartaz(j.lido, dados.casa, hojeEmBrasilia()) : [];
      if (!eventos.length) { parar("Não achei nenhum evento neste arquivo. Mande outro, com o nome e a data à vista."); return; }
      setLeitura({ passo: "lido", nome, foto: foto.current, pagina: paginas[0], arte: eventos.length === 1 && Boolean(j.lido?.e_arte_do_evento), eventos, ...dados });
    } catch (e) {
      parar(e instanceof ErroDaImagem ? e.message : "Sem conexão. Tente de novo.");
    }
  }, [lojaId, organizationId]);

  const tentarDeNovo = useCallback(() => { if (ultimo.current) void ler(ultimo.current); }, [ler]);

  // Soltar o arquivo em qualquer lugar da página, ou colar a imagem.
  useEffect(() => {
    if (!ligado) return;
    let dentro = 0;
    const temArquivo = (e: DragEvent) => Boolean(e.dataTransfer?.types.includes("Files"));
    const entra = (e: DragEvent) => { if (temArquivo(e)) { dentro++; setArrastando(true); } };
    const sai = (e: DragEvent) => { if (temArquivo(e) && --dentro <= 0) { dentro = 0; setArrastando(false); } };
    const sobre = (e: DragEvent) => { if (temArquivo(e)) { e.preventDefault(); if (e.dataTransfer) e.dataTransfer.dropEffect = "copy"; } };
    const solta = (e: DragEvent) => { if (!temArquivo(e)) return; dentro = 0; setArrastando(false); if (e.defaultPrevented) return; e.preventDefault(); const f = e.dataTransfer?.files[0]; if (f) void ler(f); };
    const cola = (e: ClipboardEvent) => { const f = [...(e.clipboardData?.files ?? [])].find(x => x.type.startsWith("image/") || x.type === "application/pdf"); if (f) { e.preventDefault(); void ler(f); } };
    window.addEventListener("dragenter", entra); window.addEventListener("dragleave", sai); window.addEventListener("dragover", sobre); window.addEventListener("drop", solta); window.addEventListener("paste", cola);
    return () => { window.removeEventListener("dragenter", entra); window.removeEventListener("dragleave", sai); window.removeEventListener("dragover", sobre); window.removeEventListener("drop", solta); window.removeEventListener("paste", cola); setArrastando(false); };
  }, [ligado, ler]);

  return { leitura, arrastando, ler, fechar, tentarDeNovo };
}
