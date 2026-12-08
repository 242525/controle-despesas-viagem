// Controle de Despesas de Viagem - Gestão de Compras e Divisão Seletiva
// Integrado com index.html, config.js, participants.js e ocr.js

const supabase = window.SupabaseConfig; // Cliente Supabase

if (!supabase) {
  console.warn('⚠️ Configuração do Supabase não carregada. Verifique config.js');
}

let currentExpenseIdToEdit = null; // ID da compra sendo editada no modal
let filtersApplied = {}; // Rastrear filtros aplicados para reset

// --- Inicialização ---

document.addEventListener('DOMContentLoaded', function() {
  loadAllData();
  
  // Atualizar selects de "Quem Pagou" ao carregar
  updateSelectOptionsForPaidBy();
});

function loadAllData() {
  Promise.all([
    loadParticipants(),
    calculateSettlement(),
    renderExpenses()
  ]).catch(error => {
    console.error('Erro ao carregar dados iniciais: ', error);
    showToast('Erro ao carregar dados: ' + error.message, 'error');
  });
}

// --- CRUD de Compras (Create/Read) ---

async function addExpense(description, amount, expenseDate, paidById, participantsIds) {
  
  // Validar entradas
  if (!description || !amount || !expenseDate || !paidById || !participantsIds || participantsIds.length === 0) {
    showToast('Preencha todos os campos!', 'warning');
    return null;
  }

  try {
    // 1. Criar o gasto no banco
    const expense = await createExpense(description, amount, expenseDate, paidById);
    
    if (!expense) {
      throw new Error('Falha ao criar gasto no banco');
    }

    // 2. Registrar divisão seletiva para cada participante selecionado
    for (const pid of participantsIds) {
      await createExpenseSplit(expense.id, pid);
    }

    showToast('Compra registrada com sucesso! ✅', 'success');

    return expense;

  } catch (error) {
    console.error('Erro ao registrar gasto: ', error);
    showToast('Erro ao registrar compra: ' + error.message, 'error');
    return null;
  }
}

async function updateExpense(id, description, amount, expenseDate, paidById, participantsIds) {
  
  if (!id || !description || !amount || !expenseDate || !paidById) {
    showToast('Preencha todos os campos!', 'warning');
    return false;
  }

  try {
    
    // Verificar se existem splits para excluir (exclusão total dos antigos)
    const oldSplits = await getExpenseSplit(id);
    if (oldSplits && oldSplits.length > 0) {
      for (const split of oldSplits) {
        await deleteExpenseSplit(split.id);
      }
    }

    // Atualizar o gasto principal
    await updateExpenseInternal(id, description, amount, expenseDate, paidById);

    showToast('Compra atualizada com sucesso! ✅', 'success');

    return true;

  } catch (error) {
    console.error('Erro ao atualizar gasto: ', error);
    showToast('Erro ao atualizar compra: ' + error.message, 'error');
    return false;
  }
}

async function deleteExpense(id) {
  
  try {
    // Excluir splits (dependência)
    const splits = await getExpenseSplit(id);
    
    for (const split of splits || []) {
      await deleteExpenseSplit(split.id);
    }

    // Excluir o gasto principal
    await deleteExpenseInternal(id);
    
    showToast('Compra excluída com sucesso! ✅', 'success');

    return true;

  } catch (error) {
    console.error('Erro ao excluir gasto: ', error);
    showToast('Erro ao excluir compra: ' + error.message, 'error');
    return false;
  }
}

// --- Funções Internas (Acesso direto para evitar duplicação de código) ---

async function createExpenseInternal(description, amount, expenseDate, paidById) {
  
  const expense = await supabase.from('expenses').insert([{
    description: description.trim(),
    amount: parseFloat(amount).toFixed(2), // Converter para string com 2 casas decimais
    expense_date: expenseDate.toISOString().split('T')[0],
    paid_by: paidById.id.toString()
  }]).select();

  if (expense.length === 0) {
    throw new Error('Falha ao criar gasto no banco');
  }

  return expense[0];

}

async function updateExpenseInternal(id, description, amount, expenseDate, paidById) {
  
  await supabase.from('expenses').update({
    description: description.trim(),
    amount: parseFloat(amount).toFixed(2),
    expense_date: expenseDate.toISOString().sub(10, 2).toISOString().split('T')[0], // Corrigir data para o formato YYYY-MM-DD
    paid_by: paidById.id.toString()
  }).eq('id', id);

}

