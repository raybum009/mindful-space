import { $, emptyState, formatDate, initShell, safeText, showLoading, storageUrl, toast } from './app.js';
import { supabase } from './supabase.js';

let articles = [];
let sortByPopularity = false;

document.addEventListener('DOMContentLoaded', async () => {
  await initShell();
  $('#article-search').addEventListener('input', render);
  $('#article-category').addEventListener('change', render);
  $('#article-sort').addEventListener('change', load);
  await load();
});

async function load() {
  showLoading($('#article-list'));
  if (!supabase) return $('#article-list').replaceChildren(emptyState('Konfigurasikan Supabase untuk memuat artikel.'));
  sortByPopularity = $('#article-sort').value === 'popular';
  const { data, error } = await supabase.from('articles')
    .select('id,title,slug,category,excerpt,image_url,published_at,view_count')
    .eq('status', 'published')
    .order(sortByPopularity ? 'view_count' : 'published_at', { ascending: false })
    .order('published_at', { ascending: false })
    .limit(100);
  if (error) return $('#article-list').replaceChildren(emptyState(error.message));
  articles = data;
  render();
}

async function render() {
  const query = $('#article-search').value.trim().toLocaleLowerCase('id');
  const category = $('#article-category').value;
  const items = articles.filter((item) =>
    (!category || item.category === category) &&
    (!query || `${item.title} ${item.excerpt} ${item.category}`.toLocaleLowerCase('id').includes(query))
  );
  const host = $('#article-list');
  if (!items.length) return host.replaceChildren(emptyState('Tidak ada artikel yang cocok.'));
  const cards = await Promise.all(items.map(async (item) => {
    const card = document.createElement('article');
    card.className = 'card article-card';
    if (item.image_url) {
      try {
        const image = document.createElement('img');
        image.className = 'article-image';
        image.alt = '';
        image.loading = 'lazy';
        image.src = await storageUrl('article-images', item.image_url);
        card.append(image);
      } catch (error) {
        toast(`Gambar artikel tidak dapat dimuat: ${error.message}`, 'error');
      }
    }
    const body = document.createElement('div');
    body.className = 'article-body';
    body.append(safeText('span', item.category, 'badge'));
    body.append(safeText('h3', item.title));
    body.append(safeText('p', item.excerpt));
    const meta = sortByPopularity
      ? `${Number(item.view_count).toLocaleString('id-ID')} pembaca · ${formatDate(item.published_at)}`
      : formatDate(item.published_at);
    body.append(safeText('small', meta, 'muted'));
    const link = safeText('a', 'Baca selengkapnya →', 'text-link');
    link.href = `/article-detail.html?slug=${encodeURIComponent(item.slug)}`;
    body.append(link);
    card.append(body);
    return card;
  }));
  host.replaceChildren(...cards);
}
