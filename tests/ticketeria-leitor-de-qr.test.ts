import assert from "node:assert/strict";
import test from "node:test";
import { create as criarQr } from "qrcode";
import decodificar from "qr/decode.js";
import { lerQuadro, motivoDaCamera, permissoesBarradas, recorteDoQuadro, type Quadro } from "../lib/ticketeria/leitor-de-qr";
import { normalizarCodigo } from "../lib/ticketeria/porta";

/** Um quadro de câmera de mentira: o QR Code girado e fora do centro, sobre um fundo cinza, com ruído. */
function quadro(texto: string, o: { lado?: number; tamanho?: number; giro?: number; ruido?: number; escuro?: number; claro?: number } = {}): Quadro {
  const { lado = 480, tamanho = 260, giro = 0, ruido = 0, escuro = 30, claro = 235 } = o;
  const m = criarQr(texto, { errorCorrectionLevel: "M" }).modules, margem = 4, total = m.size + margem * 2;
  const data = new Uint8ClampedArray(lado * lado * 4), a = (giro * Math.PI) / 180, meio = lado / 2;
  let semente = 7;
  const acaso = () => (semente = (semente * 1103515245 + 12345) % 2147483648) / 2147483648 - 0.5;
  for (let y = 0; y < lado; y++) for (let x = 0; x < lado; x++) {
    const dx = x - meio - 12, dy = y - meio + 9;
    const u = Math.floor(((dx * Math.cos(a) + dy * Math.sin(a)) / tamanho + 0.5) * total), v = Math.floor(((-dx * Math.sin(a) + dy * Math.cos(a)) / tamanho + 0.5) * total);
    const dentro = u >= 0 && v >= 0 && u < total && v < total, cu = u - margem, cv = v - margem;
    const tom = !dentro ? 120 : cu >= 0 && cv >= 0 && cu < m.size && cv < m.size && m.get(cv, cu) ? escuro : claro;
    const i = (y * lado + x) * 4, n = tom + acaso() * ruido;
    data[i] = n; data[i + 1] = n; data[i + 2] = n; data[i + 3] = 255;
  }
  return { data, width: lado, height: lado };
}

test("lê o código do ingresso reto, torto, de ponta-cabeça, com ruído, com pouca luz e no modo escuro", () => {
  const casos: [string, Parameters<typeof quadro>[1]][] = [["reto", {}], ["torto", { giro: 17 }], ["de lado", { giro: 90 }], ["de ponta-cabeça", { giro: 180 }], ["com ruído", { ruido: 90, giro: 8 }], ["pouca luz e ruído", { escuro: 15, claro: 70, ruido: 30 }], ["longe", { tamanho: 130 }], ["modo escuro", { escuro: 240, claro: 20 }]];
  for (const [nome, o] of casos) assert.equal(normalizarCodigo(lerQuadro(decodificar, quadro("K7M2QX9HTR", o)) ?? ""), "K7M2QX9HTR", nome);
});

test("sem QR Code no quadro, não inventa nada", () => {
  const vazio = { data: new Uint8ClampedArray(200 * 200 * 4).fill(128), width: 200, height: 200 };
  assert.equal(lerQuadro(decodificar, vazio), null);
  assert.equal(lerQuadro(() => "  ", vazio), null);
});

test("o recorte é o quadrado do meio, reduzido só quando passa do limite", () => {
  assert.deepEqual(recorteDoQuadro(1280, 720), { x: 280, y: 0, lado: 720, destino: 720 });
  assert.deepEqual(recorteDoQuadro(1080, 1920), { x: 0, y: 420, lado: 1080, destino: 720 });
  assert.deepEqual(recorteDoQuadro(320, 240), { x: 40, y: 0, lado: 240, destino: 240 });
  assert.equal(recorteDoQuadro(0, 0), null, "a câmera ainda não mandou imagem");
});

test("cada erro da câmera diz o que fazer, e sempre há um texto", () => {
  assert.match(motivoDaCamera("NotAllowedError"), /bloqueada.*permissões/);
  assert.match(motivoDaCamera("NotFoundError"), /Não achei uma câmera/);
  assert.match(motivoDaCamera("NotReadableError"), /Outro aplicativo/);
  assert.match(motivoDaCamera("LeitorIndisponivel"), /internet/);
  assert.match(motivoDaCamera(""), /Tente de novo/);
});

test("só recarrega quando o navegador diz que a câmera ou o microfone estão barrados", () => {
  const doc = (livres: string[]) => ({ featurePolicy: { allowsFeature: (n: string) => livres.includes(n) } });
  assert.equal(permissoesBarradas(doc([])), true);
  assert.equal(permissoesBarradas(doc(["camera"])), true);
  assert.equal(permissoesBarradas(doc(["camera", "microphone"])), false);
  assert.equal(permissoesBarradas({}), false, "iPhone e Firefox não têm essa regra");
});
