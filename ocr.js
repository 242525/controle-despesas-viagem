// Controle de Despesas de Viagem - Leitura de Recibo por Foto (OCR)
// Utiliza Tesseract.js para extrair valor total do recibo/cupom
// Integrado com index.html, config.js, participants.js e expenses.js

(function() {
  
  'use strict';
  
  // --- Estado Global da OCR ---
  let currentPhotoId = null;
  const MAX_OCR_ATTEMPTS = 3; // Máximo de tentativas por foto
  
  // --- Elementos do DOM ---
  const photoInput = document.getElementById('photo-input');
  const ocrProgress = document.getElementById('ocr-progress');
  const ocrPercent = document.getElementById('ocr-percent');
  const ocrBar = document.getElementById('ocr-bar');
  const ocrResult = document.getElementById('ocr-result');

  // --- Inicialização ---
  
  if (typeof window === 'undefined' || !document.body) {
    console.warn('⚠️ Carregando OCR após DOMContentLoaded...');
    
    document.addEventListener('DOMContentLoaded', () => {
      initOCR();
    });
    
  } else {
    initOCR();
  }

  function initOCR() {
    
    // Configurar input de captura (câmera do celular)
    photoInput.addEventListener('change', async (event) => {
      
      const file = event.target.files[0];
      
      if (!file) return;

      // Limpar resultado anterior
      ocrResult.classList.add('hidden');
      currentPhotoId = null;

      try {
        await processPhoto(file);
        
      } catch (error) {
        console.error('Erro ao processar foto: ', error);
        showToast('Erro ao ler recibo: ' + error.message, 'error');
      } finally {
        // Limpar input para permitir múltiplas capturas
        photoInput.value = '';
      }

    });

  }

  function resetOCR() {
    
    ocrProgress.classList.add('hidden');
    ocrResult.classList.add('hidden');
    currentPhotoId = null;

  }

  // --- Processamento de Foto ---

  async function processPhoto(file) {
    
    showToast('Processando recibo...', 'info');

    try {
      
      // Criar objeto URL para a imagem
      const url = URL.createObjectURL(file);
      
      currentPhotoId = file.name;
      
      // Iniciar Tesseract.js (usando Canvas API no browser)
      const worker = await Tesseract.createWorker({
        logger: myLogger,
        workerPath: 'https://unpkg.com/tesseract.js@v4.0.2/worker/wasm/scan.wasm',
        lang: 'por' // Português do Brasil (ajustar conforme necessário)
      });

      const recognitionResult = await worker.recognize(url);
      
      // Finalizar worker e liberar memória
      await worker.terminate();
      URL.revokeObjectURL(url);

      // Extrair texto
      const text = recognitionResult.data.text;
      
      showToast(`Texto extraído: ${text.substring(0, 150)}...`, 'success');

      // Tentativa de extrair valor total via regex e heurística
      const extractedValue = extractTotalAmountFromText(text);

      if (extractedValue) {
        
        showToast(`Valor detectado: ${formatCurrency(extractedValue / 100)}`, 'success');

        fillExpenseForm(extractedValue / 100); // Preencher formulário em Reais
        
      } else {
        
        ocrResult.innerHTML = `
          <div class="p-3 bg-yellow-50 border border-yellow-200 rounded text-sm">
            <strong>⚠️ Valor não detectado automaticamente.</strong><br>
            O texto extraído foi:<br>
            <pre class="mt-1 text-xs font-mono break-all">${escapeHtml(text.substring(0, 300))}</pre>
          </div>
        `;

      }

    } catch (error) {
      
      console.error('Erro ao processar foto: ', error);
      showToast('Erro ao ler recibo: ' + error.message, 'error');

    } finally {
      
      resetOCR();

    }

  }

  // --- Heurística de Extração de Valor Total (Regex + Lógica) ---

  function extractTotalAmountFromText(text) {
    
    let extractedValue = null;

    // Regex para detectar formato brasileiro de moeda: "R$ X,XX" ou "R$ XX,XXX.XX"
    const currencyRegex = /(?:R\$|\$|Reais)\s*[\d,]+\.?[\d]{0,2}/gi;
    
    const matches = text.match(currencyRegex);

    if (matches && matches.length > 0) {
      
      // Pegar o valor mais alto encontrado
      let maxAmount = 0;
      
      for (const match of matches) {
        try {
          const amount = parseFloat(match.replace('R$', '').replace(',', '.'));
          if (!isNaN(amount) && amount > maxAmount) {
            maxAmount = amount;
          }
        } catch (e) {
          // Ignorar matches inválidos
        }
      }

      if (maxAmount > 0) {
        extractedValue = maxAmount * 100; // Converter para centavos inteiros
      }

    } else {
      
      // Heurística alternativa: extrair qualquer número maior que X (valor mínimo plausível)
      const numberRegex = /[\d,]+\.?[\d]{0,2}/g;
      const numbers = text.match(numberRegex);
      
      if (numbers && numbers.length > 0) {
        let maxNumber = 0;
        
        for (const num of numbers) {
          try {
            const value = parseFloat(num.replace(',', '.'));
            if (!isNaN(value) && value > maxNumber) {
              maxNumber = value;
            }
          } catch (e) {}
        }

        // Se encontrar número maior que 10, considerá-lo como valor plausível
        if (maxNumber >= 10) {
          extractedValue = Math.round(maxNumber * 100);
        }

      }

    }

    return extractedValue;

  }

  // --- Preenchimento Automático do Formulário de Compra ---

  function fillExpenseForm(amountInCentavos) {
    
    const form = document.getElementById('expense-form');
    
    if (!form) return;

    const amountInput = document.getElementById('amount-input');
    const descriptionInput = document.getElementById('description-input');
    const expenseDateInput = document.getElementById('expense-date-input');
    const paidBySelect = document.getElementById('paid-by-select');
    const participantsSelect = document.getElementById('participants-select');

    // Preencher valor (centavos inteiros convertidos para Reais)
    amountInput.value = formatCurrency(amountInCentavos / 100);

    // Limpar outros campos
    descriptionInput.value = '';
    
    if (!expenseDateInput.value || isNaN(expenseDateInput.value)) {
      expenseDateInput.valueAsDate = new Date();
    }

    // Reset seleção de participantes (todos marcados por padrão)
    participantsSelect.innerHTML = '';
    
    getParticipants().then(participants => {
      
      for (const p of participants) {
        const checkbox = document.createElement('label');
        
        checkbox.className = 'flex items-center cursor-pointer';
        
        const input = document.createElement('input');
        input.type = 'checkbox';
        input.value = p.id.toString();
        input.checked = true; // Todos marcados por padrão
        input.onchange = autoSelectParticipate(p.id);

        const span = document.createElement('span');
        span.className = 'ml-2 text-gray-700';
        span.textContent = p.name;

        checkbox.appendChild(input);
        checkbox.appendChild(span);
        
        participantsSelect.appendChild(checkbox);

      }

    }).catch(error => {
      
      console.error('Erro ao carregar participantes para formulário: ', error);
      
    });

  }

  // --- Utilitários de OCR ---

  function myLogger(message, data = {}) {
    
    console.log(`Tesseract: ${message}`, data);

  }

  function escapeHtml(text) {
    
    const map = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#039;'
    };
    
    return text.replace(/[&<>"']/g, m => map[m]);

  }

  function formatCurrency(value) {
    
    if (value === null || value === undefined || isNaN(value)) {
      return 'R$ 0,00';
    }

    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);

  }

  // --- Exportação para index.html ---

  window.initOCR = initOCR;
  window.resetOCR = resetOCR;
  
})();

// Executar imediatamente se já houver DOM
if (document.readyState === 'complete' || document.documentElement.outerHTML.length > 0) {
  initOCR();
}
