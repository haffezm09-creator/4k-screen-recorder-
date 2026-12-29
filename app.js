(() => {
  'use strict';
  const cfg = window.SUPABASE_CONFIG || {};
  const $ = (id) => document.getElementById(id);
  const statusEl = $('status');
  const messagesEl = $('messages');
  const chatForm = $('chatForm');
  const sendButton = $('sendButton');
  const adminForm = $('adminForm');
  const adminStatus = $('adminStatus');
  const signOutButton = $('signOut');
  const signInButton = $('adminSignIn');
  $('year').textContent = new Date().getFullYear();

  if (!window.supabase || !cfg.url || !cfg.publishableKey || /PASTE_|YOUR_|REPLACE_/i.test(cfg.publishableKey)) {
    statusEl.textContent = 'Setup required: check the existing Supabase URL and publishable/anon key in config.js.';
    statusEl.classList.add('error');
    messagesEl.innerHTML = '<div class="chat-empty"><strong>Chat setup needed</strong><span>Supabase configuration is not available.</span></div>';
    return;
  }

  const client = window.supabase.createClient(cfg.url, cfg.publishableKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });
  let session = null;
  let isAuthorizedAdmin = false;
  let realtimeReady = false;
  let pollTimer = null;
  let loading = false;
  let lastError = '';
  const knownMessages = new Map();

  const errorText = (error) => error?.message || error?.details || error?.hint || 'Unknown error';
  function setStatus(message, isError = false) {
    statusEl.textContent = message;
    statusEl.classList.toggle('error', isError);
  }
  function isTrustedAdmin(user) {
    // app_metadata is server-managed by Supabase; user_metadata is user-editable and is not trusted.
    const meta = user?.app_metadata || {};
    const role = String(meta.role || meta.user_role || '').toLowerCase();
    return meta.is_admin === true || meta.admin === true || role === 'admin';
  }
  function updateSession(nextSession) {
    session = nextSession || null;
    isAuthorizedAdmin = !!session?.user && isTrustedAdmin(session.user);
    const loggedIn = !!session?.user;
    signOutButton.hidden = !loggedIn;
    signInButton.hidden = loggedIn;
    if (!loggedIn) {
      adminStatus.textContent = 'Not signed in';
    } else if (isAuthorizedAdmin) {
      adminStatus.textContent = '♛ Admin signed in successfully — 4K Screen Recorder Admin';
    } else {
      adminStatus.textContent = 'Signed in, but admin authorization was not confirmed by trusted Supabase app_metadata. Admin posting is disabled.';
    }
  }
  function formatTime(value) {
    if (!value) return '';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '' : date.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
  }
  function renderMessages(rows) {
    (rows || []).forEach((message) => {
      if (message?.id === undefined || message?.id === null) return;
      const key = String(message.id);
      if (knownMessages.has(key)) return;
      knownMessages.set(key, message);
    });
    const sorted = Array.from(knownMessages.values()).sort((a, b) => {
      const timeDiff = new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime();
      return timeDiff || String(a.id).localeCompare(String(b.id));
    }).slice(-100);
    knownMessages.clear();
    sorted.forEach((m) => knownMessages.set(String(m.id), m));
    messagesEl.replaceChildren();
    if (!sorted.length) {
      const empty = document.createElement('div');
      empty.className = 'chat-empty';
      const title = document.createElement('strong');
      title.textContent = 'It’s quiet in here. Start the conversation.';
      const detail = document.createElement('span');
      detail.textContent = 'Your message will be shared with the community.';
      empty.append(title, detail);
      messagesEl.append(empty);
      return;
    }
    sorted.forEach((m) => {
      const adminMessage = m.is_admin === true;
      const item = document.createElement('article');
      item.className = `msg${adminMessage ? ' admin-msg' : ''}`;
      const head = document.createElement('div');
      head.className = 'msg-head';
      const name = document.createElement('span');
      name.className = 'msg-name';
      name.textContent = adminMessage ? '4K Screen Recorder Admin' : (m.name || 'Guest');
      head.append(name);
      if (adminMessage) {
        const badge = document.createElement('span');
        badge.className = 'admin-badge';
        badge.textContent = '♛ ADMIN';
        head.append(badge);
      }
      const time = document.createElement('time');
      time.className = 'msg-time';
      time.textContent = formatTime(m.created_at);
      head.append(time);
      const body = document.createElement('p');
      body.textContent = m.message || '';
      item.append(head, body);
      messagesEl.append(item);
    });
    messagesEl.scrollTop = messagesEl.scrollHeight;
  }
  async function loadMessages({ quiet = false } = {}) {
    if (loading) return;
    loading = true;
    if (!knownMessages.size && !quiet) {
      messagesEl.innerHTML = '<div class="chat-loading"><span class="spinner"></span> Loading messages…</div>';
    }
    const { data, error } = await client.from('messages')
      .select('id, name, message, created_at, is_admin')
      .order('created_at', { ascending: true }).limit(100);
    loading = false;
    if (error) {
      lastError = errorText(error);
      setStatus(`Chat load failed: ${lastError}`, true);
      if (!knownMessages.size) {
        messagesEl.innerHTML = '<div class="chat-empty"><strong>Messages could not be loaded</strong><span>Check the public SELECT policy and Supabase connection.</span></div>';
      }
      return;
    }
    lastError = '';
    renderMessages(data || []);
    setStatus(realtimeReady ? 'Connected · Live community updates enabled' : 'Connected · Checking live updates; automatic refresh is active');
  }
  async function refreshSession() {
    const { data, error } = await client.auth.getSession();
    if (error) adminStatus.textContent = `Session error: ${errorText(error)}`;
    updateSession(data?.session || null);
    return session;
  }
  function startPolling() {
    if (pollTimer) return;
    // Keep a low-frequency safety poll even while realtime is subscribed; this
    // also covers silent disconnects that do not emit a channel state change.
    pollTimer = window.setInterval(() => loadMessages({ quiet: true }), 15000);
  }

  client.auth.onAuthStateChange((_event, nextSession) => {
    updateSession(nextSession);
  });
  refreshSession();
  loadMessages();
  const channel = client.channel('public-messages-v2')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, () => loadMessages({ quiet: true }))
    .subscribe((state) => {
      realtimeReady = state === 'SUBSCRIBED';
      if (realtimeReady) {
        startPolling();
        setStatus('Connected · Live community updates enabled');
      } else {
        startPolling();
        if (state === 'CHANNEL_ERROR' || state === 'TIMED_OUT' || state === 'CLOSED') {
          setStatus('Realtime unavailable · Automatic refresh is active');
        }
      }
    });
  // Polling also acts as a safety net if a realtime subscription silently stops.
  startPolling();
  window.addEventListener('beforeunload', () => {
    if (pollTimer) clearInterval(pollTimer);
    client.removeChannel(channel);
  });

  chatForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const name = $('displayName').value.trim().slice(0, 40);
    const message = $('messageInput').value.trim().slice(0, 1000);
    if (!name || !message) { setStatus('Please enter your name and a message.', true); return; }
    sendButton.disabled = true;
    sendButton.textContent = 'Sending…';
    setStatus('Sending your message…');
    const current = await refreshSession();
    const row = isAuthorizedAdmin && current?.user
      ? { name: '4K Screen Recorder Admin', message, is_admin: true, user_id: current.user.id }
      : { name, message, is_admin: false, user_id: current?.user?.id || null };
    const { data, error } = await client.from('messages').insert(row).select('id, name, message, created_at, is_admin').single();
    if (error) {
      setStatus(`Message send failed: ${errorText(error)}`, true);
    } else {
      $('messageInput').value = '';
      if (data) renderMessages([data]);
      setStatus('Message sent successfully.');
      await loadMessages({ quiet: true });
    }
    sendButton.disabled = false;
    sendButton.innerHTML = 'Send message <span aria-hidden="true">→</span>';
  });

  adminForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const email = $('adminEmail').value.trim();
    const password = $('adminPassword').value;
    if (!email || !password) return;
    signInButton.disabled = true;
    signInButton.textContent = 'Signing in…';
    const { data, error } = await client.auth.signInWithPassword({ email, password });
    if (error) {
      adminStatus.textContent = `Sign in failed: ${errorText(error)}`;
      updateSession(null);
    } else {
      updateSession(data.session);
      if (isAuthorizedAdmin) {
        adminStatus.textContent = 'Admin signed in successfully';
      } else {
        adminStatus.textContent = 'Authentication succeeded, but this account is not marked as an admin in trusted Supabase app_metadata.';
      }
    }
    signInButton.disabled = false;
    signInButton.textContent = 'Sign in';
  });
  signOutButton.addEventListener('click', async () => {
    signOutButton.disabled = true;
    const { error } = await client.auth.signOut();
    if (error) adminStatus.textContent = `Sign out failed: ${errorText(error)}`;
    else { updateSession(null); adminStatus.textContent = 'Signed out successfully.'; }
    signOutButton.disabled = false;
  });
})();
