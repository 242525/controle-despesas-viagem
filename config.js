// Controle de Despesas de Viagem - Configuração Supabase
// Inicialização do cliente Supabase via CDN para sincronização em tempo real

const SUPABASE_URL = 'https://clzpyyekarwqwnowswdw.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_SlWANJQVi5YSi5gFMu_-mg_uJuz-Sse';

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  console.warn('⚠️ Configure SUPABASE_URL e SUPABASE_ANON_KEY em config.js');
}

// Inicializar cliente Supabase (v2)
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// --- Funções de Query Helpers ---

async function getParticipants() {
  const { data, error } = await supabase.from('participants').select('*');
  if (error) throw new Error('Erro ao buscar participantes: ' + error.message);
  return data || [];
}

async function createParticipant(name) {
  const { data, error } = await supabase.from('participants').insert([{ name }]).select();
  if (error) throw new Error('Erro ao criar participante: ' + error.message);
  return data[0] || null;
}

async function updateParticipant(id, newName) {
  const { error } = await supabase.from('participants').update({ name: newName }).eq('id', id);
  if (error) throw new Error('Erro ao atualizar participante: ' + error.message);
}

async function deleteParticipant(id) {
  const { error } = await supabase.from('participants').delete().match({ id });
  if (error) throw new Error('Erro ao excluir participante: ' + error.message);
}

// --- Funções para Expenses ---

async function getExpenses(participantId = null, startDate = null, endDate = null) {
  let query = supabase.from('expenses').select(`
    *,
    participants!inner(id, name),
    expense_splits(payee_id) -- para saber quem pagou e quem participou
  `);

  // Filtros opcionais
  if (startDate || endDate) {
    query = query.range('expense_date', startDate, endDate);
  }

  const { data, error } = await query;
  if (error) throw new Error('Erro ao buscar despesas: ' + error.message);
  
  // Ordenar por expense_date desc
  return data.sort((a, b) => new Date(b.expense_date) - new Date(a.expense_date));
}

async function createExpense(description, amount, expenseDate, paidBy) {
  const { data, error } = await supabase.from('expenses').insert([{
    description,
    amount: parseFloat(amount).toFixed(2), // Converter para string com 2 casas decimais
    expense_date: expenseDate.toISOString().split('T')[0],
    paid_by: paidBy.id
  }]).select();

  if (error) throw new Error('Erro ao criar gasto: ' + error.message);
  
  return data[0] || null;
}

async function updateExpense(id, description, amount, expenseDate, paidBy) {
  const { error } = await supabase.from('expenses').update({
    description,
    amount: parseFloat(amount).toFixed(2),
    expense_date: expenseDate.toISOString().split('T')[0],
    paid_by: paidBy.id
  }).eq('id', id);

  if (error) throw new Error('Erro ao atualizar gasto: ' + error.message);
}

async function deleteExpense(id) {
  const { error } = await supabase.from('expenses').delete().match({ id });
  if (error) throw new Error('Erro ao excluir gasto: ' + error.message);
}

// --- Funções para Expense Splits ---

async function getExpenseSplit(expenseId) {
  const { data, error } = await supabase.from('expense_splits').select('*')
    .eq('expense_id', expenseId);

  if (error) throw new Error('Erro ao buscar splits: ' + error.message);
  
  return data || [];
}

async function createExpenseSplit(expenseId, participantId) {
  const { data, error } = await supabase.from('expense_splits').insert([{
    expense_id: expenseId,
    participant_id: participantId
  }]).select();

  if (error) throw new Error('Erro ao criar split: ' + error.message);
  
  return data[0] || null;
}

async function deleteExpenseSplit(id) {
  const { error } = await supabase.from('expense_splits').delete().match({ id });
  if (error) throw new Error('Erro ao excluir split: ' + error.message);
}

// --- Funções Utilitários ---

function formatCurrency(value) {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);
}

function parseCentavos(value) {
  // Converter valor em Reais para centavos inteiros
  const num = parseFloat(value);
  if (isNaN(num)) return 0;
  return Math.round(num * 100); // Centavos inteiros
}

function convertToCurrency(centavos) {
  return (centavos / 100).toFixed(2);
}

// --- Exportar para index.html ---

window.SupabaseConfig = supabase;