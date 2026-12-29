import { $, emptyState, formatDate, initShell, requireUser, safeText, toast } from './app.js';
import { supabase } from './supabase.js';

let adminId;
const path = location.pathname.replace(/\/+$/, '').replace(/\.html$/, '');

document.addEventListener('DOMContentLoaded', async () => {
  await initShell();
  const current = await requireUser(['admin']);
  if (!current) return;
  adminId = current.profile.id;
  try {
    if (path.endsWith('/admin/dashboard')) await loadDashboard();
    if (path.endsWith('/admin/users')) await loadUsers();
    if (path.endsWith('/admin/articles')) await initArticles();
    if (path.endsWith('/admin/counseling')) await initCounseling();
  } catch (error) {
    const pageError = $('#page-error');
    pageError.hidden = false;
    pageError.textContent = error.message;
  }
});

async function loadDashboard() {
  $('#admin-notification-form')?.addEventListener('submit', sendBroadcastNotification);
  const [stats, pending, activity] = await Promise.all([
    supabase.rpc('get_admin_dashboard_stats'),
    supabase.from('counseling_requests')
      .select('id,user_id,topic,created_at').eq('status', 'pending')
      .order('created_at', { ascending: true }).limit(8),
    supabase.from('activity_logs')
      .select('id,action,description,created_at').order('created_at', { ascending: false }).limit(12)
  ]);
  if (stats.error || pending.error || activity.error) throw stats.error || pending.error || activity.error;
  const values = stats.data;
  $('#admin-stats').replaceChildren(
    statCard('Pengguna', values.users),
    statCard('Catatan mood', values.moods),
    statCard('Artikel', values.articles),
    statCard('Menunggu', values.pendingRequests),
    statCard('Jadwal mendatang', values.upcomingSchedules)
  );
  renderMoodStats(values.moodsByCategory || []);
  await renderPending(pending.data);
  const logs = $('#admin-activity');
  if (logs) {
    logs.replaceChildren(...(activity.data.length
      ? activity.data.map((item) => {
          const row = document.createElement('article');
          row.className = 'list-item';
          row.append(safeText('span', `${item.action} · ${item.description}`));
          row.append(safeText('small', formatDate(item.created_at)));
          return row;
        })
      : [emptyState('Belum ada aktivitas.')]));
  }
}

async function sendBroadcastNotification(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const button = $('button[type="submit"]', form);
  const values = new FormData(form);
  button.disabled = true;
  try {
    const { data, error } = await supabase.rpc('admin_broadcast_notification', {
      p_title: String(values.get('title')).trim(),
      p_message: String(values.get('message')).trim()
    });
    if (error) throw error;
    form.reset();
    toast(`Notifikasi terkirim ke ${Number(data).toLocaleString('id-ID')} pengguna.`);
  } catch (error) {
    toast(error.message, 'error');
  } finally {
    button.disabled = false;
  }
}

function statCard(label, value) {
  const card = document.createElement('article');
  card.className = 'stat-card';
  card.append(safeText('span', String(value), 'stat-value'), safeText('span', label, 'stat-label'));
  return card;
}

function renderMoodStats(items) {
  const host = $('#admin-mood-chart');
  if (!items.length) return host.replaceChildren(emptyState('Belum ada catatan mood.'));
  const labels = {
    very_happy: 'Sangat bahagia', happy: 'Bahagia', neutral: 'Biasa saja',
    sad: 'Sedih', anxious: 'Cemas', stressed: 'Stres'
  };
  const max = Math.max(...items.map((item) => Number(item.count)), 1);
  host.replaceChildren(...items.map((item) => {
    const column = document.createElement('div');
    column.className = 'chart-column';
    const bar = document.createElement('div');
    bar.className = 'chart-bar';
    bar.style.height = `${Math.max(Number(item.count) / max * 130, 8)}px`;
    bar.title = `${item.count} catatan`;
    column.append(bar, safeText('span', labels[item.mood] || item.mood));
    return column;
  }));
}

