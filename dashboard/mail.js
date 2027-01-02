"use strict";
// Mail and support helpers share the authenticated, same-origin API in app.js.
const mailFolders={inbox:'Inbox',drafts:'Drafts',outbox:'Outbox',sent:'Sent',archive:'Archive',spam:'Spam',trash:'Trash',settings:'Mail settings',organize:'Mail tools'};
const nativeMailFolders=['inbox','sent','drafts','archive','spam','trash'];
const mailGlyph={inbox:'inbox',drafts:'chat',outbox:'clock',sent:'check',archive:'apps',spam:'privacy',trash:'dots',settings:'code',organize:'apps'};
let mail, supportWrite=null;
function resetMail(){mail={folder:'inbox',rows:[],domains:[],boxes:[],aliases:[],q:'',box:'',offset:0,more:false,detail:null,busy:true,error:'',listed:0,opened:0,settingsRun:0,countsRun:0,folderCounts:null,folderCountsState:'loading',selected:new Set(),thread:null,threadRun:0,labelId:'',labelIds:[],labelMatch:'any',labelPick:[],labelPickMatch:'any',labelNames:{},labelFilterError:'',labelsRequest:null,tools:{},toolErrors:{},storage:undefined,storageRequest:null,bulkBusy:false,bulkNote:''}}
function parseFolderCounts(d){
 if(!d||d.scope!=='project'||!d.folders||typeof d.folders!=='object'||Array.isArray(d.folders))return null;
 const out={};
 for(const k of nativeMailFolders){
  if(!Object.hasOwn(d.folders,k))return null;
  const v=d.folders[k];
  if(!v||typeof v!=='object'||!Number.isInteger(v.total)||v.total<0||!Number.isInteger(v.unread)||v.unread<0||v.unread>v.total)return null;
  out[k]={total:v.total,unread:v.unread};
 }
 return out;
}
function mailFolderCount(k){
 if(!nativeMailFolders.includes(k))return '';
 if(mail.folderCountsState==='unavailable'){
  return '<span class="count count-unavailable" aria-label="Count unavailable" title="Folder counts unavailable">—</span>';
 }
 const v=mail.folderCounts?.[k];
 if(!v)return '';
 const info=mailFolders[k]+': '+v.total+' '+(v.total===1?'message':'messages')+' ('+v.unread+' unread)';
 return '<span class="count" aria-label="'+esc(info)+'" title="'+esc(info)+'">'+esc(v.total)+'</span>';
}
function mailPath(path=''){return ws(pid)+'/mail'+path}
function mh(folder){return dest(pid,'mail/'+folder)}
const opt=(v,text,sel=false)=>'<option value="'+esc(v)+'" '+(sel?'selected':'')+'>'+esc(text)+'</option>';
const mbtn=(act,title,primary=false)=>'<button type="button" class="button '+(primary?'primary':'plain')+' small" data-mail-act="'+act+'">'+esc(title)+'</button>';
const mlink=(folder,title)=>'<a class="button plain small" href="'+mh(folder)+'">'+esc(title)+'</a>';
function safeTime(s){return when(typeof s==='number'?s*1000:s)}
function queueLabel(s){return ({sent:'Accepted locally',queued:'Queued',retry:'Waiting to retry',failed:'Failed',cancelled:'Cancelled',uncertain:'Acceptance unknown',accepted:'Accepted locally · indexing',mirroring:'Indexing local copy',sending:'Processing locally'})[s]||s||'Unknown'}
function liveMail(ctx){return mail===ctx&&view==='mail'}
function mailFail(ctx,e){if(!liveMail(ctx)||fail(e))return;ctx.error=e.message;ctx.busy=false;paint()}
function mailboxOptions(){return mail.boxes.map(x=>opt(x.address,x.address,x.address===mail.box)).join('')}
function mailSide(){const f=mail.folder;
 return '<aside id="workspace-nav" class="sidebar '+(drawer?'drawer':'')+'"><div class="side-top">'+brand()+'<button class="iconbtn close-nav" data-act="drawer" aria-label="Close navigation">'+icon('close')+'</button></div><div class="project-panel"><div class="project-panel-head"><span>PROJECT MAIL</span></div><label class="project-select"><span class="visually-hidden">Switch mail project</span><select id="mail-project">'+projects.map(p=>opt(p.id,p.name,p.id===pid)).join('')+'</select></label></div><div class="mail-new">'+(mail.boxes.length?mbtn('compose','Compose',true):mlink('settings','Set up a mailbox'))+'</div><div class="side-label">MAILBOX</div><nav aria-label="Mail folders">'+Object.keys(mailFolders).map(k=>'<a '+(k===f?'aria-current="page"':'')+' class="navlink '+(k===f?'selected':'')+'" href="'+mh(k)+'"><span class="navicon inbox">'+icon(mailGlyph[k])+'</span>'+mailFolders[k]+mailFolderCount(k)+'</a>').join('')+'</nav><div class="side-label tools">WORKSPACE</div><a class="navlink" href="'+dest(pid)+'">'+icon('chat')+' Open Support Desk</a><a class="navlink" href="#projects">'+icon('apps')+' Projects</a><button class="side-logout" data-act="logout">Sign out</button></aside>'
}
function mailPage(){return '<div class="dash">'+mailSide()+(drawer?'<button class="drawer-overlay" data-act="drawer" aria-label="Close navigation"></button>':'')+'<div class="main-shell"><header class="app-header"><button class="iconbtn mobile-menu" data-act="drawer" aria-label="Open navigation">'+icon('menu')+'</button><div class="app-crumb">'+esc(project().name)+' <span>/</span> <b>Mail</b></div><a class="app-home" href="#projects" aria-label="Projects">'+icon('apps',17)+'<span>Projects</span></a></header>'+(mail.error?'<div class="mail-notice" role="alert">'+esc(mail.error)+' '+mbtn('refresh','Retry')+'</div>':'')+(mail.folder==='settings'?mailSettings():mail.folder==='organize'?mailToolsPage():'<main id="main" class="desk '+(reading?'reading':'')+'">'+mailList()+mailReader()+'</main>')+'</div></div>'}
// Built from the loaded rows, so it never claims a total. Hidden whenever offset and rows may not match.
function mailRange(c){
 if(c.busy||c.error||!c.rows.length)return '';
 const first=c.offset+1,last=c.offset+c.rows.length;
 return '<span class="pager-range"><span aria-hidden="true">'+first+'–'+last+'</span><span class="visually-hidden">Showing items '+first+' to '+last+'</span></span>'
}
function cacheLabelNames(c,list){
 if(!Array.isArray(list))return;
 c.labelNames||={};
 for(const l of list)if(l?.id&&typeof l.name==='string')c.labelNames[l.id]=l.name;
}
function pruneLabelFilters(c){
 if(!Array.isArray(c.tools.labels))return false;
 cacheLabelNames(c,c.tools.labels);
 const valid=new Set(c.tools.labels.map(l=>l.id));
 if(c.labelId&&!valid.has(c.labelId))c.labelId='';
 const before=c.labelIds||[];
 const nextIds=[...new Set(before)].filter(id=>valid.has(id)).slice(0,5);
 c.labelPick=[...new Set(c.labelPick||[])].filter(id=>valid.has(id)).slice(0,5);
 c.labelIds=nextIds;
 if(before.length&&nextIds.length<before.length){c.offset=0;c.selected.clear();c.bulkNote='';c.labelFilterError='One or more selected labels no longer exist. Removed unavailable label selection.';return true}
 return false
}
function multiLabelPanel(c){
 const hasMeta=Array.isArray(c.tools.labels),labels=hasMeta?c.tools.labels:[];
 const hasActive=Boolean(c.labelId||(c.labelIds||[]).length||(c.labelPick||[]).length);
 if(!hasMeta&&c.toolErrors.labels){
  const retrying=Boolean(c.labelsRequest);
  return '<div class="mail-notice mail-multi-err" role="alert"><p>Could not load labels: '+esc(c.toolErrors.labels)+'</p><div class="mail-inline"><button type="button" class="button plain small" data-mail-act="retry-labels"'+(retrying?' aria-disabled="true" disabled>Retrying…':'>Retry')+'</button>'+(hasActive?'<button type="button" class="button plain small" data-mail-act="clear-labels">Clear filter</button>':'')+'</div>'+(c.labelFilterError?'<p class="form-err">'+esc(c.labelFilterError)+'</p>':'')+'</div>';
 }
 if(!labels.length)return c.labelFilterError?'<p class="form-err mail-multi-err" role="alert">'+esc(c.labelFilterError)+'</p>':'';
 const picked=new Set(c.labelPick||[]),atMax=picked.size>=5,match=c.labelPickMatch==='all'?'all':'any';
 const canClear=Boolean(picked.size||(c.labelIds||[]).length||c.labelFilterError||match!=='any');
 return '<form id="mail-multi-label" class="mail-multi-label" aria-label="Filter by multiple labels"><fieldset class="mail-multi-fieldset"><legend>Filter by multiple labels (up to 5)</legend><div class="mail-label-checks" role="group" aria-label="Labels">'+labels.map(l=>'<label class="mail-check"><input type="checkbox" name="label_id" value="'+esc(l.id)+'" '+(picked.has(l.id)?'checked ':atMax?'disabled ':'')+'><span>'+esc(l.name)+'</span></label>').join('')+'</div><fieldset class="mail-match-group"><legend>Match</legend><label class="mail-check"><input type="radio" name="match" value="any" '+(match==='any'?'checked ':'')+'><span>Any selected label</span></label><label class="mail-check"><input type="radio" name="match" value="all" '+(match==='all'?'checked ':'')+'><span>All selected labels</span></label></fieldset><div class="mail-inline"><button type="submit" class="button plain small">Apply</button><button type="button" class="button plain small" data-mail-act="clear-labels" '+(canClear?'':'disabled')+'>Clear filter</button></div><p class="form-err" role="alert">'+esc(c.labelFilterError||'')+'</p></fieldset></form>'
}
function mailList(){
 const c=mail,queue=c.folder==='outbox',hasMeta=Array.isArray(c.tools.labels),labels=hasMeta?c.tools.labels:[];
 const tag=labels.find(l=>l.id===c.labelId)||(c.labelId&&!hasMeta?{id:c.labelId,name:c.labelNames?.[c.labelId]||'Label'}:null);
 const activeIds=tag?[]:(c.labelIds||[]);
 const activeLabels=hasMeta?activeIds.map(id=>labels.find(l=>l.id===id)).filter(Boolean):activeIds.map(id=>({id,name:c.labelNames?.[id]||'Label '+id.slice(0,8)}));
 const activeMulti=activeLabels.length>0;
 const filters=queue?'':'<form id="mail-search" class="mail-search">'+(!tag&&!activeMulti?'<label for="mq">'+(c.advanced?.all?'Search all folders':'Search this folder')+'</label><div><input id="mq" type="search" name="q" maxlength="160" value="'+esc(c.q)+'" placeholder="'+(searchMode==="atlas"?"Sender, subject, message or filename":"Sender, subject or message")+'"><button class="button plain small">Search</button></div><label for="mbox-filter">Mailbox</label><select id="mbox-filter">'+opt('','All mailboxes',!c.box)+mailboxOptions()+'</select>'+advancedMail(c):'')+(labels.length?'<label for="mail-label-filter">Label</label><select id="mail-label-filter">'+opt('','No label filter',!tag)+labels.map(l=>opt(l.id,l.name,l.id===c.labelId)).join('')+'</select>':'')+'<p class="form-err" role="alert"></p></form>'+multiLabelPanel(c);
 const rows=c.rows.map(m=>'<div class="mail-row '+(!m.is_read&&!queue?'mail-unread':'')+'">'+(queue?'':'<label class="mail-select"><input type="checkbox" data-select-mail="'+esc(m.id)+'" aria-label="Select '+esc(m.subject||'message')+'" '+(c.selected.has(m.id)?'checked ':'')+(c.bulkBusy?'disabled':'')+'></label>')+'<button class="thread '+(c.detail?.id===m.id?'active':'')+'" data-mail-id="'+esc(m.id)+'"><span class="avatar inbox">'+icon(queue?'clock':m.starred?'star':'logo',17)+'</span><span class="thread-main"><span class="sender"><b>'+esc(queue?queueLabel(m.status):(m.from_addr||m.mailbox))+'</b></span><strong>'+esc(queue?'Submission '+m.id.slice(0,8):(m.subject||'(No subject)'))+'</strong><small>'+esc(queue?safeTime(m.updated):m.preview||'')+'</small></span></button></div>').join('');
 const heading=tag?tag.name:activeMulti?'Labels ('+(c.labelMatch==='all'?'All':'Any')+'): '+activeLabels.map(l=>l.name).join(', '):c.advanced?.all?'Search results':mailFolders[c.folder];
 const subtitle=queue?'Submissions and local worker status.':tag?'Labeled mail across this project’s folders.':activeMulti?(c.labelMatch==='all'?'Messages matching all '+activeLabels.length+' selected labels across this project’s folders.':'Messages matching any of '+activeLabels.length+' selected labels across this project’s folders.'):c.advanced?.all?'Results from all folders in this project.':c.folder==='sent'?'Local transport accepted these messages.':'Project mail, kept separate from support conversations.';
 const emptyMsg=c.busy?'Loading…':tag?'No messages have this label.':activeMulti?(c.labelMatch==='all'?'No messages have all selected labels.':'No messages have any of these labels.'):(!queue&&(c.q||c.box||Object.values(c.advanced||{}).some(Boolean)))?'No messages match this search.':'Nothing in '+mailFolders[c.folder]+' yet.';
 return '<section class="thread-list" aria-label="Mail items"><div class="list-head"><div class="list-title"><h1>'+esc(heading)+'</h1>'+mbtn('refresh','Refresh')+'</div><p>'+esc(subtitle)+'</p>'+filters+'</div>'+(!queue&&c.rows.length?mailBulkBar():'')+(c.bulkNote?'<p class="mail-notice" role="status">'+esc(c.bulkNote)+'</p>':'')+'<div class="rows" aria-busy="'+c.busy+'">'+(rows||'<div class="empty">'+icon(mailGlyph[c.folder],26)+'<p>'+esc(emptyMsg)+'</p></div>')+'</div>'+((c.more||c.offset)?'<nav class="pager" aria-label="Mail pages">'+(c.offset?mbtn('prev','Previous'):'')+mailRange(c)+(c.more?mbtn('next','Next'):'')+'</nav>':'')+'</section>'
}
function mailBulkBar(){
 const c=mail,all=c.rows.every(r=>c.selected.has(r.id)),k=c.selected.size;
 const a=[['read','Mark read'],['unread','Mark unread'],['star','Star'],['unstar','Unstar'],['archive','Archive'],['trash','Move to trash']];
 if(c.labelId)a.push(['remove_label:'+c.labelId,'Remove current label']);
 for(const t of c.tools.labels||[])a.push(['add_label:'+t.id,'Add label: '+t.name]);
 return '<div class="mail-bulk"><label class="mail-check"><input type="checkbox" id="mail-select-page" '+(all?'checked ':'')+(c.bulkBusy?'disabled':'')+'> '+(k?esc(k)+' selected':'Select this page')+'</label>'+(k?'<form id="mail-bulk" class="mail-inline"><label class="visually-hidden" for="mail-bulk-action">Action for selected messages</label><select id="mail-bulk-action" name="action" required>'+opt('','Choose action',true)+a.map(([v,t])=>opt(v,t)).join('')+'</select><button class="button plain small" '+(c.bulkBusy?'disabled':'')+'>Apply</button><p class="form-err" role="alert"></p></form>':'')+'</div>'
}
// indeterminate has no HTML attribute, so it must be set again after each paint.
function syncMailSelection(){
 const box=document.getElementById('mail-select-page');if(!box)return;
 const n=mail.rows.filter(r=>mail.selected.has(r.id)).length;
 box.indeterminate=n>0&&n<mail.rows.length
}
async function applyBulk(c,op){
 if(c.bulkBusy||!c.selected.size)return;
 const [action,label_id]=op.split(':'),ids=c.rows.filter(r=>c.selected.has(r.id)).map(r=>r.id);
 if(!ids.length)return;
 c.bulkBusy=true;let done=0,failed=[];
 try{
  const d=await api(mailPath('/tools/bulk'),{method:'POST',body:{ids,action,...(label_id?{label_id}:{})}});
  if(!liveMail(c))return;
  done=d.updated.length;failed=d.failed;c.selected=new Set(failed.map(f=>f.id));
  c.bulkNote=done+' of '+ids.length+' updated.'+(failed.length?' '+failed.length+' not updated: '+String(failed[0].reason||'refresh and retry.'):'');
  await Promise.all([fetchMailList(c.detail?.id),refreshFolderCounts(c)]);
 }catch(e){if(liveMail(c)&&!fail(e)){c.bulkNote='Could not confirm changes. Refresh before retrying: '+e.message}}finally{c.bulkBusy=false;if(liveMail(c))paint()}
}
function attachmentCards(m,path){
 const list=m.attachments||[];if(!list.length)return '';
 return '<section class="mail-files"><h3>Attachments</h3><p>Files are not virus-scanned. Only open files you trust.</p><ul>'+list.map(a=>{
  const name=esc(a.filename||'Attachment'),url=path+'/attachments/'+enc(a.index);
  return '<li>'+(a.safety==='blocked_by_policy'?'<strong>'+name+'</strong><span>Blocked by file policy</span>':'<a download href="'+url+'">'+name+'</a><span>'+esc(formatBytes(a.size))+'</span>'+(a.preview_available?'<button type="button" class="button plain small" data-mail-preview="'+esc(a.index)+'">Preview as text</button>':''))+'</li>'
 }).join('')+'</ul></section>'
}
function threadPanel(m){
 if(!m.thread_id||m.direction==='draft')return '';
 const t=mail.thread;
 if(!t||t.id!==m.thread_id)return '<div class="mail-thread">'+mbtn('thread','View conversation')+'</div>';
 return '<section class="mail-thread" aria-label="Mail conversation"><div class="mail-space"><h3>Conversation</h3>'+mbtn('close-thread','Hide')+'</div>'+(t.error?'<p role="alert">'+esc(t.error)+'</p>'+mbtn('thread','Retry'):'')+'<ol>'+(t.rows||[]).map(r=>'<li><button type="button" data-mail-id="'+esc(r.id)+'" '+(r.id===m.id?'aria-current="true"':'')+'><b>'+esc(r.from_addr||r.mailbox)+'</b><small>'+esc(safeTime(r.created_at))+' · '+esc(mailFolders[r.folder]||r.folder)+'</small><span>'+esc(r.preview||r.subject||'(No subject)')+'</span></button></li>').join('')+'</ol>'+(t.loading?'<p role="status">Loading conversation…</p>':t.more?mbtn('thread-more','Show more messages'):'')+'</section>'
}
async function showMailThread(m,append){
 if(!m?.thread_id)return;const c=mail,key=m.thread_id,old=append&&c.thread?.id===key?c.thread.rows:[],token=++c.threadRun;
 c.thread={id:key,rows:old,loading:true};paint();
 try{const d=await api(mailPath('/threads/'+enc(key)+'?limit='+(pageSize+1)+'&offset='+old.length));if(!liveMail(c)||c.detail?.thread_id!==key||token!==c.threadRun)return;c.thread={id:key,rows:[...old,...d.messages.slice(0,pageSize)],more:d.messages.length>pageSize};paint()}catch(e){if(!liveMail(c)||token!==c.threadRun||fail(e))return;c.thread={id:key,rows:old,error:e.message};paint()}
}
function mailReader(){const m=mail.detail,queue=mail.folder==='outbox';if(!m)return '<section class="reader reader-empty"><span class="feature-icon">'+icon('logo',26)+'</span><h2>No '+(queue?'submission':'message')+' selected</h2><p>Select an item to view its details.</p></section>';
 const back='<div class="reader-toolbar"><button class="iconbtn mobile-back" data-act="back" aria-label="Back to messages">'+icon('back')+'</button><span class="trail">Mail <span>/</span> '+esc(queue?mailFolders.outbox:mailFolders[m.folder]||m.folder)+'</span></div>';
 if(queue)return '<section class="reader">'+back+'<div class="letter"><div class="kicker">OUTBOUND SUBMISSION</div><h2>'+esc(queueLabel(m.status))+'</h2><p>Local capture or loopback SMTP only. This is not proof of internet delivery.</p><dl class="mail-meta">'+[['Submission',m.id],['Last update',safeTime(m.updated)],['Attempts',m.attempts],['Transport',m.transport||'Not yet assigned'],['Last error',m.last_error||'None']].map(([k,v])=>'<dt>'+k+'</dt><dd>'+esc(v)+'</dd>').join('')+'</dl>'+(['queued','retry'].includes(m.status)?mbtn('cancel-send','Cancel queued submission'):'')+'</div></section>';
 const path=API+mailPath('/messages/'+enc(m.id)),dir=m.direction;
 return '<section class="reader">'+back+'<div class="letter"><div class="kicker">'+esc(dir==='inbound'?'RECEIVED MAIL · SENDER UNVERIFIED':dir==='draft'?'SAVED DRAFT':'LOCAL SENT COPY')+'</div><h2>'+esc(m.subject||'(No subject)')+'</h2><div class="author mail-author"><span class="avatar inbox">'+icon('logo',16)+'</span><span><b>'+esc(m.from_addr||'Unknown sender')+'</b><small>Mailbox: '+esc(m.mailbox)+'</small></span>'+(m.from_addr?'<button type="button" class="button plain small mail-copy-sender" data-mail-act="copy-sender" aria-label="Copy sender address">Copy address</button>':'')+'</div><dl class="mail-meta">'+[['To',m.to],['Cc',m.cc],['Bcc',dir==='inbound'?[]:m.bcc]].filter(([,v])=>v?.length).map(([k,v])=>'<dt>'+k+'</dt><dd>'+esc(v.join(', '))+'</dd>').join('')+'</dl><p class="mail-body">'+esc(m.text||'No plain-text body.')+'</p>'+attachmentCards(m,path)+threadPanel(m)+'<div class="mail-actions">'+(dir==='draft'&&m.folder==='drafts'?mbtn('edit-draft','Edit draft')+mbtn('send-draft','Queue draft',true):dir!=='draft'&&mail.boxes.some(b=>b.address===m.mailbox)?mbtn('reply-mail','Reply',true)+mbtn('reply-all','Reply all')+mbtn('forward','Forward'):'')+mbtn('flag',m.starred?'Unstar':'Star')+mbtn('read',m.is_read?'Mark unread':'Mark read')+mbtn('move',m.folder==='archive'?'Restore to original folder':'Archive')+(m.folder==='trash'?mbtn('restore','Restore from trash'):mbtn('trash','Move to trash'))+(m.folder!=='spam'?mbtn('spam','Move to spam'):'')+(m.raw_download_allowed===false?'<span class="mail-note">Original download blocked by file policy.</span>':'<a class="button plain small" download href="'+path+'/raw">Download .eml</a>')+'</div>'+(dir==='inbound'?'<form id="mail-ticket" class="mail-card"><h3>Copy to Support Desk</h3><p>Copy the text as an internal ticket. Attachments stay in Mail. This does not reply to the sender.</p><label>Support space<select name="space">'+['general','apps','billing','privacy','bugs'].map(k=>opt(k,label(k))).join('')+'</select></label><button class="button plain small">Create support ticket</button><p class="form-err" role="alert"></p></form>':'')+'</div></section>'
}
function awsDomainCard(d){
 if(!awsSetup||!d.verified||d.domain.endsWith('.test'))return '';
 const a=mail.awsChecks?.[d.domain];
 return '<div class="mail-dns"><strong>AWS SES preparation</strong><p>Check the verified identity and DKIM records. No email delivery or DNS changes.</p><form id="mail-aws-check-'+esc(d.domain)+'" data-domain="'+esc(d.domain)+'" class="mail-form"><button class="button plain small">Check AWS setup</button><p class="form-err" role="alert"></p></form>'+(a?'<p>'+esc(a.identity_exists?'Identity created':'Identity not prepared; ask the platform operator')+' · '+esc(a.region)+'</p><p>DKIM: '+esc(a.dkim_status)+' · SES verified: '+(a.verified_for_sending?'Yes':'No')+'</p>'+(a.dkim_records||[]).map(r=>'<dl class="mail-meta"><dt>CNAME</dt><dd><code>'+esc(r.name)+'</code></dd><dt>Value</dt><dd><code>'+esc(r.value)+'</code></dd></dl>').join('')+'<small>Internet delivery is disabled even if SES verifies the identity.</small>':'')+'</div>';
}
function copyDnsBtn(text,label){return text?'<button type="button" class="button plain small" data-mail-act="copy-dns" data-copy-text="'+esc(text)+'" aria-label="Copy '+esc(label)+'">Copy</button>':''} function domainCard(d){
 const local=d.domain.endsWith('.test'),ck=mail.dnsChecks?.[d.domain];
 const title=d.verified?(local?'Verified locally':'Ownership verified'):(local?'Pending local verification':'Pending TXT verification');
 return '<article class="mail-card"><b>'+esc(d.domain)+'</b> · '+esc(title)+(!d.verified&&local?'<p>Run in this server’s data directory. This trusts a synthetic <code>.test</code> fixture only, not public DNS.</p><code>python -m growthsent_workspace.main --data &lt;data-directory&gt; verify-test-mail-domain '+esc(pid)+' '+esc(d.domain)+' '+esc(d.txt_value)+'</code><p>After the command succeeds, refresh settings.</p>':'')+(!local?'<dl class="mail-meta"><dt>TXT name</dt><dd><code>'+esc(d.txt_name||'')+'</code> '+copyDnsBtn(d.txt_name,'TXT name')+'</dd><dt>TXT value</dt><dd><code>'+esc(d.txt_value||'')+'</code> '+copyDnsBtn(d.txt_value,'TXT value')+'</dd></dl><form id="mail-domain-check-'+esc(d.domain)+'" data-domain="'+esc(d.domain)+'" class="mail-form"><label>DKIM selector (optional)<input name="dkim_selector" maxlength="63" placeholder="e.g. mail"></label><button class="button plain small">Recheck DNS</button><p class="form-err" role="alert"></p></form>'+ (ck?'<div class="mail-dns"><strong>Last check: '+esc(ck.ownership)+'</strong><ul>'+['mx','spf','dkim','dmarc'].map(k=>'<li>'+k.toUpperCase()+': '+esc(ck.dns?.[k]?.status||'not checked')+'</li>').join('')+'</ul><small>DNS records alone do not verify provider routing or internet delivery.</small></div>':''):'')+awsDomainCard(d)+'</article>'
}
function advancedMail(c){
 const x=c.advanced||{};
 return '<details class="mail-advanced" '+(Object.values(x).some(Boolean)?'open':'')+'><summary>Search options</summary><div class="mail-advanced-fields"><label>Search scope<select name="scope">'+opt('','This folder',!x.all)+opt('all','All folders',!!x.all)+'</select></label><label>From<input name="sender" maxlength="160" value="'+esc(x.sender||'')+'"></label><label>'+(searchMode==="atlas"?"Subject words":"Subject contains")+'<input name="subject" maxlength="160" value="'+esc(x.subject||'')+'"></label><div class="mail-date"><label>On or after<input type="date" name="after" value="'+esc(x.after||'')+'"></label><label>Before<input type="date" name="before" value="'+esc(x.before||'')+'"></label></div><label class="mail-check"><input type="checkbox" name="has_attachments" '+(x.has_attachments?'checked':'')+'> Has attachments</label><label class="mail-check"><input type="checkbox" name="unread" '+(x.unread?'checked':'')+'> Unread only</label><label class="mail-check"><input type="checkbox" name="starred" '+(x.starred?'checked':'')+'> Starred only</label><button class="button plain small">Apply search</button></div></details>'
}
function mailSettings(){const verified=mail.domains.filter(d=>d.verified);return '<main id="main" class="setup mail-settings"><div class="kicker">MAIL SETUP</div><h1>Mail settings</h1><p>Manage project addresses and prove domain ownership. Mail transport is local. Checking DNS does not enable internet delivery.</p>'+mbtn('refresh','Refresh settings')+mailStorageCard()+'<section class="setup-card"><h2>1. Domain ownership</h2><form id="mail-domain" class="mail-form"><label>Domain name<input required name="domain" placeholder="studio.test or your own domain" maxlength="253"></label><button class="button primary small">Create challenge</button><p class="form-err" role="alert"></p></form>'+mail.domains.map(domainCard).join('')+'</section><section class="setup-card"><h2>2. Mailboxes</h2>'+(!verified.length?'<p>Verify a local test domain first.</p>':'<form id="mail-box" class="mail-form"><label>Address at a verified domain<input type="email" name="address" required></label><button class="button plain small">Create mailbox</button><p class="form-err" role="alert"></p></form>')+mail.boxes.map(b=>'<div class="mail-card">'+esc(b.address)+'</div>').join('')+'</section><section class="setup-card"><h2>3. Aliases</h2><p>Receive under another address in an existing mailbox.</p>'+(mail.boxes.length?'<form id="mail-alias" class="mail-form"><label>Alias address<input type="email" name="address" required></label><label>Target mailbox<select name="target">'+mailboxOptions()+'</select></label><button class="button plain small">Add alias</button><p class="form-err" role="alert"></p></form>':'<p>Create a mailbox first.</p>')+mail.aliases.map(a=>'<div class="mail-card">'+esc(a.address)+' → '+esc(a.mailbox)+' <button class="button plain small" data-disable-alias="'+esc(a.address)+'">Disable alias</button></div>').join('')+'</section></main>'}
const toolTitles={contacts:'Contacts',signatures:'Signatures',templates:'Templates',labels:'Labels'};
const toolOne={contacts:'contact',signatures:'signature',templates:'template',labels:'label'};
function formatBytes(value){const n=Number(value);if(!Number.isFinite(n)||n<0)return 'Unknown';if(n<1024)return n+' B';if(n<1048576)return (n/1024).toFixed(1)+' KiB';return (n/1048576).toFixed(1)+' MiB'}
function mailStorageCard(){
 return '<section class="setup-card mail-storage" aria-labelledby="mail-storage-title"><h2 id="mail-storage-title" tabindex="-1">Project storage</h2><div class="mail-storage-body" aria-live="polite">'+mailStorageBody()+'</div></section>'
}
function mailStorageBody(){
 const s=mail.storage,loading=mail.storageRequest||s===undefined;
 const bytes=value=>Number.isFinite(value)&&value>=0;
 const used=bytes(s?.used_bytes),capacity=bytes(s?.limit_bytes)&&s.limit_bytes>0;
 const queued=bytes(s?.queued_bytes),queueCapacity=bytes(s?.queued_limit_bytes)&&s.queued_limit_bytes>0;
 const retry='<button type="button" class="button plain small" data-mail-act="retry-storage" aria-label="Retry storage usage"'+(loading?' aria-disabled="true">Retrying…':'>Retry')+'</button>';
 if(loading)return '<p>Loading storage usage…</p>'+(s!==undefined&&!(used&&capacity)?retry:'');

 const usage=used&&capacity
  ?'<label for="mail-quota">'+esc(formatBytes(s.used_bytes))+' of '+esc(formatBytes(s.limit_bytes))+' used</label><progress id="mail-quota" max="'+esc(s.limit_bytes)+'" value="'+esc(Math.min(s.used_bytes,s.limit_bytes))+'"></progress>'
  :'<p>Storage usage is unavailable.</p>'+(used?'<p>'+esc(formatBytes(s.used_bytes))+' used.</p>':capacity?'<p>Capacity: '+esc(formatBytes(s.limit_bytes))+'.</p>':'');
 const queue=queued&&queueCapacity?'<p>Outbound queue: '+esc(formatBytes(s.queued_bytes))+' of '+esc(formatBytes(s.queued_limit_bytes))+'.</p>'
  :queued?'<p>Outbound queue: '+esc(formatBytes(s.queued_bytes))+' used.</p>'
  :queueCapacity?'<p>Outbound queue capacity: '+esc(formatBytes(s.queued_limit_bytes))+'.</p>':'';
 return usage+queue+(used&&capacity?'':retry)
}
function paintMailStorage(){
 const body=root.querySelector('.mail-storage-body');
 if(!body){paint();return}
 const retry='[data-mail-act="retry-storage"]';
 const refocus=body.querySelector(retry)===document.activeElement;
 body.innerHTML=mailStorageBody();
 if(refocus)(body.querySelector(retry)||root.querySelector('#mail-storage-title'))?.focus()
}
function fetchMailStorage(c){
 if(c.storageRequest)return c.storageRequest;
 c.storageRequest=api(mailPath('/storage')).then(data=>{c.storage=data},e=>{
  c.storage=null;
  if(liveMail(c))fail(e)
 }).finally(()=>{
  c.storageRequest=null;
  if(liveMail(c)&&c.folder==='settings')paintMailStorage()
 });
 paintMailStorage();
 return c.storageRequest
}
function csvCell(value){
 const raw=String(value??'');
 const safe=/^[\s\p{Cf}]*[=+\-@\t\r\uFF1D\uFF0B\uFF0D\uFF20\u2212\uFE62\uFE63\uFE66]/u.test(raw)?"'"+raw:raw;
 return /[",\r\n]/.test(safe)?'"'+safe.replaceAll('"','""')+'"':safe;
}
function contactsToCsv(contacts){
 const rows=['name,email'];
 for(const contact of Array.isArray(contacts)?contacts:[]){
  rows.push(csvCell(contact?.name)+','+csvCell(contact?.email));
 }
 return rows.join('\r\n')+'\r\n';
}
function exportContactsCsv(c){
 const list=Array.isArray(c.tools.contacts)?c.tools.contacts:[];
 if(!list.length){notify('No contacts to export.');return}
 const csv=contactsToCsv(list);
 const blob=new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'});
 const url=URL.createObjectURL(blob);
 const a=document.createElement('a');
 a.href=url;a.download=c.contactQuery?'contacts-filtered.csv':'contacts.csv';
 if(document.body?.appendChild)document.body.appendChild(a);
 a.click();
 if(a.remove)a.remove();
 setTimeout(()=>URL.revokeObjectURL(url),1000);
 notify('Exported '+list.length+' '+(c.contactQuery?'filtered ':'')+'contact'+(list.length===1?'':'s')+' as CSV.');
}
function contactImportPanel(c){
 const rows=c.contactPreview, error='<p class="form-err" role="alert"></p>';
 if(!rows)return '<form id="mail-contact-preview"><h3>Import contacts</h3>'+
  '<p>UTF-8 CSV with name,email headers. Up to 100 contacts and 64 KiB. No emails will be sent.</p>'+
  '<div class="mail-inline"><label>Contact CSV<input type="file" name="csv" accept=".csv,text/csv" required></label>'+
  '<button class="button plain small">Preview CSV</button></div>'+error+
  (c.importNote?'<p class="mail-notice" role="status">'+esc(c.importNote)+'</p>':'')+'</form>';
 const count=rows.filter(r=>r.status==='ready').length;
 const labels={ready:'Ready',invalid:'Invalid',duplicate:'Duplicate',limit:'Project limit'};
 return '<form id="mail-contact-import"><h3>Review contacts</h3>'+
  '<p role="status">'+count+' of '+rows.length+' ready. Only new contacts will be added.</p>'+
  '<ol class="mail-records">'+rows.map((r,i)=>'<li><div><strong>'+esc(r.name||'Row '+(i+1))+'</strong><p>'+esc(r.email||'')+'</p></div><strong>'+labels[r.status]+'</strong></li>').join('')+'</ol>'+
  '<div class="mail-inline">'+(count?'<button class="button primary small">Confirm import ('+count+')</button>':'')+
  mbtn('cancel-import','Cancel')+'</div>'+error+'</form>'
}
async function previewContacts(f,file,c){
 if(!file||!file.size||file.size>65536)throw new Error('Choose a nonempty CSV up to 64 KiB.');
 const bytes=await file.arrayBuffer();
 let text;
 try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes)}
 catch{throw new Error('Save the CSV as UTF-8 and try again.')}
 if(!liveMail(c)||!f.isConnected)return;
 const result=await api(mailPath('/tools/contacts/preview'),{method:'POST',body:{text}});
 if(!liveMail(c)||!f.isConnected)return;
 c.contactPreview=result.rows;c.importNote='';paint()
}
async function importContacts(c){
 if(c.importing||!c.contactPreview)return;
 const contacts=c.contactPreview.filter(r=>r.status==='ready').map(({name,email})=>({name,email}));
 if(!contacts.length)return;
 c.importing=true;
 try{
  const result=await api(mailPath('/tools/contacts/import'),{method:'POST',body:{contacts,confirm:true}});
  if(!liveMail(c))return;
  const count=status=>result.rows.filter(r=>r.status===status).length;
  c.importNote='Added '+count('added')+' of '+contacts.length+' confirmed contacts. Duplicates: '+count('duplicate')+'. Project limit: '+count('limit')+'. Invalid: '+count('invalid')+'.';
  c.contactPreview=null;c.contactQuery='';await refreshMail()
 }catch(e){
  if(!liveMail(c)||fail(e))return;
  c.contactPreview=null;c.importNote='Import could not be confirmed. Refresh and preview again before retrying.';paint()
 }finally{c.importing=false}
}
function mailToolsPage(){
 const c=mail,k=Object.hasOwn(toolTitles,c.tab)?c.tab:'contacts',list=c.tools[k],editing=c.toolEdit||{};
 const current=Array.isArray(list)?list.find(x=>String(x.id||x.address)===String(editing[k]||'')):null;
 let editor='';
 if(Array.isArray(list)&&(k!=='signatures'||c.boxes.length)){
  const x=current||{},input=(field,title,limit,required=true,type='text')=>'<label>'+title+'<input name="'+field+'" type="'+type+'" maxlength="'+limit+'" value="'+esc(x[field]||'')+'" '+(required?'required':'')+'></label>';
  const area=(field,title,limit)=>'<label>'+title+'<textarea rows="3" name="'+field+'" maxlength="'+limit+'" required>'+esc(x[field]||'')+'</textarea></label>';
  const fields=k==='contacts'?input('name','Name',120)+input('email','Email address',254,true,'email'):k==='labels'?input('name','Label name',48):k==='templates'?input('name','Template name',80)+input('subject','Subject',512,false)+area('body','Message',16000):'<label>Sending address<select name="address" '+(current?'disabled':'')+'>'+[...c.boxes,...c.aliases].map(a=>opt(a.address,a.address,a.address===x.address)).join('')+'</select></label>'+area('text','Plain-text signature',4000);
  editor='<form id="mail-tool-edit" class="mail-form mail-tool-edit" data-kind="'+k+'" data-key="'+esc(current?.id||current?.address||'')+'"><h3>'+(current?'Edit ':'Add ')+toolOne[k]+'</h3>'+fields+'<div class="mail-inline"><button class="button primary small">Save '+toolOne[k]+'</button>'+(current?mbtn('cancel-tool','Cancel edit'):'')+'</div><p class="form-err" role="alert"></p></form>'
 }
 const rows=Array.isArray(list)?list.map(x=>{const key=esc(x.id||x.address);return '<li><div><strong>'+esc(x.name||x.address)+'</strong><p>'+esc(k==='contacts'?x.email:k==='templates'?x.subject:k==='signatures'?x.text:'Project mail label')+'</p></div><div class="mail-inline"><button type="button" class="button plain small" data-tool-edit="'+key+'" aria-label="Edit '+esc(x.name||x.address)+'">Edit</button><button type="button" class="button plain small" data-tool-delete="'+key+'" aria-label="Remove '+esc(x.name||x.address)+'">Remove</button></div></li>'}).join(''):'';
 return '<main id="main" class="setup mail-settings"><div class="kicker">PROJECT MAIL</div><h1>Mail tools</h1><p>Your address book, reusable writing, and labels stay in this project.</p><nav class="mail-tabs" aria-label="Organizer sections">'+Object.entries(toolTitles).map(([key,title])=>'<button type="button" '+(key===k?'aria-current="page"':'')+' data-tool-tab="'+key+'">'+title+'</button>').join('')+'</nav><section class="setup-card mail-tool-card"><h2>'+toolTitles[k]+'</h2>'+(Array.isArray(list)?(k==='contacts'?contactImportPanel(c)+'<form id="mail-contact-search" class="mail-inline"><label>Find contact<input type="search" name="q" maxlength="120" value="'+esc(c.contactQuery||'')+'"></label><button class="button plain small">Find</button><button type="button" class="button plain small" data-mail-act="export-contacts"'+(list.length?'':' disabled')+'>'+(c.contactQuery?'Export filtered CSV':'Export CSV')+'</button><p class="form-err" role="alert"></p></form><p class="mail-note">'+(c.contactQuery?'Exports the currently filtered contacts shown below':'Exports the currently displayed contacts')+' as a local CSV file.</p>':'')+(rows?'<ul class="mail-records">'+rows+'</ul>':'<p class="mail-tool-empty">'+(k==='signatures'&&!c.boxes.length?'Add a mailbox in Mail settings before setting a signature.':'No '+toolTitles[k].toLowerCase()+(k==='contacts'&&c.contactQuery?' match this search.':' yet.'))+'</p>')+editor:'<p role="status">'+(c.busy?'Loading…':'This server did not return '+toolTitles[k].toLowerCase()+'.')+'</p>'+(!c.busy?mbtn('refresh','Retry') :''))+'</section></main>'
}
async function saveToolForm(f,fd,c){
 const kind=f.dataset.kind,key=f.dataset.key;if(!Object.hasOwn(toolTitles,kind))return;
 const names={contacts:['name','email'],signatures:['address','text'],templates:['name','subject','body'],labels:['name']}[kind];
 const body=Object.fromEntries(names.map(n=>[n,String(n==='address'&&key?key:fd.get(n)||'').trim()]));
 await api(mailPath('/tools/'+kind+(key&&kind!=='signatures'?'/'+enc(key):'')),{method:key||kind==='signatures'?'PUT':'POST',body});
 if(!liveMail(c))return;c.toolEdit={};c.contactQuery='';notify('Saved '+toolOne[kind]+'.');await refreshMail()
}
async function deleteTool(c,key){
 const kind=c.tab||'contacts',list=c.tools[kind]||[],item=list.find(x=>(x.id||x.address)===key);
 if(!item||!confirm('Remove '+toolOne[kind]+' “'+(item.name||item.address)+'” from this project?'))return;
 await api(mailPath('/tools/'+kind+(kind==='signatures'?'':'/'+enc(key))),{method:'DELETE',...(kind==='signatures'?{body:{address:key}}:{})});
 if(!liveMail(c))return;c.toolEdit={};c.contactQuery='';notify('Removed '+toolOne[kind]+'.');await refreshMail()
}
function fillCompose(t,form){
 if(!form||form._mailContext!==mail)return;
 if(t.classList.contains('compose-contact')&&t.value){const to=form.elements.to,cur=addresses(to.value);if(!cur.some(a=>a.toLowerCase()===t.value.toLowerCase())){cur.push(t.value);to.value=cur.join(', ')}t.value='';to.focus()}
 if(t.classList.contains('compose-template')&&t.value){const x=(mail.tools.templates||[]).find(a=>a.id===t.value);t.value='';if(x){const f=form.elements;if(!f.subject.value)f.subject.value=x.subject||'';const start=f.body.selectionStart??f.body.value.length;f.body.setRangeText(x.body,start,f.body.selectionEnd??start,'end');f.body.focus()}}
}
async function previewPart(c,m,idx,trigger){
 const d=await api(mailPath('/messages/'+enc(m.id)+'/attachments/'+enc(idx)+'/preview'));
 if(!liveMail(c)||c.detail?.id!==m.id)return;
 if(d.format!=='text'||typeof d.text!=='string')throw new Error('Text preview is unavailable.');
 const name=(m.attachments||[]).find(a=>String(a.index)===String(idx))?.filename||'Attachment';
 const modal=document.createElement('dialog');modal.className='project-dialog mail-preview';modal.setAttribute('aria-labelledby','mail-preview-title');
 modal.innerHTML='<header><h2 id="mail-preview-title">Text preview: '+esc(name)+'</h2><button type="button" class="button plain small" data-act="cancel">Close</button></header><pre></pre>';modal.querySelector('pre').textContent=d.text;document.body.append(modal);modal.addEventListener('close',()=>{modal.remove();if(trigger.isConnected)trigger.focus()},{once:true});modal.showModal()
}
async function enterMail(folder){mail.folder=Object.hasOwn(mailFolders,folder)?folder:'inbox';mail.q='';mail.box='';mail.advanced={};mail.offset=0;mail.selected.clear();mail.bulkNote='';mail.labelId='';mail.labelIds=[];mail.labelMatch='any';mail.labelPick=[];mail.labelPickMatch='any';mail.labelFilterError='';mail.labelsRequest=null;paint();await refreshMail()}
async function refreshFolderCounts(c,readFn){
 const n=++c.countsRun,fetcher=readFn||(p=>api(p));
 try{
  const d=await fetcher(mailPath('/folders'));
  if(!liveMail(c)||n!==c.countsRun)return;
  const parsed=parseFolderCounts(d);
  c.folderCounts=parsed;
  c.folderCountsState=parsed?'ready':'unavailable';
 }catch(e){
  if(e.status===401){fail(e);return}
  if(!liveMail(c)||n!==c.countsRun)return;
  c.folderCounts=null;
  c.folderCountsState='unavailable';
 }
}
async function retryLabelMetadata(c){
 if(c.labelsRequest)return c.labelsRequest;
 const run=c.settingsRun;
 let req;
 req=c.labelsRequest=(async()=>{
  try{
   const d=await api(mailPath('/tools/labels'));
   if(!liveMail(c)||run!==c.settingsRun)return;
   const list=Array.isArray(d?.labels)?d.labels:[];
   c.tools.labels=list;
   delete c.toolErrors.labels;
   cacheLabelNames(c,list);
   const pruned=pruneLabelFilters(c);
   if(c.labelsRequest===req)c.labelsRequest=null;
   if(pruned&&c.folder!=='settings'&&c.folder!=='organize'){
    if(c.labelIds.length)await fetchMailList(c.detail?.id);
    else{c.rows=[];c.more=false;paint()}
   }else paint();
  }catch(e){
   if(!liveMail(c)||run!==c.settingsRun||fail(e))return;
   c.toolErrors.labels=e.message;
   if(c.labelsRequest===req)c.labelsRequest=null;
   paint();
  }finally{
   if(c.labelsRequest===req)c.labelsRequest=null;
  }
 })();
 paint();
 return req;
}
async function refreshMail(){
 const c=mail,n=++c.settingsRun;c.bulkNote='';c.labelsRequest=null;const prefix=mailPath();
 cacheLabelNames(c,c.tools?.labels);
 const storage=c.folder==='settings'?fetchMailStorage(c):null;
 try {
  // Retry only idempotent reads after a transport interruption. Do not replay writes.
  const read=async path=>{try{return await api(path)}catch(e){if(e.status||!liveMail(c)||n!==c.settingsRun)throw e;return await api(path)}};
  const countsTask=refreshFolderCounts(c,read);
  const [d,b,a]=await Promise.all(['/domains','/mailboxes','/aliases'].map(k=>read(prefix+k)));
  const optional=[],wanted=c.folder==='settings'||c.folder==='outbox'?[]:c.folder==='organize'?['contacts','signatures','templates','labels']:['labels'];
  for(let i=0;i<wanted.length;i+=2){
   if(!liveMail(c)||n!==c.settingsRun)return;
   optional.push(...await Promise.all(wanted.slice(i,i+2).map(async k=>{try{return [k,await read(prefix+'/tools/'+k+(k==='contacts'&&c.folder==='organize'&&c.contactQuery?'?q='+enc(c.contactQuery):'')),null]}catch(e){if(e.status===401)throw e;return [k,null,e]}})));
  }
  await countsTask;
  if(!liveMail(c)||n!==c.settingsRun)return;
  c.domains=d.domains;c.boxes=b.mailboxes;c.aliases=a.aliases;c.tools={};c.toolErrors={};
  for(const [k,data,err] of optional){if(err)c.toolErrors[k]=err.message;else c.tools[k]=data[k]}
  cacheLabelNames(c,c.tools.labels);
  pruneLabelFilters(c);
  c.error='';if(c.folder==='settings'||c.folder==='organize'){c.busy=false;paint()}else await fetchMailList(c.detail?.id);
  await storage;
 }catch(e){if(n===c.settingsRun)mailFail(c,e)}
}
async function fetchMailList(keep){const c=mail,n=++c.listed;c.opened++;c.threadRun++;c.thread=null;c.detail=null;c.busy=true;c.error='';root.querySelector('.pager-range')?.remove();const queue=c.folder==='outbox';pruneLabelFilters(c);const useMulti=!queue&&!c.labelId&&Array.isArray(c.labelIds)&&c.labelIds.length>0;const args=new URLSearchParams({limit:String(pageSize+1),offset:String(c.offset)});if(!queue&&!useMulti){args.set('folder',c.folder);if(c.q)args.set('q',c.q);if(c.box)args.set('mailbox',c.box);if(!c.labelId){const x=c.advanced||{};if(x.all)args.set('folder','all');for(const k of ['sender','subject','after','before','has_attachments','unread','starred'])if(x[k])args.set(k,String(x[k]))}}
 try{
  let d;
  if(c.labelId&&!queue){d=await api(mailPath('/tools/labels/'+enc(c.labelId)+'/messages?limit='+enc(String(pageSize+1))+'&offset='+enc(String(c.offset))))}
  else if(useMulti){const lp=new URLSearchParams();for(const id of c.labelIds)lp.append('label_id',id);lp.set('match',c.labelMatch==='all'?'all':'any');lp.set('limit',String(pageSize+1));lp.set('offset',String(c.offset));d=await api(mailPath('/tools/labels/messages?'+lp))}
  else{d=await api(mailPath((queue?'/outbox?':Object.values(c.advanced||{}).some(Boolean)?'/search?':'/messages?')+args))}
  if(!liveMail(c)||n!==c.listed)return;
  const arr=queue?d.deliveries:d.messages;c.more=arr.length>pageSize;c.rows=arr.slice(0,pageSize);c.selected=new Set([...c.selected].filter(id=>c.rows.some(r=>r.id===id)));c.busy=false;paint();if(keep&&c.rows.some(r=>r.id===keep))await openMailItem(keep,reading);else if(reading){reading=false;paint()}
 }catch(e){
  if(!liveMail(c)||n!==c.listed)return;
  if(useMulti&&e.status===404&&!fail(e)){
   let pruned=false;
   c.offset=0;c.rows=[];c.more=false;c.selected.clear();c.bulkNote='';reading=false;
   try{
    const fresh=await api(mailPath('/tools/labels'));
    if(!liveMail(c)||n!==c.listed)return;
    c.tools.labels=fresh.labels||[];delete c.toolErrors.labels;pruned=pruneLabelFilters(c);
   }catch(refreshErr){if(!liveMail(c)||n!==c.listed||fail(refreshErr))return;c.labelIds=[];c.labelPick=[];mailFail(c,refreshErr);return}
   c.labelFilterError='One or more selected labels no longer exist. Removed unavailable label selection.';
   if(pruned&&c.labelIds.length)return fetchMailList();
   if(!pruned){c.labelIds=[];c.labelPick=[]}
   c.error='';c.busy=false;paint();return
  }
  mailFail(c,e)
 }
}
async function openMailItem(id,drill=true){const c=mail,n=++c.opened,queue=c.folder==='outbox';try{const r=await api(mailPath((queue?'/outbox/':'/messages/')+enc(id)));if(!liveMail(c)||n!==c.opened)return;c.threadRun++;if(c.thread?.id!==r.message?.thread_id)c.thread=null;c.detail=queue?r.delivery:r.message;reading=drill;paint()}catch(e){if(n===c.opened)mailFail(c,e)}}
function importNotice(t){const s=t.email_source||{};return '<p class="mail-notice">Internal copy of received email. The sender is unverified. Attachments remain in Mail. '+(s.body_truncated===true?'Text shortened to '+esc(s.copied_text_chars)+' of '+esc(s.original_text_chars)+' characters. ':s.body_truncated===null?'Original text length unavailable. ':'')+'Notes are never sent to the sender.</p>'}
async function openLinkedThread(id,e){
 const projectId=pid,n=++detailRun;
 try{const d=await api(ws(projectId)+'/threads/'+enc(id));if(!active(e,projectId)||n!==detailRun)return;selected=d.id;data=d;reading=true;detailBusy=false;detailError='';paintList();paintReader()}
 catch(err){if(active(e,projectId)&&n===detailRun&&!fail(err))notify(err.message)}
}
function approvalForm(){
 return '<section class="setup-card"><h2>3. Approve an installer plan</h2><p>Match the fingerprint and mode to the plan you reviewed. Approval expires in 10 minutes and can be used once.</p><form id="install-grant" class="mail-form"><label>Plan fingerprint<input name="fingerprint" required pattern="[0-9a-f]{64}" minlength="64" maxlength="64" autocomplete="off" spellcheck="false"></label><label>Widget mode<select name="mode">'+opt('overlay','Overlay only')+'<option value="overlay_and_page" '+(hasFullPage(setupState)?'':'disabled')+'>Overlay + full page</option></select></label><button type="submit" class="button primary small" '+(!setupState||setupState.error?'disabled':'')+'>Approve this plan</button><p class="form-err" role="alert"></p><div class="grant-result" aria-live="polite"></div></form></section>'
}
async function revokeLink(el){const c=epoch,id=selected;if(!data||data.source_kind==='email'||!confirm('Revoke visitor access to this conversation? Previously shared private links will stop working.'))return;el.disabled=true;try{await api(ws(pid)+'/threads/'+enc(id)+'/revoke-access',{method:'POST',body:{}});if(c===epoch&&id===selected)notify('Visitor access revoked.')}catch(e){if(c===epoch&&!fail(e))notify(e.message)}finally{if(el.isConnected)el.disabled=false}}
function composeSeed(kind,m,c){
 const editing=kind==='edit',replying=kind==='reply'||kind==='reply-all',forward=kind==='forward';
 const own=m?.mailbox||c.box||c.boxes[0]?.address||'',senders=[...c.boxes,...c.aliases];
 const clean=s=>String(s||'').replace(/[\r\n]/g,' ').trim(),norm=s=>clean(s).toLowerCase();
 const aliasSet=new Set([own,...senders.filter(a=>a.mailbox===own||a.address===own).map(a=>a.address)].map(norm));
 const ownIdentity=senders.find(a=>a.mailbox===own&&(m?.to||[]).some(t=>norm(t)===norm(a.address)))?.address||own;
 const result={from:editing?m.from_addr:replying?ownIdentity:own,to:[],cc:[],bcc:[],subject:'',body:''};
 if(editing)return {...result,to:m.to||[],cc:m.cc||[],bcc:m.bcc||[],subject:m.subject||'',body:m.text||''};
 if(!replying&&!forward)return result;
 const subject=clean(m.subject);result.subject=(forward?(/^(fw|fwd):/i.test(subject)?'':'Fwd: '):(/^re:/i.test(subject)?'':'Re: '))+subject;
 if(forward){
  result.body='\n\n---------- Forwarded message ----------\nFrom: '+clean(m.from_addr)+'\n'+(m.sent_at||m.created_at?'Date: '+clean(m.sent_at||m.created_at)+'\n':'')+'Subject: '+subject+'\nTo: '+(m.to||[]).map(clean).join(', ')+(m.cc?.length?'\nCc: '+m.cc.map(clean).join(', '):'')+'\n\n'+(m.text||'');
  return result;
 }
 const seen=new Set(aliasSet);const recipients=list=>(list||[]).filter(a=>{const key=norm(a);if(!key||seen.has(key))return false;seen.add(key);return true});
 const origin=m.direction==='outbound'?m.to: [m.reply_to||m.from_addr];
 result.to=recipients(origin);
 if(kind==='reply-all'){result.to.push(...recipients(m.to));result.cc=recipients(m.cc)}
 return result
}
async function startCompose(trigger,kind){
 const c=mail,source=kind==='new'?null:c.detail?.id,prefix=mailPath('/tools/');
 const missing=['contacts','templates','signatures'].filter(k=>!Array.isArray(c.tools[k]));
 // Organizer dependencies are fetched only when needed; large books don't block Inbox.
 for(let i=0;i<missing.length;i+=2){
  const results=await Promise.all(missing.slice(i,i+2).map(async k=>{try{return [k,await api(prefix+k),null]}catch(e){if(e.status===401)throw e;return [k,null,e]}}));
  if(!liveMail(c)||(source&&source!==c.detail?.id))return;
  for(const [k,d,e] of results){if(e)c.toolErrors[k]=e.message;else{c.tools[k]=d[k];delete c.toolErrors[k]}}
 }
 if(liveMail(c)&&(!source||source===c.detail?.id))composeMail(trigger,kind)
}
function composeMail(trigger,kind){
 const editing=kind==='edit',replying=kind==='reply'||kind==='reply-all',forward=kind==='forward',m=kind==='new'?null:mail.detail;
 if(!mail.boxes.length){go(mh('settings'));return}if(kind!=='new'&&!m)return;
 const seed=composeSeed(kind,m,mail),senders=[...mail.boxes,...mail.aliases].filter(s=>!replying||s.mailbox===m.mailbox||s.address===m.mailbox);
 const d=document.createElement('dialog');d.className='project-dialog mail-compose';d.setAttribute('aria-labelledby','compose-title');
 const contacts=mail.tools.contacts||[],templates=mail.tools.templates||[],sigs=mail.tools.signatures||[];
 d.innerHTML='<form id="mail-compose"><header><span class="feature-icon">'+icon('logo')+'</span><div><h2 id="compose-title">'+esc(({edit:'Edit draft',reply:'Reply by mail','reply-all':'Reply all',forward:'Forward message'})[kind]||'Compose mail')+'</h2><p>Plain text · local mail transport</p></div><button type="button" class="iconbtn" data-act="cancel" aria-label="Close compose">'+icon('close')+'</button></header><label>From<select name="from_address">'+senders.map(x=>opt(x.address,x.address,x.address===seed.from)).join('')+'</select></label>'+['to','cc','bcc'].map(k=>'<label>'+({to:'To',cc:'Cc',bcc:'Bcc'}[k])+'<input name="'+k+'" value="'+esc(seed[k].join(', '))+'" placeholder="Comma-separated addresses" autocomplete="off"></label>').join('')+(contacts.length?'<label>Add contact to To<select class="compose-contact"><option value="">Choose a contact</option>'+contacts.map(x=>opt(x.email,x.name+' · '+x.email)).join('')+'</select></label>':'')+'<label>Subject<input name="subject" maxlength="512" value="'+esc(seed.subject)+'"></label>'+(templates.length?'<label>Insert template<select class="compose-template"><option value="">Choose a template</option>'+templates.map(x=>opt(x.id,x.name)).join('')+'</select></label>':'')+'<label>Plain-text message<textarea name="body" rows="6" maxlength="256000">'+esc(seed.body)+'</textarea></label>'+(sigs.length?mbtn('insert-signature','Insert sender signature'):'')+'<label>Add attachments<input name="files" type="file" multiple aria-describedby="mail-attach-hint mail-attach-status mail-attach-warn"></label><p id="mail-attach-hint" class="mail-note">Up to 10 files, 1 MiB combined.</p><p id="mail-attach-status" class="mail-note" role="status" aria-live="polite"></p><p id="mail-attach-warn" class="mail-attach-warn" role="alert"></p>'+(editing&&m.attachments?.length?'<p>Existing files will be kept: '+m.attachments.map(a=>esc(a.filename)).join(', ')+'.</p>':'')+(forward&&m.attachments?.length?'<p class="mail-notice">Only the message text is forwarded. To include a file, review it first and attach it yourself.</p>':'')+'<p class="form-err" role="alert"></p><div class="project-dialog-actions">'+(!replying?'<button class="button plain small" name="intent" value="draft">Save draft</button>':'')+'<button class="button primary small" name="intent" value="send">Queue locally</button></div></form>';
 const f=d.querySelector('form');f._original=m;f._mailContext=mail;f.dataset.mode=kind;
 updateAttachmentSummary(f);
 f.elements.files.addEventListener('change',()=>updateAttachmentSummary(f));
 f.elements.files.addEventListener('cancel',()=>updateAttachmentSummary(f));
 let dirty=false;
 f.addEventListener('input',()=>{dirty=true});f.addEventListener('change',()=>{dirty=true});
 f.addEventListener('click',e=>{if(e.target.closest('[data-mail-act="insert-signature"]'))dirty=true});
 const permitClose=()=>!f.dataset.busy&&(!dirty||confirm('Discard your unsaved changes?'));
 d.addEventListener('cancel',e=>{if(!permitClose())e.preventDefault()});
 d.addEventListener('click',e=>{if(e.target.closest('[data-act="cancel"]')&&!permitClose()){e.preventDefault();e.stopPropagation()}});
 document.body.append(d);d.addEventListener('close',()=>{d.remove();if(trigger.isConnected)trigger.focus()},{once:true});d.showModal();(replying?f.elements.body:f.elements.to).focus()
}
const addresses=s=>String(s||'').split(',').map(x=>x.trim()).filter(Boolean);
async function toBase64(blob){return new Promise((ok,no)=>{const r=new FileReader();r.onerror=()=>no(new Error('Cannot read attachment.'));r.onload=()=>ok(String(r.result).split(',')[1]);r.readAsDataURL(blob)})}
function composeAttachmentStats(f){
 const picked=Array.from(f?.elements?.files?.files||[]),existing=f?.dataset?.mode==='edit'?f?._original?.attachments||[]:[];
 const all=[...existing,...picked],count=all.length,bytes=all.reduce((n,a)=>n+(Number(a?.size)||0),0);
 const over=count>10||bytes>1048576||all.some(a=>(Number(a?.size)||0)>1048576);
 return {picked,existing,count,bytes,over};
}
function updateAttachmentSummary(f){
 const {picked,existing,count,bytes,over}=composeAttachmentStats(f);
 const status=f.querySelector('#mail-attach-status'),warn=f.querySelector('#mail-attach-warn'),input=f.elements?.files;
 if(status)status.textContent=existing.length?count+' of 10 files ('+picked.length+' selected, '+existing.length+' retained) · '+formatBytes(bytes)+' of 1.0 MiB':picked.length+' of 10 files selected · '+formatBytes(bytes)+' of 1.0 MiB';
 if(warn)warn.textContent=over?'Exceeds limit: use up to 10 attachments totalling 1 MiB or less.':'';
 if(input){if(over)input.setAttribute('aria-invalid','true');else input.removeAttribute('aria-invalid')}
}
async function composePayload(f,fd,c){const source=f._original;const fields={from_address:fd.get('from_address'),to:addresses(fd.get('to')),cc:addresses(fd.get('cc')),bcc:addresses(fd.get('bcc')),subject:fd.get('subject'),body:fd.get('body'),attachments:[]};
 const {picked,existing,over}=composeAttachmentStats(f);
 if(over)throw new Error('Use up to 10 attachments totalling 1 MiB or less.');
 for(const a of existing){const r=await fetch(API+mailPath('/messages/'+enc(source.id)+'/attachments/'+enc(a.index)),{credentials:'same-origin',cache:'no-store'});if(!liveMail(c))throw new Error('Workspace changed.');if(!r.ok)throw new Error('Could not preserve an existing attachment. Draft was not changed.');fields.attachments.push({filename:a.filename,content_type:a.content_type,data_base64:await toBase64(await r.blob())})}
 for(const a of picked)fields.attachments.push({filename:a.name,content_type:a.type||'application/octet-stream',data_base64:await toBase64(a)});
 return fields
}
async function saveMailForm(f,submitter){const c=mail,b=epoch,id=c?.detail?.id,fd=new FormData(f);if(f.dataset.busy)return;f.dataset.busy='1';formError(f,'');const buttons=[...f.querySelectorAll('button[type="submit"],button:not([type])')];buttons.forEach(x=>x.disabled=true);
 try{
  if(f.id==='install-grant'){
   const mode=fd.get('mode'),fingerprint=String(fd.get('fingerprint')).trim();
   if(!setupState||setupState.error)throw new Error('Verify the installation target before approving.');
   if(!/^[0-9a-f]{64}$/.test(fingerprint))throw new Error('Use the exact 64-character plan fingerprint.');
   if(mode==='overlay_and_page'&&!hasFullPage(setupState))throw new Error('No verified full-page target is configured for this project.');
   const result=f.querySelector('.grant-result');result.innerHTML='';
   const r=await api(ws(pid)+'/install-approvals',{method:'POST',body:{fingerprint,mode}});if(b!==epoch||!f.isConnected)return;
   if(f.elements?.namedItem && (f.elements.namedItem('mode').value!==mode||f.elements.namedItem('fingerprint').value.trim()!==fingerprint)){throw Error('The plan changed during approval. Review and approve the current plan.')}
   result.innerHTML='<p>Approval ready for '+(mode==='overlay'?'overlay only':'overlay + full page')+'. Copy the one-use grant into the installer’s private grant file outside the repository. Restrict the file to its owner and set <code>GROWTHSENT_INSTALL_GRANT_FILE</code> to that path. Never paste the grant into a prompt or commit it.</p><label>One-use grant<input id="install-grant-value" type="password" readonly autocomplete="off" value="'+esc(r.grant)+'"></label><button type="button" class="button plain small" data-act="copy-grant">Copy grant</button>';
   // Never keep a reusable grant visible after editing the chosen plan or after expiry.
   const stamp={};f._issuedGrant=stamp;
   setTimeout(()=>{if(f.isConnected && f._issuedGrant===stamp){result.textContent='This approval expired. Review a fresh plan before approving again.'}},Math.min(600,Math.max(1,Number(r.expires_in)||600))*1000);
   return
  }
  if(!liveMail(c))return;
  if(f.id.startsWith('mail-aws-check-')){const domain=f.dataset.domain,res=await api(mailPath('/domains/'+enc(domain)+'/aws-readiness'),{method:'POST',body:{}});if(!liveMail(c))return;c.awsChecks||={};c.awsChecks[domain]=res.aws;paint();return}
  if(f.id.startsWith('mail-domain-check-')){const domain=f.dataset.domain,v=String(fd.get('dkim_selector')||'').trim(),res=await api(mailPath('/domains/'+enc(domain)+'/check'),{method:'POST',body:v?{dkim_selector:v}:{}});if(!liveMail(c))return;c.dnsChecks||={};c.dnsChecks[domain]=res;await refreshMail();return}
  if(f.id==='mail-contact-preview'){await previewContacts(f,fd.get('csv'),c);return}
  if(f.id==='mail-contact-import'){await importContacts(c);return}
  if(f.id==='mail-tool-edit'){await saveToolForm(f,fd,c);return}
  if(f.id==='mail-bulk'){await applyBulk(c,String(fd.get('action')||''));return}
  if(f.id==='mail-contact-search'){const q=String(fd.get('q')||'').trim(),n=++c.settingsRun,r=await api(mailPath('/tools/contacts?q='+enc(q)));if(liveMail(c)&&n===c.settingsRun){c.contactQuery=q;c.tools.contacts=r.contacts;c.toolEdit={};paint()}return}
  if(f.id==='mail-search'){const advanced={all:fd.get('scope')==='all',sender:String(fd.get('sender')||'').trim(),subject:String(fd.get('subject')||'').trim(),after:String(fd.get('after')||''),before:String(fd.get('before')||''),has_attachments:!!fd.get('has_attachments'),unread:!!fd.get('unread'),starred:!!fd.get('starred')};if(advanced.after&&advanced.before&&advanced.after>=advanced.before)throw new Error('The before date must be later than the start date.');c.advanced=advanced;c.labelId='';c.labelIds=[];c.labelMatch='any';c.labelPick=[];c.labelPickMatch='any';c.labelFilterError='';c.selected.clear();c.bulkNote='';c.q=String(fd.get('q')||'').trim();c.offset=0;reading=false;await fetchMailList();return}
  if(f.id==='mail-multi-label'){
   const domChecked=[...(f.querySelectorAll?.('input[name="label_id"]:checked')||[])].map(x=>x.value);
   const rawPicked=domChecked.length?domChecked:(Array.isArray(f.values?.label_id)?f.values.label_id:(c.labelPick||[]));
   const valid=new Set((c.tools.labels||[]).map(l=>l.id));
   const picked=[...new Set(rawPicked)].filter(id=>valid.has(id));
   if(!picked.length){c.labelFilterError='Select at least one label to filter.';throw new Error(c.labelFilterError)}
   if(picked.length>5){c.labelFilterError='Select at most 5 labels.';throw new Error(c.labelFilterError)}
   const match=(f.querySelector?.('input[name="match"]:checked')?.value||fd.get('match')||c.labelPickMatch)==='all'?'all':'any';
   c.labelId='';c.q='';c.box='';c.advanced={};c.selected.clear();c.bulkNote='';
   c.labelPick=picked;c.labelPickMatch=match;c.labelIds=picked;c.labelMatch=match;c.labelFilterError='';
   c.offset=0;reading=false;await fetchMailList();return
  }
  if(f.id==='mail-compose'){
   if(f._mailContext&&f._mailContext!==c)throw new Error('Mailbox changed. Reopen compose.');const fields=await composePayload(f,fd,c);if(!liveMail(c)||!f.isConnected)return;
   const edit=f.dataset.mode==='edit',reply=['reply','reply-all'].includes(f.dataset.mode),draft=submitter?.value==='draft';const original=f._original;
   const sender=[...c.boxes,...c.aliases].find(x=>x.address===fields.from_address);if(!sender)throw new Error('Refresh mail settings to select an active mailbox.');
   if(!draft&&!fields.to.length&&!fields.cc.length&&!fields.bcc.length)throw new Error('Add at least one test recipient to queue mail.');
   if(draft||edit){const r=await api(mailPath('/drafts'+(edit?'/'+enc(original.id):'')),{method:edit?'PUT':'POST',body:{...fields,mailbox:sender.mailbox}});if(!liveMail(c))return;if(draft){f.closest('dialog').close();notify('Draft saved in this project.');if(c.folder==='drafts'){await Promise.all([fetchMailList(r.message.id),refreshFolderCounts(c)]);if(liveMail(c))paint()}else go(mh('drafts'));return}}
   const signature=JSON.stringify(fields);if(!f._intent||f._intent.sig!==signature)f._intent={sig:signature,key:crypto.randomUUID()};
   const result=edit?await api(mailPath('/drafts/'+enc(original.id)+'/send'),{method:'POST',body:{idempotency_key:f._intent.key}}):await api(mailPath('/send'),{method:'POST',body:{...fields,idempotency_key:f._intent.key,...(reply?{reply_to_id:original.id}:{})}});
   if(!liveMail(c))return;f.closest('dialog').close();notify('Local queue: '+queueLabel(result.delivery.status)+'. No external delivery.');if(c.folder==='outbox')await fetchMailList(result.delivery.id);else go(mh('outbox'));return
  }
  if(f.id==='mail-ticket'){const r=await api(mailPath('/messages/'+enc(id)+'/ticket'),{method:'POST',body:{space:fd.get('space')}});if(!liveMail(c)||id!==c.detail?.id)return;notify(r.created?'Copied to Support Desk.':'Opened the existing support ticket.');go(dest(pid,r.thread.space)+'/'+enc(r.thread.id));return}
  const path=({'mail-domain':'/domains','mail-box':'/mailboxes','mail-alias':'/aliases'})[f.id];if(!path)return;
  const domain=String(fd.get('domain')||'').trim().toLowerCase();
  await api(mailPath(path),{method:'POST',body:path==='/domains'?{domain}:path==='/mailboxes'?{address:fd.get('address')}:{address:fd.get('address'),target:fd.get('target')}});if(!liveMail(c))return;notify(path==='/domains'?'Domain challenge created.':path==='/aliases'?'Alias added.':'Mailbox created.');await refreshMail()
 }catch(e){if(b!==epoch||!f.isConnected||fail(e))return;formError(f,e.message)}
 finally{if(f.isConnected){delete f.dataset.busy;buttons.forEach(x=>x.disabled=false)}}
}
async function mailAction(el){const c=mail;if(!liveMail(c)||el.disabled)return;const act=el.dataset.mailAct,m=c.detail;if(act==='copy-dns'||act==='copy-sender'){const text=act==='copy-sender'?(m?.from_addr||''):(el.dataset.copyText||'');if(act==='copy-sender'&&!text)return;try{await navigator.clipboard.writeText(text);notify(act==='copy-sender'?'Sender address copied to clipboard.':'Copied to clipboard.')}catch{notify('Copy failed. Select the text and copy it manually.')}return}const id=m?.id;
 try{
 if(act==='retry-storage'){if(c.folder==='settings')await fetchMailStorage(c);return}
 if(act==='retry-labels'){await retryLabelMetadata(c);return}
 el.disabled=true;
 if(act==='cancel-import'){if(!c.importing){c.contactPreview=null;paint()}return}
 if(act==='export-contacts'){exportContactsCsv(c);return}
 if(el.dataset.toolTab){c.tab=el.dataset.toolTab;c.toolEdit={};paint();return}
 if(el.dataset.toolEdit){c.toolEdit={[c.tab||'contacts']:el.dataset.toolEdit};paint();document.querySelector('#mail-tool-edit input:not([disabled]),#mail-tool-edit textarea')?.focus();return}
 if(el.dataset.toolDelete){await deleteTool(c,el.dataset.toolDelete);return}
 if(act==='cancel-tool'){c.toolEdit={};paint();return}
 if(act==='insert-signature'){const f=el.closest('form');if(!f||f._mailContext!==c)return;const sig=(c.tools.signatures||[]).find(s=>s.address===f.elements.from_address.value);if(!sig){formError(f,'No signature is saved for this sending address.');return}formError(f,'');const body=f.elements.body;if(!body.value.endsWith('\n-- \n'+sig.text))body.value+=(body.value?'\n\n':'')+'-- \n'+sig.text;body.focus();return}
 if(el.dataset.mailPreview!==undefined&&m){await previewPart(c,m,el.dataset.mailPreview,el);return}
 if(act==='thread'||act==='thread-more'){await showMailThread(m,act==='thread-more');return}
 if(act==='close-thread'){c.threadRun++;c.thread=null;paint();return}
 if(el.dataset.mailId){await openMailItem(el.dataset.mailId);return}
 if(el.dataset.disableAlias){if(!confirm('Disable this alias? Previously received mail stays in the mailbox.'))return;await api(mailPath('/aliases/disable'),{method:'POST',body:{address:el.dataset.disableAlias}});if(liveMail(c))await refreshMail();return}
 if(act==='refresh'){await refreshMail();return}
 if(act==='clear-labels'){c.labelId='';c.labelIds=[];c.labelMatch='any';c.labelPick=[];c.labelPickMatch='any';c.labelFilterError='';c.rows=[];c.more=false;c.selected.clear();c.bulkNote='';c.offset=0;reading=false;await fetchMailList();return}
 if(act==='prev'||act==='next'){c.selected.clear();c.bulkNote='';c.offset=Math.max(0,c.offset+(act==='next'?pageSize:-pageSize));reading=false;await fetchMailList();return}
 if(['compose','edit-draft','reply-mail','reply-all','forward'].includes(act)){await startCompose(el,({compose:'new','edit-draft':'edit','reply-mail':'reply'})[act]||act);return}
 if(!m)return;
 if(act==='send-draft'){if(!confirm('Queue this saved draft with the local worker? The draft remains saved.'))return;
 const scope=id+':'+m.updated_at;c.draftIntent=c.draftIntent?.scope===scope?c.draftIntent:{scope,key:crypto.randomUUID()};const r=await api(mailPath('/drafts/'+enc(id)+'/send'),{method:'POST',body:{idempotency_key:c.draftIntent.key}});if(!liveMail(c))return;c.draftIntent=null;notify('Local queue: '+queueLabel(r.delivery.status)+'. No external delivery.');go(mh('outbox'));return}
 if(act==='cancel-send'){if(!confirm('Cancel this local submission if it is still queued?'))return;await api(mailPath('/outbox/'+enc(id)+'/cancel'),{method:'POST',body:{}});if(liveMail(c))await fetchMailList(id);return}
 const base={draft:'drafts',inbound:'inbox',outbound:'sent'}[m.direction];const changes={flag:{starred:!m.starred},read:{is_read:!m.is_read},trash:{folder:'trash'},restore:{folder:base},move:{folder:m.folder==='archive'?base:'archive'},spam:{folder:'spam'}};
 if(changes[act]){await api(mailPath('/messages/'+enc(id)),{method:'PATCH',body:changes[act]});if(liveMail(c)){const listTask=fetchMailList(id);if(act!=='flag')await Promise.all([listTask,refreshFolderCounts(c)]);else await listTask;if(liveMail(c))paint()}}
 }catch(e){if(liveMail(c)&&!fail(e))notify(e.message)}finally{if(el.isConnected)el.disabled=false}
}
function clearVisibleGrant(e){
 const f=e.target.form;
 if(f?.id==='install-grant'&&(e.target.name==='fingerprint'||e.target.name==='mode')){f._issuedGrant=null;const result=f.querySelector('.grant-result');if(result)result.textContent=''}
}
document.addEventListener('input',clearVisibleGrant);
document.addEventListener('change',clearVisibleGrant);
document.addEventListener('submit',e=>{if(e.target.id.startsWith('mail-')||e.target.id==='install-grant'){e.preventDefault();saveMailForm(e.target,e.submitter)}});
document.addEventListener('change',e=>{
 if(view!=='mail')return;const t=e.target,c=mail;
 if(t.id==='mail-project'){go(dest(t.value,'mail/'+c.folder));return}
 if(t.id==='mbox-filter'||t.id==='mail-label-filter'){c.selected.clear();c.bulkNote='';if(t.id==='mbox-filter')c.box=t.value;else{c.labelId=t.value;c.labelIds=[];c.labelMatch='any';c.labelPick=[];c.labelPickMatch='any';c.labelFilterError='';c.q='';c.box='';c.advanced={}}c.offset=0;reading=false;fetchMailList();return}
 if((t.closest?.('#mail-multi-label')||t.form?.id==='mail-multi-label')&&(t.name==='label_id'||t.name==='match')){
  if(t.name==='label_id'){
   const next=new Set(c.labelPick||[]);
   if(t.checked){if(!next.has(t.value)&&next.size>=5){t.checked=false;c.labelFilterError='Select at most 5 labels.';paint();[...(root.querySelectorAll?.('#mail-multi-label input[name="label_id"]')||[])].find(x=>x.value===t.value)?.focus();return}next.add(t.value)}
   else next.delete(t.value);
   c.labelPick=[...next];
  }else c.labelPickMatch=t.value==='all'?'all':'any';
  c.labelFilterError='';paint();
  const sel=t.name==='label_id'?'#mail-multi-label input[name="label_id"]':'#mail-multi-label input[name="match"]';
  [...(root.querySelectorAll?.(sel)||[])].find(x=>x.value===t.value)?.focus();
  return
 }
 if(t.id==='mail-select-page'||t.dataset.selectMail){if(c.bulkBusy)return;if(t.id==='mail-select-page'){c.selected=new Set(t.checked?c.rows.map(m=>m.id):[])}else if(t.checked)c.selected.add(t.dataset.selectMail);else c.selected.delete(t.dataset.selectMail);c.bulkNote='';paint();document.getElementById('mail-select-page')?.focus();return}
 if(t.classList.contains('compose-contact')||t.classList.contains('compose-template'))fillCompose(t,t.closest('form'));
});
document.addEventListener('click',e=>{const el=e.target.closest('[data-mail-act],[data-mail-id],[data-disable-alias],[data-tool-tab],[data-tool-edit],[data-tool-delete],[data-mail-preview]');if(el)mailAction(el)});
