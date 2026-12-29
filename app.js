(() => {
  'use strict';

  const cfg = window.SUPABASE_CONFIG || {};
  const $ = (id) => document.getElementById(id);
  const statusEl = $('status');
  const messagesEl = $('messages');
  const chatForm = $('chatForm');
  const sendButton = $('sendButton');
  const nameInput = $('displayName');
  const messageInput = $('messageInput');
  const adminForm = $('adminForm');
  const adminStatus = $('adminStatus');
  const adminLoginButton = $('adminLoginButton');
  const signOutButton = $('signOut');
  const adminBadge = $('adminBadge');

  $('year').textContent = new Date().getFullYear();

  if (!window.supabase || !cfg.url || !cfg.publishableKey ||
      cfg.publishableKey.includes('PASTE_') || cfg.publishableKey.trim().length < 20) {
    statusEl.textContent = 'Setup required: add the matching Supabase publishable key in config.js.';
    adminStatus.textContent = 'Supabase configuration is incomplete.';
    chatForm.querySelectorAll('input,textarea,button').forEach(el => el.disabled = true);
    adminForm.querySelectorAll('input,button').forEach(el => el.disabled = true);
    return;
  }

  const client = window.supabase.createClient(cfg.url, cfg.publishableKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });

  let currentSession = null;
  let isAuthorizedAdmin = false;
  let isLoadingMessages = false;
  let lastLoadFailed = false;
  let channel = null;
  let pollingTimer = null;
  let loadQueued = false;
  const renderedIds = new Set();

  const errorText = (error) => error?.message || error?.details || error?.hint || 'Unknown error';
  const setChatStatus = (message, kind = 'normal') => {
    statusEl.textContent = message;
    statusEl.dataset.kind = kind;
  };

  function formatTime(value) {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  function renderMessage(message) {
    const key = String(message.id);
    if (renderedIds.has(key)) return;
    renderedIds.add(key);

    const admin = message.is_admin === true;
    const article = document.createElement('article');
    article.className = `msg${admin ? ' admin-msg' : ''}`;
    article.dataset.messageId = key;

    const meta = document.createElement('div');
    meta.className = 'msg-meta';
    const name = document.createElement('span');
    name.textContent = admin ? '4K Screen Recorder Admin' : (message.name || 'Guest');
    meta.appendChild(name);

    if (admin) {
      const badge = document.createElement('span');
      badge.className = 'admin-tag';
      badge.textContent = '♛ ADMIN';
      meta.appendChild(badge);
    }

    const time = document.createElement('time');
    time.className = 'msg-time';
    time.dateTime = message.created_at || '';
    time.textContent = formatTime(message.created_at);
    meta.appendChild(time);

    const body = document.createElement('p');
    body.textContent = message.message || '';
    article.append(meta, body);
    messagesEl.appendChild(article);
  }

  function showEmptyIfNeeded() {
    if (renderedIds.size) return;
    const empty = document.createElement('div');
    empty.className = 'chat-empty';
    const symbol = document.createElement('span');
    symbol.textContent = '✦';
    const title = document.createElement('strong');
    title.textContent = 'Starting the conversation';
    const copy = document.createElement('p');
    copy.textContent = 'Be the first to share an idea or feedback.';
    empty.append(symbol, title, copy);
    messagesEl.replaceChildren(empty);
  }

  async function loadMessages() {
    if (isLoadingMessages) {
      loadQueued = true;
      return;
    }
    isLoadingMessages = true;
    try {
      const { data, error } = await client
        .from('messages')
        .select('id, name, message, created_at, is_admin')
        .order('created_at', { ascending: true })
        .order('id', { ascending: true })
        .limit(200);

      if (error) throw error;

      messagesEl.replaceChildren();
      renderedIds.clear();
      (data || []).forEach(renderMessage);
      showEmptyIfNeeded();
      messagesEl.scrollTop = messagesEl.scrollHeight;
      setChatStatus('Community chat connected', 'success');
      lastLoadFailed = false;
    } catch (error) {
      lastLoadFailed = true;
      setChatStatus(`Chat could not load: ${errorText(error)}`, 'error');
    } finally {
      isLoadingMessages = false;
      if (loadQueued) {
        loadQueued = false;
        loadMessages();
      }
    }
  }

  async function checkAdminMembership(user) {
    if (!user) return false;
    try {
      const { data, error } = await client
        .from('chat_admins')
        .select('user_id')
        .eq('user_id', user.id)
        .maybeSingle();
      if (error) {
        adminStatus.textContent = `Admin verification failed: ${errorText(error)}`;
        return false;
      }
      return !!data && data.user_id === user.id;
    } catch (error) {
      adminStatus.textContent = `Admin verification failed: ${errorText(error)}`;
      return false;
    }
  }

  async function updateSession(session, announce = false) {
    currentSession = session || null;
    isAuthorizedAdmin = false;
    const user = currentSession?.user || null;

    if (user) {
      adminStatus.textContent = 'Checking admin authorization…';
      isAuthorizedAdmin = await checkAdminMembership(user);
      if (isAuthorizedAdmin) {
        adminStatus.textContent = announce ? 'Admin signed in successfully' : '♛ Admin session active';
        adminBadge.hidden = false;
        signOutButton.hidden = false;
        adminLoginButton.hidden = true;
        $('adminEmail').disabled = true;
        $('adminPassword').disabled = true;
      } else {
        adminStatus.textContent = 'Signed in, but this account is not authorized as a chat admin.';
        adminBadge.hidden = true;
        signOutButton.hidden = false;
        adminLoginButton.hidden = false;
        $('adminEmail').disabled = false;
        $('adminPassword').disabled = false;
      }
    } else {
      adminStatus.textContent = 'Not signed in';
      adminBadge.hidden = true;
      signOutButton.hidden = true;
      adminLoginButton.hidden = false;
      $('adminEmail').disabled = false;
      $('adminPassword').disabled = false;
    }
  }

  let authUpdate = Promise.resolve();
  client.auth.onAuthStateChange((_event, session) => {
    authUpdate = authUpdate.then(() => updateSession(session, false)).catch(() => {});
  });

  async function initialize() {
    setChatStatus('Loading community messages…');
    try {
      const { data, error } = await client.auth.getSession();
      if (error) throw error;
      await updateSession(data.session, false);
    } catch (error) {
      adminStatus.textContent = `Session check failed: ${errorText(error)}`;
    }
    await loadMessages();

    try {
      channel = client.channel('public-community-messages')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, () => loadMessages())
        .subscribe((state) => {
          if (state === 'SUBSCRIBED') setChatStatus('Live community updates connected', 'success');
          if (state === 'CHANNEL_ERROR' || state === 'TIMED_OUT' || state === 'CLOSED') {
            setChatStatus('Live updates unavailable — automatic refresh is active.', 'warning');
          }
        });
    } catch (_) {
      setChatStatus('Live updates unavailable — automatic refresh is active.', 'warning');
    }

    // Polling remains enabled as a fallback if Realtime is delayed or unavailable.
    pollingTimer = window.setInterval(() => {
      if (!document.hidden) loadMessages();
    }, 15000);
  }

  chatForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const name = nameInput.value.trim().slice(0, 40);
    const message = messageInput.value.trim().slice(0, 1000);
    if (!message || !name || sendButton.disabled) return;

    sendButton.disabled = true;
    sendButton.textContent = 'Sending…';
    setChatStatus('Sending your message…');

    try {
      // Re-check the current session and authorization before selecting the admin insert path.
      const { data: sessionData, error: sessionError } = await client.auth.getSession();
      if (sessionError) throw sessionError;
      currentSession = sessionData.session || null;
      isAuthorizedAdmin = currentSession ? await checkAdminMembership(currentSession.user) : false;

      const row = isAuthorizedAdmin
        ? { name: '4K Screen Recorder Admin', message, is_admin: true, user_id: currentSession.user.id }
        : { name, message, is_admin: false, user_id: null };

      const { error } = await client.from('messages').insert(row);
      if (error) throw error;

      messageInput.value = '';
      setChatStatus('Message sent successfully.', 'success');
      await loadMessages();
      messageInput.focus();
    } catch (error) {
      setChatStatus(`Message could not be sent: ${errorText(error)}`, 'error');
    } finally {
      sendButton.disabled = false;
      sendButton.innerHTML = 'Send message <span>↗</span>';
    }
  });

  adminForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const email = $('adminEmail').value.trim();
    const password = $('adminPassword').value;
    if (!email || !password || adminLoginButton.disabled) return;

    adminLoginButton.disabled = true;
    adminLoginButton.textContent = 'Signing in…';
    adminStatus.textContent = 'Authenticating with Supabase…';

    try {
      const { data, error } = await client.auth.signInWithPassword({ email, password });
      if (error) throw error;
      await updateSession(data.session, true);
      if (isAuthorizedAdmin) {
        $('adminPassword').value = '';
      } else {
        adminStatus.textContent = 'Login succeeded, but this account is not listed in chat_admins. Ask the project owner to authorize its user ID.';
      }
    } catch (error) {
      adminStatus.textContent = `Sign in failed: ${errorText(error)}`;
    } finally {
      adminLoginButton.disabled = false;
      adminLoginButton.textContent = 'Sign in';
    }
  });

  signOutButton.addEventListener('click', async () => {
    signOutButton.disabled = true;
    try {
      const { error } = await client.auth.signOut();
      if (error) throw error;
      await updateSession(null, false);
      adminStatus.textContent = 'Signed out successfully';
    } catch (error) {
      adminStatus.textContent = `Sign out failed: ${errorText(error)}`;
    } finally {
      signOutButton.disabled = false;
    }
  });

  window.addEventListener('beforeunload', () => {
    if (pollingTimer) window.clearInterval(pollingTimer);
    if (channel) client.removeChannel(channel);
  });

  initialize();
})();