async function renderPending(items) {
  const host = $('#admin-pending-requests');
  if (!items.length) return host.replaceChildren(emptyState('Tidak ada permintaan menunggu.'));
  const profileIds = [...new Set(items.map((item) => item.user_id))];
  const { data: profiles, error } = await supabase.from('profiles')
    .select('id,full_name').in('id', profileIds);
  if (error) throw error;
  const names = new Map(profiles.map((profile) => [profile.id, profile.full_name]));
  host.replaceChildren(...items.map((item) => {
    const row = document.createElement('article');
    row.className = 'list-item';
    row.append(safeText('span', `${item.topic} · ${names.get(item.user_id) || 'Pengguna'} · ${formatDate(item.created_at)}`));
    return row;
  }));
}

async function loadUsers() {
  const { data, error } = await supabase.from('profiles')
    .select('id,full_name,email,role,created_at')
    .order('created_at', { ascending: false }).limit(500);
  if (error) throw error;
  const host = $('#admin-users');
  host.replaceChildren(...(data.length ? data.map((profile) => {
    const row = document.createElement('tr');
    row.append(
      safeText('td', profile.full_name),
      safeText('td', profile.email || ''),
      safeText('td', formatDate(profile.created_at))
    );
    const roleCell = document.createElement('td');
    const role = document.createElement('select');
    for (const [value, label] of [['user', 'Pengguna'], ['admin', 'Admin']]) {
      role.append(new Option(label, value));
    }
    role.value = profile.role;
    role.disabled = profile.id === adminId;
    role.addEventListener('change', async () => {
      const { error: updateError } = await supabase.rpc('set_user_role', {
        p_user_id: profile.id, p_role: role.value
      });
      if (updateError) {
        role.value = profile.role;
        return toast(updateError.message, 'error');
      }
      profile.role = role.value;
      toast('Role pengguna diperbarui.');
    });
    roleCell.append(role);
    row.append(roleCell, safeText('td', profile.id === adminId ? 'Akun aktif' : ''));
    return row;
  }) : [emptyTableRow(5, 'Belum ada profil.')]));
}

async function initArticles() {
  $('#admin-article-form').addEventListener('submit', saveArticle);
  $('#article-reset').addEventListener('click', resetArticleForm);
  await loadArticles();
}

async function loadArticles() {
  const { data, error } = await supabase.from('articles')
    .select('id,title,slug,category,status,published_at,image_url,view_count')
    .order('created_at', { ascending: false }).limit(500);
  if (error) throw error;
  const host = $('#admin-articles');
  if (!data.length) return host.replaceChildren(emptyState('Belum ada artikel.'));
  host.replaceChildren(...data.map((article) => {
    const row = document.createElement('article');
    row.className = 'list-item';
    const details = document.createElement('div');
    details.append(safeText('strong', article.title));
    details.append(safeText('p', `${article.category} · ${article.status} · ${article.view_count} pembaca`));
    const edit = safeText('button', 'Edit', 'button button-small button-secondary');
    edit.type = 'button';
    edit.addEventListener('click', () => editArticle(article.id));
    const remove = safeText('button', 'Hapus', 'button button-small button-danger');
    remove.type = 'button';
    remove.addEventListener('click', () => deleteArticle(article));
    row.append(details, edit, remove);
    return row;
  }));
}

