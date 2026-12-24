// Os pixels de anúncio da loja (Meta, TikTok e Google), pedidos pelo dono em 20/12/2026 depois de comparar com o Hi.Events: quem anuncia precisa saber qual
// anúncio vendeu. O produtor cola o código de cada rede (ou o trecho inteiro que a rede dá: o código é tirado dele) e as páginas públicas avisam a rede
// em três momentos: viu o evento, começou a compra, pagou. Sem banco e sem navegador aqui: só as regras, para a tela, o servidor e os testes.
// O formato de cada código é o mesmo da trava do banco (ticketeria_lojas_pixels_check): eles entram nos scripts das páginas, então nada de texto livre.

export type RedeDoPixel = "meta" | "tiktok" | "google";
export type Pixels = Partial<Record<RedeDoPixel, string>>;

export const REDES_DO_PIXEL: readonly { rede: RedeDoPixel; nome: string; ajuda: string; exemplo: string }[] = [
  { rede: "meta", nome: "Meta (Facebook e Instagram)", ajuda: "O número do pixel, no Gerenciador de Eventos do Meta.", exemplo: "123456789012345" },
  { rede: "tiktok", nome: "TikTok", ajuda: "O código do pixel, no Gerenciador de Eventos do TikTok.", exemplo: "C4ABCDEFGHIJ1234KLMN" },
  { rede: "google", nome: "Google (Analytics, Ads ou Tag Manager)", ajuda: "O código que começa com G-, AW- ou GTM-.", exemplo: "G-ABC123XYZ" },
];

const FORMATO: Record<RedeDoPixel, RegExp> = {
  meta: /^[0-9]{10,20}$/,
  tiktok: /^[A-Z0-9]{10,30}$/,
  google: /^(G|AW|GT|DC|GTM)-[A-Z0-9]{4,20}$/,
};

