const SUPABASE_URL = "https://rommpuswkffdxexetexw.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_hQl_X4P1WrMrkOCxa5o6WQ_8UPzLOij";
const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
});
const messagesEl = document.getElementById("messages");
const statusEl = document.getElementById("chat-status");
const form = document.getElementById("chat-form");
const sendBtn = document.getElementById("send");
const adminStatus = document.getElementById("admin-status");
const signOutBtn = document.getElementById("signout");
let currentUser = null, sending = false;
const escapeHtml = s => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

function renderMessage(m) {
  const div = document.createElement("div");
  div.className = "msg" + (m.is_admin ? " admin-msg" : "");
  const date = m.created_at ? new Date(m.created_at).toLocaleString() : "";
  div.innerHTML = `<div class="msg-head"><span>${escapeHtml(m.display_name || "Guest")}</span>${m.is_admin ? '<span class="admin-label">ADMIN</span>' : ""}<time>${escapeHtml(date)}</time></div><p>${escapeHtml(m.body)}</p>`;
  messagesEl.appendChild(div);
}
async function loadMessages() {
  const {data,error} = await db.from("messages").select("id,display_name,body,is_admin,created_at").order("created_at",{ascending:true}).limit(150);
  if(error){statusEl.textContent="Chat setup error";messagesEl.innerHTML='<div class="empty">Chat setup issue. Check Supabase SQL and table permissions.</div>';console.error("Load messages:",error);return;}
  messagesEl.innerHTML="";
  if(!data?.length) messagesEl.innerHTML='<div class="empty">No messages yet. Start the conversation!</div>';
  else data.forEach(renderMessage);
  messagesEl.scrollTop=messagesEl.scrollHeight; statusEl.textContent="Connected";
}
async function syncSession() {
  const {data,error}=await db.auth.getSession();
  if(error) console.error("Session restore:",error);
  currentUser=data?.session?.user||null;
  signOutBtn.hidden=!currentUser;
  if(currentUser) adminStatus.textContent="Signed in. Your admin session will stay active when you return.";
  return currentUser;
}
db.auth.onAuthStateChange((event,session)=>{
  currentUser=session?.user||null; signOutBtn.hidden=!currentUser;
  if(event==="SIGNED_IN") adminStatus.textContent="Signed in. Your messages will appear as Admin.";
  if(event==="SIGNED_OUT") adminStatus.textContent="Signed out.";
});
syncSession();

form.addEventListener("submit",async e=>{
  e.preventDefault(); if(sending)return;
  const name=document.getElementById("nickname").value.trim();
  const body=document.getElementById("message").value.trim();
  if(!name||!body)return;
  sending=true;sendBtn.disabled=true;sendBtn.textContent="Sending…";
  try{
    const user=await syncSession();
    const row=user
      ? {display_name:"4K Screen Recorder Admin",body,is_admin:true,user_id:user.id}
      : {display_name:name,body,is_admin:false,user_id:null};
    const {error}=await db.from("messages").insert(row);
    if(error){console.error("Insert message:",error);alert(`Message could not be sent: ${error.message}`);return;}
    document.getElementById("message").value=""; await loadMessages();
  }catch(err){console.error(err);alert(`Message could not be sent: ${err.message||"Unknown error"}`);}
  finally{sending=false;sendBtn.disabled=false;sendBtn.textContent="Send message ↗";}
});
document.getElementById("admin-form").addEventListener("submit",async e=>{
  e.preventDefault();
  const email=document.getElementById("admin-email").value.trim();
  const password=document.getElementById("admin-password").value;
  const button=e.currentTarget.querySelector('button[type="submit"]');
  button.disabled=true;button.textContent="Signing in…";
  const {data,error}=await db.auth.signInWithPassword({email,password});
  button.disabled=false;button.textContent="Sign in";
  if(error){adminStatus.textContent=`Sign-in failed: ${error.message}`;return;}
  currentUser=data.user;signOutBtn.hidden=false;
  adminStatus.textContent="Signed in. Your messages will appear as Admin.";
});
signOutBtn.addEventListener("click",async()=>{
  const {error}=await db.auth.signOut();
  if(error){adminStatus.textContent=`Sign-out failed: ${error.message}`;return;}
  currentUser=null;signOutBtn.hidden=true;adminStatus.textContent="Signed out.";
});
db.channel("public-messages").on("postgres_changes",{event:"INSERT",schema:"public",table:"messages"},payload=>{
  const empty=messagesEl.querySelector(".empty");if(empty)messagesEl.innerHTML="";
  renderMessage(payload.new);messagesEl.scrollTop=messagesEl.scrollHeight;
}).subscribe();
loadMessages();