async function editArticle(id) {
  const { data, error } = await supabase.from('articles').select('*').eq('id', id).single();
  if (error) return toast(error.message, 'error');
  const form = $('#admin-article-form');
  for (const field of ['id', 'title', 'category', 'excerpt', 'content', 'status']) {
    form.elements[field].value = data[field] || '';
  }
  $('#admin-article-heading').textContent = 'Edit artikel';
  form.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function saveArticle(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const values = new FormData(form);
  const id = String(values.get('id') || '');
  const title = String(values.get('title')).trim();
  const status = String(values.get('status'));
  const category = String(values.get('category'));
  const excerpt = String(values.get('excerpt')).trim();
  const content = String(values.get('content')).trim();
  if (title.length < 3 || title.length > 180 || excerpt.length < 1 || excerpt.length > 500 ||
      content.length < 1 || content.length > 50000 ||
      !['Mental Health', 'Self Improvement', 'Stress Management', 'Anxiety', 'Emotional Wellness'].includes(category)) {
    return toast('Periksa kembali judul, kategori, ringkasan, dan isi artikel.', 'error');
  }
  const file = $('#article-image').files[0];
  if (file && (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 10 * 1024 * 1024)) {
    return toast('Gambar harus JPG, PNG, atau WebP dan maksimal 10 MB.', 'error');
  }
  const button = $('button[type="submit"]', form);
  button.disabled = true;
  let uploadedPath;
  try {
    let existing;
    if (id) {
      const { data, error } = await supabase.from('articles').select('image_url,published_at').eq('id', id).single();
      if (error) throw error;
      existing = data;
    }
    let imageUrl = existing?.image_url || null;
    if (file) {
      const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[file.type];
      uploadedPath = `${crypto.randomUUID()}.${ext}`;
      const { error } = await supabase.storage.from('article-images').upload(uploadedPath, file, {
        contentType: file.type, upsert: false
      });
      if (error) throw error;
      imageUrl = uploadedPath;
    }
    const slug = slugify(title);
    const article = {
      title, slug, category, excerpt, content, image_url: imageUrl,
      author_id: adminId, status,
      published_at: status === 'published' ? (existing?.published_at || new Date().toISOString()) : null
    };
    const result = id
      ? await supabase.from('articles').update(article).eq('id', id)
      : await supabase.from('articles').insert(article);
    if (result.error) throw result.error;
    if (file && existing?.image_url && existing.image_url !== imageUrl) {
      const { error: cleanupError } = await supabase.storage.from('article-images').remove([existing.image_url]);
      if (cleanupError) console.error('Old article image cleanup failed:', cleanupError.message);
    }
    toast('Artikel tersimpan.');
    resetArticleForm();
    await loadArticles();
  } catch (error) {
    if (uploadedPath) {
      const { error: cleanupError } = await supabase.storage.from('article-images').remove([uploadedPath]);
      if (cleanupError) console.error('Article image cleanup failed:', cleanupError.message);
    }
    toast(error.message, 'error');
  } finally {
    button.disabled = false;
  }
}

async function deleteArticle(article) {
  if (!confirm(`Hapus artikel “${article.title}”?`)) return;
  const { error } = await supabase.from('articles').delete().eq('id', article.id);
  if (error) return toast(error.message, 'error');
  if (article.image_url) {
    const { error: storageError } = await supabase.storage.from('article-images').remove([article.image_url]);
    if (storageError) toast(`Artikel dihapus, tetapi gambarnya perlu dibersihkan: ${storageError.message}`, 'error');
  }
  toast('Artikel dihapus.');
  await loadArticles();
}

function resetArticleForm() {
  $('#admin-article-form').reset();
  $('#admin-article-form').elements.id.value = '';
  $('#admin-article-heading').textContent = 'Buat artikel';
}

function slugify(text) {
  return text.toLocaleLowerCase('id').normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 170) || crypto.randomUUID();
}

async function initCounseling() {
  $('#admin-schedule-form').addEventListener('submit', createSchedule);
  await Promise.all([loadRequests(), loadSchedules()]);
}

async function loadRequests() {
  const { data, error } = await supabase.from('counseling_requests')
    .select('id,user_id,topic,description,preferred_date,preferred_time,status,created_at')
    .order('created_at', { ascending: false }).limit(500);
  if (error) throw error;
  const userIds = [...new Set(data.map((item) => item.user_id))];
  const { data: profiles, error: profileError } = userIds.length
    ? await supabase.from('profiles').select('id,full_name,email').in('id', userIds)
    : { data: [], error: null };
  if (profileError) throw profileError;
  const profileMap = new Map(profiles.map((item) => [item.id, item]));
  const host = $('#admin-requests');
  host.replaceChildren(...(data.length ? data.map((item) => {
    const row = document.createElement('tr');
    const user = profileMap.get(item.user_id);
    row.append(
      safeText('td', `${user?.full_name || 'Pengguna'}\n${user?.email || ''}`),
      safeText('td', item.topic),
      safeText('td', item.description),
      safeText('td', [item.preferred_date && formatDate(item.preferred_date), item.preferred_time?.slice(0, 5)].filter(Boolean).join(' · ') || '—')
    );
    const actions = document.createElement('td');
    actions.append(safeText('span', item.status, `badge ${item.status}`));
    if (item.status === 'pending') {
      for (const [status, label] of [['approved', 'Setujui'], ['rejected', 'Tolak']]) {
        const button = safeText('button', label, `button button-small ${status === 'rejected' ? 'button-danger' : 'button-secondary'}`);
        button.type = 'button';
        button.addEventListener('click', async () => {
          const { error: rpcError } = await supabase.rpc('review_counseling_request', {
            p_request_id: item.id, p_status: status
          });
          if (rpcError) return toast(rpcError.message, 'error');
          toast(`Permintaan ${status === 'approved' ? 'disetujui' : 'ditolak'}.`);
          await Promise.all([loadRequests(), loadSchedules()]);
        });
        actions.append(button);
      }
    }
    row.append(actions);
    return row;
  }) : [emptyTableRow(5, 'Belum ada permintaan konseling.')]));
  await refreshApprovedOptions(data);
}

