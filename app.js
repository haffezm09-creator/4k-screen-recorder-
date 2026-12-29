(() => {
'use strict';
const $=id=>document.getElementById(id);
const cfg=window.SUPABASE_CONFIG||{};
const status=$('status'), messages=$('messages'), form=$('chatForm'), nameEl=$('displayName'), msgEl=$('messageInput'), send=$('sendButton');
const adminForm=$('adminForm'), emailEl=$('adminEmail'), passEl=$('adminPassword'), adminStatus=$('adminStatus'), login=$('adminLoginButton'), signout=$('signOut'), adminBadge=$('adminBadge');
if($('year')) $('year').textContent=String(new Date().getFullYear());
const publicText={setup:'Community chat is temporarily unavailable.',loading:'Loading community chat…',ready:'Community chat is ready.',sending:'Sending your message…',sent:'Your message was sent.',sendFail:'Message could not be sent right now. Please try again.',loadFail:'Messages are temporarily unavailable. Please try again later.',live:'Live updates connected.',polling:'Live updates are unavailable. Automatic refresh is active.'};
const setStatus=(s,k='normal')=>{status.textContent=s;status.dataset.kind=k;};
const log=(label,e)=>console.warn('[4K Screen Recorder] '+label,e);
if(!window.supabase||!cfg.url||!cfg.publishableKey||String(cfg.publishableKey).includes('PASTE_')||String(cfg.publishableKey).trim().length<20){
 setStatus(publicText.setup,'error');adminStatus.textContent='Admin access is temporarily unavailable.';
 form.querySelectorAll('input,textarea,button').forEach(x=>x.disabled=true);adminForm.querySelectorAll('input,button').forEach(x=>x.disabled=true);return;
}
let client;
try{client=window.supabase.createClient(cfg.url,cfg.publishableKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});}
catch(e){log('Client setup failed',e);setStatus(publicText.setup,'error');return;}
let session=null,isAdmin=false,channel=null,poll=null,loading=false,queued=false;
const ids=new Set();
const time=v=>{if(!v)return'';const d=new Date(v);return Number.isNaN(d.getTime())?'':d.toLocaleString([],{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'});};
function addMessage(m){
 const id=String(m.id??`${m.created_at||''}-${m.display_name||''}-${m.body||''}`);if(ids.has(id))return;ids.add(id);
 const admin=m.is_admin===true, article=document.createElement('article');article.className='msg'+(admin?' admin-msg':'');
 const meta=document.createElement('div');meta.className='msg-meta';const who=document.createElement('span');who.textContent=admin?'4K Screen Recorder Admin':(m.display_name||'Guest');meta.appendChild(who);
 if(admin){const b=document.createElement('span');b.className='admin-tag';b.textContent='♛ ADMIN';meta.appendChild(b);}
 const t=document.createElement('time');t.className='msg-time';t.dateTime=m.created_at||'';t.textContent=time(m.created_at);meta.appendChild(t);
 const p=document.createElement('p');p.textContent=m.body||'';article.append(meta,p);messages.appendChild(article);
}
function emptyState(){if(ids.size)return;const box=document.createElement('div');box.className='chat-empty';const s=document.createElement('span');s.textContent='✦';const h=document.createElement('strong');h.textContent='Start the conversation';const p=document.createElement('p');p.textContent='Be the first to share an idea or feedback.';box.append(s,h,p);messages.replaceChildren(box);}
async function loadMessages(){
 if(loading){queued=true;return;}loading=true;
 try{const {data,error}=await client.from('messages').select('id,display_name,body,created_at,is_admin').order('created_at',{ascending:true}).order('id',{ascending:true}).limit(200);if(error)throw error;
 messages.replaceChildren();ids.clear();(data||[]).forEach(addMessage);emptyState();messages.scrollTop=messages.scrollHeight;setStatus(publicText.ready,'success');
 }catch(e){log('Message load failed',e);setStatus(publicText.loadFail,'error');}
 finally{loading=false;if(queued){queued=false;loadMessages();}}
}
async function verifyAdmin(user){
 if(!user?.id)return false;
 try{const {data,error}=await client.from('chat_admins').select('user_id').eq('user_id',user.id).maybeSingle();if(error)throw error;return !!data&&data.user_id===user.id;}
 catch(e){log('Admin authorization check failed',e);return false;}
}
function signedOut(){session=null;isAdmin=false;adminStatus.textContent='Not signed in';adminBadge.hidden=true;signout.hidden=true;login.hidden=false;emailEl.disabled=false;passEl.disabled=false;}
function showSession(allowed,successText){
 isAdmin=allowed;adminBadge.hidden=!allowed;signout.hidden=false;login.hidden=true;emailEl.disabled=true;passEl.disabled=true;
 adminStatus.textContent=allowed?(successText||'♛ Admin session active'):'This account does not have admin access.';
}
async function applySession(s,successText){
 session=s||null;if(!session?.user){signedOut();return;}
 const allowed=await verifyAdmin(session.user);showSession(allowed,successText);
 if(!allowed){try{await client.auth.signOut({scope:'local'});}catch(e){log('Local sign-out failed',e);}signedOut();adminStatus.textContent='This account is not authorized for admin access.';}
}
// Keep Supabase auth callback synchronous; defer database authorization lookup.
client.auth.onAuthStateChange((_event,s)=>{
 session=s||null;
 if(!s?.user)signedOut();
 else{adminStatus.textContent='Checking admin access…';setTimeout(()=>applySession(s).catch(e=>{log('Session check failed',e);adminStatus.textContent='Admin status could not be checked.';}),0);}
});
async function start(){
 setStatus(publicText.loading);
 try{const {data,error}=await client.auth.getSession();if(error)throw error;await applySession(data.session||null);}
 catch(e){log('Session restore failed',e);signedOut();adminStatus.textContent='Admin session could not be restored.';}
 await loadMessages();
 try{channel=client.channel('public-community-messages').on('postgres_changes',{event:'*',schema:'public',table:'messages'},loadMessages).subscribe(state=>{
  if(state==='SUBSCRIBED')setStatus(publicText.live,'success');
  else if(['CHANNEL_ERROR','TIMED_OUT','CLOSED'].includes(state))setStatus(publicText.polling,'warning');
 });}catch(e){log('Realtime setup failed',e);setStatus(publicText.polling,'warning');}
 poll=setInterval(()=>{if(!document.hidden)loadMessages();},12000);
}
form.addEventListener('submit',async e=>{
 e.preventDefault();if(send.disabled)return;
 const name=nameEl.value.trim().slice(0,40),message=msgEl.value.trim().slice(0,1000);
 if(!name||!message){setStatus('Please enter your name and a message.','warning');return;}
 send.disabled=true;send.textContent='Sending…';setStatus(publicText.sending);
 try{
  const {data,error}=await client.auth.getSession();if(error)throw error;session=data.session||null;
  if(session?.user){isAdmin=await verifyAdmin(session.user);if(!isAdmin){await client.auth.signOut({scope:'local'});session=null;}}
  const row=isAdmin&&session?{display_name:'4K Screen Recorder Admin',body:message,is_admin:true,user_id:session.user.id}:{display_name:name,body:message,is_admin:false,user_id:null};
  const {error:insertError}=await client.from('messages').insert(row);if(insertError)throw insertError;
  msgEl.value='';setStatus(publicText.sent,'success');await loadMessages();msgEl.focus();
 }catch(e){log('Message send failed',e);setStatus(publicText.sendFail,'error');}
 finally{send.disabled=false;send.innerHTML='Send message <span>↗</span>';}
});
adminForm.addEventListener('submit',async e=>{
 e.preventDefault();if(login.disabled)return;const email=emailEl.value.trim(),password=passEl.value;
 if(!email||!password){adminStatus.textContent='Enter your admin email and password.';return;}
 login.disabled=true;login.textContent='Signing in…';adminStatus.textContent='Signing in…';
 try{const {data,error}=await client.auth.signInWithPassword({email,password});if(error)throw error;await applySession(data.session,'Admin signed in successfully');if(isAdmin)passEl.value='';}
 catch(e){log('Admin sign-in failed',e);adminStatus.textContent='Sign in failed. Check your details or admin authorization.';}
 finally{login.disabled=false;login.textContent='Sign in';}
});
signout.addEventListener('click',async()=>{
 signout.disabled=true;try{const {error}=await client.auth.signOut();if(error)throw error;signedOut();adminStatus.textContent='Signed out successfully.';}
 catch(e){log('Sign-out failed',e);adminStatus.textContent='Sign out could not be completed. Please try again.';}
 finally{signout.disabled=false;}
});
window.addEventListener('beforeunload',()=>{if(poll)clearInterval(poll);if(channel)client.removeChannel(channel);});
start().catch(e=>{log('Initialization failed',e);setStatus('Community chat is temporarily unavailable.','error');});
})();