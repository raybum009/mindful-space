import { serve } from 'https://deno.land/std@0.224.0/http/server.ts';

type DbWebhook = {
  type?: string;
  schema?: string;
  table?: string;
  record?: Record<string, unknown> | null;
  old_record?: Record<string, unknown> | null;
};

const encoder = new TextEncoder();

function constantTimeEqual(left: string, right: string): boolean {
  const a = encoder.encode(left);
  const b = encoder.encode(right);
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let index = 0; index < a.length; index += 1) mismatch |= a[index] ^ b[index];
  return mismatch === 0;
}

function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

async function getProfile(userId: string, supabaseUrl: string, serviceRoleKey: string) {
  const url = new URL('/rest/v1/profiles', supabaseUrl);
  url.searchParams.set('id', `eq.${userId}`);
  url.searchParams.set('select', 'email,full_name');
  const response = await fetch(url, {
    headers: {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`
    }
  });
  if (!response.ok) throw new Error(`Profile lookup failed with HTTP ${response.status}`);
  const rows = await response.json();
  return rows[0] as { email?: string; full_name?: string } | undefined;
}

async function querySchedulesForDate(date: string, supabaseUrl: string, serviceRoleKey: string) {
  const url = new URL('/rest/v1/counseling_schedules', supabaseUrl);
  url.searchParams.set('status', 'eq.scheduled');
  url.searchParams.set('schedule_date', `eq.${date}`);
  url.searchParams.set('select', 'id,user_id,counselor_name,schedule_date,schedule_time,meeting_link');
  const response = await fetch(url, {
    headers: {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`
    }
  });
  if (!response.ok) throw new Error(`Schedule lookup failed with HTTP ${response.status}`);
  return await response.json() as Array<Record<string, unknown>>;
}

async function sendToN8n(event: string, data: Record<string, unknown>, n8nUrl: string, n8nSecret: string) {
  const webhookUrl = new URL(n8nUrl);
  if (webhookUrl.protocol !== 'https:') throw new Error('n8n webhook must use HTTPS');
  const response = await fetch(webhookUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-mindful-secret': n8nSecret
    },
    body: JSON.stringify({ event, occurredAt: new Date().toISOString(), data }),
    signal: AbortSignal.timeout(8000)
  });
  if (!response.ok) throw new Error(`n8n returned HTTP ${response.status}`);
}

serve(async (request) => {
  if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  let payload: DbWebhook & { task?: string; date?: string };
  try {
    const body: unknown = await request.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return new Response('JSON body must be an object', { status: 400 });
    }
    payload = body as DbWebhook & { task?: string; date?: string };
  } catch {
    return new Response('Invalid JSON body', { status: 400 });
  }

  const scheduledSecret = Deno.env.get('SCHEDULED_REMINDER_SECRET') || '';
  const isScheduledCall = Boolean(scheduledSecret) &&
    constantTimeEqual(request.headers.get('x-scheduled-secret') || '', scheduledSecret);
  if (isScheduledCall) {
    if (payload.task !== 'appointment_reminders' || typeof payload.date !== 'string' || !isIsoDate(payload.date)) {
      return new Response('Invalid reminder request', { status: 400 });
    }
    const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
    const n8nUrl = Deno.env.get('N8N_WEBHOOK_URL') || '';
    const n8nSecret = Deno.env.get('N8N_WEBHOOK_SECRET') || '';
    if (!supabaseUrl || !serviceRoleKey || !n8nUrl || !n8nSecret) {
      return new Response('Automation secrets are incomplete', { status: 503 });
    }
    try {
      const schedules = await querySchedulesForDate(payload.date, supabaseUrl, serviceRoleKey);
      let sent = 0;
      for (const schedule of schedules) {
        const profile = await getProfile(String(schedule.user_id), supabaseUrl, serviceRoleKey);
        if (!profile?.email) continue;
        await sendToN8n('appointment_reminder', {
          recipientEmail: profile.email,
          fullName: profile.full_name,
          scheduleId: schedule.id,
          counselorName: schedule.counselor_name,
          scheduleDate: schedule.schedule_date,
          scheduleTime: schedule.schedule_time,
          meetingLink: schedule.meeting_link
        }, n8nUrl, n8nSecret);
        sent += 1;
      }
      return Response.json({ remindersSent: sent });
    } catch (error) {
      console.error('Appointment reminder dispatch failed:', error instanceof Error ? error.message : 'unknown error');
      return new Response('Reminder dispatch failed', { status: 502 });
    }
  }

  const webhookSecret = Deno.env.get('SUPABASE_DB_WEBHOOK_SECRET') || '';
  if (!webhookSecret || !constantTimeEqual(request.headers.get('x-webhook-secret') || '', webhookSecret)) {
    return new Response('Unauthorized', { status: 401 });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  const n8nUrl = Deno.env.get('N8N_WEBHOOK_URL') || '';
  const n8nSecret = Deno.env.get('N8N_WEBHOOK_SECRET') || '';
  const adminEmail = Deno.env.get('N8N_ADMIN_EMAIL') || '';
  if (!supabaseUrl || !serviceRoleKey || !n8nUrl || !n8nSecret || !adminEmail) {
    return new Response('Automation secrets are incomplete', { status: 503 });
  }

  try {
    const event = payload;
    if (event.schema !== 'public' || !event.record) {
      return Response.json({ ignored: true });
    }

    const row = event.record;
    let name = '';
    let data: Record<string, unknown> | null = null;
    let eventName = '';

    if (event.table === 'profiles' && event.type === 'INSERT') {
      eventName = 'user_registered';
      data = {
        recipientEmail: adminEmail,
        userId: row.id,
        email: row.email,
        fullName: row.full_name
      };
    } else if (event.table === 'counseling_requests' && event.type === 'INSERT') {
      eventName = 'counseling_request_created';
      data = {
        recipientEmail: adminEmail,
        requestId: row.id,
        userId: row.user_id,
        topic: row.topic
      };
    } else if (
      event.table === 'counseling_requests' &&
      event.type === 'UPDATE' &&
      event.old_record?.status !== row.status &&
      ['approved', 'rejected'].includes(String(row.status))
    ) {
      const profile = await getProfile(String(row.user_id), supabaseUrl, serviceRoleKey);
      if (!profile?.email) return new Response('Recipient profile is unavailable', { status: 422 });
      eventName = `counseling_${row.status}`;
      data = {
        recipientEmail: profile.email,
        fullName: profile.full_name,
        requestId: row.id,
        topic: row.topic
      };
    } else if (event.table === 'counseling_schedules' && event.type === 'INSERT') {
      const profile = await getProfile(String(row.user_id), supabaseUrl, serviceRoleKey);
      if (!profile?.email) return new Response('Recipient profile is unavailable', { status: 422 });
      eventName = 'counseling_schedule_created';
      data = {
        recipientEmail: profile.email,
        fullName: profile.full_name,
        scheduleId: row.id,
        counselorName: row.counselor_name,
        scheduleDate: row.schedule_date,
        scheduleTime: row.schedule_time,
        meetingLink: row.meeting_link
      };
    }

    if (!data) return Response.json({ ignored: true });
    await sendToN8n(eventName, data, n8nUrl, n8nSecret);
    return Response.json({ forwarded: true });
  } catch (error) {
    console.error('n8n notification forwarding failed:', error instanceof Error ? error.message : 'unknown error');
    return new Response('Event forwarding failed', { status: 502 });
  }
});
