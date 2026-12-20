import assert from "node:assert/strict";
import test from "node:test";
import { proximoPasso, type LocalDoRascunho } from "@/components/ticketeria/RascunhoDoEvento";
import { NADA_EXTRAIDO, emendarEvento } from "@/lib/ticketeria/extrair-evento";

// O rascunho em cima do chat pergunta o que falta e oferece respostas prontas; cada resposta é uma frase que o chat entende.
const locais = [
  { id: "g", titulo: "Teatro Guaíra", cidade: "Curitiba", uf: "PR", fuso: "America/Sao_Paulo", arquivado: false },
  { id: "v", titulo: "Velho Teatro", cidade: "Curitiba", uf: "PR", fuso: "America/Sao_Paulo", arquivado: true },
] as unknown as LocalDoRascunho[];
const hoje = "2026-12-18";

test("o próximo passo segue a ordem nome, data, lugar, hora e preço, e toda resposta pronta preenche o que falta", () => {
  let r = { ...NADA_EXTRAIDO };
  assert.deepEqual(proximoPasso(r, locais, hoje), { pergunta: "Qual o nome do evento?", opcoes: [] });
  r = { ...r, titulo: "Amira" };
  for (const pergunta of ["Quando vai ser?", "Onde vai ser?", "Que horas começa?", "Quanto custa o ingresso?"]) {
    const passo = proximoPasso(r, locais, hoje);
    assert.equal(passo.pergunta, pergunta);
    assert.ok(passo.opcoes.length > 0 && passo.opcoes.length <= 4);
    for (const o of passo.opcoes) assert.ok(emendarEvento(r, o.frase, locais, hoje).mudou, `"${o.frase}" não muda o rascunho`);
    r = emendarEvento(r, passo.opcoes[0].frase, locais, hoje).rascunho;
  }
  assert.deepEqual(proximoPasso(r, locais, hoje), { pergunta: "Tudo certo. Pode criar?", opcoes: [] });
});

test("datas sem repetir o mesmo dia e lugares sem os arquivados", () => {
  const datas = proximoPasso({ ...NADA_EXTRAIDO, titulo: "Amira" }, locais, hoje).opcoes;
  const dias = datas.map(o => emendarEvento({ ...NADA_EXTRAIDO, titulo: "Amira" }, o.frase, locais, hoje).rascunho.datas[0]);
  assert.equal(new Set(dias).size, dias.length);
  const lugares = proximoPasso({ ...NADA_EXTRAIDO, titulo: "Amira", datas: [hoje] }, locais, hoje).opcoes.map(o => o.rotulo);
  assert.deepEqual(lugares, ["Teatro Guaíra"]);
});

test("temporada sem dias da semana: o acompanhamento pergunta, e cada resposta pronta resolve", () => {
  const r = emendarEvento(NADA_EXTRAIDO, "Cabaré das sombras estreia dia 7 de janeiro e vai ate 13 de maio, sessões as 15h e as 16h", locais, hoje).rascunho;
  const passo = proximoPasso(r, locais, hoje);
  assert.match(passo.pergunta, /^De 7 jan a 13 mai, sem os dias da semana: todo dia ou só alguns\?$/);
  for (const o of passo.opcoes) {
    const depois = emendarEvento(r, o.frase, locais, hoje).rascunho;
    assert.ok(depois.periodo?.semana?.length, o.frase);
    assert.notEqual(proximoPasso(depois, locais, hoje).pergunta, passo.pergunta, o.frase);
  }
  assert.equal(emendarEvento(r, "todos os dias", locais, hoje).rascunho.datas.length, 127);
  assert.equal(emendarEvento(r, "só sextas e sábados", locais, hoje).rascunho.datas.length, 36);
});