async function refreshApprovedOptions(requests) {
  const { data: scheduled, error } = await supabase.from('counseling_schedules')
    .select('request_id').eq('status', 'scheduled');
  if (error) throw error;
  const existing = new Set(scheduled.map((item) => item.request_id));
  const eligible = requests.filter((item) => item.status === 'approved' && !existing.has(item.id));
  const select = $('#schedule-request');
  select.replaceChildren(new Option('Pilih permintaan disetujui', ''));
  const userIds = [...new Set(eligible.map((item) => item.user_id))];
  if (!userIds.length) return;
  const { data: profiles, error: profileError } = await supabase.from('profiles')
    .select('id,full_name').in('id', userIds);
  if (profileError) throw profileError;
  const names = new Map(profiles.map((item) => [item.id, item.full_name]));
  eligible.forEach((item) => select.append(new Option(
    `${names.get(item.user_id) || 'Pengguna'} · ${item.topic}`, item.id
  )));
}

async function createSchedule(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const values = new FormData(form);
  const { error } = await supabase.rpc('create_counseling_schedule', {
    p_request_id: values.get('request_id'),
    p_counselor_name: String(values.get('counselor_name')).trim(),
    p_schedule_date: values.get('schedule_date'),
    p_schedule_time: values.get('schedule_time'),
    p_meeting_link: String(values.get('meeting_link') || '').trim() || null
  });
  if (error) return toast(error.message, 'error');
  form.reset();
  toast('Jadwal dibuat; notifikasi tersimpan untuk pengguna.');
  await Promise.all([loadRequests(), loadSchedules()]);
}

async function loadSchedules() {
  const { data, error } = await supabase.from('counseling_schedules')
    .select('id,user_id,counselor_name,schedule_date,schedule_time,meeting_link,status')
    .order('schedule_date', { ascending: false }).limit(500);
  if (error) throw error;
  const userIds = [...new Set(data.map((item) => item.user_id))];
  const { data: profiles, error: profileError } = userIds.length
    ? await supabase.from('profiles').select('id,full_name').in('id', userIds)
    : { data: [], error: null };
  if (profileError) throw profileError;
  const names = new Map(profiles.map((item) => [item.id, item.full_name]));
  const host = $('#admin-schedules');
  host.replaceChildren(...(data.length ? data.map((item) => {
    const row = document.createElement('tr');
    row.append(
      safeText('td', names.get(item.user_id) || 'Pengguna'),
      safeText('td', item.counselor_name),
      safeText('td', `${formatDate(item.schedule_date)} · ${item.schedule_time.slice(0, 5)}`),
      safeText('td', item.status)
    );
    const action = document.createElement('td');
    if (item.status === 'scheduled') {
      const complete = safeText('button', 'Tandai selesai', 'button button-small button-secondary');
      complete.type = 'button';
      complete.addEventListener('click', async () => {
        const { error: updateError } = await supabase.rpc('update_counseling_schedule_status', {
          p_schedule_id: item.id, p_status: 'completed'
        });
        if (updateError) return toast(updateError.message, 'error');
        await loadSchedules();
        toast('Jadwal ditandai selesai.');
      });
      const cancel = safeText('button', 'Batalkan', 'button button-small button-danger');
      cancel.type = 'button';
      cancel.addEventListener('click', async () => {
        const { error: updateError } = await supabase.rpc('update_counseling_schedule_status', {
          p_schedule_id: item.id, p_status: 'cancelled'
        });
        if (updateError) return toast(updateError.message, 'error');
        await loadSchedules();
        toast('Jadwal dibatalkan.');
      });
      action.append(complete, cancel);
    }
    row.append(action);
    return row;
  }) : [emptyTableRow(5, 'Belum ada jadwal.')]));
}

function emptyTableRow(columns, message) {
  const row = document.createElement('tr');
  const cell = safeText('td', message);
  cell.colSpan = columns;
  row.append(cell);
  return row;
}
