// Controle de Despesas de Viagem - Gerenciamento de Participantes e Acerto de Contas
// Integrado com index.html, config.js e expenses.js

document.addEventListener('DOMContentLoaded', function() {
  let currentParticipantId = null; // ID do participante sendo editado
  
  // --- Inicialização ---
  
  // Carregar participantes ao iniciar (pode ser feito em index.html também)
  async function loadParticipants() {
    try {
      const participants = await getParticipants();
      
      // Atualizar selects nos formulários de despesas
      updateSelectOptions('paid-by-select', 'new-paid-by-select', 'edit-paid-by-select');
      updateParticipantsSelection('participants-select', 'new-participants-select', 'edit-participants-select');
      
      // Renderizar lista na aba Família
      renderParticipantsList(participants);
      
      // Atualizar filtro de despesas por participante
      renderParticipantFilter();
      
    } catch (error) {
      showToast('Erro ao carregar participantes: ' + error.message, 'error');
    }
  }

  function updateSelectOptions(id1, id2, id3) {
    const options = `<option value="">Selecione o participante...</option>`;
    
    getParticipants().then(participants => {
      participants.forEach(p => {
        const isSelected1 = document.getElementById(id1)?.value === p.id.toString();
        const isSelected2 = document.getElementById(id2)?.value === p.id.toString();
        const isSelected3 = document.getElementById(id3)?.value === p.id.toString();
        
        options += `
          <option value="${p.id}" ${isSelected1 || isSelected2 || isSelected3 ? 'selected' : ''}>${p.name}</option>
        `;
      });
      
      if (document.getElementById(id1)) document.getElementById(id1).innerHTML = options;
      if (document.getElementById(id2)) document.getElementById(id2).innerHTML = options;
      if (document.getElementById(id3)) document.getElementById(id3).innerHTML = options;
    }).catch(error => {
      console.error('Erro ao atualizar selects: ', error);
    });
  }

  function updateParticipantsSelection(containerId1, containerId2, containerId3) {
    const containers = [document.getElementById(containerId1), document.getElementById(containerId2), document.getElementById(containerId3)];
    
    containers.forEach((container, index) => {
      if (!container) return;
      
      const html = ''; // Template string para construir HTML
      
      getParticipants().then(participants => {
        participants.forEach(p => {
          container.innerHTML += `
            <label class="flex items-center cursor-pointer">
              <input type="checkbox" value="${p.id}" ${index === 0 ? 'checked' : ''} onchange="autoSelectParticipate(${p.id})">
              <span class="ml-2 text-gray-700">${p.name}</span>
            </label>
          `;
        });
      }).catch(error => {
        console.error('Erro ao carregar participantes: ', error);
      });
    });
  }

  // --- CRUD de Participantes ---

  function showAddParticipantModal() {
    document.getElementById('add-participant-modal').showModal();
  }

  async function handleAddParticipant(event) {
    event.preventDefault();
    
    const nameInput = event.target.querySelector('#new-name-input');
    const name = nameInput.value.trim();
    
    if (!name) {
      showToast('Nome do participante é obrigatório!', 'warning');
      return;
    }

    try {
      await createParticipant(name);
      closeModal('add-participant-modal');
      
      // Recarregar participantes
      loadParticipants();
      
      showToast(`Participante "${name}" adicionado com sucesso!`, 'success');
    } catch (error) {
      showToast('Erro ao adicionar participante: ' + error.message, 'error');
    } finally {
      event.target.reset();
    }
  }

  async function deleteParticipant(id) {
    try {
      await deleteParticipant(id);
      
      // Recarregar participantes
      loadParticipants();
      
      showToast('Participante removido com sucesso!', 'success');
    } catch (error) {
      showToast('Erro ao remover participante: ' + error.message, 'error');
    }
  }

  async function updateParticipant(id, newName) {
    try {
      await updateParticipant(id, newName);
      
      // Recarregar participantes e atualizar UI
      loadParticipants();
      
      showToast('Participante atualizado com sucesso!', 'success');
    } catch (error) {
      showToast('Erro ao atualizar participante: ' + error.message, 'error');
    }
  }

  // --- Renderização da Lista de Participantes ---

  function renderParticipantsList(participants) {
    const listContainer = document.getElementById('participants-list');
    
    if (!listContainer) return;
    
    if (participants.length === 0) {
      listContainer.innerHTML = '<p class="text-center text-gray-500 py-8">📭 Nenhum participante registrado.</p>';
      return;
    }

    // Ordenar: participantes com mais gastos primeiro
    const sortedParticipants = [...participants].sort((a, b) => {
      const spentA = getParticipantTotalSpent(a.id);
      const spentB = getParticipantTotalSpent(b.id);
      return spentB - spentA;
    });

    listContainer.innerHTML = sortedParticipants.map(p => {
      const totalPaid = getParticipantTotalPaid(p.id);
      const totalConsumed = getParticipantTotalConsumed(p.id);
      const balance = calculateBalance(totalPaid, totalConsumed);
      
      // Cores baseadas no saldo
      let balanceClass = 'text-gray-700';
      if (balance > 0) { // Deve receber
        balanceClass = 'text-green-600 font-bold';
      } else if (balance < -0.10) { // Deve pagar (> 10 centavos)
        balanceClass = 'text-red-600 font-bold';
      }

      return `
        <div class="bg-white rounded-xl shadow-md p-4 border-l-4 ${balance >= 0 ? 'border-green-500' : 'border-orange-400'}">
          <div class="flex justify-between items-start mb-2">
            <h3 class="text-lg font-bold text-gray-800 truncate pr-2">${p.name}</h3>
            ${balance >= 0 ? '<span class="px-2 py-1 bg-green-100 text-green-700 rounded-full text-xs font-semibold">A RECEBER</span>' : ''}
          </div>

          <div class="grid grid-cols-2 gap-3 text-sm mt-2">
            <div>
              <p class="text-gray-500 text-xs uppercase tracking-wide mb-1">Total Pago</p>
              <p class="font-semibold text-blue-700">${formatCurrency(totalPaid)}</p>
            </div>
            <div>
              <p class="text-gray-500 text-xs uppercase tracking-wide mb-1">Total Consumido</p>
              <p class="font-semibold text-red-600">${formatCurrency(totalConsumed)}</p>
            </div>
          </div>

          <div class="mt-3 pt-2 border-t border-gray-100 flex justify-between items-center">
            <span class="text-xs text-gray-500 uppercase tracking-wide">Saldo Final</span>
            <p class="${balanceClass} font-bold text-lg" title="R$ ${(balance/100).toFixed(2)}">${formatCurrency(balance / 100)}</p>
          </div>

          <button onclick="editParticipant('${p.id}', '${p.name.replace(/'/g, "\\'")}')" 
                  class="w-full mt-3 bg-blue-50 hover:bg-blue-100 text-blue-600 font-semibold py-2 px-3 rounded-lg transition-colors">
            ✏️ Editar
          </button>

          <div class="flex gap-2 mt-2">
            ${getParticipantHasExpenses(p.id) ? `
              <button onclick="deleteExpenseOfParticipant('${p.id}')" 
                      class="flex-1 bg-red-50 hover:bg-red-100 text-red-600 font-semibold py-2 px-3 rounded-lg transition-colors" title="Excluir todos os gastos deste participante">
                🗑️ Excluir Gastos
              </button>
            ` : ''}
            
            <button onclick="deleteParticipant('${p.id}')" 
                    class="flex-1 bg-red-50 hover:bg-red-100 text-red-600 font-semibold py-2 px-3 rounded-lg transition-colors" title="Excluir participante">
              🗑️ Excluir
            </button>
          </div>
        </div>
      `;
    }).join('');

    // Atualizar modal de edição se estiver aberto
    updateEditParticipantModal(sortedParticipants.find(p => p.id === currentParticipantId));
  }

  function editParticipant(id, name) {
    currentParticipantId = id;
    
    const modal = document.getElementById('edit-participant-modal');
    if (modal && !modal.hasAttribute('open')) {
      const nameInput = document.querySelector('#new-name-input');
      nameInput.value = name;
      
      // Abre o modal existente em vez de criar novo
      modal.showModal();
    } else {
      showToast('Modal de edição já aberto', 'info');
    }
  }

  async function handleEditParticipant(event) {
    event.preventDefault();
    
    const nameInput = document.querySelector('#new-name-input');
    let newName = nameInput.value.trim() || '';
    
    try {
      await updateParticipant(currentParticipantId, newName);
      closeModal('edit-participant-modal');
      
      showToast(`Participante atualizado para "${newName}"`, 'success');
    } catch (error) {
      showToast('Erro ao atualizar participante: ' + error.message, 'error');
    } finally {
      event.target.reset();
    }
  }

  function closeModal(modalId) {
    if (modalId) {
      const modal = document.getElementById(modalId);
      if (modal) {
        modal.close();
        modal.removeAttribute('open');
        
        // Reset modal inputs
        const formInputs = modal.querySelectorAll('input[name]');
        formInputs.forEach(input => input.value = '');
        
        currentParticipantId = null;
      }
    }
  }

  // --- Cálculos Financeiros ---

  function getParticipantTotalPaid(participantId) {
    return calculateCentavos(getExpensesByParticipant(participantId, null));
  }

  function getParticipantTotalConsumed(participantId) {
    const splits = getExpenseSplitOfParticipant(participantId);
    
    if (!splits || splits.length === 0) {
      return 0;
    }

    let totalConsumed = 0;
    
    for (const split of splits) {
      const expenseDetails = getExpenseById(split.expense_id);
      
      if (!expenseDetails) continue;
      
      // Calcular quanto este participante deve consumir desta compra
      // (divisão seletiva baseada nos checkboxes marcados na hora da criação)
      totalConsumed += calculateAmountPerParticipant(expenseDetails, split.participant_id);
    }

    return totalConsumed;
  }

  function calculateBalance(totalPaid, totalConsumed) {
    return totalPaid - totalConsumed;
  }

  // --- Algoritmo de Acerto de Contas (Moore's Algorithm Simplified) ---

  async function calculateSettlement() {
    
    const endDate = new Date('2027-01-03'); // Data limite: 03/01/2027
    
    try {
      document.getElementById('loading-acerto').classList.remove('hidden');
      document.getElementById('acerto-results').classList.add('hidden');

      // Buscar todos os gastos até a data limite
      const expenses = await getExpenses(null, '2026-12-27', endDate.toISOString());
      
      // Agrupar gastos por participante que pagou
      const paidByParticipantMap = new Map(); // id -> total pago
      
      for (const expense of expenses) {
        if (!expense.paid_by) continue;
        
        if (!paidByParticipantMap.has(expense.paid_by.id)) {
          paidByParticipantMap.set(expense.paid_by.id, 0);
        }
        
        paidByParticipantMap.get(expense.paid_by.id) += parseFloat(expense.amount) * 100; // Centavos
      }

      // Buscar todos os participantes
      const allParticipants = await getParticipants();

      // Calcular total gasto por participante (consumo, não pagamento direto)
      const totalConsumedMap = new Map(); // id -> centavos
      
      for (const expense of expenses) {
        if (!expense.paid_by || !expense.expense_splits.length) continue;
        
        const splitsByExpense = expense.expense_splits.map(s => s.participant_id);
        
        let amountPerParticipant = 0;
        
        // Calcular divisão seletiva para este gasto
        for (const split of expense.expense_splits) {
          amountPerParticipant += calculateAmountPerParticipant(expense, split.participant_id);
        }
        
        totalConsumedMap.set(expense.paid_by.id, (totalConsumedMap.get(expense.paid_by.id) || 0) + parseFloat(amountPerParticipant));
      }

      // Calcular saldo final para cada participante
      const participantBalances = [];
      
      for (const p of allParticipants) {
        const totalPaid = paidByParticipantMap.get(p.id) || 0; // Quanto pagou diretamente
        const totalConsumed = totalConsumedMap.get(p.id) || 0; // Quanto consumiu
        
        const balance = Math.round(totalPaid - totalConsumed); // Em centavos inteiros
        
        participantBalances.push({ ...p, balance });
      }

      // Ordenar por saldo (positivos primeiro - devem receber)
      participantBalances.sort((a, b) => a.balance - b.balance);

      // Calcular transferência mínima para zerar todos os saldos
      // Algoritmo: sempre transferir do que deve pagar (negativo) para o que recebe (positivo)
      const settlementTransactions = [];
      let currentBalanceIndex = 0;
      
      while (participantBalances.some(p => p.balance !== 0)) {
        // Encontre quem está com saldo negativo (deve pagar)
        const payer = participantBalances.find(p => p.balance < 0);
        // Encontre quem está com saldo positivo (recebe)
        const receiver = participantBalances.find(p => p.balance > 0);
        
        if (!payer || !receiver) break;

        // Transferência: mínimo entre quanto o pagador deve e quanto o receptor recebe
        const transferAmount = Math.min(Math.abs(payer.balance), receiver.balance); // Em centavos
        
        settlementTransactions.push({ payerId: payer.id, receiverId: receiver.id, amount: transferAmount });

        // Atualizar balances (simulação, não salva no banco)
        const newBalancePayer = payer.balance + transferAmount;
        const newBalanceReceiver = receiver.balance - transferAmount;
        
        const indexOfPayer = participantBalances.findIndex(p => p.id === payer.id);
        const indexOfReceiver = participantBalances.findIndex(p => p.id === receiver.id);
        
        participantBalances[indexOfPayer] = { ...payer, balance: newBalancePayer };
        participantBalances[indexOfReceiver] = { ...receiver, balance: newBalanceReceiver };
      }

      // Renderizar resultados
      renderSettlementResults(settlementTransactions);
      
      document.getElementById('loading-acerto').classList.add('hidden');
      document.getElementById('acerto-results').classList.remove('hidden');

    } catch (error) {
      showToast('Erro ao calcular acerto de contas: ' + error.message, 'error');
      console.error(error);
    } finally {
      // Limpar seleção de participantes
      const selects = ['paid-by-select', 'new-paid-by-select', 'edit-paid-by-select'];
      for (const select of selects) {
        document.getElementById(select)?.querySelector('option[selected]').remove();
        const firstOption = document.getElementById(select).options[0];
        firstOption.selected = true;
        firstOption.value = '';
      }
    }
  }

  function renderSettlementResults(transactions) {
    const container = document.getElementById('transfer-list');
    
    if (!container || transactions.length === 0) {
      container.innerHTML = '<p class="text-center text-gray-500 py-8">✅ Todos os saldos já estão zerados! 🎉</p>';
      return;
    }

    // Ordenar transações: maiores valores primeiro
    const sortedTransactions = [...transactions].sort((a, b) => b.amount - a.amount);
    
    container.innerHTML = sortedTransactions.map(t => {
      const payerName = allParticipants.find(p => p.id === t.payerId)?.name || 'Desconhecido';
      const receiverName = allParticipants.find(p => p.id === t.receiverId)?.name || 'Desconhecido';
      
      return `
        <div class="flex justify-between items-center bg-white rounded-lg p-4 shadow-md border-l-4 border-green-500">
          <div class="text-sm">
            <span class="font-semibold text-gray-700">${payerName}</span> → 
            <span class="font-semibold text-blue-600">${receiverName}</span>
          </div>
          <p class="text-lg font-bold text-green-600">${formatCurrency(t.amount / 100)}</p>
        </div>
      `;
    }).join('');

    showToast(`Acerto calculado com sucesso! ${transactions.length} transferência(s) necessária(s).`, 'success');
  }

  // --- Utilitários de Cálculo de Divisão Seletiva ---

  function calculateAmountPerParticipant(expense, participantId) {
    const total = parseFloat(expense.amount);
    
    if (expense.expense_splits.length === 0) {
      return total; // Participou todos os participantes
    }

    const selectedParticipants = expense.expense_splits.map(s => s.participant_id).sort();
    const allParticipants = allParticipants.sort((a, b) => a.id.localeCompare(b.id));
    
    // Verificar se o participante selecionado está na lista de participantes da compra
    const isParticipantSelected = selectedParticipants.includes(participantId);

    if (!isParticipantSelected) {
      return 0; // Participante não marcou como consumidor desta compra
    }

    // Calcular quanto cada participante deve consumir
    let totalConsumedByOthers = 0;
    
    for (const otherId of selectedParticipants.filter(id => id !== participantId)) {
      if (allParticipants.find(p => p.id === otherId)) {
        totalConsumedByOthers += parseFloat(calculateAmountPerParticipant(expense, otherId)); // Recursivo!
      }
    }

    return total - totalConsumedByOthers;
  }

  function calculateCentavos(amounts) {
    if (!amounts || amounts.length === 0) return 0;
    
    const sum = amounts.reduce((acc, val) => acc + (parseFloat(val) * 100), 0); // Converter para centavos
    return Math.round(sum);
  }

  function distributeRemainder(totalCentavos, numberOfParticipants) {
    let remainder = totalCentavos % numberOfParticipants; // Resto da divisão
    
    if (remainder === 0 || numberOfParticipants === 1) {
      const perPerson = totalCentavos / numberOfParticipants;
      return Array(numberOfParticipants).fill(perPerson);
    }

    const baseAmount = Math.floor(totalCentavos / numberOfParticipants);
    const extraDistributed = Array(remainder).fill(baseAmount + 1).concat(Array(numberOfParticipants - remainder).fill(baseAmount));
    
    // Ordenar para determinismo (participantes com menor ID recebem primeiro o centavo a mais)
    return extraDistributed.sort((a, b) => {
      const indexA = allParticipants.findIndex(p => p.id === participants.find(p => p.name === 'Alice')[0]?.id);
      const indexB = allParticipants.findIndex(p => p.id === participants.find(p => p.name === 'Bob')[1]?.id);
      return indexA - indexB;
    });

  }

  // --- Filtros e Buscas ---

  function renderParticipantFilter() {
    const filterSelect = document.getElementById('expense-filter');
    
    if (!filterSelect) return;
    
    getParticipants().then(participants => {
      let options = `<option value="">Todos os participantes</option>`;
      
      participants.forEach(p => {
        options += `
          <option value="${p.id}">${p.name}</option>
        `;
      });
      
      filterSelect.innerHTML = options;
    }).catch(error => {
      console.error('Erro ao renderizar filtro de participantes: ', error);
    });
  }

  // --- Funções CRUD para Expenses (Integração com expenses.js) ---

  function getExpensesByParticipant(participantId, startDate, endDate) {
    return supabase.from('expenses').select('*')
      .eq('paid_by', participantId.toString())
      .range(startDate ? new Date(startDate).toISOString() : null, new Date(endDate).toISOString());
  }

  function getExpenseById(id) {
    return supabase.from('expenses').select('*').eq('id', id);
  }

  function getExpenseSplitOfParticipant(participantId) {
    return supabase.from('expense_splits').select('*')
      .eq('participant_id', participantId.toString());
  }

  // --- Funções de Apoio (Global para index.html) ---

  async function loadAllData() {
    await Promise.all([loadParticipants(), calculateSettlement(), renderExpenses()]);
  }

  window.loadAllData = loadAllData;

  // Exportar funções globais para uso em index.html
  window.getAllParticipants = getParticipants;
  
});