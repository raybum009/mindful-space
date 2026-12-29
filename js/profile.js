import { $, initShell, requireUser, storageUrl, toast } from './app.js';
import { supabase } from './supabase.js';

let profile;
let authUser;

document.addEventListener('DOMContentLoaded', async () => {
  await initShell();
  const current = await requireUser(['user', 'admin']);
  if (!current) return;
  profile = current.profile;
  authUser = current.authUser;
  $('#profile-form').elements.full_name.value = profile.full_name || '';
  $('#profile-form').elements.email.value = profile.email || authUser.email || '';
  if (profile.avatar_url) {
    try {
      $('#avatar-preview').src = await storageUrl('avatars', profile.avatar_url);
      $('#avatar-preview').hidden = false;
    } catch (error) {
      toast(`Foto profil tidak dapat dimuat: ${error.message}`, 'error');
    }
  }
  $('#profile-form').addEventListener('submit', saveProfile);
  $('#change-password-form').addEventListener('submit', changePassword);
});

async function saveProfile(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const name = form.elements.full_name.value.trim();
  const file = form.elements.avatar.files[0];
  if (name.length < 2 || name.length > 120) return toast('Nama harus 2–120 karakter.', 'error');
  if (file && (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024)) {
    return toast('Foto harus JPG, PNG, atau WebP dan maksimal 5 MB.', 'error');
  }
  const button = $('button[type="submit"]', form);
  button.disabled = true;
  let uploadedPath;
  try {
    let avatarUrl = profile.avatar_url;
    if (file) {
      const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[file.type];
      uploadedPath = `${authUser.id}/${crypto.randomUUID()}.${ext}`;
      const { error: uploadError } = await supabase.storage.from('avatars')
        .upload(uploadedPath, file, { contentType: file.type, upsert: false });
      if (uploadError) throw uploadError;
      avatarUrl = uploadedPath;
    }
    const { error } = await supabase.from('profiles')
      .update({ full_name: name, avatar_url: avatarUrl })
      .eq('id', authUser.id);
    if (error) throw error;
    profile = { ...profile, full_name: name, avatar_url: avatarUrl };
    if (file) {
      const imageUrl = await storageUrl('avatars', avatarUrl);
      $('#avatar-preview').src = imageUrl;
      $('#avatar-preview').hidden = false;
    }
    toast('Profil diperbarui.');
  } catch (error) {
    if (uploadedPath) {
      const { error: cleanupError } = await supabase.storage.from('avatars').remove([uploadedPath]);
      if (cleanupError) console.error('Avatar cleanup failed:', cleanupError.message);
    }
    toast(error.message, 'error');
  } finally {
    button.disabled = false;
  }
}

async function changePassword(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const password = form.elements.password.value;
  if (password.length < 8 || password.length > 128) return toast('Kata sandi harus 8–128 karakter.', 'error');
  const button = $('button[type="submit"]', form);
  button.disabled = true;
  try {
    const { error } = await supabase.auth.updateUser({ password });
    if (error) throw error;
    form.reset();
    toast('Kata sandi berhasil diperbarui.');
  } catch (error) {
    toast(error.message, 'error');
  } finally {
    button.disabled = false;
  }
}