async function deleteExpenseInternal(id) {
  
  await supabase.from('expenses').delete().match({ id });

}

// --- Divisão Seletiva (Read - Calcula quanto cada participante consome de uma compra) ---

function calculateAmountPerParticipant(expense, participantId) {
  
  // Se a compra não tem divisão definida, todos participam igualmente
  if (!expense.expense_splits || expense.expense_splits.length === 0) {
    return parseFloat(expense.amount);
  }

  const selectedParticipantIds = new Set(expense.expense_splits.map(s => s.participant_id));
  
  // Se o participante não está na lista de participantes desta compra, ele consome 0
  if (!selectedParticipantIds.has(participantId.id)) {
    return 0;
  }

  // Calcular quanto cada outro participante selecionado deve consumir
  let totalFromOthers = 0;
  
  for (const otherId of selectedParticipantIds) {
    if (otherId.id === participantId.id) continue; // Ignorar o próprio participante
    
    const amountForOther = calculateAmountPerParticipant(expense, otherId);
    totalFromOthers += parseFloat(amountForOther);
  }

  return parseFloat(expense.amount) - totalFromOthers;

}

// --- Renderização da Lista de Compras ---

async function renderExpenses(filterByParticipantId = null) {
  
  const container = document.getElementById('expenses-list');
  if (!container) return;

  try {
    
    let expensesQuery = supabase.from('expenses').select(`
      *,
      participants!inner(id, name), // Quem pagou
      expense_splits(participant_id, id) // Lista de splits (participantes da compra)
    `);

    // Aplicar filtro por participante se necessário
    if (filterByParticipantId && filterByParticipantId !== '') {
      expensesQuery = expensesQuery.eq('paid_by', filterByParticipantId.toString());
    }

    const { data, error } = await expensesQuery;

    if (error) throw new Error('Erro ao buscar despesas: ' + error.message);

    // Ordenar por expense_date desc (mais recentes primeiro)
    const sortedExpenses = data.sort((a, b) => new Date(b.expense_date) - new Date(a.expense_date));

    // Renderizar lista
    if (!sortedExpenses || sortedExpenses.length === 0) {
      document.getElementById('no-expenses').classList.remove('hidden');
      container.innerHTML = '';
      return;
    }

    document.getElementById('no-expenses').classList.add('hidden');
    
    // Limpar HTML anterior
    container.innerHTML = '';

    sortedExpenses.forEach(expense => {
      
      const expenseDate = new Date(expense.expense_date);
      const totalAmount = parseFloat(expense.amount);
      
      // Calcular divisão por participante
      let participantConsumptions = [];

      if (expense.expense_splits && expense.expense_splits.length > 0) {
        
        for (const split of expense.expense_splits) {
          const amountPerParticipant = calculateAmountPerParticipant(expense, split.participant_id);
          
          // Buscar nome do participante
          const participantName = allParticipants.find(p => p.id === split.participant_id)?.name || 'Desconhecido';

          participantConsumptions.push({
            name: participantName,
            amount: amountPerParticipant
          });
        }

      } else {
        // Se não há splits definidos, todos os participantes pagaram igualmente
        const allParticipants = allParticipants; // Todos os participantes registrados
        
        for (const p of allParticipants) {
          participantConsumptions.push({
            name: p.name,
            amount: totalAmount / allParticipants.length
          });
        }
      }

      const amountPerParticipantText = participantConsumptions.map(pc => 
        `${pc.name}: ${formatCurrency(pc.amount / 100)}`
      ).join(', ');

      // Cores para o valor (verde se é um valor positivo, vermelho se negativo)
      const amountClass = totalAmount < 0 ? 'text-red-600' : 'text-blue-700';

      container.innerHTML += `
        <div class="bg-white rounded-xl shadow-md p-4 border-l-4 ${expense.paid_by ? 'border-green-500' : 'border-orange-400'}">
          <div class="flex justify-between items-start mb-2">
            <div>
              <h3 class="text-base font-semibold text-gray-800">${escapeHtml(expense.description)}</h3>
              <p class="text-xs text-gray-500 mt-1">${formatDate(expense.expense_date)} • Pago por: ${expense.paid_by ? allParticipants.find(p => p.id === expense.paid_by)?.name : 'Desconhecido'}</p>
            </div>
            <span class="${amountClass} font-bold text-lg">${formatCurrency(totalAmount)}</span>
          </div>

          <div class="mt-3 pt-2 border-t border-gray-100">
            <p class="text-xs text-gray-500 uppercase tracking-wide mb-1">Divisão por Participante</p>
            <div class="flex flex-wrap gap-1">
              ${participantConsumptions.map(pc => `
                <span class="inline-flex items-center px-2 py-1 bg-blue-50 text-blue-700 rounded text-xs font-semibold" title="${pc.amount.toFixed(2)} R$">
                  ${pc.name} (${formatCurrency(pc.amount / 100)})
                </span>
              `).join('')}
            </div>
          </div>

          <div class="flex gap-2 mt-4 pt-3 border-t border-gray-100">
            <button onclick="editExpense('${expense.id}')" 
                    class="flex-1 bg-blue-50 hover:bg-blue-100 text-blue-600 font-semibold py-2 px-3 rounded-lg transition-colors" title="Editar compra">
              ✏️ Editar
            </button>

            <button onclick="deleteExpense('${expense.id}')" 
                    class="flex-1 bg-red-50 hover:bg-red-100 text-red-600 font-semibold py-2 px-3 rounded-lg transition-colors" title="Excluir compra">
              🗑️ Excluir
            </button>

            ${!expense.paid_by ? `
              <button onclick="addExpenseToParticipant('${expense.id}')" 
                      class="flex-1 bg-green-50 hover:bg-green-100 text-green-600 font-semibold py-2 px-3 rounded-lg transition-colors" title="Adicionar participação deste gasto">
                ➕ Adicionar Participação
              </button>
            ` : ''}
          </div>
        </div>
      `;

    });

  } catch (error) {
    console.error('Erro ao renderizar despesas: ', error);
    showToast('Erro ao carregar despesas: ' + error.message, 'error');
  }
}

