import { emptyState, initShell, safeText, storageUrl } from './app.js';
import { supabase } from './supabase.js';

document.addEventListener('DOMContentLoaded', async () => {
  await initShell();
  const dashboardLink = document.querySelector('.nav-dashboard');
  if (dashboardLink && !dashboardLink.hidden) document.querySelector('[data-register-cta]')?.remove();
  document.querySelectorAll('[data-year]').forEach((node) => {
    node.textContent = new Date().getFullYear();
  });
  const target = document.querySelector('#featured-articles');
  if (!supabase) {
    target.replaceChildren(emptyState('Artikel akan tampil setelah Supabase dikonfigurasi.'));
    return;
  }
  try {
    const { data, error } = await supabase.from('articles')
      .select('id,title,slug,category,excerpt,image_url,published_at')
      .eq('status', 'published')
      .order('published_at', { ascending: false })
      .limit(3);
    if (error) throw error;
    if (!data.length) return target.replaceChildren(emptyState('Belum ada artikel yang diterbitkan.'));
    const cards = await Promise.all(data.map(async (article) => {
      const card = document.createElement('article');
      card.className = 'card article-card';
      if (article.image_url) {
        const image = document.createElement('img');
        image.className = 'article-image';
        image.alt = '';
        image.loading = 'lazy';
        image.src = await storageUrl('article-images', article.image_url);
        card.append(image);
      }
      const body = document.createElement('div');
      body.className = 'article-body';
      body.append(safeText('span', article.category, 'badge'));
      body.append(safeText('h3', article.title));
      body.append(safeText('p', article.excerpt));
      const link = safeText('a', 'Baca artikel →', 'text-link');
      link.href = `/article-detail.html?slug=${encodeURIComponent(article.slug)}`;
      body.append(link);
      card.append(body);
      return card;
    }));
    target.replaceChildren(...cards);
  } catch (error) {
    target.replaceChildren(emptyState(`Artikel belum dapat dimuat: ${error.message}`));
  }
});
