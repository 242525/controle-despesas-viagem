// Controle de Despesas de Viagem - CRUD de Compras e Divisão Seletiva

window.renderExpenses = function() {
  const container = document.getElementById('expenses-list');
  const emptyEl = document.getElementById('no-expenses');
  if (!container) return;

  const participants = window.appState.participants || [];
  const allExpenses = window.appState.expenses || [];
  const participantMap = new Map(participants.map(p => [String(p.id), p.name]));

  const filterParticipant = document.getElementById('expense-filter')?.value || '';
  const filterDate = document.getElementById('expense-start-date')?.value || '';

  const filtered = allExpenses.filter(exp => {
    if (filterParticipant && String(exp.paid_by) !== String(filterParticipant)) {
      return false;
    }
    if (filterDate && String(exp.expense_date).split('T')[0] !== filterDate) {
      return false;
    }
    return true;
  });

  if (filtered.length === 0) {
    container.innerHTML = '';
    if (emptyEl) emptyEl.classList.remove('hidden');
    return;
  }

  if (emptyEl) emptyEl.classList.add('hidden');

  container.innerHTML = filtered
    .map(exp => {
      const totalCentavos = window.toCentavos(exp.amount);
      const payerName = participantMap.get(String(exp.paid_by)) || 'Desconhecido';
      const shareMap = window.splitExpenseCentavos(exp, participants);

      const badges = [];
      shareMap.forEach((shareCentavos, pid) => {
        const pName = participantMap.get(pid) || 'Familiar';
        badges.push(`
          <span class="inline-flex items-center px-2 py-1 bg-blue-50 text-blue-700 rounded-md text-xs font-medium">
            ${window.escapeHtml(pName)}: ${window.formatCentavos(shareCentavos)}
          </span>
        `);
      });

      const isPartial =
        participants.length > 0 && shareMap.size > 0 && shareMap.size < participants.length;

      return `
        <div class="bg-white rounded-xl shadow-sm p-4 border-l-4 ${
          isPartial ? 'border-amber-400' : 'border-teal-500'
        }">
          <div class="flex justify-between items-start gap-2">
            <div>
              <div class="flex items-center gap-2 flex-wrap">
                <h3 class="text-base font-bold text-gray-800">${window.escapeHtml(exp.description)}</h3>
                ${
                  isPartial
                    ? '<span class="px-2 py-0.5 bg-amber-100 text-amber-800 rounded-full text-[11px] font-semibold">Divisão Seletiva</span>'
                    : ''
                }
              </div>
              <p class="text-xs text-gray-500 mt-1">
                ${window.formatDateBR(exp.expense_date)} • Pago por <strong>${window.escapeHtml(payerName)}</strong>
              </p>
            </div>
            <span class="text-blue-700 font-bold text-lg whitespace-nowrap">
              ${window.formatCentavos(totalCentavos)}
            </span>
          </div>

          <div class="mt-3 pt-2 border-t border-gray-100">
            <p class="text-[11px] text-gray-400 uppercase tracking-wide mb-1.5">
              Rateio (${shareMap.size} ${shareMap.size === 1 ? 'pessoa' : 'pessoas'})
            </p>
            <div class="flex flex-wrap gap-1.5">
              ${badges.join('') || '<span class="text-xs text-gray-400">Sem participantes vinculados</span>'}
            </div>
          </div>

          <div class="flex gap-2 mt-3 pt-2 border-t border-gray-100">
            <button onclick="openEditExpenseModal('${exp.id}')"
              class="flex-1 bg-blue-50 hover:bg-blue-100 text-blue-700 font-semibold py-2 px-3 rounded-lg text-xs transition-colors">
              Editar
            </button>
            <button onclick="confirmDeleteExpense('${exp.id}')"
              class="flex-1 bg-red-50 hover:bg-red-100 text-red-600 font-semibold py-2 px-3 rounded-lg text-xs transition-colors">
              Excluir
            </button>
          </div>
        </div>
      `;
    })
    .join('');
};

