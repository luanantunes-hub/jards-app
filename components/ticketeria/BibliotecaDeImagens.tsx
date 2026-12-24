"use client";

import { useEffect, useRef, useState } from "react";
import { Upload, X } from "lucide-react";
import { ConfirmarAqui } from "@/components/ticketeria/ConfirmarAqui";
import { Aviso } from "@/components/ticketeria/FolhasDosEventos";
import { createClient } from "@/lib/supabase/client";
import { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import { ESPACO_DAS_IMAGENS, MAX_IMAGENS_POR_ORGANIZACAO, caminhoDaImagem, descricaoDaImagem, lerImagens, mensagemDoErroDeImagem, nomeDaImagem, type ImagemDaBiblioteca } from "@/lib/ticketeria/imagens";
import { ErroDaImagem, prepararImagem, type ImagemPreparada } from "@/lib/ticketeria/imagens-navegador";

// A biblioteca de imagens da loja, aberta logo abaixo de quem a pediu (Luan, 23/12/2026: sem janelas). Tocar numa imagem a usa na hora; o mesmo lugar envia e apaga.

const LINK = "rounded-xl text-[0.75rem] text-black/55 underline-offset-2 transition hover:text-black/75 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5] disabled:opacity-50";

export const urlDaImagem = (caminho: string) => createClient().storage.from(ESPACO_DAS_IMAGENS).getPublicUrl(caminho).data.publicUrl;

/** Guarda uma imagem já preparada na biblioteca da casa e devolve o endereço dela. Lança ErroDaImagem com a frase para a pessoa. */
export async function guardarNaBiblioteca(organizationId: string, pronta: ImagemPreparada, nomeDoArquivo: string): Promise<string> {
  const id = crypto.randomUUID();
  const caminho = caminhoDaImagem(organizationId, id, pronta.tipo);
  if (!caminho) throw new ErroDaImagem("Não foi possível enviar a imagem. Tente de novo.");
  const cliente = createClient();
  const envio = await cliente.storage.from(ESPACO_DAS_IMAGENS).upload(caminho, pronta.blob, { contentType: pronta.tipo, cacheControl: "31536000", upsert: false });
  if (envio.error) throw new ErroDaImagem(mensagemDoErroDeImagem(envio.error));
  const { data: { user } } = await cliente.auth.getUser();
  const { error } = await clienteDaTicketeria(cliente).from("ticketeria_site_imagens").insert({ id, organization_id: organizationId, caminho, nome: nomeDaImagem(nomeDoArquivo), tipo: pronta.tipo, bytes: pronta.blob.size, largura: pronta.largura, altura: pronta.altura, criado_por: user?.id ?? null });
  if (error) {
    await cliente.storage.from(ESPACO_DAS_IMAGENS).remove([caminho]);
    throw new ErroDaImagem(mensagemDoErroDeImagem(error));
  }
  return urlDaImagem(caminho);
}

export function BibliotecaDeImagens({ organizationId, aoEscolher, onClose, aceitaPdf = false }: { organizationId: string; aoEscolher?: (url: string, nome: string) => void; onClose: () => void; /** Aceita também um PDF (a primeira página vira a imagem): para a planta da sala. */ aceitaPdf?: boolean }) {
  const [imagens, setImagens] = useState<ImagemDaBiblioteca[] | "erro" | null>(null);
  const [arrumando, setArrumando] = useState(false);
  const [trabalhando, setTrabalhando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [versao, setVersao] = useState(0);
  const entrada = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let ativo = true;
    void (async () => {
      const { data, error } = await clienteDaTicketeria(createClient()).from("ticketeria_site_imagens").select("id, caminho, nome, tipo, bytes, largura, altura, created_at").eq("organization_id", organizationId).order("created_at", { ascending: false }).limit(MAX_IMAGENS_POR_ORGANIZACAO);
      if (ativo) setImagens(error ? "erro" : lerImagens(data));
    })();
    return () => { ativo = false; };
  }, [organizationId, versao]);

  async function enviar(arquivo: File) {
    setTrabalhando(true);
    setErro(null);
    try {
      const pronta = await prepararImagem(arquivo, undefined, { aceitaPdf });
      const url = await guardarNaBiblioteca(organizationId, pronta, arquivo.name);
      // Quem envia já quer usar.
      if (aoEscolher) { aoEscolher(url, nomeDaImagem(arquivo.name)); onClose(); return; }
      setVersao(v => v + 1);
    } catch (e) {
      setErro(e instanceof ErroDaImagem ? e.message : "Não foi possível enviar a imagem. Tente de novo.");
    }
    setTrabalhando(false);
  }

  async function apagar(imagem: ImagemDaBiblioteca) {
    setTrabalhando(true);
    setErro(null);
    const cliente = createClient();
    const remocao = await cliente.storage.from(ESPACO_DAS_IMAGENS).remove([imagem.caminho]);
    if (remocao.error) { setErro(mensagemDoErroDeImagem(remocao.error)); setTrabalhando(false); return; }
    const { error } = await clienteDaTicketeria(cliente).from("ticketeria_site_imagens").delete().eq("id", imagem.id);
    setTrabalhando(false);
    if (error) { setErro(mensagemDoErroDeImagem(error)); return; }
    setVersao(v => v + 1);
  }

  const lista = Array.isArray(imagens) ? imagens : [];

  return (
    <section aria-label="Biblioteca de imagens" onKeyDown={e => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } }} className="painel-entra @container mt-2 space-y-3 rounded-xl border border-[#7259B5]/25 bg-[#FBFAFD] p-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="min-w-0 flex-1 text-[0.75rem] text-black/55">{Array.isArray(imagens) ? (lista.length === 0 ? "Nenhuma imagem ainda" : aoEscolher && !arrumando ? "Toque numa imagem para usar" : `${lista.length} de ${MAX_IMAGENS_POR_ORGANIZACAO} imagens`) : ""}</p>
        {lista.length > 0 && <button type="button" onClick={() => setArrumando(v => !v)} disabled={trabalhando} aria-pressed={arrumando} className={LINK}>{arrumando ? "Pronto" : "Apagar imagens"}</button>}
        <button type="button" onClick={() => entrada.current?.click()} disabled={trabalhando || lista.length >= MAX_IMAGENS_POR_ORGANIZACAO} className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#1C0E33] px-3.5 text-[0.75rem] font-normal text-white transition hover:bg-[#2a1748] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5] disabled:opacity-50"><Upload size={13} aria-hidden="true" />{trabalhando ? "Um instante…" : "Enviar imagem"}</button>
        <button type="button" onClick={onClose} aria-label="Fechar a biblioteca" title="Fechar a biblioteca" className="grid size-8 flex-none place-items-center rounded-full text-black/40 transition hover:bg-black/[.05] hover:text-[#282525] focus-visible:outline-2 focus-visible:outline-[#7259B5]"><X size={15} aria-hidden="true" /></button>
        <input ref={entrada} type="file" accept={aceitaPdf ? "image/jpeg,image/png,image/webp,application/pdf" : "image/jpeg,image/png,image/webp"} className="sr-only" aria-label="Escolher o arquivo da imagem" tabIndex={-1} onChange={e => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void enviar(f); }} />
      </div>
      {erro && <Aviso texto={erro} />}
      {imagens === null && <p role="status" className="text-[0.8125rem] text-black/55">Carregando…</p>}
      {imagens === "erro" && <Aviso texto="Não foi possível carregar as imagens. Tente de novo." />}
      {lista.length > 0 && (
        <ul className="grid max-h-80 grid-cols-2 gap-2 overflow-y-auto @xs:grid-cols-3 @xl:grid-cols-5" aria-label="Imagens da loja">
          {lista.map(i => (
            <li key={i.id} className="min-w-0">
              <button type="button" disabled={arrumando || trabalhando || !aoEscolher} onClick={() => { aoEscolher?.(urlDaImagem(i.caminho), i.nome); onClose(); }} aria-label={`Usar ${i.nome}`} className="block w-full rounded-xl border border-black/[.1] bg-white p-1 text-left transition enabled:hover:border-[#7259B5]/60 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#7259B5]">
                {/* eslint-disable-next-line @next/next/no-img-element -- imagem da própria biblioteca (endereço público do armazenamento) */}
                <img src={urlDaImagem(i.caminho)} alt="" loading="lazy" className="h-16 w-full rounded-[0.55rem] bg-black/[.04] object-cover" />
                <span className="mt-1 block truncate text-[0.625rem] text-[#282525]">{i.nome}</span>
                <span className="block truncate text-[0.625rem] text-black/50">{descricaoDaImagem(i)}</span>
              </button>
              {arrumando && <ConfirmarAqui rotulo="Apagar" pergunta="Se ela estiver em algum bloco do site, o bloco fica sem a imagem" sim="Apagar de vez" ocupado={trabalhando} onSim={() => void apagar(i)} className="mt-1 rounded px-1 text-[0.75rem] text-[#B23B3B] underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-[#7259B5]" />}
            </li>
          ))}
        </ul>
      )}
      <p className="text-[0.6875rem] leading-relaxed text-black/50">JPG, PNG{aceitaPdf ? ", PDF" : ""} ou WebP, até 15 MB. O Jards reduz, converte para WebP e tira os dados da foto (como o local onde foi tirada). As imagens são públicas, como no site.</p>
    </section>
  );
}
