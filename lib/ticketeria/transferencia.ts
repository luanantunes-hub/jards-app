// Passar o ingresso para outra pessoa (20/12/2026). Quem comprou, na página do pedido, escreve o nome e o e-mail de quem vai usar o ingresso. O banco troca o
// código (o antigo deixa de valer na porta) e cria a página só desse ingresso (/ingresso/{acesso}), que vai por e-mail a quem recebeu; quem comprou recebe um
// aviso. A regra do banco está em supabase/migrations/20261220230956_ticketeria_transferir_ingresso.sql e 20261220231314_ticketeria_transferir_ingresso_porta.sql.
// As portas são injetadas: testa-se sem rede e sem banco (tests/ticketeria-transferencia.test.ts).

import { diaEHoraDoEvento } from "@/lib/ticketeria/pagamento/ingressos";

export const MAX_NOME_DE_QUEM_RECEBE = 120;
export const MAX_EMAIL_DE_QUEM_RECEBE = 200;

export type CorpoDaTransferencia = { codigo: string; nome: string; email: string };

export type ErroDaTransferencia =
  | "corpo_invalido" | "nome_invalido" | "email_invalido" | "mesmo_email" | "ingresso_nao_encontrado" | "pedido_nao_pago" | "reembolso_em_andamento"
  | "ingresso_cancelado" | "ingresso_usado" | "ja_transferido" | "sessao_passou";