window.handleExpenseSubmit = async function(event) {
  event.preventDefault();

  const description = document.getElementById('description-input')?.value.trim();
  const amountRaw = document.getElementById('amount-input')?.value;
  const amountCentavos = window.toCentavos(amountRaw);
  const expenseDate = document.getElementById('expense-date-input')?.value;
  const paidById = document.getElementById('paid-by-select')?.value;

  const checkedBoxes = document.querySelectorAll('#participants-select input[type="checkbox"]:checked');
  const participantIds = Array.from(checkedBoxes).map(cb => cb.value);

  if (!description || amountCentavos <= 0 || !expenseDate || !paidById) {
    window.showToast('Preencha descrição, valor válido, data e quem pagou.', 'warning');
    return;
  }

  if (participantIds.length === 0) {
    window.showToast('Selecione pelo menos 1 participante para dividir esta compra.', 'warning');
    return;
  }

  const btn = document.getElementById('submit-expense-btn');
  if (btn) btn.disabled = true;

  try {
    await window.createExpense(description, amountCentavos, expenseDate, paidById, participantIds);
    window.showToast('Compra salva com sucesso!', 'success');

    // Limpar apenas descrição e valor para facilitar próximo lançamento
    document.getElementById('description-input').value = '';
    document.getElementById('amount-input').value = '';
    const ocrResult = document.getElementById('ocr-result');
    if (ocrResult) ocrResult.classList.add('hidden');

    await window.loadAllData();
    window.switchTab('expenses');
  } catch (err) {
    console.error(err);
    window.showToast(err.message, 'error');
  } finally {
    if (btn) btn.disabled = false;
  }
};

window.quickAddExpense = function() {
  const descInput = document.getElementById('description-input');
  const amountInput = document.getElementById('amount-input');
  const dateInput = document.getElementById('expense-date-input');

  if (descInput) descInput.value = '';
  if (amountInput) amountInput.value = '';
  if (dateInput && !dateInput.value) {
    dateInput.value = new Date().toISOString().split('T')[0];
  }
  if (descInput) descInput.focus();
  window.showToast('Pronto para lançar outro item da mesma nota (data e pagador mantidos).', 'info');
};

window.toggleAllSplitCheckboxes = function(containerId, checkedState) {
  const boxes = document.querySelectorAll(`#${containerId} input[type="checkbox"]`);
  boxes.forEach(cb => {
    cb.checked = checkedState;
  });
};

window.openEditExpenseModal = function(expenseId) {
  const expense = (window.appState.expenses || []).find(e => String(e.id) === String(expenseId));
  if (!expense) {
    window.showToast('Compra não encontrada.', 'error');
    return;
  }

  document.getElementById('edit-id').value = expense.id;
  document.getElementById('edit-description-input').value = expense.description || '';
  document.getElementById('edit-amount-input').value = window.fromCentavos(window.toCentavos(expense.amount));
  document.getElementById('edit-expense-date-input').value = String(expense.expense_date).split('T')[0];
  document.getElementById('edit-paid-by-select').value = expense.paid_by || '';

  const activeSplitIds = new Set(
    (expense.expense_splits || []).map(s => String(s.participant_id))
  );
  const participants = window.appState.participants || [];
  const container = document.getElementById('edit-participants-select');

  if (container) {
    container.innerHTML = participants
      .map(p => {
        const checked =
          activeSplitIds.size === 0 || activeSplitIds.has(String(p.id)) ? 'checked' : '';
        return `
          <label class="flex items-center gap-2 p-2 rounded-lg bg-gray-50 cursor-pointer border border-gray-200">
            <input type="checkbox" value="${p.id}" ${checked} class="w-4 h-4 text-blue-600 rounded">
            <span class="text-sm text-gray-800">${window.escapeHtml(p.name)}</span>
          </label>
        `;
      })
      .join('');
  }

  document.getElementById('edit-expense-modal').showModal();
};

window.handleEditExpense = async function(event) {
  event.preventDefault();

  const id = document.getElementById('edit-id')?.value;
  const description = document.getElementById('edit-description-input')?.value.trim();
  const amountCentavos = window.toCentavos(document.getElementById('edit-amount-input')?.value);
  const expenseDate = document.getElementById('edit-expense-date-input')?.value;
  const paidById = document.getElementById('edit-paid-by-select')?.value;

  const checkedBoxes = document.querySelectorAll('#edit-participants-select input[type="checkbox"]:checked');
  const participantIds = Array.from(checkedBoxes).map(cb => cb.value);

  if (!id || !description || amountCentavos <= 0 || !expenseDate || !paidById) {
    window.showToast('Preencha todos os campos obrigatórios.', 'warning');
    return;
  }

  if (participantIds.length === 0) {
    window.showToast('Selecione pelo menos 1 participante.', 'warning');
    return;
  }

  try {
    await window.updateExpense(id, description, amountCentavos, expenseDate, paidById, participantIds);
    window.closeModal('edit-expense-modal');
    window.showToast('Compra atualizada!', 'success');
    await window.loadAllData();
  } catch (err) {
    console.error(err);
    window.showToast(err.message, 'error');
  }
};

window.confirmDeleteExpense = async function(expenseId) {
  if (!window.confirm('Deseja realmente excluir esta compra?')) return;
  try {
    await window.deleteExpense(expenseId);
    window.showToast('Compra excluída!', 'success');
    await window.loadAllData();
  } catch (err) {
    console.error(err);
    window.showToast(err.message, 'error');
  }
};
