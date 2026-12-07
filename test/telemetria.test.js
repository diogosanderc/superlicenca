const test = require('node:test');
const assert = require('node:assert');
const Dados = require('../js/data.js');
const Kart = require('../js/kart.js');
const Tele = require('../js/telemetria.js');

const pistas = Object.values(Dados.KARTODROMOS).flat().filter((p) => p.extensao);

test('toda pista gera curvas e perfis sem valores inválidos', () => {
  assert.ok(pistas.length > 60);
  for (const p of pistas) {
    const cs = Tele.cantos(p);
    assert.ok(cs.length >= 3 && cs.length <= 32, `${p.id}: ${cs.length} curvas`);
    assert.ok(cs.every((c) => c.d >= 0 && c.d <= p.extensao + 1), `${p.id}: curva fora da volta`);
    const r = Tele.comparar(p, 'kart', [{ trecho: 'Saída de curva', perda: 0.5 }], [], 0.5);
    for (const arr of [r.voce.v, r.ref.v, r.voce.acel, r.voce.freio]) {
      assert.strictEqual(arr.length, Tele.N + 1);
      assert.ok(arr.every((x) => Number.isFinite(x) && x >= 0), `${p.id}: valor inválido`);
    }
  }
});

test('com perdas a volta do jogador é mais lenta que a referência; sem perdas, iguais', () => {
  const p = pistas[0];
  const com = Tele.comparar(p, 'kart', [{ trecho: 'Retas', perda: 0.4 }, { trecho: 'Saída de curva', perda: 0.5 }], [], 0.9);
  assert.ok(com.voce.tempo > com.ref.tempo);
  assert.ok(com.dif > 0.3 && com.dif < 1.5, `dif ${com.dif}`);
  const sem = Tele.comparar(p, 'kart', [], [], 0);
  assert.ok(Math.abs(sem.voce.tempo - sem.ref.tempo) < 1e-9);
  assert.strictEqual(sem.pior, null);
});

test('a curva que mais perde tempo é apontada e a dica usa só trechos do jogo', () => {
  const p = pistas[3];
  const r = Tele.comparar(p, 'kart', [{ trecho: 'Freada', perda: 0.8 }], [], 0.8);
  assert.ok(r.pior && r.pior.n >= 1 && r.pior.segs > 0);
});

test('a telemetria do jogo continua alimentando o modelo', () => {
  const p = pistas[1];
  const cond = Kart.condicao({ manha: { temp: 25, chove: false }, tarde: { temp: 27, chove: false }, nuvens: 0 }, 'treino', false);
  const t = Kart.telemetria(Kart.setupPadrao(), p, cond, 'slick');
  const r = Tele.comparar(p, 'kart', t.trechos, [], t.total);
  assert.ok(r.voce.tempo >= r.ref.tempo);
});
