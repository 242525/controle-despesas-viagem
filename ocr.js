// Controle de Despesas de Viagem - Leitura de Recibo por Foto (Tesseract.js)

(function() {
  'use strict';

  function extractTotalCentavosFromText(text) {
    if (!text) return 0;

    // 1. Priorizar linhas com "TOTAL" ou "VALOR A PAGAR"
    const lines = text.split(/\r?\n/);
    const totalLineRegex = /(total|pagar|valor\s*total|subtotal)/i;
    const brMoneyRegex = /(?:R\$\s*)?(\d{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2})/g;

    let bestTotalLineCentavos = 0;
    for (const line of lines) {
      if (totalLineRegex.test(line)) {
        const matches = line.match(brMoneyRegex);
        if (matches) {
          for (const m of matches) {
            const c = window.toCentavos(m);
            if (c > bestTotalLineCentavos) bestTotalLineCentavos = c;
          }
        }
      }
    }
    if (bestTotalLineCentavos > 0) return bestTotalLineCentavos;

    // 2. Fallback: maior valor monetário encontrado no cupom
    const allMatches = text.match(brMoneyRegex);
    let maxCentavos = 0;
    if (allMatches) {
      for (const m of allMatches) {
        const c = window.toCentavos(m);
        if (c > maxCentavos) maxCentavos = c;
      }
    }
    return maxCentavos;
  }

  async function processReceiptImage(file) {
    const progressBox = document.getElementById('ocr-progress');
    const percentEl = document.getElementById('ocr-percent');
    const barEl = document.getElementById('ocr-bar');
    const resultEl = document.getElementById('ocr-result');

    if (!window.Tesseract) {
      window.showToast('Biblioteca Tesseract.js não carregada.', 'error');
      return;
    }

    if (progressBox) progressBox.classList.remove('hidden');
    if (resultEl) resultEl.classList.add('hidden');
    if (percentEl) percentEl.textContent = '0%';
    if (barEl) barEl.style.width = '0%';

    const imageUrl = URL.createObjectURL(file);

    try {
      const worker = await Tesseract.createWorker('por', 1, {
        logger: m => {
          if (m.status === 'recognizing text' && typeof m.progress === 'number') {
            const pct = Math.round(m.progress * 100);
            if (percentEl) percentEl.textContent = `${pct}%`;
            if (barEl) barEl.style.width = `${pct}%`;
          }
        }
      });

      const ret = await worker.recognize(imageUrl);
      await worker.terminate();

      const text = ret?.data?.text || '';
      const totalCentavos = extractTotalCentavosFromText(text);

      if (totalCentavos > 0) {
        const amountInput = document.getElementById('amount-input');
        if (amountInput) {
          amountInput.value = window.fromCentavos(totalCentavos);
        }
        window.showToast(`Valor identificado: ${window.formatCentavos(totalCentavos)}. Confira antes de salvar!`, 'success');
      } else {
        window.showToast('Não foi possível identificar o total automaticamente. Preencha manualmente.', 'warning');
      }

      if (resultEl) {
        resultEl.classList.remove('hidden');
        resultEl.innerHTML = `
          <p class="text-xs font-semibold text-gray-700 mb-1">Texto extraído do recibo (conferência):</p>
          <pre class="text-[11px] text-gray-600 bg-gray-50 p-2 rounded max-h-28 overflow-y-auto whitespace-pre-wrap">${window.escapeHtml(text.trim() || 'Nenhum texto legível encontrado.')}</pre>
        `;
      }
    } catch (err) {
      console.error('Erro no OCR:', err);
      window.showToast('Erro ao ler recibo: ' + err.message, 'error');
    } finally {
      URL.revokeObjectURL(imageUrl);
      if (progressBox) progressBox.classList.add('hidden');
    }
  }

  window.handleReceiptFileChange = function(inputEl) {
    const file = inputEl && inputEl.files && inputEl.files[0];
    if (!file) return;
    processReceiptImage(file).finally(() => {
      inputEl.value = '';
    });
  };
})();
