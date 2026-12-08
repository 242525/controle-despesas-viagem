// Controle de Despesas de Viagem - Configuração Supabase
// Preencha com a URL e a Publishable/Anon Key do seu projeto Supabase
const SUPABASE_URL = 'https://clzpyyekarwqwnowswdw.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_SlWANJQVi5YSi5gFMu_-mg_uJuz-Sse';

(function initSupabase() {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY || SUPABASE_URL.includes('SUA_SUPABASE')) {
    console.warn('Configure SUPABASE_URL e SUPABASE_ANON_KEY em config.js');
    window.supabaseClient = null;
    return;
  }

  if (!window.supabase || typeof window.supabase.createClient !== 'function') {
    console.error('SDK do Supabase não foi carregado. Verifique a tag <script> no index.html.');
    window.supabaseClient = null;
    return;
  }

  window.supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
})();

// --- Utilitários Monetários (Centavos Inteiros) ---

window.toCentavos = function(valor) {
  if (typeof valor === 'number') {
    return Number.isFinite(valor) ? Math.round(valor * 100) : 0;
  }
  const limpo = String(valor || '')
    .replace(/R\$/gi, '')
    .replace(/\s+/g, '')
    .replace(/\./g, '')
    .replace(',', '.');
  const num = parseFloat(limpo);
  return Number.isFinite(num) ? Math.round(num * 100) : 0;
};

window.fromCentavos = function(centavos) {
  return (Math.round(Number(centavos) || 0) / 100).toFixed(2);
};

window.formatCurrency = function(valorReais) {
  const num = Number(valorReais) || 0;
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL'
  }).format(num);
};

window.formatCentavos = function(centavos) {
  return window.formatCurrency((Math.round(Number(centavos) || 0)) / 100);
};

window.escapeHtml = function(text) {
  const map = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#039;'
  };
  return String(text || '').replace(/[&<>"']/g, m => map[m]);
};

window.formatDateBR = function(dateStr) {
  if (!dateStr) return '';
  const parts = String(dateStr).split('T')[0].split('-');
  if (parts.length !== 3) return dateStr;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
};

window.showToast = function(message, type = 'success') {
  const container = document.getElementById('toast-container');
  if (!container || !message) return;

  const bgClass =
    type === 'success'
      ? 'bg-emerald-600'
      : type === 'error'
      ? 'bg-red-600'
      : type === 'warning'
      ? 'bg-amber-600'
      : 'bg-sky-600';

  const toast = document.createElement('div');
  toast.className = `toast-enter px-4 py-3 rounded-xl shadow-lg text-white text-sm font-medium ${bgClass}`;
  toast.textContent = message;
  container.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transition = 'opacity 0.3s ease';
    setTimeout(() => toast.remove(), 300);
  }, 3500);
};

// --- Camada de Acesso ao Banco (Supabase) ---

window.getParticipants = async function() {
  if (!window.supabaseClient) return [];
  const { data, error } = await window.supabaseClient
    .from('participants')
    .select('*')
    .order('name', { ascending: true });
  if (error) throw new Error('Erro ao buscar participantes: ' + error.message);
  return data || [];
};

window.createParticipant = async function(name) {
  if (!window.supabaseClient) throw new Error('Supabase não configurado.');
  const { data, error } = await window.supabaseClient
    .from('participants')
    .insert([{ name: String(name).trim() }])
    .select();
  if (error) throw new Error('Erro ao criar participante: ' + error.message);
  return data ? data[0] : null;
};

window.updateParticipant = async function(id, newName) {
  if (!window.supabaseClient) throw new Error('Supabase não configurado.');
  const { error } = await window.supabaseClient
    .from('participants')
    .update({ name: String(newName).trim() })
    .eq('id', id);
  if (error) throw new Error('Erro ao atualizar participante: ' + error.message);
};

window.deleteParticipant = async function(id) {
  if (!window.supabaseClient) throw new Error('Supabase não configurado.');
  const { error } = await window.supabaseClient
    .from('participants')
    .delete()
    .eq('id', id);
  if (error) throw new Error('Erro ao excluir participante: ' + error.message);
};

window.getExpenses = async function() {
  if (!window.supabaseClient) return [];
  const { data, error } = await window.supabaseClient
    .from('expenses')
    .select(`
      *,
      expense_splits (
        id,
        participant_id
      )
    `)
    .order('expense_date', { ascending: false })
    .order('created_at', { ascending: false });
  if (error) throw new Error('Erro ao buscar despesas: ' + error.message);
  return data || [];
};

window.createExpense = async function(description, amountCentavos, expenseDate, paidById, participantIds) {
  if (!window.supabaseClient) throw new Error('Supabase não configurado.');
  const { data, error } = await window.supabaseClient
    .from('expenses')
    .insert([{
      description: String(description).trim(),
      amount: window.fromCentavos(amountCentavos),
      expense_date: expenseDate,
      paid_by: paidById
    }])
    .select();
  if (error) throw new Error('Erro ao salvar compra: ' + error.message);

  const created = data && data[0];
  if (created && Array.isArray(participantIds) && participantIds.length > 0) {
    const splitsPayload = participantIds.map(pid => ({
      expense_id: created.id,
      participant_id: pid
    }));
    const { error: splitError } = await window.supabaseClient
      .from('expense_splits')
      .insert(splitsPayload);
    if (splitError) throw new Error('Compra criada, mas erro ao salvar divisão: ' + splitError.message);
  }
  return created;
};

window.updateExpense = async function(id, description, amountCentavos, expenseDate, paidById, participantIds) {
  if (!window.supabaseClient) throw new Error('Supabase não configurado.');
  const { error } = await window.supabaseClient
    .from('expenses')
    .update({
      description: String(description).trim(),
      amount: window.fromCentavos(amountCentavos),
      expense_date: expenseDate,
      paid_by: paidById
    })
    .eq('id', id);
  if (error) throw new Error('Erro ao atualizar compra: ' + error.message);

  const { error: delSplitError } = await window.supabaseClient
    .from('expense_splits')
    .delete()
    .eq('expense_id', id);
  if (delSplitError) throw new Error('Erro ao limpar divisão anterior: ' + delSplitError.message);

  if (Array.isArray(participantIds) && participantIds.length > 0) {
    const splitsPayload = participantIds.map(pid => ({
      expense_id: id,
      participant_id: pid
    }));
    const { error: insSplitError } = await window.supabaseClient
      .from('expense_splits')
      .insert(splitsPayload);
    if (insSplitError) throw new Error('Erro ao atualizar divisão: ' + insSplitError.message);
  }
};

window.deleteExpense = async function(id) {
  if (!window.supabaseClient) throw new Error('Supabase não configurado.');
  await window.supabaseClient.from('expense_splits').delete().eq('expense_id', id);
  const { error } = await window.supabaseClient.from('expenses').delete().eq('id', id);
  if (error) throw new Error('Erro ao excluir compra: ' + error.message);
};
