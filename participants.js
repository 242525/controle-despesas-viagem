// Controle de Despesas de Viagem - Participantes, Divisão em Centavos e Acerto de Contas

window.appState = window.appState || {
  participants: [],
  expenses: []
};

// Divide uma compra em centavos inteiros de forma determinística entre os participantes selecionados
window.splitExpenseCentavos = function(expense, allParticipants) {
  const totalCentavos = window.toCentavos(expense.amount);
  const splitIds =
    expense.expense_splits && expense.expense_splits.length > 0
      ? expense.expense_splits.map(s => String(s.participant_id))
      : allParticipants.map(p => String(p.id));

  // Ordenar IDs para distribuir eventuais centavos de resto de forma determinística
  const sortedIds = [...new Set(splitIds)].sort((a, b) => a.localeCompare(b));
  const n = sortedIds.length;
  const result = new Map();

  if (n === 0 || totalCentavos <= 0) {
    return result;
  }

  const base = Math.floor(totalCentavos / n);
  const remainder = totalCentavos % n;

  sortedIds.forEach((pid, idx) => {
    result.set(pid, base + (idx < remainder ? 1 : 0));
  });

  return result;
};

window.computeFinancialSummary = function(participants, expenses) {
  const paidMap = new Map();
  const consumedMap = new Map();

  participants.forEach(p => {
    const pid = String(p.id);
    paidMap.set(pid, 0);
    consumedMap.set(pid, 0);
  });

  let totalSpentCentavos = 0;

  expenses.forEach(exp => {
    const expCentavos = window.toCentavos(exp.amount);
    totalSpentCentavos += expCentavos;

    if (exp.paid_by) {
      const payerId = String(exp.paid_by);
      paidMap.set(payerId, (paidMap.get(payerId) || 0) + expCentavos);
    }

    const shareMap = window.splitExpenseCentavos(exp, participants);
    shareMap.forEach((shareCentavos, pid) => {
      consumedMap.set(pid, (consumedMap.get(pid) || 0) + shareCentavos);
    });
  });

  const summaries = participants.map(p => {
    const pid = String(p.id);
    const totalPaidCentavos = paidMap.get(pid) || 0;
    const totalConsumedCentavos = consumedMap.get(pid) || 0;
    const balanceCentavos = totalPaidCentavos - totalConsumedCentavos;

    return {
      ...p,
      totalPaidCentavos,
      totalConsumedCentavos,
      balanceCentavos
    };
  });

  return {
    totalSpentCentavos,
    summaries
  };
};

window.calculateSettlement = async function() {
  const loadingEl = document.getElementById('loading-acerto');
  const resultsEl = document.getElementById('acerto-results');
  const transferListEl = document.getElementById('transfer-list');

  if (loadingEl) loadingEl.classList.remove('hidden');
  if (resultsEl) resultsEl.classList.add('hidden');

  try {
    const participants = window.appState.participants;
    const expenses = window.appState.expenses;
    const { totalSpentCentavos, summaries } = window.computeFinancialSummary(participants, expenses);

    // Atualizar estatísticas globais
    const totalSpentEl = document.getElementById('total-spent');
    const avgPerPersonEl = document.getElementById('avg-per-person');
    const totalAccumulatedEl = document.getElementById('total-accumulated');

    const avgCentavos = participants.length > 0 ? Math.round(totalSpentCentavos / participants.length) : 0;
    if (totalSpentEl) totalSpentEl.textContent = window.formatCentavos(totalSpentCentavos);
    if (avgPerPersonEl) avgPerPersonEl.textContent = window.formatCentavos(avgCentavos);
    if (totalAccumulatedEl) totalAccumulatedEl.textContent = window.formatCentavos(totalSpentCentavos);

    // Renderizar cards de saldos individuais na aba Resumo
    window.renderParticipantsSummaryCards(summaries);

    // Algoritmo guloso de transferências mínimas em centavos inteiros
    const debtors = summaries
      .filter(s => s.balanceCentavos < 0)
      .map(s => ({ id: s.id, name: s.name, amount: Math.abs(s.balanceCentavos) }))
      .sort((a, b) => b.amount - a.amount);

    const creditors = summaries
      .filter(s => s.balanceCentavos > 0)
      .map(s => ({ id: s.id, name: s.name, amount: s.balanceCentavos }))
      .sort((a, b) => b.amount - a.amount);

    const transactions = [];
    let i = 0;
    let j = 0;

    while (i < debtors.length && j < creditors.length) {
      const transfer = Math.min(debtors[i].amount, creditors[j].amount);
      if (transfer > 0) {
        transactions.push({
          payerName: debtors[i].name,
          receiverName: creditors[j].name,
          amountCentavos: transfer
        });
      }

      debtors[i].amount -= transfer;
      creditors[j].amount -= transfer;

      if (debtors[i].amount === 0) i++;
      if (creditors[j].amount === 0) j++;
    }

    if (transferListEl) {
      if (transactions.length === 0) {
        transferListEl.innerHTML =
          '<p class="text-center text-gray-500 py-4 text-sm">Nenhum acerto pendente. Todos os saldos estão zerados!</p>';
      } else {
        transferListEl.innerHTML = transactions
          .map(
            t => `
            <div class="flex justify-between items-center py-3 px-2">
              <div class="text-sm">
                <span class="font-bold text-red-600">${window.escapeHtml(t.payerName)}</span>
                <span class="text-gray-500 mx-1">paga para</span>
                <span class="font-bold text-emerald-700">${window.escapeHtml(t.receiverName)}</span>
              </div>
              <span class="font-bold text-base text-blue-700 bg-blue-50 px-3 py-1 rounded-lg">
                ${window.formatCentavos(t.amountCentavos)}
              </span>
            </div>
          `
          )
          .join('');
      }
    }
  } catch (err) {
    console.error('Erro ao calcular acerto de contas:', err);
    window.showToast('Erro ao calcular acerto: ' + err.message, 'error');
  } finally {
    if (loadingEl) loadingEl.classList.add('hidden');
    if (resultsEl) resultsEl.classList.remove('hidden');
  }
};

