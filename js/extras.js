// Extras do app: vibração nos eventos, lembretes locais, pedido de avaliação e compartilhar o resultado.
// No iPhone usa o plugin nativo (ios/App/App/ExtrasPlugin.swift); no navegador, faz o que dá (vibrar e baixar a imagem).
(function (raiz) {
  const cap = raiz.Capacitor;
  const nativo = !!(cap && cap.isNativePlatform && cap.isNativePlatform());
  const plugin = nativo ? cap.registerPlugin('Extras') : null;

  const guardar = (k, v) => { try { raiz.localStorage.setItem(k, v); } catch (e) { /* sem armazenamento */ } };
  const ler = (k) => { try { return raiz.localStorage.getItem(k); } catch (e) { return null; } };
  const quieto = () => !!(raiz.matchMedia && raiz.matchMedia('(prefers-reduced-motion: reduce)').matches);

  const BoxExtras = {
    nativo,
    // Liga e desliga a vibração (preferência do jogador, guardada no aparelho).
    vibracaoLigada: () => ler('superlicenca-vibracao') !== '0',
    ligarVibracao(v) { guardar('superlicenca-vibracao', v ? '1' : '0'); },
    // tipo: leve | medio | forte | sucesso | aviso | erro
    vibrar(tipo = 'leve') {
      if (!BoxExtras.vibracaoLigada() || quieto()) return;
      if (plugin) { plugin.vibrar({ tipo }).catch(() => {}); return; }
      try { if (raiz.navigator && raiz.navigator.vibrate) raiz.navigator.vibrate(tipo === 'forte' ? 40 : tipo === 'medio' ? 25 : 12); } catch (e) { /* sem vibração */ }
    },

    // Lembretes locais. A permissão é pedida uma vez, num momento natural (depois da primeira corrida).
    async permitirLembretes() {
      if (!plugin || ler('superlicenca-lembretes-pedido') === '1') return;
      guardar('superlicenca-lembretes-pedido', '1');
      try { await plugin.pedirPermissaoLembretes(); } catch (e) { /* tudo bem sem lembretes */ }
    },
    // quando: timestamp em ms. Sem plugin, ou sem mudança desde o último agendamento, não faz nada.
    lembrar(id, titulo, corpo, quando) {
      if (!plugin) return;
      const segundos = Math.round((quando - Date.now()) / 1000);
      const chave = `${id}:${Math.round(quando / 60000)}`;
      if (BoxExtras._ultimos[id] === chave) return;
      BoxExtras._ultimos[id] = chave;
      if (segundos < 5) { plugin.cancelarLembrete({ id }).catch(() => {}); return; }
      plugin.agendarLembrete({ id, titulo, corpo, segundos }).catch(() => {});
    },
    cancelar(id) {
      delete BoxExtras._ultimos[id];
      if (plugin) plugin.cancelarLembrete({ id }).catch(() => {});
    },
    _ultimos: {},

    // Pede a avaliação da App Store uma vez por versão, depois de uma boa corrida.
    avaliar(versao = '1') {
      if (!plugin) return;
      const chave = `superlicenca-avaliacao-${versao}`;
      if (ler(chave) === '1') return;
      guardar(chave, '1');
      setTimeout(() => { plugin.pedirAvaliacao().catch(() => {}); }, 1500);
    },

    // Cartão do resultado para stories: 1080 × 1350. dados: { rotulo, frase, pos, nome, detalhe, rodape, ouro }
    cartao(dados) {
      const c = raiz.document.createElement('canvas');
      c.width = 1080; c.height = 1350;
      const g = c.getContext('2d');
      const fundo = g.createRadialGradient(540, 420, 80, 540, 520, 980);
      fundo.addColorStop(0, dados.ouro ? '#4a3510' : '#3a1219');
      fundo.addColorStop(0.5, '#150b14');
      fundo.addColorStop(1, '#070a13');
      g.fillStyle = fundo; g.fillRect(0, 0, 1080, 1350);
      // xadrez no canto e faixa vermelha
      for (let y = 0; y < 3; y++) for (let x = 0; x < 9; x++) { g.fillStyle = (x + y) % 2 ? 'rgba(255,255,255,0.10)' : 'rgba(255,255,255,0)'; g.fillRect(660 + x * 46, y * 46, 46, 46); }
      g.fillStyle = '#e10600'; g.fillRect(0, 0, 16, 1350);
      const fonte = (peso, tam) => `italic ${peso} ${tam}px Saira, "Titillium Web", system-ui, sans-serif`;
      g.textAlign = 'center';
      g.fillStyle = '#ffd24a'; g.font = `700 34px "Titillium Web", system-ui, sans-serif`;
      g.fillText(String(dados.rotulo || '').toUpperCase().split('').join(String.fromCharCode(8202)), 540, 210);
      g.fillStyle = '#ffffff'; g.font = fonte(900, 360);
      g.shadowColor = 'rgba(225,6,0,0.55)'; g.shadowBlur = 50;
      g.fillText(`P${dados.pos}`, 540, 600);
      g.shadowBlur = 0;
      g.fillStyle = dados.ouro ? '#ffd24a' : '#ffffff'; g.font = fonte(800, 74);
      g.fillText(String(dados.frase || '').toUpperCase(), 540, 720);
      g.fillStyle = '#cfd5e4'; g.font = `600 48px "Titillium Web", system-ui, sans-serif`;
      g.fillText(String(dados.nome || ''), 540, 850);
      g.fillStyle = '#8d95a6'; g.font = `400 36px "Titillium Web", system-ui, sans-serif`;
      g.fillText(String(dados.detalhe || ''), 540, 910);
      g.fillStyle = '#e10600'; g.fillRect(340, 1000, 400, 6);
      g.fillStyle = '#ffffff'; g.font = fonte(900, 64);
      g.fillText(String(dados.marca || 'Super Licence'), 540, 1110);
      g.fillStyle = '#ffd24a'; g.font = `700 32px "Titillium Web", system-ui, sans-serif`;
      g.fillText(String(dados.rodape || ''), 540, 1170);
      return c;
    },
    // Abre a folha de compartilhar com o cartão (no iPhone) ou baixa a imagem (navegador).
    async compartilhar(dados, texto = '') {
      try {
        if (raiz.document.fonts && raiz.document.fonts.ready) await raiz.document.fonts.ready;
        const canvas = BoxExtras.cartao(dados);
        const url = canvas.toDataURL('image/png');
        if (plugin) { await plugin.compartilhar({ imagem: url.split(',')[1], texto }); return true; }
        const a = raiz.document.createElement('a');
        a.href = url; a.download = 'superlicenca-resultado.png';
        raiz.document.body.appendChild(a); a.click(); a.remove();
        return true;
      } catch (e) {
        return false;
      }
    },
  };

  raiz.BoxExtras = BoxExtras;
})(typeof window !== 'undefined' ? window : globalThis);