// --- Edição de Compras ---

function showEditExpenseModal(id) {
  
  currentExpenseIdToEdit = id;

  const expenseDetails = getExpenseById(id);

  if (expenseDetails) {
    
    // Preencher formulário
    document.getElementById('edit-expense-form').reset();
    
    const editIdInput = document.getElementById('edit-id');
    const editDescriptionInput = document.getElementById('edit-description-input');
    const editAmountInput = document.getElementById('edit-amount-input');
    const editExpenseDateInput = document.getElementById('edit-expense-date-input');
    const editPaidBySelect = document.getElementById('edit-paid-by-select');
    
    editIdInput.value = id;
    editDescriptionInput.value = expenseDetails.description || '';
    editAmountInput.value = expenseDetails.amount ? parseFloat(expenseDetails.amount) : '';
    editExpenseDateInput.value = expenseDetails.expense_date || '';
    editPaidBySelect.value = expenseDetails.paid_by?.id.toString() || '';

    // Atualizar seleção de participantes (com base nos splits existentes)
    updateEditParticipantsSelection(editPaidBySelect);

    document.getElementById('edit-expense-modal').showModal();

  } else {
    
    showToast('Erro ao buscar detalhes da compra', 'error');
    
  }
}

async function handleEditExpense(event) {
  
  event.preventDefault();
  
  const description = document.getElementById('edit-description-input').value.trim();
  const amountInput = parseFloat(document.getElementById('edit-amount-input').value);
  const expenseDate = new Date(document.getElementById('edit-expense-date-input').value);
  const paidById = document.getElementById('edit-paid-by-select').value;

  // Validar entradas
  if (!description || !amountInput || !expenseDate || !paidById) {
    showToast('Preencha todos os campos!', 'warning');
    return false;
  }

  try {
    
    const participantsIds = [];
    updateEditParticipantsSelection(document.getElementById('edit-paid-by-select')); // Atualizar seleção
    
    const editExpenseForm = document.getElementById('edit-expense-form');
    
    for (const checkbox of editExpenseForm.querySelectorAll('#edit-participants-select input:checked')) {
      participantsIds.push(parseInt(checkbox.value));
    }

    await updateExpense(currentExpenseIdToEdit, description, amountInput, expenseDate, paidById, participantsIds);

  } catch (error) {
    console.error('Erro ao editar gasto: ', error);
    showToast('Erro ao atualizar compra', 'error');
  } finally {
    
    closeModal('edit-expense-modal');
    
    // Reset selects
    resetSelectOptions();
    
    // Recarregar despesas para atualizar divisão seletiva
    renderExpenses(currentExpenseIdToEdit ? null : filterByParticipantId);

    currentExpenseIdToEdit = null;

  }
}

