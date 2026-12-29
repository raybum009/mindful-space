import { serve } from 'https://deno.land/std@0.224.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

type ChatMessage = {
  role: 'user' | 'assistant';
  content: string;
};

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json'
};

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

function isChatMessage(value: unknown): value is ChatMessage {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const message = value as Record<string, unknown>;
  return (message.role === 'user' || message.role === 'assistant') &&
    typeof message.content === 'string' &&
    message.content.trim().length > 0 &&
    message.content.length <= 4000;
}

serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405);

  const authorization = request.headers.get('authorization') || '';
  if (!/^Bearer\s+\S+$/i.test(authorization)) return jsonResponse({ error: 'Unauthorized' }, 401);

  const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') || '';
  const webhookUrl = Deno.env.get('CHAT_N8N_WEBHOOK_URL') || '';
  const webhookSecret = Deno.env.get('CHAT_N8N_WEBHOOK_SECRET') || '';
  if (!supabaseUrl || !anonKey || !webhookUrl || !webhookSecret) {
    return jsonResponse({ error: 'Chat AI is not configured' }, 503);
  }

  try {
    const authClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authorization } },
      auth: { autoRefreshToken: false, persistSession: false }
    });
    const token = authorization.replace(/^Bearer\s+/i, '');
    const { data: { user }, error: authError } = await authClient.auth.getUser(token);
    if (authError || !user) return jsonResponse({ error: 'Unauthorized' }, 401);

    const rawBody = await request.text();
    if (rawBody.length > 20000) return jsonResponse({ error: 'Request is too large' }, 413);
    let body: unknown;
    try {
      body = JSON.parse(rawBody);
    } catch {
      return jsonResponse({ error: 'Invalid JSON body' }, 400);
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return jsonResponse({ error: 'JSON body must be an object' }, 400);
    }
    const messages = (body as { messages?: unknown }).messages;
    if (!Array.isArray(messages) || messages.length < 1 || messages.length > 12 ||
        !messages.every(isChatMessage)) {
      return jsonResponse({ error: 'Invalid chat messages' }, 400);
    }
    const totalLength = messages.reduce((total, message) => total + message.content.length, 0);
    if (totalLength > 12000 || messages[messages.length - 1].role !== 'user') {
      return jsonResponse({ error: 'Invalid chat context' }, 400);
    }

    let target: URL;
    try {
      target = new URL(webhookUrl);
    } catch {
      return jsonResponse({ error: 'Chat AI webhook URL is invalid' }, 503);
    }
    if (target.protocol !== 'https:') return jsonResponse({ error: 'Chat AI webhook must use HTTPS' }, 503);

    const upstream = await fetch(target, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-mindful-secret': webhookSecret
      },
      body: JSON.stringify({ messages }),
      signal: AbortSignal.timeout(25000)
    });
    const responseText = await upstream.text();
    if (!upstream.ok) {
      console.error(`Chat n8n request failed with HTTP ${upstream.status}`);
      return jsonResponse({ error: 'Chat AI provider is unavailable' }, 502);
    }
    if (responseText.length > 10000) return jsonResponse({ error: 'Chat AI response is too large' }, 502);

    let responseBody: unknown;
    try {
      responseBody = JSON.parse(responseText);
    } catch {
      console.error('Chat n8n returned invalid JSON');
      return jsonResponse({ error: 'Chat AI returned an invalid response' }, 502);
    }
    const reply = responseBody && typeof responseBody === 'object'
      ? (responseBody as { reply?: unknown }).reply
      : null;
    if (typeof reply !== 'string' || !reply.trim() || reply.length > 8000) {
      console.error('Chat n8n response did not contain a valid reply');
      return jsonResponse({ error: 'Chat AI returned an invalid response' }, 502);
    }
    return jsonResponse({ reply: reply.trim() });
  } catch (error) {
    console.error('Chat AI request failed:', error instanceof Error ? error.message : 'unknown error');
    return jsonResponse({ error: 'Chat AI request failed' }, 502);
  }
});
