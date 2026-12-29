import { $, emptyState, formatDate, initShell, requireUser, safeText, toast } from './app.js';
import { supabase } from './supabase.js';
import { getMindySafetyReply } from './script.js';

let profile;
let activeConversation;
let conversations = [];
let sending = false;
const welcome = 'Halo! Aku Mindy, teman ngobrolmu di Mindful Space. Bagaimana perasaanmu hari ini?';

document.addEventListener('DOMContentLoaded', async () => {
  await initShell();
  const current = await requireUser(['user', 'admin']);
  if (!current) return;
  profile = current.profile;
  $('#new-conversation').addEventListener('click', createConversation);
  $('#chat-form').addEventListener('submit', sendMessage);
  await loadConversations();
  if (conversations.length) await openConversation(conversations[0].id);
  else await createConversation();
});

async function loadConversations() {
  const { data, error } = await supabase.from('conversations')
    .select('id,title,updated_at')
    .eq('user_id', profile.id)
    .order('updated_at', { ascending: false });
  if (error) throw error;
  conversations = data;
  renderConversationList();
}

function renderConversationList() {
  const host = $('#conversation-list');
  if (!conversations.length) return host.replaceChildren(emptyState('Belum ada percakapan.'));
  host.replaceChildren(...conversations.map((conversation) => {
    const item = document.createElement('div');
    item.className = 'conversation-item';
    const open = safeText('button', conversation.title, `conversation-link${conversation.id === activeConversation ? ' active' : ''}`);
    open.type = 'button';
    open.title = conversation.title;
    open.addEventListener('click', () => openConversation(conversation.id).catch((error) => toast(error.message, 'error')));
    const rename = safeText('button', 'Ubah nama', 'button button-small button-quiet');
    rename.type = 'button';
    rename.addEventListener('click', () => renameConversation(conversation));
    const remove = safeText('button', 'Hapus', 'button button-small button-danger');
    remove.type = 'button';
    remove.addEventListener('click', () => deleteConversation(conversation.id));
    item.append(open, rename, remove);
    return item;
  }));
}

async function createConversation() {
  const { data, error } = await supabase.from('conversations')
    .insert({ user_id: profile.id, title: 'Percakapan baru' })
    .select('id,title')
    .single();
  if (error) return toast(error.message, 'error');
  activeConversation = data.id;
  $('#chat-messages').replaceChildren();
  appendMessage('mindy', welcome, new Date().toISOString());
  await loadConversations();
  $('#chat-input').focus();
}

async function openConversation(id) {
  const { data, error } = await supabase.from('chat_messages')
    .select('id,sender,message,created_at')
    .eq('conversation_id', id)
    .eq('user_id', profile.id)
    .order('created_at', { ascending: true })
    .limit(500);
  if (error) throw error;
  activeConversation = id;
  const host = $('#chat-messages');
  host.replaceChildren();
  if (!data.length) appendMessage('mindy', welcome, new Date().toISOString());
  else data.forEach((message) => appendMessage(message.sender, message.message, message.created_at));
  renderConversationList();
}

async function sendMessage(event) {
  event.preventDefault();
  const input = $('#chat-input');
  const message = input.value.trim();
  if (!message || sending) return;
  sending = true;
  input.value = '';
  $('#chat-form button[type="submit"]').disabled = true;
  let userMessageSaved = false;
  try {
    if (!activeConversation) await createConversation();
    const first = conversations.find((item) => item.id === activeConversation);
    const title = first?.title === 'Percakapan baru' ? message.slice(0, 60) : first?.title;
    const { error: userError } = await supabase.from('chat_messages').insert({
      conversation_id: activeConversation, user_id: profile.id, sender: 'user', message
    });
    if (userError) throw userError;
    userMessageSaved = true;
    appendMessage('user', message, new Date().toISOString());
    const typing = safeText('div', 'Mindy sedang mengetik…', 'message mindy');
    typing.id = 'typing-indicator';
    $('#chat-messages').append(typing);
    let reply = getMindySafetyReply(message);
    if (!reply) {
      const { data: history, error: historyError } = await supabase.from('chat_messages')
        .select('sender,message')
        .eq('conversation_id', activeConversation)
        .eq('user_id', profile.id)
        .order('created_at', { ascending: false })
        .limit(12);
      if (historyError) throw historyError;
      const { data, error } = await supabase.functions.invoke('chat-ai', {
        body: {
          messages: history.reverse()
            .filter((item) => item.sender !== 'user' || !getMindySafetyReply(item.message))
            .map((item) => ({
              role: item.sender === 'user' ? 'user' : 'assistant',
              content: item.message
            }))
        }
      });
      if (error) throw error;
      if (typeof data?.reply !== 'string' || !data.reply.trim()) {
        throw new Error('Balasan AI tidak tersedia.');
      }
      reply = data.reply.trim();
    }
    const { error: replyError } = await supabase.from('chat_messages').insert({
      conversation_id: activeConversation, user_id: profile.id, sender: 'mindy', message: reply
    });
    if (replyError) throw replyError;
    appendMessage('mindy', reply, new Date().toISOString());
    const { error: updateError } = await supabase.from('conversations')
      .update({ title: title || message.slice(0, 60) })
      .eq('id', activeConversation)
      .eq('user_id', profile.id);
    if (updateError) throw updateError;
    await loadConversations();
  } catch (error) {
    toast(`${userMessageSaved ? 'Pesan tersimpan, tetapi balasan Mindy gagal' : 'Pesan belum tersimpan'}: ${error.message}`, 'error');
  } finally {
    $('#typing-indicator')?.remove();
    sending = false;
    $('#chat-form button[type="submit"]').disabled = false;
    input.focus();
  }
}

function appendMessage(sender, text, createdAt) {
  const item = document.createElement('div');
  item.className = `message ${sender}`;
  item.append(safeText('div', text));
  item.append(safeText('time', formatDate(createdAt, { hour: '2-digit', minute: '2-digit' })));
  $('#chat-messages').append(item);
  $('#chat-messages').scrollTop = $('#chat-messages').scrollHeight;
}

async function renameConversation(conversation) {
  const title = prompt('Nama percakapan', conversation.title);
  if (title === null) return;
  const cleanTitle = title.trim();
  if (cleanTitle.length < 1 || cleanTitle.length > 120) return toast('Nama harus 1–120 karakter.', 'error');
  const { error } = await supabase.from('conversations')
    .update({ title: cleanTitle })
    .eq('id', conversation.id)
    .eq('user_id', profile.id);
  if (error) return toast(error.message, 'error');
  await loadConversations();
}

async function deleteConversation(id) {
  if (!confirm('Hapus percakapan beserta pesannya?')) return;
  const { error } = await supabase.from('conversations').delete()
    .eq('id', id)
    .eq('user_id', profile.id);
  if (error) return toast(error.message, 'error');
  activeConversation = null;
  await loadConversations();
  if (conversations.length) await openConversation(conversations[0].id);
  else await createConversation();
}