async function deleteExpense(id) {
  
  try {
    await deleteExpenseInternal(id);
    
    // Recarregar despesas
    renderExpenses(filterByParticipantId);

    showToast('Compra excluída com sucesso! ✅', 'success');

  } catch (error) {
    console.error('Erro ao excluir gasto: ', error);
    showToast('Erro ao excluir compra', 'error');
  }
}

// --- Adicionar Participação a uma Compra Existente ---

async function addExpenseToParticipant(expenseId, participantId) {
  
  try {
    
    const split = await createExpenseSplit(expenseId, participantId);
    
    showToast('Participante adicionado à compra! ✅', 'success');

    // Recarregar despesas para atualizar divisão seletiva
    renderExpenses(filterByParticipantId);

    return true;

  } catch (error) {
    console.error('Erro ao adicionar participação: ', error);
    showToast('Erro ao adicionar participante', 'error');
    
    return false;

  }
}

// --- Utilitários de UI/UX ---

function updateSelectOptionsForPaidBy() {
  
  const selects = ['paid-by-select', 'new-paid-by-select', 'edit-paid-by-select'];
  
  for (const selectId of selects) {
    
    const selectElement = document.getElementById(selectId);
    
    if (!selectElement) continue;

    const currentSelectedValue = selectElement.value;
    
    let options = `<option value="">Selecione o participante...</option>`;
    
    getParticipants().then(participants => {
      
      participants.forEach(p => {
        const isSelected1 = selectId === 'paid-by-select' && p.id.toString() === currentSelectedValue;
        const isSelected2 = selectId === 'new-paid-by-select' && p.id.toString() === currentSelectedValue;
        const isSelected3 = selectId === 'edit-paid-by-select' && p.id.toString() === currentSelectedValue;
        
        options += `
          <option value="${p.id}" ${isSelected1 || isSelected2 || isSelected3 ? 'selected' : ''}>${p.name}</option>
        `;
      });
      
      selectElement.innerHTML = options;

    }).catch(error => {
      console.error('Erro ao atualizar selects: ', error);
    });
  }
}

function autoSelectParticipate() {
  
  const paidBySelectId = 'paid-by-select'; // ID do select que foi alterado
  
  const paidById = document.getElementById(paidBySelectId).value;
  
  if (paidById) {
    
    showToast(`Pagador selecionado: ${getParticipantNameById(paidById)}`, 'info');

  } else {
    
    resetSelectOptions(); // Limpar seleção de participantes quando não há pagador

  }
}

function updateEditParticipantsSelection(selectElement) {
  
  const selectValue = selectElement.value;
  const selectedParticipantId = parseInt(selectValue);

  const container = document.getElementById('edit-participants-select');
  
  if (!container || !selectElement) return;

  // Limpar checkboxes existentes
  container.innerHTML = '';

  getParticipants().then(participants => {
    
    participants.forEach(p => {
      
      const isChecked = p.id.toString() === selectValue ? 'checked' : '';
      const labelClass = isChecked ? 'text-blue-600 font-semibold' : 'text-gray-700';

      container.innerHTML += `
        <label class="flex items-center cursor-pointer">
          <input type="checkbox" value="${p.id}" ${isChecked} onchange="autoSelectParticipate(${p.id})">
          <span class="ml-2 ${labelClass}">${p.name}</span>
        </label>
      `;

    });

  }).catch(error => {
    console.error('Erro ao carregar participantes: ', error);
  });
}

function autoSelectParticipate(participantId) {
  
  showToast(`Selecione ${participantName}:`, 'info');

}

// --- Funções Globais para index.html (Exportação para UI) ---

window.getExpenseById = getExpenseById;
window.getAllParticipants = getAllParticipants;

</body>
</html>
