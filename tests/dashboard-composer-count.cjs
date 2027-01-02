// Regression coverage for Support Desk composer character counts, draft isolation,
// accessibility associations, and Clear Search preservation. Uses a stub DOM, not a browser.
'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const listeners={input:[],click:[]},elements=new Map();
let html='';
const tag={classList:{add(){},remove(){},toggle(){}},addEventListener(){},setAttribute(){},focus(){},close(){}};
const root={set innerHTML(v){html=v},get innerHTML(){return html},querySelector:sel=>sel==='.reader'?{set outerHTML(v){html=v}}:sel==='.desk'?tag:null};
const document={...tag,title:'',
 addEventListener(type,fn){if(listeners[type])listeners[type].push(fn)},
 querySelector:q=>q==='#root'?root:q==='#toast'?{...tag,set textContent(_v){}}:tag,
 querySelectorAll:()=>[],getElementById:id=>elements.get(id)||null};
const ctx=vm.createContext({document,window:tag,location:{origin:'http://127.0.0.1',hash:'#home'},history:{replaceState(){}},
 fetch:()=>new Promise(()=>{}),matchMedia:()=>({matches:false}),URL,URLSearchParams,console,setTimeout,clearTimeout});
for(const name of ['data.js','mail.js','app.js'])vm.runInContext(fs.readFileSync(path.join(__dirname,'..','dashboard',name),'utf8'),ctx,{filename:name});
const run=s=>vm.runInContext(s,ctx);

const unescapeHtml=s=>s.replace(/&#39;/g,"'").replace(/&quot;/g,'"').replace(/&gt;/g,'>').replace(/&lt;/g,'<').replace(/&amp;/g,'&');
const bindComposerDom=()=>{
 const area=html.match(/<textarea id="reply-text"[^>]*maxlength="(\d+)"[^>]*aria-describedby="([^"]+)"[^>]*>([\s\S]*?)<\/textarea>/);
 assert.ok(area,'rendered composer must contain #reply-text with maxlength and aria-describedby');
 const [,maxlength,countId,rawValue]=area;
 assert.ok(html.includes('<small id="'+countId+'" class="reply-count"></small>'),'hint element must match aria-describedby id');
 const hint={textContent:''};
 const el={id:'reply-text',value:unescapeHtml(rawValue),form:{dataset:{mode:countId==='note-text-count'?'note':'reply'}},
  getAttribute:a=>a==='maxlength'?maxlength:a==='aria-describedby'?countId:null};
 elements.set('reply-text',el);
 elements.set(countId,hint);
 return {el,hint,maxlength,countId};
};

run("pid='p1';space='bugs';status='open';projects=[{id:'p1',name:'Demo',origin:'http://127.0.0.1:3000'}];data={id:'t1',source_kind:'widget',space:'bugs',status:'open',name:'Visitor',subject:'Hi',messages:[]};view='box';");

// 1. Initial reply count populated by paintReader() from DOM textarea maxlength=8000.
run('paintReader()');
let mounted=bindComposerDom();
assert.equal(mounted.maxlength,'8000','reply maxlength must remain 8000');
assert.equal(mounted.countId,'reply-text-count','reply textarea must reference reply-text-count');
assert.doesNotMatch(html,/aria-live/,'counter must not use an aria-live region');
run("updateReplyCount(document.getElementById('reply-text'))");
assert.equal(mounted.hint.textContent,'0 / 8000 characters');

// 2. Initial private-note count (imported email note-only mode) populated from DOM textarea.
run("data.source_kind='email';paintReader()");
mounted=bindComposerDom();
assert.equal(mounted.maxlength,'8000','note maxlength must remain 8000');
assert.equal(mounted.countId,'note-text-count','note textarea must reference note-text-count');
assert.doesNotMatch(html,/aria-live/,'counter must not use an aria-live region');
run("updateReplyCount(document.getElementById('reply-text'))");
assert.equal(mounted.hint.textContent,'0 / 8000 characters');

// 3. Typing, deleting, pasting, and dynamic maxlength lookup via the input listener.
run("data.source_kind='widget';");
const replyHint={textContent:''},noteHint={textContent:''};
elements.set('reply-text-count',replyHint);
elements.set('note-text-count',noteHint);
const textarea=(value,mode,maxlength='8000')=>({
 id:'reply-text',value,form:{dataset:{mode}},
 getAttribute:a=>a==='maxlength'?maxlength:a==='aria-describedby'?(mode==='note'?'note-text-count':'reply-text-count'):null
});
listeners.input.forEach(fn=>fn({target:textarea('Hello world','reply')}));
assert.equal(replyHint.textContent,'11 / 8000 characters','typing updates reply count');
listeners.input.forEach(fn=>fn({target:textarea('Hello','reply')}));
assert.equal(replyHint.textContent,'5 / 8000 characters','deleting updates reply count');
listeners.input.forEach(fn=>fn({target:textarea('p'.repeat(86),'note','1000')}));
assert.equal(noteHint.textContent,'86 / 1000 characters','pasting reads maxlength dynamically for note count');
assert.equal(replyHint.textContent,'5 / 8000 characters','reply count remains isolated from note edits');

// 4, 5 & 6. Restored drafts and independent counts across mode switching.
run("drafts.set(draftKey('p1','t1','reply'),'r'.repeat(200));drafts.set(draftKey('p1','t1','note'),'n'.repeat(100));");
run("composeModes.set('t1','reply');paintReader()");
mounted=bindComposerDom();
run("updateReplyCount(document.getElementById('reply-text'))");
assert.equal(mounted.hint.textContent,'200 / 8000 characters','restored reply draft count');

run("composeModes.set('t1','note');paintReader()");
mounted=bindComposerDom();
run("updateReplyCount(document.getElementById('reply-text'))");
assert.equal(mounted.hint.textContent,'100 / 8000 characters','restored private-note draft count');

run("composeModes.set('t1','reply');paintReader()");
mounted=bindComposerDom();
run("updateReplyCount(document.getElementById('reply-text'))");
assert.equal(mounted.hint.textContent,'200 / 8000 characters','switching back preserves reply draft count');

// Raw character count is used even when draft contains HTML-escaped characters.
run("drafts.set(draftKey('p1','t1','reply'),'a&b<c>d');paintReader()");
mounted=bindComposerDom();
run("updateReplyCount(document.getElementById('reply-text'))");
assert.equal(mounted.hint.textContent,'7 / 8000 characters','HTML entities count as raw characters');

// 7. paint() also initializes the counter when view === 'box'.
run("paint()");
mounted=bindComposerDom();
run("updateReplyCount(document.getElementById('reply-text'))");
assert.equal(mounted.hint.textContent,'7 / 8000 characters','paint initializes counter');

// 8. Clear Search from PR #85 remains intact.
run("query='missing';offset=40;");
assert.match(run('emptyList()'),/data-act="clear-search">Clear search/);
const searchInput={value:'missing',focused:false,focus(){this.focused=true}};
elements.set('search',searchInput);
run('clearSearch()');
assert.equal(searchInput.value,'','clearSearch clears the search input');
assert.equal(searchInput.focused,true,'clearSearch focuses the search input');
assert.equal(run('query'),'','clearSearch resets query');
assert.equal(run('offset'),0,'clearSearch resets offset');
assert.doesNotMatch(run('emptyList()'),/clear-search/,'emptyList hides Clear search when query is empty');

console.log('Composer character counter and Clear Search checks passed');