/** Tira o código do que a pessoa colou: o código sozinho ou o trecho de script que a rede entrega. Nulo se não achou um código no formato da rede. */
export function extrairPixel(rede: RedeDoPixel, texto: string): string | null {
  const t = texto.trim();
  if (!t) return null;
  let candidato: string | undefined;
  if (rede === "meta") {
    candidato = t.match(/fbq\(\s*['"]init['"]\s*,\s*['"]?(\d{10,20})/)?.[1] ?? t.match(/[?&]id=(\d{10,20})/)?.[1] ?? t.replace(/[\s.\-]/g, "");
  } else if (rede === "tiktok") {
    candidato = (t.match(/ttq\.load\(\s*['"]([A-Za-z0-9]{10,30})['"]/)?.[1] ?? t.match(/sdkid=([A-Za-z0-9]{10,30})/)?.[1] ?? t.replace(/\s/g, "")).toUpperCase();
  } else {
    candidato = (t.match(/\b(?:G|AW|GT|DC|GTM)-[A-Za-z0-9]{4,20}\b/)?.[0] ?? t.replace(/\s/g, "")).toUpperCase();
  }
  return candidato && FORMATO[rede].test(candidato) ? candidato : null;
}

/**
 * O que a pessoa colou, sem dizer de que rede é: um código só, o trecho que a rede entrega ou o cabeçalho inteiro do site, com vários. Cada rede tem um formato: o do
 * Google começa com letras e traço, o do Meta é só número, o do TikTok mistura letras e números.
 */
export function reconhecerPixels(texto: string): Pixels {
  const t = texto.trim(), achados: Pixels = {};
  if (/fbq\(|facebook\.com\/tr/.test(t)) { const c = extrairPixel("meta", t); if (c) achados.meta = c; }
  if (/ttq\.|sdkid=|analytics\.tiktok\.com/.test(t)) { const c = extrairPixel("tiktok", t); if (c) achados.tiktok = c; }
  const google = /\b(?:G|AW|GT|DC|GTM)-[A-Z0-9]{4,20}\b/.exec(t)?.[0] ?? /^(?:g|aw|gt|dc|gtm)-[a-z0-9]{4,20}$/i.exec(t)?.[0];
  if (google) { const c = extrairPixel("google", google); if (c) achados.google = c; }
  if (temPixels(achados)) return achados;
  // Sem script: o código sozinho, ou dentro de uma frase curta ("o pixel do TikTok é C4AB…").
  const dita = /\btik\s?tok\b/i.test(t) ? "tiktok" : /\b(?:meta|facebook|face|instagram|insta)\b/i.test(t) ? "meta" : /\bgoogle\b/i.test(t) ? "google" : null;
  const junto = t.replace(/(?<=\d)[\s.\-](?=\d)/g, "");
  for (const p of junto.split(/[^A-Za-z0-9-]+/)) {
    if (/^\d{14,17}$/.test(p) && dita !== "tiktok") return { meta: p };
    if (dita === "meta" && /^\d{10,20}$/.test(p)) return { meta: p };
    if (/^[A-Z0-9]{18,24}$/i.test(p) && /[A-Z]/i.test(p) && /\d/.test(p) && (dita === "tiktok" || !dita)) return { tiktok: p.toUpperCase() };
    if (dita === "tiktok" && /^[A-Z0-9]{10,30}$/i.test(p) && /\d/.test(p)) return { tiktok: p.toUpperCase() };
  }
  return {};
}
export const nomeDaRede = (rede: RedeDoPixel) => REDES_DO_PIXEL.find(r => r.rede === rede)!.nome.split(" (")[0];

/** O código já guardado está no formato da rede? */
export function pixelValido(rede: RedeDoPixel, codigo: unknown): codigo is string {
  return typeof codigo === "string" && FORMATO[rede].test(codigo);
}

/** Lê a coluna `ticketeria_lojas.pixels`: só o que tem formato certo; o resto é ignorado. */
export function lerPixels(valor: unknown): Pixels {
  if (!valor || typeof valor !== "object" || Array.isArray(valor)) return {};
  const v = valor as Record<string, unknown>;
  const pixels: Pixels = {};
  for (const { rede } of REDES_DO_PIXEL) if (pixelValido(rede, v[rede])) pixels[rede] = v[rede] as string;
  return pixels;
}

export function temPixels(p: Pixels | null | undefined): boolean {
  return !!p && REDES_DO_PIXEL.some(({ rede }) => !!p[rede]);
}

/** O que a folha do produtor manda gravar: cada campo vira o código (ou some, se vazio); o primeiro campo inválido vira a frase de erro. */
export function pixelsDoFormulario(campos: Partial<Record<RedeDoPixel, string>>): { ok: true; pixels: Pixels } | { ok: false; erro: string } {
  const pixels: Pixels = {};
  for (const { rede, nome } of REDES_DO_PIXEL) {
    const texto = (campos[rede] ?? "").trim();
    if (!texto) continue;
    const codigo = extrairPixel(rede, texto);
    if (!codigo) return { ok: false, erro: `Não reconhecemos o código do ${nome.split(" (")[0]}. Confira e cole de novo.` };
    pixels[rede] = codigo;
  }
  return { ok: true, pixels };
}

/** A frase do cartão em Integrações. */
export function frasesDosPixels(p: Pixels): string {
  const ligados = REDES_DO_PIXEL.filter(({ rede }) => !!p[rede]).map(({ nome }) => nome.split(" (")[0]);
  if (ligados.length === 0) return "Nenhum pixel ligado. Ligue para saber qual anúncio trouxe cada venda.";
  const lista = ligados.length === 1 ? ligados[0] : `${ligados.slice(0, -1).join(", ")} e ${ligados[ligados.length - 1]}`;
  return `${lista} ${ligados.length === 1 ? "recebe" : "recebem"} cada visita, início de compra e venda paga.`;
}

// ─── Os eventos ─────────────────────────────────────────────────────────────

/** Os três momentos que as páginas públicas avisam. `ver`: abriu a compra do evento; `iniciar`: foi para o pagamento; `compra`: o pedido está pago. */
export type EventoDoPixel =
  | { tipo: "ver"; evento: string }
  | { tipo: "iniciar"; evento: string; valorCentavos: number; quantidade: number }
  | { tipo: "compra"; evento: string; valorCentavos: number; quantidade: number; pedido: string };

/** Uma chamada para uma rede: o nome do evento nela e os dados, já no formato dela. */
export type ChamadaDoPixel = { rede: RedeDoPixel; nome: string; dados: Record<string, unknown>; id?: string };

const NOMES: Record<EventoDoPixel["tipo"], Record<RedeDoPixel, string>> = {
  ver: { meta: "ViewContent", tiktok: "ViewContent", google: "view_item" },
  iniciar: { meta: "InitiateCheckout", tiktok: "InitiateCheckout", google: "begin_checkout" },
  compra: { meta: "Purchase", tiktok: "CompletePayment", google: "purchase" },
};

/** As chamadas de um evento para as redes ligadas, na ordem Meta, TikTok, Google. A compra leva o id do pedido, para a rede não contar duas vezes. */
export function chamadasDoEvento(pixels: Pixels, e: EventoDoPixel): ChamadaDoPixel[] {
  const valor = "valorCentavos" in e ? Math.round(e.valorCentavos) / 100 : undefined;
  const quantidade = "quantidade" in e ? e.quantidade : undefined;
  const pedido = e.tipo === "compra" ? e.pedido : undefined;
  const chamadas: ChamadaDoPixel[] = [];
  for (const { rede } of REDES_DO_PIXEL) {
    if (!pixels[rede]) continue;
    const nome = NOMES[e.tipo][rede];
    if (rede === "meta") {
      chamadas.push({ rede, nome, dados: { content_name: e.evento, content_type: "product", ...(valor !== undefined ? { value: valor, currency: "BRL", num_items: quantidade } : {}) }, ...(pedido ? { id: pedido } : {}) });
    } else if (rede === "tiktok") {
      chamadas.push({ rede, nome, dados: { content_name: e.evento, content_type: "product", ...(valor !== undefined ? { value: valor, currency: "BRL", quantity: quantidade } : {}) }, ...(pedido ? { id: pedido } : {}) });
    } else {
      chamadas.push({ rede, nome, dados: { currency: "BRL", ...(valor !== undefined ? { value: valor } : {}), ...(pedido ? { transaction_id: pedido } : {}), items: [{ item_name: e.evento, ...(quantidade !== undefined ? { quantity: quantidade } : {}) }] } });
    }
  }
  return chamadas;
}

/** A escolha do comprador sobre os cookies de anúncio é por loja: aceitar no site de um produtor não liga o pixel de outro. */
export function chaveDoConsentimento(lojaId: string): string {
  return `jards-anuncios:${lojaId}`;
}

/** A compra só é avisada uma vez por pedido, mesmo que a pessoa recarregue a página dos ingressos. */
export function chaveDaCompraAvisada(pedido: string): string {
  return `jards-pixel-compra:${pedido}`;
}
