"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ClipboardEvent, type FormEvent, type KeyboardEvent } from "react";
import { Bold, Heading2, Italic, Link2, List, type LucideIcon } from "lucide-react";
import { destinoEscrito, escreverTextoRico, htmlDoTexto, lerDestino, lerTextoRico, partesDoHtml, type No, type Parte } from "@/lib/ticketeria/texto-rico";

const FOCO = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5]";
const NADA = { negrito: false, italico: false, subtitulo: false, lista: false, link: false };
type Estado = typeof NADA;

const rodar = (comando: string, valor?: string) => document.execCommand(comando, false, valor);
const lerCampo = (raiz: Node) => escreverTextoRico(partesDoHtml(raiz as unknown as No));
/** A etiqueta mais próxima em volta do cursor, sem sair do campo. */
const emVolta = (n: Node | null | undefined, raiz: Element, seletor: string) => {
  const e = (n instanceof Element ? n : n?.parentElement)?.closest(seletor) ?? null;
  return e && e !== raiz && raiz.contains(e) ? (e as HTMLElement) : null;
};
/** O que entra no meio de uma linha não abre outro parágrafo. */
const semCapa = (partes: Parte[]) => (partes.length === 1 && partes[0].tipo === "paragrafo" ? htmlDoTexto(partes).replace(/^<p>|<\/p>$/g, "") : htmlDoTexto(partes));

/**
 * O campo de texto do site: a pessoa vê o negrito, o subtítulo e o link como eles saem, e nunca as marcas. O que ela cola do Word, do Google Docs ou de um site entra só com
 * a forma que o site conhece. O valor que entra e sai é o texto de sempre (lib/ticketeria/texto-rico.ts).
 */
