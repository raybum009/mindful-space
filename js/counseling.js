import { $, emptyState, formatDate, initShell, requireUser, safeText, toast } from './app.js';
import { supabase } from './supabase.js';

let userId;

document.addEventListener('DOMContentLoaded', async () => {
  await initShell();
  const current = await requireUser(['user']);
  if (!current) return;
  userId = current.profile.id;
  $('#counseling-form').addEventListener('submit', submitRequest);
  renderServices();
  await loadHistory();
});

function renderServices() {
  const host = $('#service-list');
  host.replaceChildren(
    safeText('p', 'Pilih topik yang paling mendekati kebutuhanmu. Tim akan meninjau permintaan dan menghubungimu melalui email akun.'),
    safeText('p', 'Pengajuan belum berarti jadwal telah disetujui. Tautan pertemuan hanya ditampilkan setelah jadwal dibuat.')
  );
}

async function submitRequest(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const values = new FormData(form);
  const description = String(values.get('description')).trim();
  if (description.length < 10 || description.length > 4000) return toast('Deskripsi harus 10–4000 karakter.', 'error');
  const request = {
    user_id: userId,
    topic: String(values.get('topic')),
    description,
    preferred_date: values.get('preferred_date') || null,
    preferred_time: values.get('preferred_time') || null
  };
  const button = $('button[type="submit"]', form);
  button.disabled = true;
  try {
    const { error } = await supabase.from('counseling_requests').insert(request);
    if (error) throw error;
    form.reset();
    toast('Permintaan terkirim dan menunggu tinjauan tim.');
    await loadHistory();
  } catch (error) {
    toast(error.message, 'error');
  } finally {
    button.disabled = false;
  }
}

async function loadHistory() {
  const [requests, schedules] = await Promise.all([
    supabase.from('counseling_requests')
      .select('id,topic,status,preferred_date,preferred_time,created_at')
      .eq('user_id', userId).order('created_at', { ascending: false }),
    supabase.from('counseling_schedules')
      .select('id,counselor_name,schedule_date,schedule_time,meeting_link,status')
      .eq('user_id', userId).order('schedule_date', { ascending: false })
  ]);
  if (requests.error || schedules.error) {
    const error = requests.error || schedules.error;
    return $('#counseling-history').replaceChildren(emptyState(error.message));
  }
  const host = $('#counseling-history');
  const rows = [];
  for (const request of requests.data) {
    const row = document.createElement('article');
    row.className = 'list-item';
    const details = document.createElement('div');
    details.append(safeText('strong', request.topic));
    const preferred = [request.preferred_date && formatDate(request.preferred_date), request.preferred_time?.slice(0, 5)].filter(Boolean).join(' · ');
    details.append(safeText('p', `Diajukan ${formatDate(request.created_at)}${preferred ? ` · Pilihan: ${preferred}` : ''}`));
    row.append(details, safeText('span', request.status, `badge ${request.status}`));
    if (request.status === 'pending') {
      const cancel = safeText('button', 'Batalkan', 'button button-small button-danger');
      cancel.type = 'button';
      cancel.addEventListener('click', async () => {
        if (!confirm('Batalkan permintaan ini? Hanya permintaan yang masih menunggu yang dapat dibatalkan.')) return;
        const { error } = await supabase.rpc('cancel_counseling_request', { p_request_id: request.id });
        if (error) return toast(error.message, 'error');
        toast('Permintaan dibatalkan.');
        await loadHistory();
      });
      row.append(cancel);
    }
    rows.push(row);
  }
  for (const schedule of schedules.data) {
    const row = document.createElement('article');
    row.className = 'list-item';
    const details = document.createElement('div');
    details.append(safeText('strong', `Jadwal · ${schedule.counselor_name}`));
    details.append(safeText('p', `${formatDate(schedule.schedule_date)} · ${schedule.schedule_time.slice(0, 5)}`));
    row.append(details, safeText('span', schedule.status, `badge ${schedule.status}`));
    if (schedule.meeting_link && schedule.status === 'scheduled') {
      const link = safeText('a', 'Buka pertemuan', 'text-link');
      link.href = schedule.meeting_link;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      row.append(link);
    }
    rows.push(row);
  }
  host.replaceChildren(...(rows.length ? rows : [emptyState('Belum ada permintaan atau jadwal konseling.')]));
}
