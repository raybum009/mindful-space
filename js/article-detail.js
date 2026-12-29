import { $, formatDate, initShell, safeText, storageUrl, toast } from './app.js';
import { supabase } from './supabase.js';

document.addEventListener('DOMContentLoaded', async () => {
  await initShell();
  const slug = new URLSearchParams(location.search).get('slug');
  const host = $('#article-detail');
  if (!slug || !supabase) return showError('Artikel tidak ditemukan atau Supabase belum dikonfigurasi.');
  const { data: article, error } = await supabase.from('articles')
    .select('id,title,category,excerpt,content,image_url,published_at')
    .eq('slug', slug)
    .eq('status', 'published')
    .maybeSingle();
  if (error || !article) return showError(error?.message || 'Artikel tidak ditemukan.');
  const { data: sessionData } = await supabase.auth.getSession();
  if (sessionData.session) {
    const { error: viewError } = await supabase.rpc('record_article_view', { p_article_id: article.id });
    if (viewError) toast(`Jumlah pembaca belum dapat diperbarui: ${viewError.message}`, 'error');
  }
  host.replaceChildren(
    safeText('span', article.category, 'badge'),
    safeText('h1', article.title),
    safeText('p', `${article.excerpt} · ${formatDate(article.published_at)}`, 'muted')
  );
  if (article.image_url) {
    try {
      const image = document.createElement('img');
      image.className = 'article-image';
      image.alt = '';
      image.src = await storageUrl('article-images', article.image_url);
      host.append(image);
    } catch (error) {
      toast(`Gambar artikel tidak dapat dimuat: ${error.message}`, 'error');
    }
  }
  host.append(safeText('div', article.content, 'article-content'));
});

function showError(message) {
  $('#page-error').hidden = false;
  $('#page-error').textContent = message;
  $('#article-detail').replaceChildren();
}