export function CampoRico({ id, rotulo, valor, onChange, max, linhas = 6, desabilitado = false, focar = false, placeholder, onKeyDown, className = "text-[0.875rem]" }: {
  id?: string; /** O nome do campo para quem usa leitor de tela. */ rotulo: string; valor: string; onChange: (t: string) => void; max: number; linhas?: number; desabilitado?: boolean; focar?: boolean; placeholder?: string;
  onKeyDown?: (e: KeyboardEvent) => void; className?: string;
}) {
  const campo = useRef<HTMLDivElement>(null), onde = useRef<Range | null>(null), emitido = useRef<string | null>(null);
  const [estado, setEstado] = useState<Estado>(NADA);
  const [link, setLink] = useState<{ endereco: string; tinha: boolean } | null>(null), [erroDoLink, setErroDoLink] = useState(false);

  // O texto de fora (o que estava salvo, a sugestão da IA) entra no campo; o que saiu dele não volta, para o cursor não pular.
  useLayoutEffect(() => {
    if (!campo.current || emitido.current === valor) return;
    emitido.current = valor;
    onde.current = null;
    campo.current.innerHTML = htmlDoTexto(lerTextoRico(valor));
  }, [valor]);
  useEffect(() => {
    if (!focar || !campo.current) return;
    campo.current.focus({ preventScroll: true });
    const s = window.getSelection();
    s?.selectAllChildren(campo.current);
    s?.collapseToEnd();
    // Só ao abrir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  /** Acende os botões do que vale onde está o cursor. */
  const olhar = useCallback(() => {
    const s = window.getSelection(), raiz = campo.current;
    if (!raiz || !s?.rangeCount || !raiz.contains(s.anchorNode) || !raiz.contains(s.focusNode)) return;
    onde.current = s.getRangeAt(0).cloneRange();
    const novo: Estado = { negrito: document.queryCommandState("bold") && !emVolta(s.anchorNode, raiz, "h3"), italico: document.queryCommandState("italic"), subtitulo: emVolta(s.anchorNode, raiz, "h3") !== null, lista: emVolta(s.anchorNode, raiz, "li") !== null, link: emVolta(s.anchorNode, raiz, "a") !== null };
    setEstado(antes => ((Object.keys(novo) as (keyof Estado)[]).every(k => novo[k] === antes[k]) ? antes : novo));
  }, []);
  useEffect(() => {
    document.addEventListener("selectionchange", olhar);
    return () => document.removeEventListener("selectionchange", olhar);
  }, [olhar]);

  const mudou = () => {
    if (!campo.current) return;
    const t = lerCampo(campo.current);
    olhar();
    if (t !== emitido.current) { emitido.current = t; onChange(t); }
  };
  /** Põe o cursor de volta onde estava: escrever o endereço de um link ou tocar num botão tira o foco do texto. */
  function voltar() {
    const raiz = campo.current, s = window.getSelection();
    if (!raiz) return;
    raiz.focus({ preventScroll: true });
    if (onde.current && raiz.contains(onde.current.commonAncestorContainer)) { s?.removeAllRanges(); s?.addRange(onde.current); }
    else { s?.selectAllChildren(raiz); s?.collapseToEnd(); }
    rodar("defaultParagraphSeparator", "p");
    rodar("styleWithCSS", "false");
  }
  function formatar(qual: keyof Estado) {
    voltar();
    if (qual === "negrito") rodar("bold");
    if (qual === "italico") rodar("italic");
    if (qual === "subtitulo") { if (estado.lista) rodar("insertUnorderedList"); rodar("formatBlock", estado.subtitulo ? "<p>" : "<h3>"); }
    if (qual === "lista") { if (estado.subtitulo) rodar("formatBlock", "<p>"); rodar("insertUnorderedList"); }
    mudou();
  }
  function abrirLink() {
    const a = campo.current && emVolta(onde.current?.startContainer, campo.current, "a");
    if (a) { const r = document.createRange(); r.selectNodeContents(a); onde.current = r; }
    setErroDoLink(false);
    setLink({ endereco: a ? destinoEscrito(a.getAttribute("href") ?? "") : "", tinha: Boolean(a) });
  }
  function porLink(e: FormEvent) {
    e.preventDefault();
    e.stopPropagation();
    const destino = lerDestino(link?.endereco ?? "");
    if (!destino) { setErroDoLink(true); return; }
    voltar();
    // Sem palavra escolhida, o próprio endereço vira o texto do link.
    if (window.getSelection()?.isCollapsed) rodar("insertHTML", htmlDoTexto([{ tipo: "paragrafo", trechos: [{ texto: destinoEscrito(destino), link: destino }, { texto: " " }] }]).replace(/^<p>|<\/p>$/g, ""));
    else rodar("createLink", destino);
    setLink(null);
    mudou();
  }
  function tirarLink() { voltar(); rodar("unlink"); setLink(null); mudou(); }

  function colar(e: ClipboardEvent) {
    e.preventDefault();
    const html = e.clipboardData.getData("text/html"), puro = e.clipboardData.getData("text/plain");
    const partes = html ? partesDoHtml(new DOMParser().parseFromString(html, "text/html").body as unknown as No) : lerTextoRico(puro);
    if (partes.length) rodar("insertHTML", semCapa(partes));
    mudou();
  }
  function teclas(e: KeyboardEvent) {
    const comando = e.metaKey || e.ctrlKey, letra = e.key.toLowerCase();
    if (comando && letra === "k") { e.preventDefault(); abrirLink(); return; }
    if (comando && letra === "u") { e.preventDefault(); return; }
    // “- ” no começo de uma linha começa uma lista, como em qualquer editor.
    if (e.key === " " && campo.current && !estado.lista) {
      const s = window.getSelection(), no = s?.anchorNode;
      if (s?.isCollapsed && no?.nodeType === 3 && s.anchorOffset === 1 && /^[-*•]/.test(no.nodeValue ?? "") && !no.previousSibling && no.parentElement?.matches("p,div")) {
        e.preventDefault();
        rodar("delete");
        rodar("insertUnorderedList");
        mudou();
        return;
      }
    }
    onKeyDown?.(e);
  }

  const botoes: [keyof Estado, string, LucideIcon][] = [["negrito", "Negrito", Bold], ["italico", "Itálico", Italic], ["subtitulo", "Subtítulo", Heading2], ["lista", "Lista", List], ["link", "Link", Link2]];
  const sobra = max - valor.length;
  return (
    <div className={`overflow-hidden rounded-xl border border-black/[.12] bg-white transition focus-within:border-[#7259B5]/40 focus-within:ring-2 focus-within:ring-[#7259B5]/10 ${desabilitado ? "opacity-50" : ""}`}>
      <div role="toolbar" aria-label="Forma do texto" className="flex flex-wrap items-center gap-0.5 border-b border-black/[.07] px-1.5 py-1">
        {botoes.map(([qual, nome, Icone]) => (
          <button key={qual} type="button" title={nome} aria-label={nome} aria-pressed={qual === "link" ? undefined : estado[qual]} aria-expanded={qual === "link" ? link !== null : undefined} disabled={desabilitado} onMouseDown={e => e.preventDefault()}
            onClick={() => { if (qual !== "link") formatar(qual); else if (link) setLink(null); else abrirLink(); }}
            className={`grid size-9 place-items-center rounded-lg transition ${estado[qual] || (qual === "link" && link) ? "bg-[#7259B5]/[.12] text-[#5B4596]" : "text-black/55 hover:bg-black/[.05] hover:text-[#282525]"} ${FOCO}`}><Icone size={15} aria-hidden="true" /></button>
        ))}
      </div>
      {link && (
        <div className="painel-entra border-b border-black/[.07] bg-[#FBFAFD] px-3 py-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <input autoFocus value={link.endereco} onChange={e => { setErroDoLink(false); setLink({ ...link, endereco: e.target.value }); }} maxLength={500} inputMode="url" autoComplete="off" spellCheck={false} aria-label="Para onde o link leva" aria-invalid={erroDoLink || undefined} placeholder="teatro.com.br, um e-mail ou /pagina"
              onKeyDown={e => { if (e.key === "Enter") porLink(e); else if (e.key === "Escape") { e.stopPropagation(); setLink(null); voltar(); } }}
              className="h-9 min-w-0 flex-1 basis-48 rounded-lg border border-black/[.12] bg-white px-2.5 text-[0.8125rem] text-[#282525] outline-none placeholder:text-black/35 focus:border-[#7259B5]/40" />
            <button type="button" onClick={porLink} className={`min-h-9 rounded-lg bg-[#1C0E33] px-3 text-[0.8125rem] text-white transition hover:bg-[#2a1748] ${FOCO}`}>{link.tinha ? "Mudar" : "Pôr link"}</button>
            {link.tinha && <button type="button" onClick={tirarLink} className={`min-h-9 rounded-lg px-2 text-[0.8125rem] text-black/55 transition hover:text-[#282525] ${FOCO}`}>Tirar o link</button>}
          </div>
          {erroDoLink && <p role="alert" className="mt-1.5 text-[0.75rem] text-[#B23B3B]">Escreva um site, como teatro.com.br, um e-mail ou uma página sua, como /quem-somos.</p>}
        </div>
      )}
      <div className="relative">
        {valor === "" && !estado.lista && placeholder && <p aria-hidden="true" className={`pointer-events-none absolute inset-x-3 top-2.5 leading-relaxed text-black/35 ${className}`}>{placeholder}</p>}
        <div ref={campo} id={id} role="textbox" aria-multiline="true" aria-label={rotulo} contentEditable={!desabilitado} suppressContentEditableWarning tabIndex={0} spellCheck
          onInput={mudou} onPaste={colar} onKeyDown={teclas} onDrop={e => e.preventDefault()} onFocus={() => rodar("defaultParagraphSeparator", "p")} onClick={e => { if ((e.target as Element).closest("a")) e.preventDefault(); }}
          style={{ minHeight: `${linhas * 1.625 + 1.25}em` }}
          className={`max-h-[26rem] overflow-y-auto whitespace-pre-wrap px-3 py-2.5 leading-relaxed text-[#282525] outline-none [overflow-wrap:anywhere] [&>*+*]:mt-3 [&_a]:text-[#5B4596] [&_a]:underline [&_a]:underline-offset-2 [&_b]:font-semibold [&_h3]:text-[1.125em] [&_h3]:font-medium [&_li+li]:mt-1 [&_strong]:font-semibold [&_ul]:list-disc [&_ul]:pl-5 ${className}`} />
      </div>
      {sobra < max * 0.1 && <p role={sobra < 0 ? "alert" : undefined} className={`px-3 pb-2 text-[0.75rem] ${sobra < 0 ? "text-[#B23B3B]" : "text-black/50"}`}>{sobra < 0 ? `Passou ${(-sobra).toLocaleString("pt-BR")} letras do que cabe aqui` : `Cabem mais ${sobra.toLocaleString("pt-BR")} letras`}</p>}
    </div>
  );
}