/** O que a página diz, e o status HTTP, para cada recusa. A mesma frase vale na tela e na API. */
export const RECUSAS_DA_TRANSFERENCIA: Record<ErroDaTransferencia, { status: number; mensagem: string }> = {
  corpo_invalido: { status: 400, mensagem: "Escreva o nome e o e-mail de quem vai receber o ingresso." },
  nome_invalido: { status: 400, mensagem: "Escreva o nome de quem vai receber o ingresso." },
  email_invalido: { status: 400, mensagem: "Confira o e-mail de quem vai receber o ingresso." },
  mesmo_email: { status: 400, mensagem: "Esse é o e-mail da compra. Escreva o e-mail de quem vai receber o ingresso." },
  ingresso_nao_encontrado: { status: 404, mensagem: "Não achamos esse ingresso neste pedido." },
  pedido_nao_pago: { status: 409, mensagem: "Este pedido não está pago, então os ingressos não podem ser passados." },
  reembolso_em_andamento: { status: 409, mensagem: "Há um reembolso deste pedido em andamento, então os ingressos não podem ser passados agora." },
  ingresso_cancelado: { status: 409, mensagem: "Este ingresso foi cancelado." },
  ingresso_usado: { status: 409, mensagem: "Este ingresso já foi usado na entrada." },
  ja_transferido: { status: 409, mensagem: "Este ingresso já foi passado para outra pessoa." },
  sessao_passou: { status: 409, mensagem: "Esta sessão já começou ou foi cancelada, então o ingresso não pode mais ser passado." },
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** O nome como o banco grava: espaços seguidos viram um só, sem espaço nas pontas. */
export function nomeLimpo(nome: string): string {
  return nome.replace(/\s+/g, " ").trim();
}

/** Lê e confere o corpo do pedido (o mesmo que o banco confere de novo). `emailDaCompra` recusa passar para o próprio e-mail. */
export function lerCorpoDaTransferencia(corpo: unknown, emailDaCompra?: string | null): { ok: true; corpo: CorpoDaTransferencia } | { ok: false; erro: ErroDaTransferencia } {
  if (!corpo || typeof corpo !== "object") return { ok: false, erro: "corpo_invalido" };
  const c = corpo as Record<string, unknown>;
  if (typeof c.codigo !== "string" || typeof c.nome !== "string" || typeof c.email !== "string") return { ok: false, erro: "corpo_invalido" };
  const codigo = c.codigo.trim().toUpperCase();
  if (!/^[A-HJ-NP-Z2-9]{10}$/.test(codigo)) return { ok: false, erro: "ingresso_nao_encontrado" };
  const nome = nomeLimpo(c.nome);
  if (nome.length < 2 || nome.length > MAX_NOME_DE_QUEM_RECEBE) return { ok: false, erro: "nome_invalido" };
  const email = c.email.trim().toLowerCase();
  if (!EMAIL.test(email) || email.length > MAX_EMAIL_DE_QUEM_RECEBE) return { ok: false, erro: "email_invalido" };
  if (emailDaCompra && email === emailDaCompra.trim().toLowerCase()) return { ok: false, erro: "mesmo_email" };
  return { ok: true, corpo: { codigo, nome, email } };
}

/** A recusa que o banco levantou ("ja_transferido", por exemplo), ou nulo se o erro é outro. */
export function erroDoBanco(mensagem: string | null | undefined): ErroDaTransferencia | null {
  const m = (mensagem ?? "").trim();
  return Object.prototype.hasOwnProperty.call(RECUSAS_DA_TRANSFERENCIA, m) ? (m as ErroDaTransferencia) : null;
}

/** O que a página de quem recebeu mostra (fn_ticketeria_ingresso_do_titular). */
export type IngressoRecebido = {
  loja_id: string; evento: string; inicio: string; fuso: string; local: string; cidade: string | null; uf: string | null; sessao_cancelada: boolean;
  titular_nome: string; comprador_nome: string;
  ingresso: { codigo: string; nome: string; assento: string | null; usado: boolean; cancelado: boolean };
};

const escapar = (texto: string) => texto.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const primeiroNome = (nome: string) => nome.trim().split(/\s+/)[0] ?? nome;
const ondeDo = (r: Pick<IngressoRecebido, "local" | "cidade" | "uf">) => [r.local, [r.cidade, r.uf].filter(Boolean).join("/")].filter(Boolean).join(", ");

type Mensagem = { assunto: string; texto: string; html: string };

/** O e-mail de quem recebeu: o ingresso, o código e o link da página com o QR Code. */
export function emailParaQuemRecebe(r: IngressoRecebido, endereco: string): Mensagem {
  const quando = diaEHoraDoEvento(r.inicio, r.fuso);
  const onde = ondeDo(r);
  const ingresso = `${r.ingresso.nome}${r.ingresso.assento ? ` (${r.ingresso.assento})` : ""}`;
  const quem = primeiroNome(r.comprador_nome);
  const texto = [
    `Olá, ${primeiroNome(r.titular_nome)}! ${quem} passou um ingresso para você.`,
    `${r.evento}\n${quando}\n${onde}`,
    `${ingresso}: ${r.ingresso.codigo}`,
    `Mostre o código ou o QR Code na entrada. Para ver o QR Code: ${endereco}`,
  ].join("\n\n");
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#282525">`
    + `<p style="margin:0 0 14px">Olá, ${escapar(primeiroNome(r.titular_nome))}! ${escapar(quem)} passou um ingresso para você.</p>`
    + `<p style="margin:0 0 14px"><strong>${escapar(r.evento)}</strong><br>${escapar(quando)}<br>${escapar(onde)}</p>`
    + `<p style="margin:0 0 14px">${escapar(ingresso)}: <strong style="letter-spacing:2px">${escapar(r.ingresso.codigo)}</strong></p>`
    + `<p style="margin:0 0 14px"><a href="${escapar(endereco)}">Ver o ingresso com o QR Code</a></p>`
    + `<p style="margin:0;color:#6b6767;font-size:13px">Mostre o código ou o QR Code na entrada.</p>`
    + `</div>`;
  return { assunto: `${quem} passou um ingresso para você: ${r.evento}`, texto, html };
}

/** O aviso a quem comprou: o ingresso foi passado e o código antigo não vale mais. Se não foi a pessoa, ela sabe na hora. */
export function emailParaQuemPassou(d: { comprador_nome: string; titular_nome: string; evento: string; ingresso: string; codigoDoPedido: string }): Mensagem {
  const texto = [
    `Olá, ${primeiroNome(d.comprador_nome)}!`,
    `O ingresso ${d.ingresso} de ${d.evento} foi passado para ${d.titular_nome}, que recebeu um código novo por e-mail. O código antigo deste ingresso não vale mais na entrada.`,
    `Pedido ${d.codigoDoPedido}. Se não foi você, responda este e-mail.`,
  ].join("\n\n");
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#282525">`
    + `<p style="margin:0 0 14px">Olá, ${escapar(primeiroNome(d.comprador_nome))}!</p>`
    + `<p style="margin:0 0 14px">O ingresso ${escapar(d.ingresso)} de <strong>${escapar(d.evento)}</strong> foi passado para ${escapar(d.titular_nome)}, que recebeu um código novo por e-mail. O código antigo deste ingresso não vale mais na entrada.</p>`
    + `<p style="margin:0;color:#6b6767;font-size:13px">Pedido ${escapar(d.codigoDoPedido)}. Se não foi você, responda este e-mail.</p>`
    + `</div>`;
  return { assunto: `Você passou um ingresso: ${d.evento}`, texto, html };
}

export type PortasDaTransferencia = {
  /** O e-mail e o código do pedido (nulo se não existe). */
  pedido(pedido: string): Promise<{ comprador_email: string; codigo: string } | null>;
  /** fn_ticketeria_transferir_ingresso. Lança com a recusa do banco na mensagem. */
  transferir(pedido: string, corpo: CorpoDaTransferencia): Promise<{ acesso: string; titular_nome: string; comprador_nome: string; ingresso: string }>;
  /** fn_ticketeria_ingresso_do_titular. */
  ingressoDoTitular(acesso: string): Promise<IngressoRecebido | null>;
  enviarEmail(para: string, mensagem: Mensagem, chave: string): Promise<boolean>;
  enderecoDoIngresso(acesso: string): string;
};

export type RespostaDaTransferencia = { status: number; corpo: Record<string, unknown> };

/** Passa o ingresso e manda os dois e-mails. O ingresso já passou quando o banco responde: um e-mail que falha não desfaz nada (a pessoa vê o resultado na tela). */
export async function transferirIngresso(pedido: string, bruto: unknown, portas: PortasDaTransferencia, registrarErro?: (erro: unknown) => void): Promise<RespostaDaTransferencia> {
  const recusa = (erro: ErroDaTransferencia): RespostaDaTransferencia => ({ status: RECUSAS_DA_TRANSFERENCIA[erro].status, corpo: { error: erro, mensagem: RECUSAS_DA_TRANSFERENCIA[erro].mensagem } });
  const dono = await portas.pedido(pedido);
  if (!dono) return recusa("ingresso_nao_encontrado");
  const lido = lerCorpoDaTransferencia(bruto, dono.comprador_email);
  if (!lido.ok) return recusa(lido.erro);
  let feito: Awaited<ReturnType<PortasDaTransferencia["transferir"]>>;
  try {
    feito = await portas.transferir(pedido, lido.corpo);
  } catch (erro) {
    const conhecido = erroDoBanco(erro instanceof Error ? erro.message : String(erro));
    if (conhecido) return recusa(conhecido);
    registrarErro?.(erro);
    return { status: 500, corpo: { error: "falhou", mensagem: "Não foi possível passar o ingresso agora. Tente de novo em instantes." } };
  }
  let emailEnviado = false;
  try {
    const recebido = await portas.ingressoDoTitular(feito.acesso);
    if (recebido) {
      emailEnviado = await portas.enviarEmail(lido.corpo.email, emailParaQuemRecebe(recebido, portas.enderecoDoIngresso(feito.acesso)), `ticketeria-transferencia-${feito.acesso}`);
      await portas.enviarEmail(dono.comprador_email, emailParaQuemPassou({ comprador_nome: feito.comprador_nome, titular_nome: feito.titular_nome, evento: recebido.evento, ingresso: feito.ingresso, codigoDoPedido: dono.codigo }), `ticketeria-transferencia-aviso-${feito.acesso}`);
    }
  } catch (erro) {
    registrarErro?.(erro);
  }
  return { status: 200, corpo: { transferido: true, titular_nome: feito.titular_nome, email_enviado: emailEnviado } };
}
