import { isSupabaseConfigured, supabase } from './supabase.js';

export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

export function toast(message, type = 'success') {
  const region = $('#toast-region');
  if (!region) return;
  const item = document.createElement('div');
  item.className = `toast toast-${type}`;
  item.setAttribute('role', type === 'error' ? 'alert' : 'status');
  item.textContent = message;
  region.append(item);
  window.setTimeout(() => item.remove(), 4500);
}

export function showPageError(error, fallback = 'Terjadi kesalahan. Coba lagi.') {
  const target = $('#page-error');
  const message = error?.message || fallback;
  if (target) {
    target.hidden = false;
    target.textContent = message;
  } else {
    toast(message, 'error');
  }
}

export function showLoading(target, message = 'Memuat...') {
  if (!target) return;
  target.replaceChildren();
  const item = document.createElement('p');
  item.className = 'loading-state';
  item.setAttribute('role', 'status');
  item.textContent = message;
  target.append(item);
}

export function emptyState(message) {
  const item = document.createElement('p');
  item.className = 'empty-state';
  item.textContent = message;
  return item;
}

export function formatDate(value, options = { dateStyle: 'medium' }) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? '—'
    : new Intl.DateTimeFormat('id-ID', options).format(date);
}

export function safeText(tag, text, className = '') {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.textContent = text ?? '';
  return node;
}

export async function storageUrl(bucket, path) {
  if (!path || !supabase) return '';
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, 3600);
  if (error) throw error;
  return data.signedUrl;
}

export async function getCurrentUser() {
  if (!supabase) throw new Error('Supabase belum dikonfigurasi. Isi URL dan anon key di js/config.js.');
  const { data: { session }, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw sessionError;
  if (!session) return null;

  const { data: { user }, error } = await supabase.auth.getUser();
  if (error?.name === 'AuthSessionMissingError') return null;
  if (error) throw error;
  if (!user) return null;

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('id, full_name, email, avatar_url, role')
    .eq('id', user.id)
    .single();
  if (profileError) throw profileError;
  return { authUser: user, profile };
}

export async function requireUser(allowedRoles = ['user', 'admin']) {
  if (!isSupabaseConfigured) {
    showPageError(new Error('Konfigurasikan Supabase di js/config.js untuk menggunakan fitur ini.'));
    return null;
  }
  try {
    const current = await getCurrentUser();
    if (!current) {
      location.replace('/login.html');
      return null;
    }
    if (!allowedRoles.includes(current.profile.role)) {
      location.replace(current.profile.role === 'admin' ? '/admin/dashboard.html' : '/dashboard.html');
      return null;
    }
    return current;
  } catch (error) {
    showPageError(error);
    return null;
  }
}

export async function initShell() {
  const host = $('[data-site-header]');
  if (!host) return;
  const nav = `
    <header class="site-header">
      <a class="brand" href="/" aria-label="Mindful Space beranda"><span class="brand-mark">m</span><span>mindful<span class="brand-accent">space</span></span></a>
      <button class="menu-toggle" type="button" aria-label="Buka navigasi" aria-expanded="false">☰</button>
      <nav class="site-nav" aria-label="Navigasi utama">
        <a href="/">Beranda</a><a href="/articles.html">Artikel</a><a class="nav-chat" href="/chat.html">Temui Mindy</a><a class="nav-counseling" href="/counseling.html">Konseling</a>
        <a class="nav-auth" href="/login.html">Masuk</a><a class="button button-small nav-register" href="/register.html">Daftar</a>
        <a class="nav-dashboard" href="/dashboard.html" hidden>Dashboard</a>
        <button class="button button-small button-quiet nav-logout" type="button" hidden>Keluar</button>
      </nav>
    </header>`;
  host.innerHTML = nav;
  const toggle = $('.menu-toggle', host);
  toggle.addEventListener('click', () => {
    const expanded = toggle.getAttribute('aria-expanded') === 'true';
    toggle.setAttribute('aria-expanded', String(!expanded));
    $('.site-nav', host).classList.toggle('is-open', !expanded);
  });
  if (!supabase) return;
  try {
    const current = await getCurrentUser();
    if (!current) return;
    $('.nav-auth', host).hidden = true;
    $('.nav-register', host).hidden = true;
    const dashboard = $('.nav-dashboard', host);
    dashboard.hidden = false;
    if (current.profile.role === 'admin') {
      dashboard.href = '/admin/dashboard.html';
      $('.nav-counseling', host).href = '/admin/counseling.html';
    }
    const logout = $('.nav-logout', host);
    logout.hidden = false;
    logout.addEventListener('click', async () => {
      const { error } = await supabase.auth.signOut();
      if (error) return toast(error.message, 'error');
      location.assign('/');
    });
  } catch (error) {
    toast(error.message, 'error');
  }
}

export function announceSupabaseSetup() {
  if (!isSupabaseConfigured) {
    toast('Isi URL dan anon key Supabase di js/config.js untuk mengaktifkan data.', 'error');
  }
}
