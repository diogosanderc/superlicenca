// Telemetria comparativa: gera, a partir do traçado da pista e dos segundos que o acerto custa em cada trecho,
// a velocidade, o acelerador e o freio ao longo da volta, para o jogador e para uma referência.
// Não é telemetria real: é um modelo simples (aceleração e freada com limites, curvas nos vértices do traçado) feito
// para mostrar ONDE a volta perde tempo, coerente com o que o jogo já calcula em Kart.telemetria.
(function (raiz) {
  const N = 240; // pontos por volta
  const MIN_CANTO = 24; // graus de giro para contar como curva

  // Velocidade máxima aproximada (km/h) por categoria.
  const VMAX = { kart: 110, f4: 210, f3: 235, f2: 265, f1: 310 };

  // Trechos de Kart.telemetria -> o que muda no modelo.
  const EFEITO = {
    'Retas': 'vmax', 'Freada': 'freio', 'Entrada de curva': 'entrada', 'Saída de curva': 'saida', 'Meio de curva': 'meio',
    'Curvas rápidas': 'meio', 'Aderência do pneu': 'saida', 'Zebras e ondulações': 'meio', 'Outros': 'saida',
  };

  // Sorteio repetível a partir do id da pista (as pistas sem traçado desenhado ganham o mesmo layout sempre).
  function semente(texto) {
    let h = 2166136261;
    for (const c of texto) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
    return () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 100000) / 100000; };
  }
  // Sem traçado: monta as curvas pela ficha da pista (quantas lentas, médias e rápidas, mais as retas principais).
  function cantosDaFicha(pista) {
    const c = pista.curvas || { lentas: 4, medias: 4, rapidas: 2 };
    const tipos = [];
    for (let i = 0; i < (c.lentas || 0); i++) tipos.push(112);
    for (let i = 0; i < (c.medias || 0); i++) tipos.push(72);
    for (let i = 0; i < (c.rapidas || 0); i++) tipos.push(40);
    for (let i = 0; i < (pista.grampos || 0); i++) tipos.push(158);
    const rnd = semente(pista.id || 'pista');
    for (let i = tipos.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [tipos[i], tipos[j]] = [tipos[j], tipos[i]]; }
    const retas = (pista.retas || []).slice(0, 2);
    const livre = Math.max(200, pista.extensao - retas.reduce((a, b) => a + b, 0));
    const fatia = livre / Math.max(1, tipos.length);
    const metade = Math.floor(tipos.length / 2);
    const lista = [];
    let d = retas[0] || 0;
    tipos.forEach((ang, i) => {
      if (i === metade && retas[1]) d += retas[1];
      lista.push({ d: d + fatia * 0.5, angulo: ang * (0.9 + rnd() * 0.2) });
      d += fatia;
    });
    return lista.filter((x) => x.d < pista.extensao).map((x, i) => ({ n: i + 1, d: x.d, angulo: x.angulo }));
  }

  // Curvas da pista: giro (graus) em cada vértice do traçado, com a posição ao longo da volta em metros.
  function cantos(pista) {
    if (!pista.tracado) return cantosDaFicha(pista);
    const t = pista.tracado;
    const n = t.length;
    const seg = t.map((p, i) => Math.hypot(t[(i + 1) % n][0] - p[0], t[(i + 1) % n][1] - p[1]));
    const total = seg.reduce((a, b) => a + b, 0);
    const k = pista.extensao / total;
    const lista = [];
    let acum = 0;
    for (let i = 0; i < n; i++) {
      const a = t[(i + n - 1) % n], b = t[i], c = t[(i + 1) % n];
      const v1 = [b[0] - a[0], b[1] - a[1]], v2 = [c[0] - b[0], c[1] - b[1]];
      const ang = Math.abs(Math.atan2(v1[0] * v2[1] - v1[1] * v2[0], v1[0] * v2[0] + v1[1] * v2[1])) * 180 / Math.PI;
      if (ang >= MIN_CANTO) lista.push({ d: acum * k, angulo: ang });
      acum += seg[i];
    }
    // junta vértices colados (uma curva desenhada com vários pontos): soma os giros
    const unidas = [];
    for (const c of lista) {
      const u = unidas[unidas.length - 1];
      if (u && c.d - u.d < pista.extensao * 0.035) { u.angulo += c.angulo; u.d = (u.d + c.d) / 2; } else unidas.push({ ...c });
    }
    return unidas.map((c, i) => ({ n: i + 1, d: c.d, angulo: c.angulo }));
  }

  // Perfil de velocidade (m/s) numa volta, com aceleração e freada limitadas. Roda duas voltas e devolve a segunda.
  function perfil(pista, cs, vmaxKmh, p) {
    const L = pista.extensao, ds = L / N;
    const vmax = (vmaxKmh * (p.vmax || 1)) / 3.6;
    const acel = vmax * 0.16 * (p.saida || 1);
    const freio = vmax * 0.16 * 2.4 * (p.freio || 1);
    const teto = new Array(2 * N + 1).fill(vmax);
    for (let volta = 0; volta < 2; volta++) {
      for (const c of cs) {
        const alvo = vmax * Math.max(0.28, Math.min(0.92, 1 - c.angulo / 175)) * (c.angulo > 70 ? (p.entrada || 1) : (p.meio || 1));
        const i = Math.round((c.d / L) * N) + volta * N;
        for (let j = -2; j <= 2; j++) if (i + j >= 0 && i + j <= 2 * N) teto[i + j] = Math.min(teto[i + j], alvo * (1 + Math.abs(j) * 0.03));
      }
    }
    const v = teto.slice();
    for (let i = 1; i <= 2 * N; i++) v[i] = Math.min(v[i], Math.sqrt(v[i - 1] ** 2 + 2 * acel * ds));
    for (let i = 2 * N - 1; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * freio * ds));
    return v.slice(N, 2 * N + 1);
  }

  // Acelerador e freio (0 a 100) a partir da variação da velocidade.
  function pedais(v, vmaxMs) {
    const acel = [], freio = [];
    for (let i = 0; i < v.length; i++) {
      const dv = i < v.length - 1 ? v[i + 1] - v[i] : v[i] - v[i - 1];
      const rel = dv / (vmaxMs * 0.012);
      acel.push(rel > -0.2 ? 100 : Math.max(0, 100 + rel * 30));
      freio.push(rel < -1.2 ? 100 : rel < -0.5 ? 60 : 0);
    }
    return { acel, freio };
  }

  const tempo = (v, L) => v.slice(0, -1).reduce((t, x, i) => t + (L / N) / Math.max(1, (x + v[i + 1]) / 2), 0);

  // perdas: [{ trecho, perda }] em segundos (Kart.telemetria). Fração visível: exagera ~9x para o gráfico mostrar a diferença.
  function parametros(perdas, volta) {
    const p = {};
    for (const x of perdas || []) {
      const f = Math.min(0.3, (x.perda / volta) * 9);
      const e = EFEITO[x.trecho] || 'saida';
      if (e === 'vmax') p.vmax = (p.vmax || 1) * (1 - f * 0.5);
      else if (e === 'freio') p.freio = (p.freio || 1) * (1 - f * 2);
      else if (e === 'entrada') p.entrada = (p.entrada || 1) * (1 - f);
      else if (e === 'meio') p.meio = (p.meio || 1) * (1 - f);
      else p.saida = (p.saida || 1) * (1 - f * 2.2);
    }
    return p;
  }

  // categoria: 'kart' | 'f4' | 'f3' | 'f2' | 'f1'. perdas / perdasRef: trechos de Kart.telemetria (a referência sem perdas = volta limpa).
  // total: segundos que o acerto custa (Kart.telemetria().total), usado para dar escala em segundos às diferenças.
  function comparar(pista, categoria, perdas, perdasRef, total) {
    const vmaxKmh = VMAX[categoria] || VMAX.kart;
    const volta = pista.tempoBase || 50;
    const cs = cantos(pista);
    const A = perfil(pista, cs, vmaxKmh, parametros(perdas, volta));
    const B = perfil(pista, cs, vmaxKmh, parametros(perdasRef, volta));
    const tA = tempo(A, pista.extensao), tB = tempo(B, pista.extensao);
    // diferença acumulada de tempo ao longo da volta (A menos B), para achar a curva onde mais se perde
    const acum = [0];
    for (let i = 0; i < N; i++) {
      const dt = (pista.extensao / N) * (1 / Math.max(1, (A[i] + A[i + 1]) / 2) - 1 / Math.max(1, (B[i] + B[i + 1]) / 2));
      acum.push(acum[i] + dt);
    }
    const difSint = acum[N];
    const escala = Math.abs(difSint) > 1e-6 && total !== 0 ? total / difSint : 1;
    // perda por curva: do ponto antes da freada até depois da saída (janela em volta de cada curva)
    const janela = pista.extensao * 0.07;
    const porCurva = cs.map((c) => {
      const i0 = Math.max(0, Math.round(((c.d - janela) / pista.extensao) * N));
      const i1 = Math.min(N, Math.round(((c.d + janela) / pista.extensao) * N));
      return { n: c.n, d: c.d, segs: Math.max(0, (acum[i1] - acum[i0]) * escala) };
    });
    const pior = porCurva.slice().sort((a, b) => b.segs - a.segs)[0] || null;
    return {
      pontos: N + 1, extensao: pista.extensao, vmax: vmaxKmh,
      cantos: cs,
      voce: { v: A.map((x) => x * 3.6), ...pedais(A, vmaxKmh / 3.6), tempo: tA },
      ref: { v: B.map((x) => x * 3.6), ...pedais(B, vmaxKmh / 3.6), tempo: tB },
      dif: difSint * escala, porCurva, pior: pior && pior.segs >= 0.03 ? pior : null,
    };
  }

  const api = { comparar, cantos, N, VMAX };
  if (typeof module === 'object' && module.exports) module.exports = api; else raiz.BoxTelemetria = api;
})(typeof window !== 'undefined' ? window : globalThis);