window.renderParticipantsSummaryCards = function(summaries) {
  const container = document.getElementById('participants-summary');
  if (!container) return;

  if (!summaries || summaries.length === 0) {
    container.innerHTML =
      '<div class="bg-white rounded-xl p-6 text-center text-gray-500 shadow-sm">Cadastre os familiares na aba <strong>Família</strong> para começar.</div>';
    return;
  }

  const sorted = [...summaries].sort((a, b) => b.balanceCentavos - a.balanceCentavos);

  container.innerHTML = sorted
    .map(p => {
      const isPositive = p.balanceCentavos > 0;
      const isNegative = p.balanceCentavos < 0;
      const borderClass = isPositive
        ? 'border-emerald-500'
        : isNegative
        ? 'border-red-400'
        : 'border-gray-300';
      const balanceClass = isPositive
        ? 'text-emerald-600'
        : isNegative
        ? 'text-red-600'
        : 'text-gray-700';
      const badge = isPositive
        ? '<span class="px-2 py-0.5 bg-emerald-100 text-emerald-700 rounded-full text-xs font-semibold">A RECEBER</span>'
        : isNegative
        ? '<span class="px-2 py-0.5 bg-red-100 text-red-700 rounded-full text-xs font-semibold">A PAGAR</span>'
        : '<span class="px-2 py-0.5 bg-gray-100 text-gray-600 rounded-full text-xs font-semibold">QUITADO</span>';

      return `
        <div class="bg-white rounded-xl shadow-sm p-4 border-l-4 ${borderClass}">
          <div class="flex justify-between items-center mb-2">
            <h3 class="text-base font-bold text-gray-800">${window.escapeHtml(p.name)}</h3>
            ${badge}
          </div>
          <div class="grid grid-cols-3 gap-2 text-xs pt-2 border-t border-gray-100">
            <div>
              <p class="text-gray-500">Pago</p>
              <p class="font-semibold text-blue-700 text-sm">${window.formatCentavos(p.totalPaidCentavos)}</p>
            </div>
            <div>
              <p class="text-gray-500">Consumido</p>
              <p class="font-semibold text-gray-700 text-sm">${window.formatCentavos(p.totalConsumedCentavos)}</p>
            </div>
            <div class="text-right">
              <p class="text-gray-500">Saldo</p>
              <p class="font-bold text-sm ${balanceClass}">${window.formatCentavos(p.balanceCentavos)}</p>
            </div>
          </div>
        </div>
      `;
    })
    .join('');
};

