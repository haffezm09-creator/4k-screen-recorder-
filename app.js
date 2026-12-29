(() => {
  const cfg = window.SUPABASE_CONFIG || {};
  const statusEl = document.getElementById('status');
  const messagesEl = document.getElementById('messages');
  const adminStatus = document.getElementById('adminStatus');
  const signOut = document.getElementById('signOut');
  if (!window.supabase || !cfg.url || !cfg.publishableKey || cfg.publishableKey.includes('PASTE_')) {
    statusEl.textContent = 'Setup required: add your Supabase publishable key in config.js.';
    return;
  }
  const client = window.supabase.createClient(cfg.url, cfg.publishableKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });
  let session = null;
  const showError = (prefix, err) => `${prefix}: ${err?.message || err?.details || 'Unknown error'}`;
  function setSession(s) {
    session = s;
    const logged = !!s?.user;
    signOut.hidden = !logged;
    adminStatus.textContent = logged ? `Signed in: ${s.user.email || 'admin'}` : 'Not signed in';
  }
  async function loadMessages() {
    const { data, error } = await client.from('messages').select('id, name, message, created_at, is_admin').order('created_at', { ascending: true }).limit(100);
    if (error) { statusEl.textContent = showError('Chat load failed', error); return; }
    messagesEl.replaceChildren();
    (data || []).forEach(m => {
      const item = document.createElement('article'); item.className = 'msg';
      const who = document.createElement('strong'); who.textContent = m.is_admin ? `${m.name || 'Admin'} · Admin` : (m.name || 'Guest');
      const body = document.createElement('p'); body.textContent = m.message || '';
      item.append(who, body); messagesEl.append(item);
    });
    statusEl.textContent = 'Chat connected';
  }
  async function refreshSession() {
    const { data, error } = await client.auth.getSession();
    if (error) adminStatus.textContent = showError('Session error', error);
    setSession(data?.session || null);
  }
  client.auth.onAuthStateChange((_event, s) => setSession(s));
  refreshSession();
  loadMessages();
  client.channel('public-messages').on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, loadMessages).subscribe();
  document.getElementById('chatForm').addEventListener('submit', async e => {
    e.preventDefault();
    const name = document.getElementById('displayName').value.trim();
    const message = document.getElementById('messageInput').value.trim();
    if (!message) return;
    await refreshSession();
    const row = session ? { name: session.user.email || 'Admin', message, is_admin: true, user_id: session.user.id } :
      { name, message, is_admin: false, user_id: null };
    const { error } = await client.from('messages').insert(row);
    if (error) { statusEl.textContent = showError('Message send failed', error); return; }
    document.getElementById('messageInput').value = ''; await loadMessages();
  });
  document.getElementById('adminForm').addEventListener('submit', async e => {
    e.preventDefault();
    const email = document.getElementById('adminEmail').value.trim();
    const password = document.getElementById('adminPassword').value;
    const { data, error } = await client.auth.signInWithPassword({ email, password });
    if (error) { adminStatus.textContent = showError('Sign in failed', error); return; }
    setSession(data.session);
  });
  signOut.addEventListener('click', async () => {
    const { error } = await client.auth.signOut();
    adminStatus.textContent = error ? showError('Sign out failed', error) : 'Signed out';
  });
})();