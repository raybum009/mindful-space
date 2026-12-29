import { $, emptyState, formatDate, getCurrentUser, initShell, requireUser, safeText, showLoading } from './app.js';
import { supabase } from './supabase.js';

const moodLabel = {
  very_happy: 'Sangat bahagia', happy: 'Bahagia', neutral: 'Biasa saja',
  sad: 'Sedih', anxious: 'Cemas', stressed: 'Stres'
};

function cardStat(label, value) {
  const card = document.createElement('article');
  card.className = 'stat-card';
  card.append(safeText('span', value, 'stat-value'), safeText('span', label, 'stat-label'));
  return card;
}

document.addEventListener('DOMContentLoaded', async () => {
  await initShell();
  const current = await requireUser(['user']);
  if (!current) return;
  $('#welcome-title').textContent = `Halo, ${current.profile.full_name || 'teman'} 🌿`;
  showLoading($('#dashboard-stats'));
  try {
    const uid = current.profile.id;
    const today = new Date();
    const localDate = [
      today.getFullYear(),
      String(today.getMonth() + 1).padStart(2, '0'),
      String(today.getDate()).padStart(2, '0')
    ].join('-');
    const dayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate()).toISOString();
    const dayEnd = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1).toISOString();
    const [moods, conversations, requests, schedules, articles, notifications] = await Promise.all([
      supabase.from('moods').select('id,mood,created_at').eq('user_id', uid).gte('created_at', dayStart).lt('created_at', dayEnd).order('created_at', { ascending: false }).limit(1),
      supabase.from('conversations').select('id', { count: 'exact', head: true }).eq('user_id', uid),
      supabase.from('counseling_requests').select('id,status,topic,created_at').eq('user_id', uid).order('created_at', { ascending: false }).limit(3),
      supabase.from('counseling_schedules').select('id,schedule_date,schedule_time,counselor_name,status,meeting_link').eq('user_id', uid).eq('status', 'scheduled').gte('schedule_date', localDate).order('schedule_date').order('schedule_time'),
      supabase.from('articles').select('id,title,slug,category,excerpt,image_url,published_at').eq('status', 'published').order('published_at', { ascending: false }).limit(3),
      supabase.from('notifications').select('id,title,message,type,is_read,created_at').eq('user_id', uid).order('created_at', { ascending: false }).limit(5)
    ]);
    for (const result of [moods, conversations, requests, schedules, articles, notifications]) {
      if (result.error) throw result.error;
    }

    const upcomingSchedules = schedules.data.filter((item) => {
      const appointmentTime = new Date(`${item.schedule_date}T${item.schedule_time}`);
      if (Number.isNaN(appointmentTime.getTime())) {
        throw new Error('Data waktu jadwal tidak valid. Periksa kembali jadwal konseling.');
      }
      return appointmentTime >= today;
    }).slice(0, 3);

    $('#dashboard-stats').replaceChildren(
      cardStat('Mood hari ini', moods.data.length ? 'Tercatat' : 'Belum ada'),
      cardStat('Percakapan', conversations.count ?? 0),
      cardStat('Permintaan konseling', requests.data.length),
      cardStat('Jadwal mendatang', upcomingSchedules.length)
    );
    $('#today-mood').replaceChildren(moods.data.length
      ? safeText('p', moodLabel[moods.data[0].mood] || moods.data[0].mood, 'badge')
      : emptyState('Belum ada catatan mood hari ini.'));
    renderRequests(requests.data);
    renderSchedules(upcomingSchedules);
    renderNotifications(notifications.data);
    await renderArticles(articles.data);
  } catch (error) {
    $('#dashboard-stats').replaceChildren(emptyState(error.message));
  }
});

function renderRequests(items) {
  const host = $('#dashboard-requests');
  if (!items.length) return host.replaceChildren(emptyState('Belum ada permintaan.'));
  host.replaceChildren(...items.map((item) => {
    const row = document.createElement('div');
    row.className = 'list-item';
    row.append(safeText('span', `${item.topic} · ${formatDate(item.created_at)}`));
    row.append(safeText('span', item.status, `badge ${item.status}`));
    return row;
  }));
}

function renderSchedules(items) {
  const host = $('#dashboard-schedules');
  if (!items.length) return host.replaceChildren(emptyState('Belum ada jadwal mendatang.'));
  if (items.some((item) => !item.counselor_name || !item.schedule_date || !item.schedule_time)) {
    return host.replaceChildren(emptyState('Data jadwal tidak lengkap. Muat ulang halaman atau hubungi admin.'));
  }
  host.replaceChildren(...items.map((item) => {
    const row = document.createElement('div');
    row.className = 'list-item';
    const details = document.createElement('div');
    details.append(safeText('strong', item.counselor_name));
    details.append(safeText('p', `${formatDate(item.schedule_date)} · ${item.schedule_time.slice(0, 5)}`));
    row.append(details);
    if (item.meeting_link) {
      const link = safeText('a', 'Buka tautan', 'text-link');
      link.href = item.meeting_link;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      row.append(link);
    }
    host.append(row);
  }));
}

function renderNotifications(items) {
  const host = $('#dashboard-notifications');
  if (!items.length) return host.replaceChildren(emptyState('Belum ada notifikasi.'));
  const missingText = (value) => typeof value !== 'string' || !value.trim() || value.trim().toLowerCase() === 'undefined';
  const incomplete = items.some((item) => missingText(item.title) || missingText(item.message));
  const fallbackByType = {
    counseling: ['Pembaruan permintaan konseling', 'Ada pembaruan pada permintaan konselingmu. Buka halaman konseling untuk melihat detail.'],
    appointment: ['Jadwal konseling', 'Ada pembaruan jadwal konselingmu. Buka halaman konseling untuk melihat detail.'],
    system: ['Notifikasi Mindful Space', 'Ada pembaruan untuk akunmu.']
  };
  host.replaceChildren(...items.map((item) => {
    const row = document.createElement('article');
    row.className = 'list-item';
    const content = document.createElement('div');
    const [fallbackTitle, fallbackMessage] = fallbackByType[item.type] || fallbackByType.system;
    const title = missingText(item.title) ? fallbackTitle : item.title;
    const message = missingText(item.message) ? fallbackMessage : item.message;
    content.append(safeText('strong', title));
    content.append(safeText('p', `${message} · ${formatDate(item.created_at)}`));
    row.append(content);
    if (!item.is_read) {
      const button = safeText('button', 'Tandai dibaca', 'button button-small button-secondary');
      button.type = 'button';
      button.addEventListener('click', async () => {
        const { error } = await supabase.from('notifications').update({ is_read: true }).eq('id', item.id);
        if (error) return;
        item.is_read = true;
        button.remove();
      });
      row.append(button);
    }
    return row;
  }));
  if (incomplete) {
    host.append(emptyState('Sebagian notifikasi tidak memiliki judul atau isi lengkap; keterangan umum ditampilkan.'));
  }
}

async function renderArticles(items) {
  const host = $('#dashboard-articles');
  if (!items.length) return host.replaceChildren(emptyState('Belum ada artikel yang diterbitkan.'));
  const cards = await Promise.all(items.map(async (item) => {
    const card = document.createElement('article');
    card.className = 'card';
    card.append(safeText('span', item.category, 'badge'));
    card.append(safeText('h3', item.title));
    card.append(safeText('p', item.excerpt));
    const link = safeText('a', 'Baca →', 'text-link');
    link.href = `/article-detail.html?slug=${encodeURIComponent(item.slug)}`;
    card.append(link);
    return card;
  }));
  host.replaceChildren(...cards);
}
