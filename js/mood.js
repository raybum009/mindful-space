import { $, emptyState, formatDate, initShell, requireUser, safeText, showLoading, toast } from './app.js';
import { supabase } from './supabase.js';

const labels = {
  very_happy: 'Sangat bahagia', happy: 'Bahagia', neutral: 'Biasa saja',
  sad: 'Sedih', anxious: 'Cemas', stressed: 'Stres'
};
const scores = { very_happy: 5, happy: 4, neutral: 3, sad: 2, anxious: 2, stressed: 1 };
let userId;
let records = [];

document.addEventListener('DOMContentLoaded', async () => {
  await initShell();
  const current = await requireUser(['user']);
  if (!current) return;
  userId = current.profile.id;
  $('#mood-form').addEventListener('submit', saveMood);
  $('#mood-cancel').addEventListener('click', resetForm);
  $('#mood-period').addEventListener('change', renderStats);
  $('#mood-filter-from').addEventListener('change', renderHistory);
  $('#mood-filter-to').addEventListener('change', renderHistory);
  await loadMoods();
});

async function loadMoods() {
  showLoading($('#mood-history'));
  const { data, error } = await supabase.from('moods')
    .select('id,user_id,mood,note,created_at,updated_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(500);
  if (error) return $('#mood-history').replaceChildren(emptyState(error.message));
  records = data;
  renderHistory();
  renderStats();
}

async function saveMood(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const values = new FormData(form);
  const id = String(values.get('id') || '');
  const entry = {
    user_id: userId,
    mood: String(values.get('mood')),
    note: String(values.get('note') || '').trim()
  };
  if (!labels[entry.mood] || entry.note.length > 2000) return toast('Periksa pilihan mood dan catatan.', 'error');
  const button = $('button[type="submit"]', form);
  button.disabled = true;
  try {
    const result = id
      ? await supabase.from('moods').update({ mood: entry.mood, note: entry.note }).eq('id', id).eq('user_id', userId)
      : await supabase.from('moods').insert(entry);
    if (result.error) throw result.error;
    toast(id ? 'Catatan mood diperbarui.' : 'Mood tersimpan.');
    resetForm();
    await loadMoods();
  } catch (error) {
    toast(error.message, 'error');
  } finally {
    button.disabled = false;
  }
}

function resetForm() {
  const form = $('#mood-form');
  form.reset();
  form.elements.id.value = '';
  $('#mood-form-title').textContent = 'Catat suasana hati';
  $('#mood-cancel').hidden = true;
  $('button[type="submit"]', form).textContent = 'Simpan mood';
}

function renderHistory() {
  const from = $('#mood-filter-from').value;
  const to = $('#mood-filter-to').value;
  const filtered = records.filter((item) => {
    const date = item.created_at.slice(0, 10);
    return (!from || date >= from) && (!to || date <= to);
  });
  const host = $('#mood-history');
  if (!filtered.length) return host.replaceChildren(emptyState('Belum ada catatan untuk rentang tanggal ini.'));
  host.replaceChildren(...filtered.map((item) => {
    const row = document.createElement('article');
    row.className = 'list-item';
    const details = document.createElement('div');
    details.append(safeText('strong', labels[item.mood] || item.mood));
    details.append(safeText('p', `${formatDate(item.created_at, { dateStyle: 'medium', timeStyle: 'short' })}${item.note ? ` · ${item.note}` : ''}`));
    row.append(details);
    const actions = document.createElement('div');
    actions.className = 'form-row';
    const edit = safeText('button', 'Edit', 'button button-small button-secondary');
    edit.type = 'button';
    edit.addEventListener('click', () => {
      const form = $('#mood-form');
      form.elements.id.value = item.id;
      form.elements.mood.value = item.mood;
      form.elements.note.value = item.note;
      $('#mood-form-title').textContent = 'Edit catatan mood';
      $('#mood-cancel').hidden = false;
      $('button[type="submit"]', form).textContent = 'Simpan perubahan';
      form.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
    const remove = safeText('button', 'Hapus', 'button button-small button-danger');
    remove.type = 'button';
    remove.addEventListener('click', async () => {
      if (!confirm('Hapus catatan mood ini?')) return;
      const { error } = await supabase.from('moods').delete().eq('id', item.id).eq('user_id', userId);
      if (error) return toast(error.message, 'error');
      await loadMoods();
      toast('Catatan dihapus.');
    });
    actions.append(edit, remove);
    row.append(actions);
    return row;
  }));
}

function renderStats() {
  const days = Number($('#mood-period').value);
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - (days - 1));
  cutoff.setHours(0, 0, 0, 0);
  const filtered = records.filter((item) => new Date(item.created_at) >= cutoff);
  const average = filtered.length
    ? (filtered.reduce((sum, item) => sum + scores[item.mood], 0) / filtered.length).toFixed(1)
    : '—';
  $('#mood-stats').replaceChildren(safeText('p', `${filtered.length} catatan · Rata-rata ${average}/5`, 'muted'));
  const chart = $('#mood-chart');
  chart.replaceChildren();
  const bins = Array.from({ length: Math.min(days, 7) }, (_, index) => {
    const day = new Date();
    day.setDate(day.getDate() - (Math.min(days, 7) - 1 - index));
    const key = day.toDateString();
    const values = filtered.filter((item) => new Date(item.created_at).toDateString() === key);
    const mean = values.length ? values.reduce((sum, item) => sum + scores[item.mood], 0) / values.length : 0;
    return { day, mean, count: values.length };
  });
  bins.forEach(({ day, mean, count }) => {
    const column = document.createElement('div');
    column.className = 'chart-column';
    const bar = document.createElement('div');
    bar.className = 'chart-bar';
    bar.style.height = `${Math.max(mean * 22, 8)}px`;
    bar.title = `${count} catatan`;
    column.append(bar, safeText('span', new Intl.DateTimeFormat('id-ID', { weekday: 'short' }).format(day)));
    chart.append(column);
  });
}
