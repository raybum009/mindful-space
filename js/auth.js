import { $, initShell, showPageError, toast } from './app.js';
import { supabase } from './supabase.js';

function setBusy(form, busy, label) {
  const button = $('button[type="submit"]', form);
  if (!button) return;
  if (busy) {
    button.dataset.originalLabel = button.textContent;
    button.disabled = true;
    button.textContent = label;
  } else {
    button.disabled = false;
    button.textContent = button.dataset.originalLabel || 'Kirim';
  }
}

async function redirectForUser(user) {
  const { data: profile, error } = await supabase
    .from('profiles').select('role').eq('id', user.id).single();
  if (error) throw error;
  location.assign(profile.role === 'admin' ? '/admin/dashboard.html' : '/dashboard.html');
}

document.addEventListener('DOMContentLoaded', async () => {
  await initShell();
  if (!supabase) {
    showPageError(new Error('Konfigurasikan URL dan anon key Supabase di js/config.js.'));
    return;
  }

  const loginForm = $('#login-form');
  const registerForm = $('#register-form');
  const forgotForm = $('#forgot-form');
  const resetForm = $('#reset-form');

  if (loginForm) {
    loginForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const values = new FormData(form);
      setBusy(form, true, 'Memeriksa akun...');
      try {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: String(values.get('email')).trim(),
          password: String(values.get('password'))
        });
        if (error) throw error;
        await redirectForUser(data.user);
      } catch (error) {
        showPageError(error, 'Tidak dapat masuk.');
      } finally {
        setBusy(form, false);
      }
    });
  }

  if (registerForm) {
    registerForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const values = new FormData(form);
      const name = String(values.get('full_name')).trim();
      const email = String(values.get('email')).trim().toLowerCase();
      const password = String(values.get('password'));
      if (name.length < 2 || name.length > 120 || password.length < 8 || password.length > 128) {
        return showPageError(new Error('Nama harus 2–120 karakter dan kata sandi minimal 8 karakter.'));
      }
      if (password !== values.get('confirm_password')) {
        return showPageError(new Error('Konfirmasi kata sandi tidak sama.'));
      }
      setBusy(form, true, 'Membuat akun...');
      try {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: { full_name: name },
            emailRedirectTo: `${location.origin}/dashboard.html`
          }
        });
        if (error) throw error;
        if (data.session && data.user) await redirectForUser(data.user);
        else {
          form.reset();
          toast('Akun dibuat. Periksa email untuk verifikasi sebelum masuk.');
        }
      } catch (error) {
        showPageError(error, 'Tidak dapat membuat akun.');
      } finally {
        setBusy(form, false);
      }
    });
  }

  if (forgotForm) {
    forgotForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const email = String(new FormData(form).get('email')).trim().toLowerCase();
      setBusy(form, true, 'Mengirim tautan...');
      try {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${location.origin}/reset-password.html`
        });
        if (error) throw error;
        form.reset();
        toast('Jika alamat terdaftar, tautan pemulihan akan dikirim ke email tersebut.');
      } catch (error) {
        showPageError(error, 'Tidak dapat mengirim tautan pemulihan.');
      } finally {
        setBusy(form, false);
      }
    });
  }

  if (resetForm) {
    const { data: { session }, error } = await supabase.auth.getSession();
    if (error || !session) {
      showPageError(error || new Error('Tautan reset tidak valid atau sudah kedaluwarsa.'));
      $('button[type="submit"]', resetForm).disabled = true;
      return;
    }
    resetForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const values = new FormData(form);
      const password = String(values.get('password'));
      if (password.length < 8 || password.length > 128 || password !== values.get('confirm_password')) {
        return showPageError(new Error('Kata sandi minimal 8 karakter dan kedua isian harus sama.'));
      }
      setBusy(form, true, 'Memperbarui...');
      try {
        const { error: updateError } = await supabase.auth.updateUser({ password });
        if (updateError) throw updateError;
        toast('Kata sandi berhasil diperbarui.');
        window.setTimeout(() => location.assign('/dashboard.html'), 900);
      } catch (updateError) {
        showPageError(updateError, 'Tidak dapat memperbarui kata sandi.');
      } finally {
        setBusy(form, false);
      }
    });
  }
});
