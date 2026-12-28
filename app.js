// Supabase project configuration. Publishable keys are intended for browser use with RLS enabled.
const SUPABASE_URL = "https://rommpuswkffdxexetexw.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_xoxuAx0T_Fyeh6fFtCWydA_rP0cfNdG";
const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
const messagesEl=document.getElementById("messages"), statusEl=document.getElementById("chat-status");
const form=document.getElementById("chat-form"), sendBtn=document.getElementById("send");
let currentUser=null;
const escapeHtml=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function renderMessage(m){
 const div=document.createElement("div");div.className="msg"+(m.is_admin?" admin-msg":"");
 const date=m.created_at?new Date(m.created_at).toLocaleString():"";
 div.innerHTML=`<div class="msg-head"><span>${escapeHtml(m.display_name||"Guest")}</span>${m.is_admin?'<span class="admin-label">ADMIN</span>':""}<time>${escapeHtml(date)}</time></div><p>${escapeHtml(m.body)}</p>`;
 messagesEl.appendChild(div);
}
async function loadMessages(){
 const {data,error}=await db.from("messages").select("id,display_name,body,is_admin,created_at").order("created_at",{ascending:true}).limit(150);
 if(error){statusEl.textContent="Setup required";messagesEl.innerHTML='<div class="empty">Chat is not configured yet. Follow SETUP.txt in the ZIP.</div>';return;}
 messagesEl.innerHTML="";if(!data.length)messagesEl.innerHTML='<div class="empty">No messages yet. Start the conversation!</div>';
 data.forEach(renderMessage);messagesEl.scrollTop=messagesEl.scrollHeight;statusEl.textContent="Connected";
}
form.addEventListener("submit",async e=>{
 e.preventDefault();const name=document.getElementById("nickname").value.trim();const body=document.getElementById("message").value.trim();
 if(!name||!body)return;sendBtn.disabled=true;sendBtn.textContent="Sending…";
 const row={display_name:name,body,is_admin:false};
 if(currentUser){row.display_name="4K Screen Recorder Admin";row.is_admin=true;row.user_id=currentUser.id;}
 const {error}=await db.from("messages").insert(row);
 sendBtn.disabled=false;sendBtn.textContent="Send message ↗";
 if(error){alert("Message could not be sent. Check Supabase setup and permissions.");return;}
 document.getElementById("message").value="";
});
document.getElementById("admin-form").addEventListener("submit",async e=>{
 e.preventDefault();const email=document.getElementById("admin-email").value,password=document.getElementById("admin-password").value;
 const {data,error}=await db.auth.signInWithPassword({email,password});
 if(error){document.getElementById("admin-status").textContent="Sign-in failed. Check admin account and password.";return;}
 currentUser=data.user;document.getElementById("admin-status").textContent="Signed in. Your messages will appear as Admin.";
 document.getElementById("signout").hidden=false;
});
document.getElementById("signout").addEventListener("click",async()=>{await db.auth.signOut();currentUser=null;document.getElementById("admin-status").textContent="Signed out.";document.getElementById("signout").hidden=true;});
db.auth.getSession().then(({data})=>{currentUser=data.session?.user||null;});
db.channel("public-messages").on("postgres_changes",{event:"INSERT",schema:"public",table:"messages"},payload=>{
 const m=payload.new;const empty=messagesEl.querySelector(".empty");if(empty)messagesEl.innerHTML="";renderMessage(m);messagesEl.scrollTop=messagesEl.scrollHeight;
}).subscribe();
loadMessages();