window.renderFamilyList = function(summaries) {
  const container = document.getElementById('family-list');
  if (!container) return;

  if (!summaries || summaries.length === 0) {
    container.innerHTML =
      '<p class="text-center text-gray-500 py-8">Nenhum familiar cadastrado ainda.</p>';
    return;
  }

  container.innerHTML = summaries
    .map(p => {
      const safeName = window.escapeHtml(p.name).replace(/'/g, '&#39;');
      return `
        <div class="bg-white rounded-xl shadow-sm p-4 flex items-center justify-between gap-3">
          <div>
            <h3 class="font-bold text-gray-800">${window.escapeHtml(p.name)}</h3>
            <p class="text-xs text-gray-500">
              Pago: ${window.formatCentavos(p.totalPaidCentavos)} • Consumido: ${window.formatCentavos(p.totalConsumedCentavos)}
            </p>
          </div>
          <div class="flex gap-2">
            <button onclick="openEditParticipantModal('${p.id}', '${safeName}')"
              class="px-3 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded-lg text-xs font-semibold">
              Editar
            </button>
            <button onclick="confirmDeleteParticipant('${p.id}', '${safeName}')"
              class="px-3 py-1.5 bg-red-50 hover:bg-red-100 text-red-600 rounded-lg text-xs font-semibold">
              Excluir
            </button>
          </div>
        </div>
      `;
    })
    .join('');
};

window.syncParticipantControls = function(participants) {
  const selectIds = ['paid-by-select', 'edit-paid-by-select', 'expense-filter'];
  selectIds.forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    const prev = el.value;
    const placeholder =
      id === 'expense-filter' ? 'Todos os participantes' : 'Selecione quem pagou...';
    el.innerHTML =
      `<option value="">${placeholder}</option>` +
      participants
        .map(p => `<option value="${p.id}">${window.escapeHtml(p.name)}</option>`)
        .join('');
    if (prev && participants.some(p => String(p.id) === String(prev))) {
      el.value = prev;
    }
  });

  // Checkboxes na aba Nova Compra (todos marcados por padrão)
  const newCheckboxesEl = document.getElementById('participants-select');
  if (newCheckboxesEl) {
    if (participants.length === 0) {
      newCheckboxesEl.innerHTML =
        '<p class="text-xs text-amber-600">Cadastre os familiares na aba Família primeiro.</p>';
    } else {
      newCheckboxesEl.innerHTML = participants
        .map(
          p => `
          <label class="flex items-center gap-2 p-2 rounded-lg bg-gray-50 hover:bg-blue-50 cursor-pointer border border-gray-200">
            <input type="checkbox" name="split_participants" value="${p.id}" checked class="w-4 h-4 text-blue-600 rounded">
            <span class="text-sm text-gray-800 font-medium">${window.escapeHtml(p.name)}</span>
          </label>
        `
        )
        .join('');
    }
  }
};

window.openAddParticipantModal = function() {
  const modal = document.getElementById('add-participant-modal');
  const input = document.getElementById('new-name-input');
  if (input) input.value = '';
  if (modal) modal.showModal();
};

window.handleAddParticipant = async function(event) {
  event.preventDefault();
  const input = document.getElementById('new-name-input');
  const name = input ? input.value.trim() : '';
  if (!name) {
    window.showToast('Informe o nome do familiar.', 'warning');
    return;
  }
  try {
    await window.createParticipant(name);
    window.closeModal('add-participant-modal');
    window.showToast(`${name} adicionado(a) à viagem!`, 'success');
    await window.loadAllData();
  } catch (err) {
    window.showToast(err.message, 'error');
  }
};

window.openEditParticipantModal = function(id, name) {
  const modal = document.getElementById('edit-participant-modal');
  const idInput = document.getElementById('edit-participant-id');
  const nameInput = document.getElementById('edit-name-input');
  if (idInput) idInput.value = id;
  if (nameInput) nameInput.value = name;
  if (modal) modal.showModal();
};

window.handleEditParticipant = async function(event) {
  event.preventDefault();
  const id = document.getElementById('edit-participant-id')?.value;
  const name = document.getElementById('edit-name-input')?.value.trim();
  if (!id || !name) {
    window.showToast('Informe um nome válido.', 'warning');
    return;
  }
  try {
    await window.updateParticipant(id, name);
    window.closeModal('edit-participant-modal');
    window.showToast('Nome atualizado!', 'success');
    await window.loadAllData();
  } catch (err) {
    window.showToast(err.message, 'error');
  }
};

window.confirmDeleteParticipant = async function(id, name) {
  if (!window.confirm(`Deseja remover "${name}"? Compras vinculadas podem ser afetadas.`)) {
    return;
  }
  try {
    await window.deleteParticipant(id);
    window.showToast('Participante removido.', 'success');
    await window.loadAllData();
  } catch (err) {
    window.showToast(err.message, 'error');
  }
};
