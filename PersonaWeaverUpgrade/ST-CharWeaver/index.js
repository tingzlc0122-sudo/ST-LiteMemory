import {npcGroups,bodyGroups,nsfwGroups,buildRequest,buildJointRequest,buildJointRevision,splitJointRevision,splitJoint,extractResult,profileName,cwWorldCategories,cwWorldName,cwParseWorldEntries,cwBuildWorldRequest} from './core.mjs';
const $id=id=>document.getElementById(id);
const ctx=()=>globalThis.SillyTavern?.getContext?.();
const read=id=>String($id(id)?.value??'');
const identity=()=>JSON.stringify([ctx()?.characterId??null,ctx()?.chatId??null,$id('form_create')?.getAttribute('actiontype'),read('avatar_url_pole'),read('character_name_pole')]);
let dialog,busy=false,target='profile',origin='',original='',originDescription='',undo=null;
const el=k=>$id('cw-'+k);
let pane='personal',resultPane='personal',drafts=null,lastProfile=null,genAnchor=null;
const blank=()=>({request:'',result:'',refine:'',undo:null});

// Draft storage stays on this SillyTavern browser origin, never writes the character card.
const CW_DRAFT_PREFIX='cw:draft:v1:';
let cwStorageWarned=false,profileDraftKey='';
function cwDraftRead(kind,key){
 try{const raw=localStorage.getItem(CW_DRAFT_PREFIX+kind+':'+encodeURIComponent(key));if(!raw)return null;const record=JSON.parse(raw);return record?.version===1?record.data:null;}
 catch(e){console.warn('[CW] draft read failed',e);if(!cwStorageWarned){cwStorageWarned=true;globalThis.toastr?.warning('草稿存储读取失败，请手动复制重要内容。');}return null;}
}
function cwDraftWrite(kind,key,data){
 if(!key)return false;
 try{localStorage.setItem(CW_DRAFT_PREFIX+kind+':'+encodeURIComponent(key),JSON.stringify({version:1,updated:Date.now(),data}));return true;}
 catch(e){console.warn('[CW] draft save failed',e);if(!cwStorageWarned){cwStorageWarned=true;globalThis.toastr?.error('草稿自动保存失败，浏览器存储可能已满。请复制备份。');}return false;}
}
function cwEditorDraftKey(){
 const form=$id('form_create');
 if(form?.getAttribute('actiontype')==='createcharacter')return 'new:'+read('character_name_pole');
 const id=globalThis.jQuery?.('.open_alternate_greetings')?.data('chid')??ctx()?.characterId;
 const avatar=ctx()?.characters?.[id]?.avatar||read('avatar_url_pole')||form?.querySelector('[name="avatar_url"]')?.value;
 return avatar?'card:'+avatar:'editor:'+JSON.stringify([id??null,read('character_name_pole')]);
}
function cwProfileSnapshot(){
 if(!dialog||target!=='profile'||!drafts||!profileDraftKey)return null;
 return {id:origin,drafts,pane,resultPane,description:original,sharedRefine:el('refine').value,selected:[...dialog.querySelectorAll('[data-cw-relation]:checked,[data-cw-body]:checked,[data-cw-nsfw]:checked')].map(x=>[x.hasAttribute('data-cw-relation')?'relation':x.hasAttribute('data-cw-body')?'body':'nsfw',x.value]),refs:{user:el('useUser').checked,world:el('useWorld').checked,worldName:el('worldName').value}};
}
function cwPersistProfile(capture=true){
 if(!dialog||target!=='profile'||!drafts||!profileDraftKey)return;
 if(capture)storePane();
 lastProfile=cwProfileSnapshot();
 return cwDraftWrite('profile',profileDraftKey,lastProfile);
}
function cwValidProfile(p){return Boolean(p?.drafts?.personal&&p?.drafts?.npc&&['personal','npc'].includes(p.pane)&&typeof p.drafts.personal.result==='string'&&typeof p.drafts.npc.result==='string');}

function storePane(){if(target!=='profile'||!drafts)return;drafts[pane].request=el('request').value;drafts[resultPane].result=el('result').value;if(resultPane==='personal')drafts.personal.name=el('outName').value;}
function renderSettings(){if(target!=='profile'||!drafts)return;const npc=pane==='npc';el('personalTab').classList.toggle('cw-active',!npc);el('npcTab').classList.toggle('cw-active',npc);el('personalOptions').hidden=npc;el('npcOptions').hidden=!npc;el('requestLabel').textContent=npc?'补充要求':'个人设定';el('request').placeholder=npc?'例如：父母都是医生……':'描述人物身份、性格、外貌、经历……';el('request').value=drafts[pane].request;cwRefreshFlow();}
function chooseVisibleResult(mode,results){
 const other=mode==='npc'?'personal':'npc';
 return !String(results[mode]||'').trim()&&String(results[other]||'').trim()?other:mode;
}
function renderResult(){if(target!=='profile'||!drafts)return;const d=drafts[resultPane],npc=resultPane==='npc';for(const [id,active] of [['resultPersonalTab',!npc],['resultNpcTab',npc]]){el(id).classList.toggle('cw-active',active);el(id).setAttribute('aria-pressed',String(active));}el('result').value=d.result;el('result').scrollTop=0;el('resultBox').hidden=!d.result;el('resultActions').hidden=!d.result;el('resultActions').dataset.mode=resultPane;el('resultEmpty').hidden=Boolean(d.result);el('outNameWrap').hidden=npc;el('apply').hidden=npc;el('outName').value=drafts.personal.name||'';el('beforeBox').hidden=true;cwRefreshFlow();}
function renderPane(){renderSettings();renderResult();}
function switchPane(next){if(busy||target!=='profile'||pane===next)return;storePane();pane=next;renderSettings();cwPersistProfile();}
function switchResultPane(next){if(busy||target!=='profile'||resultPane===next)return;storePane();resultPane=next;renderResult();cwPersistProfile();}
function countNpc(){el('npcCount').textContent='已选 '+dialog.querySelectorAll('[data-cw-relation]:checked').length+' 项';}
function chipGroup(title,attr,items){return '<details class="cw-group"><summary>'+title+'</summary><div class="cw-chips">'+items.map(t=>'<label class="cw-chip"><input type="checkbox" '+attr+' value="'+t+'"><span>'+t+'</span></label>').join('')+'</div></details>';}
function npcRow(title,items){return '<div class="cw-npc-row"><span class="cw-npc-label">'+title+'</span><div class="cw-npc-options">'+items.map(t=>'<label class="cw-chip"><input type="checkbox" data-cw-relation value="'+t+'"><span>'+t+'</span></label>').join('')+'</div></div>';}
function pwActionContrast(root,selector){
 if(!root)return;
 for(const node of root.querySelectorAll(selector)){
  const color=getComputedStyle(node).backgroundColor;
  const values=color.match(/[\d.]+/g)?.map(Number);
  if(!values||values.length<3)continue;
  let rgb=values.slice(0,3);
  if(color.startsWith('color(srgb'))rgb=rgb.map(x=>x*255);
  const a=values.length>3?values[3]:1;
  if(a<1){
   let p=node.parentElement,back=[255,255,255];
   while(p){const v=getComputedStyle(p).backgroundColor.match(/[\d.]+/g)?.map(Number);if(v?.length>=3&&(v[3]??1)>.95){back=v.slice(0,3);break;}p=p.parentElement;}
   rgb=rgb.map((x,i)=>x*a+back[i]*(1-a));
  }
  const lum=rgb.map(x=>{x=Math.max(0,Math.min(255,x))/255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4;});
  const L=.2126*lum[0]+.7152*lum[1]+.0722*lum[2];
  node.style.setProperty('--pw-action-ink',L>.179?'#000':'#fff');
 }
}
function alignActionEdges(scroll,row){
 if(!scroll||!row||!scroll.clientWidth||!row.clientWidth)return;
 const css=getComputedStyle(scroll),sr=scroll.getBoundingClientRect(),rr=row.getBoundingClientRect();
 const left=sr.left+scroll.clientLeft+(parseFloat(css.paddingLeft)||0);
 const right=sr.left+scroll.clientLeft+scroll.clientWidth-(parseFloat(css.paddingRight)||0);
 const a=Math.max(0,left-rr.left),b=Math.max(0,rr.right-right);
 row.style.setProperty('--action-left',a+'px');row.style.setProperty('--action-right',b+'px');
}
function watchActionEdges(scroll,row){
 if(!scroll||!row)return;
 const run=()=>alignActionEdges(scroll,row);
 if(typeof ResizeObserver==='function'){const observer=new ResizeObserver(()=>{if(!scroll.isConnected){observer.disconnect();return;}run();});observer.observe(scroll);}
 requestAnimationFrame(run);
}
function growFlowFields(root,selector){
 if(!root)return;
 for(const node of root.querySelectorAll(selector)){
  if(!node.offsetWidth)continue;
  node.style.setProperty('--flow-height','auto');
  const css=getComputedStyle(node);
  const border=(parseFloat(css.borderTopWidth)||0)+(parseFloat(css.borderBottomWidth)||0);
  node.style.setProperty('--flow-height',Math.ceil(node.scrollHeight+border)+'px');
 }
}
function cwRefreshFlow(){if(target==='profile')requestAnimationFrame(()=>growFlowFields(dialog,'#cw-request'));}
function status(s){el('status').textContent=s;}
function setBusy(v){busy=v;dialog.querySelectorAll('button,input,textarea,select').forEach(x=>x.disabled=v);}
function writeNative(id,text){const n=$id(id);if(!n)throw Error('找不到酒馆编辑框：'+id);n.value=text;n.dispatchEvent(new Event('input',{bubbles:true}));n.dispatchEvent(new Event('change',{bubbles:true}));}
function profileRef(){return ['character_name_pole','description_textarea','personality_textarea','scenario_pole'].map(x=>read(x)).filter(Boolean).join('\n\n');}
async function worldRef(){
 const n=el('worldName').value;if(!n.trim())throw Error('请选择世界书。');
 const c=ctx();const book=typeof c?.loadWorldInfo==='function'?await c.loadWorldInfo(n):await (await import('/scripts/world-info.js')).loadWorldInfo(n);
 const entries=Object.values(book?.entries??{}).filter(e=>e&&e.disable!==true&&e.enabled!==false&&typeof e.content==='string'&&e.content.trim()).map(e=>e.content);
 if(!entries.length)throw Error('没有可用世界书条目。');
 const text=entries.join('\n\n');if(text.length>40000)throw Error('世界书超过40000字，请改用较小的世界书，不自动截断。');return text;
}
async function listWorlds(){
 try{const w=await import('/scripts/world-info.js');const l=el('worldList');l.replaceChildren();for(const n of w.world_names??[]){if(typeof n!=='string')continue;const o=document.createElement('option');o.value=n;l.append(o);}}catch{}
}
async function request(req){
 const c=ctx();
 if(globalThis.TavernHelper?.generateRaw){
  return await globalThis.TavernHelper.generateRaw({user_input:'',ordered_prompts:[{role:'system',content:req.systemPrompt},{role:'user',content:req.prompt}],overrides:{world_info_before:'',world_info_after:'',persona_description:'',char_description:'',char_personality:'',scenario:'',dialogue_examples:'',chat_history:{prompts:[],with_depth_entries:false,author_note:''}},injects:[],max_chat_history:0,should_stream:false});
 }
 if(!c?.generateRaw)throw Error('当前酒馆缺少可用的独立生成接口。');
 return await c.generateRaw({...req,trimNames:false});
}
async function generate(mode){
 if(busy)return;
 if(identity()!==origin){status('当前编辑对象已变化，请关闭后重新打开。');return;}
 if(target==='profile')cwPersistProfile();
 const prev=el('result').value;
 const o={target,mode,request:el(mode==='refine'?'refine':'request').value.trim(),previous:prev,name:read('character_name_pole').trim(),charProfile:profileRef(),useUser:el('useUser').checked,useWorld:el('useWorld').checked,relations:[...dialog.querySelectorAll('[data-cw-relation]:checked')].map(x=>x.value),body:[...dialog.querySelectorAll('[data-cw-body]:checked')].map(x=>x.value),nsfw:[...dialog.querySelectorAll('[data-cw-nsfw]:checked')].map(x=>x.value)};
 const refs={};setBusy(true);if(target==='profile'&&mode==='create')el('gen').textContent='生成中…';status('正在生成，请勿切换角色。');
 try{
  if(o.useUser){refs.user=read('persona_description')||ctx()?.powerUserSettings?.persona_description;if(!refs.user)throw Error('当前User没有人设。');}
  if(o.useWorld)refs.world=await worldRef();
  const joint=target==='profile'&&mode==='create';
  const jointRevision=target==='profile'&&mode==='refine';
  const prior=jointRevision?{personal:drafts.personal.result,npc:drafts.npc.result}:null;
  const req=joint?buildJointRequest({...o,request:drafts.personal.request,npcRequest:drafts.npc.request},refs):jointRevision?buildJointRevision({...o,previousPersonal:prior.personal,previousNpc:prior.npc},refs):buildRequest(o,refs);
  const raw=await request(req);
  el('raw').value=String(raw??'');el('rawBox').hidden=false;if(target==='profile')el('rawBox').open=false;
  const result=joint?splitJoint(raw):jointRevision?splitJointRevision(raw,prior):extractResult(raw,target==='profile');
  if(identity()!==origin){status('角色已切换，结果保留在原始响应中，不会写入。');return;}
  if(target==='profile'){
   if(joint||jointRevision){for(const k of ['personal','npc']){if(drafts[k].result!==result[k]){drafts[k].undo=drafts[k].result;drafts[k].result=result[k];}}drafts.personal.name=profileName(result.personal)||read('character_name_pole');el('refine').value='';}
   else{drafts[resultPane].undo=prev;drafts[resultPane].result=result;if(resultPane==='personal')drafts.personal.name=profileName(result)||read('character_name_pole');}
   resultPane=chooseVisibleResult(resultPane,{personal:drafts.personal.result,npc:drafts.npc.result});
   renderPane();cwPersistProfile();requestAnimationFrame(()=>{pwActionContrast(dialog,'#cw-gen,#cw-refineBtn');el('resultTabs').scrollIntoView({block:'nearest'});});
  }else{undo=prev;el('result').value=result;el('resultBox').hidden=false;}
  status(target==='profile'?(drafts.personal.result&&drafts.npc.result?'个人与 NPC 档案已生成':drafts.personal.result?'个人档案已生成，本次无 NPC 档案':drafts.npc.result?'NPC 档案已生成，本次无个人档案':'生成完成，无可显示档案'):'生成完成。核对后应用，或继续修改。');
 }catch(e){if(target==='profile'&&el('raw').value)el('rawBox').open=true;status('生成失败：'+(e?.message??e));}finally{setBusy(false);if(target==='profile'&&mode==='create')el('gen').innerHTML='<i class="fa-solid fa-wand-magic-sparkles"></i> 生成';}
}
function open(kind){
 if(busy)return;
 if(!dialog)mountDialog();
 if(target==='profile'&&drafts)cwPersistProfile();
 target=kind;origin=identity();profileDraftKey=kind==='profile'?cwEditorDraftKey():'';original=read(kind==='profile'?'description_textarea':'firstmessage_textarea');originDescription=read('description_textarea');undo=null;
 el('title').textContent=kind==='profile'?'Char 人设生成器':'Char 开场白生成器';
 el('request').value='';el('refine').value='';el('result').value=original;el('resultBox').hidden=!original;el('raw').value='';el('rawBox').hidden=true;el('rawBox').open=false;el('extensions').hidden=kind!=='profile';el('outNameWrap').hidden=kind!=='profile';el('outName').value=read('character_name_pole');el('useUser').checked=false;el('useWorld').checked=false;el('worldBox').hidden=true;el('worldName').value='';dialog.querySelectorAll('[data-cw-relation],[data-cw-body],[data-cw-nsfw]').forEach(x=>x.checked=false);
 dialog.classList.toggle('cw-profile-mode',kind==='profile');
 const refineRow=el('refineRow');
 if(kind==='profile'){refineRow.hidden=false;refineRow.append(el('refine'),el('refineBtn'));el('refineBtn').textContent='润色';}else{el('refineLabel').append(el('refine'));el('refineTools').prepend(el('refineBtn'));el('refineBtn').textContent='继续完善';refineRow.hidden=true;}
 const post=el('post'),scroll=el('postScroll'),body=dialog.querySelector('.cw-body'),actions=el('resultActions');
 if(kind==='profile'){post.hidden=false;genAnchor.after(el('genRow'));el('genRow').after(post);scroll.append(el('status'),el('resultTabs'),el('resultEmpty'),el('resultBox'));actions.append(el('refineTools'),el('apply'));post.append(refineRow,actions,el('beforeBox'),el('rawBox'));el('refineLabel').hidden=true;el('undo').textContent='撤销';el('diff').textContent='对比';el('copy').textContent='复制';el('apply').textContent='应用人设';el('undo').title='撤销上次生成';el('diff').title='查看修改前';el('apply').title='应用到当前编辑框';}
 else{genAnchor.after(el('genRow'));body.append(el('status'),el('resultBox'),el('rawBox'));el('resultBox').append(el('refineTools'),el('beforeBox'),el('apply'));el('refineLabel').after(refineRow);el('refineLabel').hidden=false;post.hidden=true;el('undo').textContent='撤销上次生成';el('diff').textContent='查看修改前';el('apply').textContent='应用到当前编辑框';}
 el('tabs').hidden=kind!=='profile';el('gen').innerHTML=kind==='profile'?'<i class="fa-solid fa-wand-magic-sparkles"></i> 生成':'一键生成';el('genRow').classList.toggle('cw-joint-gen',kind==='profile');el('apply').hidden=false;el('beforeBox').hidden=true;el('requestLabel').textContent='你的想法';
 if(kind==='profile'){const cached=cwDraftRead('profile',profileDraftKey),restore=cwValidProfile(cached);const d=restore?cached:null;drafts=restore?d.drafts:{personal:{...blank(),result:original,name:read('character_name_pole')},npc:blank()};pane=restore?d.pane:'personal';resultPane=restore&&['personal','npc'].includes(d.resultPane)?d.resultPane:pane;if(restore){el('refine').value=d.sharedRefine||'';for(const [k,v] of (d.selected||[]))for(const input of dialog.querySelectorAll('[data-cw-'+k+']'))if(input.value===v)input.checked=true;el('useUser').checked=Boolean(d.refs?.user);el('useWorld').checked=Boolean(d.refs?.world);el('worldName').value=d.refs?.worldName||'';el('worldBox').hidden=!el('useWorld').checked;if(el('useWorld').checked)void listWorlds();}renderPane();countNpc();if(restore&&d.description!==original)globalThis.toastr?.warning('已恢复插件草稿；原生人设曾变化，应用前请核对。');}else{drafts=null;pane='personal';resultPane='personal';}
 status(kind==='profile'?'通用模式 · 默认不参考当前User及世界书。':'自动读取当前编辑中的Char，不读取聊天历史。');
 dialog.showModal();
 if(kind==='profile')cwRefreshFlow();
 if(kind==='profile')requestAnimationFrame(()=>pwActionContrast(dialog,'#cw-gen,#cw-refineBtn'));
}
// ST closes unpinned drawers on bubbling touchstart/mousedown outside a drawer.
function cwShieldDrawerEvents(root){
 for(const type of ['touchstart','touchend','mousedown','mouseup','pointerdown','pointerup','click','dblclick','contextmenu']){
  root.addEventListener(type,e=>e.stopPropagation());
 }
}

function mountDialog(){
 dialog=document.createElement('dialog');dialog.id='cw-dialog';cwShieldDrawerEvents(dialog);
 dialog.innerHTML='<div class="cw-top"><strong id="cw-title"></strong><button type="button" id="cw-close" class="menu_button">关闭</button></div><div class="cw-body"><div id="cw-tabs" class="cw-tabs" hidden><button id="cw-personalTab" type="button" class="menu_button">Char · 个人</button><button id="cw-npcTab" type="button" class="menu_button">NPC · 关系人物</button></div><label><span id="cw-requestLabel">你的想法</span><textarea id="cw-request" class="text_pole" rows="4" placeholder="直接描述想要的人物或开场，留空可自由创作。"></textarea></label><details><summary>参考资料（选填）</summary><label class="cw-check"><input id="cw-useUser" type="checkbox">参考当前 User</label><label class="cw-check"><input id="cw-useWorld" type="checkbox">参考指定世界书</label><div id="cw-worldBox" hidden><input id="cw-worldName" class="text_pole" list="cw-worldList" placeholder="输入准确世界书文件名"><datalist id="cw-worldList"></datalist></div></details><div id="cw-extensions"><section id="cw-personalOptions" class="cw-section"><strong>个人扩展</strong>'+chipGroup('身体设定','data-cw-body',bodyGroups)+chipGroup('NSFW','data-cw-nsfw',nsfwGroups)+'</section><section id="cw-npcOptions" class="cw-section"><div class="cw-section-head"><strong>关系人物</strong><small id="cw-npcCount">已选 0 项</small></div>'+npcGroups.map(([title,items],i)=>npcRow(['家庭','社会','情感','敌对','其他'][i],items)).join('')+'</section></div><div id="cw-genRow"><button type="button" id="cw-gen" class="menu_button cw-main">一键生成</button></div><p id="cw-status" aria-live="polite"></p><div id="cw-resultBox" hidden><label id="cw-outNameWrap">角色姓名（可编辑）<input id="cw-outName" class="text_pole"></label><label>生成结果（可直接编辑）<textarea id="cw-result" class="text_pole" rows="12"></textarea></label><label id="cw-refineLabel" for="cw-refine">补充或润色意见<textarea id="cw-refine" rows="3" class="text_pole" placeholder="其他内容不变，增加……"></textarea></label><div class="cw-grid" id="cw-refineTools"><button id="cw-refineBtn" type="button" class="menu_button">继续完善</button><button id="cw-undo" type="button" class="menu_button">撤销上次生成</button><button id="cw-diff" type="button" class="menu_button">查看修改前</button><button id="cw-copy" type="button" class="menu_button">复制</button></div><details id="cw-beforeBox" hidden><summary>修改前原文</summary><textarea id="cw-before" readonly rows="7" class="text_pole"></textarea></details><button type="button" id="cw-apply" class="menu_button cw-main">应用到当前编辑框</button></div><details id="cw-rawBox" hidden><summary>原始响应（排错）</summary><textarea id="cw-raw" readonly rows="4" class="text_pole"></textarea></details></div>';
 const body=dialog.querySelector('.cw-body');dialog.insertBefore(el('tabs')||dialog.querySelector('#cw-tabs'),body);
 const nav=document.createElement('div');nav.className='cw-work-nav';nav.innerHTML='<button type="button" class="cw-nav-active">人设</button><button type="button" data-cw-jump="greeting">开场白</button><button type="button" data-cw-jump="world">生成世界书</button>';dialog.insertBefore(nav,dialog.querySelector('#cw-tabs'));
 nav.querySelector('[data-cw-jump="greeting"]').onclick=()=>{if(busy)return;cwPersistProfile();dialog.close();void openGreeting();};
 nav.querySelector('[data-cw-jump="world"]').onclick=()=>{if(busy)return;cwPersistProfile();const source=cwWorldSource();void jumpToWorld(source,()=>dialog.close());};
 genAnchor=document.createComment('cw-greeting-generate-position');dialog.querySelector('#cw-genRow').before(genAnchor);
 const refineRow=document.createElement('div');refineRow.id='cw-refineRow';refineRow.hidden=true;dialog.querySelector('#cw-refineLabel').after(refineRow);
 const tabs=document.createElement('div');tabs.id='cw-resultTabs';tabs.className='cw-tabs';tabs.innerHTML='<button type="button" id="cw-resultPersonalTab" class="menu_button">Char · 个人</button><button type="button" id="cw-resultNpcTab" class="menu_button">NPC · 关系人物</button>';const empty=document.createElement('div');empty.id='cw-resultEmpty';empty.textContent='尚无生成结果';
 const post=document.createElement('div');post.id='cw-post';post.hidden=true;const postScroll=document.createElement('div');postScroll.id='cw-postScroll';const actions=document.createElement('div');actions.id='cw-resultActions';actions.hidden=true;postScroll.append(tabs,empty);post.append(postScroll,actions);dialog.append(post);
 document.body.append(dialog);
 dialog.addEventListener('input',e=>{if(e.target.id==='cw-request'||e.target.id==='cw-result')cwRefreshFlow();if(dialog.open&&target==='profile'&&!busy)cwPersistProfile();});
 dialog.addEventListener('change',()=>{if(dialog.open&&target==='profile'&&!busy)cwPersistProfile();});
 dialog.addEventListener('close',()=>{if(target==='profile')cwPersistProfile();});
 window.addEventListener('pagehide',()=>{if(dialog.open&&target==='profile')cwPersistProfile();});
 document.addEventListener('visibilitychange',()=>{if(document.hidden&&dialog.open&&target==='profile')cwPersistProfile();});
 if(typeof ResizeObserver==='function'){let width=0;const observer=new ResizeObserver(()=>{if(width!==body.clientWidth){width=body.clientWidth;cwRefreshFlow();}});observer.observe(body);}
 const refreshAction=()=>{if(dialog.open&&target==='profile')requestAnimationFrame(()=>pwActionContrast(dialog,'#cw-gen,#cw-refineBtn'));};
 const themeObserver=new MutationObserver(refreshAction);themeObserver.observe(document.documentElement,{attributes:true,attributeFilter:['class','style','data-theme']});themeObserver.observe(document.body,{attributes:true,attributeFilter:['class','style','data-theme']});themeObserver.observe(document.head,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['href','media','disabled','class']});
 dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
 el('close').onclick=()=>{if(!busy){cwPersistProfile();dialog.close();}};
 el('useWorld').onchange=()=>{el('worldBox').hidden=!el('useWorld').checked;if(el('useWorld').checked)void listWorlds();};
 el('personalTab').onclick=()=>switchPane('personal');el('npcTab').onclick=()=>switchPane('npc');dialog.addEventListener('change',e=>{if(e.target.matches('[data-cw-relation]'))countNpc();});
 el('resultPersonalTab').onclick=()=>switchResultPane('personal');el('resultNpcTab').onclick=()=>switchResultPane('npc');
 el('gen').onclick=()=>void generate('create');el('refineBtn').onclick=()=>void generate('refine');
 el('undo').onclick=()=>{if(target==='profile'){storePane();const d=drafts[resultPane];if(d.undo===null){status('没有上一版本。');return;}d.result=d.undo;d.undo=null;if(resultPane==='personal')d.name=profileName(d.result)||read('character_name_pole');renderPane();cwPersistProfile();status('已撤销。');return;}if(undo===null){status('没有上一版本。');return;}el('result').value=undo;undo=null;if(target==='profile')el('outName').value=profileName(el('result').value)||read('character_name_pole');status('已撤销。');};
 el('diff').onclick=()=>{el('before').value=target==='profile'?(drafts[resultPane].undo??(resultPane==='personal'?original:'')):(undo??original);el('beforeBox').hidden=false;el('beforeBox').open=true;};
 el('copy').onclick=async()=>{try{await navigator.clipboard.writeText(el('result').value);status('已复制。');}catch{el('result').select();status('请长按复制。');}};
 el('apply').onclick=()=>{
  if(target==='profile'&&resultPane==='npc')return;
  if(busy||identity()!==origin){status('当前编辑对象已改变，请重新打开。');return;}
  const field=target==='profile'?'description_textarea':'firstmessage_textarea';const text=el('result').value.trim();if(!text){status('结果为空。');return;}
  if(read(field)!==original||target==='greeting'&&read('description_textarea')!==originDescription){status('原编辑内容已变化；请复制结果后重新打开，避免覆盖。');return;}
  if(read(field)&&!confirm('确认将结果替换到当前编辑框？'))return;
  try{if(target==='profile'&&!read('character_name_pole').trim()&&el('outName').value.trim())writeNative('character_name_pole',el('outName').value.trim());writeNative(field,text);if(target==='profile'){origin=identity();original=read(field);originDescription=read('description_textarea');profileDraftKey=cwEditorDraftKey();cwPersistProfile();status('个人档案已填入；NPC 档案仍可切换查看及复制。');}else dialog.close();globalThis.toastr?.success('已填入编辑框，请通过酒馆原生方式保存。');}catch(e){status(e.message);}
 };
}

/* Independent greeting overlay; never toggles native drawers, body scroll or modal state. */
let greetingOverlay=null;
const greetingDraftCache=new Map();
async function greetingEditor(){
 const st=await import('/script.js');
 const form=$id('form_create');
 if(!form||!$id('firstmessage_textarea'))throw Error('请先打开角色编辑页。');
 const creating=form.getAttribute('actiontype')==='createcharacter'||st.menu_type==='create';
 const id=globalThis.jQuery?.('.open_alternate_greetings')?.data('chid')??ctx()?.characterId;
 const card=creating?null:st.characters?.[id];
 if(!creating&&!card?.avatar)throw Error('无法识别当前编辑的角色。');
 if(creating&&!st.create_save)throw Error('当前酒馆版本不支持读取新建角色的备用开场白。');
 return {st,creating,id,card,key:creating?'new:'+read('character_name_pole'):'card:'+card.avatar,avatar:card?.avatar,first:read('firstmessage_textarea'),alts:[...(creating?st.create_save.alternate_greetings??[]:card.data?.alternate_greetings??[])].map(String)};
}
function greetingSlots(editor){return [editor.first,...editor.alts];}
function greetingReferenceOptions(slots,index){return slots.map((text,i)=>({index:i,text:String(text??'')})).filter(x=>x.index!==index&&x.text.trim());}
function greetingNext(slots){const i=slots.findIndex(x=>!String(x).trim());return i<0?slots.length:i;}
function greetingDraft(slots,index,text){
 if(!Number.isInteger(index)||index<0||index>slots.length)throw Error('开场白位置无效。');
 if(!text.trim())throw Error('结果为空，无法保存。');
 const out=slots.slice();out[index]=text;return out;
}
async function greetingPresetManager(){return (await import('/scripts/preset-manager.js')).getPresetManager('openai');}
async function greetingPresetOptions(){
 const names=new Set();
 try{const m=await greetingPresetManager();for(const n of m.getAllPresets())if(n)names.add(String(n));}catch{}
 return [...names];
}
function greetingPresetText(p){
 if(!p)return '';
 const order=Array.isArray(p.prompt_order)?p.prompt_order.find(x=>x.character_id===100001)?.order??p.prompt_order.find(x=>Array.isArray(x.order))?.order:undefined;
 const prompts=Array.isArray(p.prompts)?p.prompts:[];
 const items=Array.isArray(order)?order.map(o=>{const x=prompts.find(z=>(z.identifier??z.id)===o.identifier);return x?{...x,enabled:o.enabled}:null;}).filter(Boolean):prompts;
 const selected=items.filter(x=>x.enabled===true&&x.role==='system'&&typeof x.content==='string'&&!x.marker).map(x=>x.content.trim()).filter(Boolean);
 if(selected.length)return selected.join('\n\n');
 if(!prompts.length&&typeof p.main_prompt==='string')return p.main_prompt.trim();
 return '';
}
async function greetingPresetReference(value){
 if(value==='none')return '';
 let p;
 const name=value==='current'?'in_use':value.slice(5);
 if(globalThis.TavernHelper?.getPreset){try{p=await globalThis.TavernHelper.getPreset(name);}catch{}}
 if(!p){const m=await greetingPresetManager();p=m.getPresetSettings(value==='current'?m.getSelectedPresetName():name);}
 const text=greetingPresetText(p);
 if(!text)throw Error('所选预设没有可读取的已启用系统提示词，请检查预设或选择不引用预设。');
 return text;
}
async function saveGreetingNative(editor,index,text,expected){
 const live=await greetingEditor();
 if(live.key!==editor.key)throw Error('当前角色已改变，未写入。');
 if(JSON.stringify(greetingSlots(live))!==JSON.stringify(expected))throw Error('原生开场白已变化，请关闭后重新打开，避免覆盖。');
 const slots=greetingDraft(expected,index,text);
 if(live.creating){
  live.st.create_save.first_message=slots[0]??'';
  live.st.create_save.alternate_greetings=slots.slice(1);
  if(index===0)writeNative('firstmessage_textarea',slots[0]);
  return {slots,created:false};
 }
 const headers=live.st.getRequestHeaders?.()??ctx()?.getRequestHeaders?.();
 if(!headers)throw Error('无法获取酒馆保存接口。');
 const update=index===0?{avatar:live.avatar,first_mes:slots[0],data:{first_mes:slots[0]}}:{avatar:live.avatar,data:{alternate_greetings:slots.slice(1)}};
 const response=await fetch('/api/characters/merge-attributes',{method:'POST',headers,body:JSON.stringify(update)});
 if(!response.ok)throw Error('原生角色保存失败（'+response.status+'），草稿保留。');
 const check=await fetch('/api/characters/get',{method:'POST',headers,body:JSON.stringify({avatar_url:live.avatar})});
 if(!check.ok)throw Error('服务器已接受保存，但无法核对结果，请重新打开检查。');
 const saved=await check.json();
 const actual=[String(saved.first_mes??saved.data?.first_mes??''),...(saved.data?.alternate_greetings??[]).map(String)];
 if(JSON.stringify(actual)!==JSON.stringify(slots))throw Error('保存后的开场白与预期不一致，请重新打开检查。');
 // Refresh only fields belonging to greetings; do not reload drawers or clear current chat.
 const current=live.st.characters?.[live.id];
 if(current?.avatar===live.avatar){current.first_mes=actual[0];current.data??={};current.data.first_mes=actual[0];current.data.alternate_greetings=actual.slice(1);}
 const still=await greetingEditor();
 if(still.key===live.key&&index===0)$id('firstmessage_textarea').value=actual[0];
 return {slots:actual,created:true};
}
function cwGreetingViewport(v,win){
 const width=Math.max(1,Number(v?.width)||win.innerWidth||document.documentElement.clientWidth);
 const height=Math.max(1,Number(v?.height)||win.innerHeight||document.documentElement.clientHeight);
 return {width,height,left:Number(v?.offsetLeft)||0,top:Number(v?.offsetTop)||0};
}
function mountGreetingOverlay(root){
 // Mount outside body so theme transforms/overflow on body cannot reposition the overlay.
 document.documentElement.append(root);
 const vv=window.visualViewport;
 const fit=()=>{
  const p=cwGreetingViewport(vv,window);
  for(const [key,val] of Object.entries(p))root.style.setProperty(key,Math.round(val)+'px','important');
  root.style.setProperty('--cwg-panel-height',Math.max(1,Math.floor(p.height*.86))+'px');
 };
 fit();
 window.addEventListener('resize',fit);
 vv?.addEventListener('resize',fit);vv?.addEventListener('scroll',fit);
 return ()=>{window.removeEventListener('resize',fit);vv?.removeEventListener('resize',fit);vv?.removeEventListener('scroll',fit);};
}

async function openGreeting(){
 if(busy||greetingOverlay)return;
 let editor;try{editor=await greetingEditor();}catch(e){globalThis.toastr?.error(e.message);return;}
 if(greetingOverlay)return;
 const root=document.createElement('div');root.id='cwg-overlay';cwShieldDrawerEvents(root);
 root.innerHTML='<div class="cwg-panel" role="dialog" aria-label="Char 开场白生成器" aria-modal="true"><header class="cwg-head"><strong>Char 开场白生成器</strong><button type="button" data-g="close" class="cwg-btn cwg-close" aria-label="关闭">关闭</button></header><div class="cw-work-nav"><button type="button" data-g="profileJump">人设</button><button type="button" class="cw-nav-active">开场白</button><button type="button" data-g="worldJump">生成世界书</button></div><div class="cwg-body"><section class="cwg-section"><div class="cwg-label">开场白设定</div><label>选择开场白<select data-g="slot"></select></label><label>关联预设<select data-g="preset"><option value="current">当前酒馆预设</option><option value="none">不引用预设</option></select></label><label>你的想法<textarea data-g="request" rows="4" placeholder="描述开场情境、关系、视角、文风或其他要求……"></textarea></label><details><summary>参考资料（选填）</summary><label class="cwg-check"><input type="checkbox" data-g="user">参考当前 User</label><label class="cwg-check"><input type="checkbox" data-g="world">参考指定世界书</label><input data-g="worldName" list="cwg-worlds" placeholder="输入世界书名称" hidden><datalist id="cwg-worlds"></datalist><label class="cwg-check"><input type="checkbox" data-g="greetingRef">参考指定开场白</label><select data-g="greetingRefSlot" aria-label="选择参考开场白" hidden></select></details></section><button type="button" data-g="gen" class="cwg-btn cwg-main"><i class="fa-solid fa-wand-magic-sparkles"></i> 生成</button><section class="cwg-section"><div class="cwg-label" data-g="resultTitle">生成结果</div><textarea data-g="result" placeholder="生成结果将在这里显示，可直接修改。"></textarea><div class="cwg-refine"><textarea data-g="refine" rows="2" placeholder="输入润色意见……"></textarea><button type="button" class="cwg-btn cwg-main" data-g="polish">润色</button></div><div class="cwg-actions"><button type="button" class="cwg-btn" data-g="undo">撤销</button><button type="button" class="cwg-btn" data-g="copy">复制</button><button type="button" class="cwg-btn cwg-main" data-g="save">保存开场白</button><button type="button" class="cwg-btn cwg-main" data-g="next">下一个</button></div><p data-g="status" aria-live="polite"></p></section></div></div>';
 greetingOverlay=root;const releaseViewport=mountGreetingOverlay(root);
 const q=k=>root.querySelector('[data-g="'+k+'"]'), note=s=>q('status').textContent=s;
 let slots=greetingSlots(editor),index=greetingNext(slots),running=false;
 let saved=cwDraftRead('greeting',editor.key);
 const entries=Array.isArray(saved?.work)?saved.work.filter(x=>Array.isArray(x)&&Number.isInteger(x[0])&&x[0]>=0&&x[1]&&typeof x[1].result==='string'):[];
 const work=new Map(entries);
 if(Number.isInteger(saved?.index)&&saved.index>=0&&saved.index<=slots.length)index=saved.index;
 let preset=saved?.preset??'current';
 const cache=()=>cwDraftWrite('greeting',editor.key,{baseline:JSON.stringify(slots),work:[...work.entries()],index,preset:q('preset').value,refs:{user:q('user').checked,world:q('world').checked,worldName:q('worldName').value}});
 function remember(){const old=work.get(index)??{};work.set(index,{...old,request:q('request').value,result:q('result').value,refine:q('refine').value,undo:old.undo??null,greetingRef:q('greetingRef').checked,greetingRefSlot:q('greetingRefSlot').value});cache();}
 function draw(){
  q('slot').replaceChildren();
  const count=Math.max(1,slots.length+(slots.every(x=>String(x).trim())?1:0),index+1);
  for(let i=0;i<count;i++){const o=document.createElement('option');o.value=String(i);o.textContent='开场白 '+(i+1)+(slots[i]?.trim()?' · 已保存':' · 未保存');q('slot').append(o);}
  q('slot').value=String(index);
  const d=work.get(index);q('request').value=d?.request??'';q('result').value=d?.result??slots[index]??'';q('refine').value=d?.refine??'';
  q('resultTitle').textContent='开场白 '+(index+1)+' · 生成结果';
  drawGreetingReference(d);
  q('result').scrollTop=0;
 }
 function drawGreetingReference(d){
  const select=q('greetingRefSlot');select.replaceChildren();
  const placeholder=document.createElement('option');placeholder.value='';placeholder.textContent='请选择已保存的开场白';select.append(placeholder);
  for(const item of greetingReferenceOptions(slots,index)){const option=document.createElement('option');option.value=String(item.index);option.textContent='开场白 '+(item.index+1)+' · 已保存';select.append(option);}
  q('greetingRef').checked=Boolean(d?.greetingRef);select.hidden=!q('greetingRef').checked;
  select.value=[...select.options].some(o=>o.value===String(d?.greetingRefSlot??''))?String(d?.greetingRefSlot??''):'';
 }
 function setRunning(v){running=v;root.querySelectorAll('button,select,input,textarea').forEach(n=>n.disabled=v);}
 const flush=()=>{if(root.isConnected)remember();};
 const onHidden=()=>{if(document.hidden)flush();};window.addEventListener('pagehide',flush);document.addEventListener('visibilitychange',onHidden);
 function close(){if(running)return;remember();releaseViewport();root.remove();greetingOverlay=null;document.removeEventListener('keydown',escape);window.removeEventListener('pagehide',flush);document.removeEventListener('visibilitychange',onHidden);}
 function escape(e){if(e.key==='Escape'&&!running){e.preventDefault();e.stopPropagation();close();}}
 document.addEventListener('keydown',escape);
 q('close').onclick=close;
 q('profileJump').onclick=()=>{if(running)return;close();open('profile');};
 q('worldJump').onclick=()=>{if(running)return;remember();const source=cwWorldSource({editor,index,slots,work});void jumpToWorld(source,close);};
 q('slot').onchange=()=>{const next=Number(q('slot').value);remember();index=next;draw();cache();note('');};
 function previousGreeting(){if(running||index===0)return;remember();index-=1;draw();cache();note('');}
 // Only a deliberate horizontal gesture navigates. Preserve vertical scrolling
 // and native gestures on editable controls.
 const swipeSurface=root.querySelector('.cwg-panel');
 let gesture=null;
 function swipeDirection(dx,dy,elapsed){return Math.abs(dx)>=65&&Math.abs(dx)>=Math.abs(dy)*1.6&&elapsed<=1000?Math.sign(dx):0;}
 swipeSurface.addEventListener('touchstart',e=>{
  gesture=null;
  if(running||e.touches.length!==1||e.target.closest('textarea,input,select,button,[contenteditable],summary,label'))return;
  const t=e.touches[0];
  gesture={id:t.identifier,x:t.clientX,y:t.clientY,time:Date.now()};
 },{passive:true});
 swipeSurface.addEventListener('touchmove',e=>{
  if(!gesture)return;
  if(e.touches.length!==1){gesture=null;return;}
  const t=e.touches[0],dx=t.clientX-gesture.x,dy=t.clientY-gesture.y;
  if(Math.abs(dy)>14&&Math.abs(dy)>Math.abs(dx)*1.1)gesture=null;
 },{passive:true});
 swipeSurface.addEventListener('touchcancel',()=>{gesture=null;},{passive:true});
 swipeSurface.addEventListener('touchend',e=>{
  const start=gesture;gesture=null;
  if(!start||running||e.touches.length)return;
  const t=Array.from(e.changedTouches).find(x=>x.identifier===start.id);
  if(!t)return;const direction=swipeDirection(t.clientX-start.x,t.clientY-start.y,Date.now()-start.time);if(!direction)return;
  if(e.cancelable)e.preventDefault();
  if(direction>0)previousGreeting();else nextGreeting();
 },{passive:false});
 function nextGreeting(){if(running)return;if(index>=slots.length){note('当前是最后一条未保存的开场白，请先保存再进入下一条。');return;}remember();index+=1;draw();cache();note('');}
 q('next').onclick=nextGreeting;
 q('greetingRef').onchange=()=>{q('greetingRefSlot').hidden=!q('greetingRef').checked;remember();};
 q('greetingRefSlot').onchange=remember;
 q('preset').onchange=cache;
 root.addEventListener('input',e=>{if(['request','result','refine','worldName'].includes(e.target.dataset.g))remember();});
 q('user').onchange=cache;
 q('world').onchange=async()=>{q('worldName').hidden=!q('world').checked;cache();if(q('world').checked){try{const w=await import('/scripts/world-info.js');const list=$id('cwg-worlds');if(list)list.replaceChildren(...(w.world_names??[]).map(n=>{const o=document.createElement('option');o.value=n;return o;}));}catch{}}};
 async function generateGreeting(mode){
  if(running)return;
  remember();const prior=q('result').value;
  if(mode==='refine'&&(!prior.trim()||!q('refine').value.trim())){note('请先填写结果和润色意见。');return;}
  const profile=profileRef();if(!profile.trim()){note('请先填写当前角色人设。');return;}
  const selected=q('preset').value,reqText=q(mode==='refine'?'refine':'request').value.trim();
  const useUser=q('user').checked,useWorld=q('world').checked,worldName=q('worldName').value.trim(),useGreetingRef=q('greetingRef').checked,refSlot=q('greetingRefSlot').value;
  setRunning(true);note(mode==='refine'?'正在润色……':'正在生成……');
  try{
   const live=await greetingEditor();if(live.key!==editor.key)throw Error('当前角色已改变。');
   const refs={};
   if(useGreetingRef){const reference=greetingReferenceOptions(greetingSlots(live),index).find(x=>String(x.index)===refSlot);if(!reference)throw Error('请选择有效的已保存开场白作为参考。');refs.greeting={number:reference.index+1,text:reference.text};}if(useUser){refs.user=read('persona_description')||ctx()?.powerUserSettings?.persona_description;if(!refs.user)throw Error('当前 User 没有人设。');}
   if(useWorld){if(!worldName)throw Error('请选择世界书。');const w=await import('/scripts/world-info.js');const book=await w.loadWorldInfo(worldName);refs.world=Object.values(book?.entries??{}).filter(e=>e&&e.disable!==true&&e.enabled!==false&&e.content).map(e=>e.content).join('\n\n');if(!refs.world)throw Error('没有可用的世界书条目。');}
   const style=await greetingPresetReference(selected);
   const req=buildRequest({target:'greeting',mode,request:reqText,previous:prior,sceneBrief:q('request').value,styleReference:style,charProfile:profile,useUser,useWorld,useGreetingRef},refs);
   const raw=await request(req);
   const result=extractResult(raw,false);
   if((await greetingEditor()).key!==editor.key)throw Error('角色已变化，未覆盖草稿。');
   const d=work.get(index)??{};work.set(index,{...d,undo:prior,result,refine:''});
   q('result').value=result;q('result').scrollTop=0;q('refine').value='';remember();note('生成完成，核对后保存。');
  }catch(e){note('生成失败：'+(e.message??e));}finally{setRunning(false);}
 }
 q('gen').onclick=()=>void generateGreeting('create');q('polish').onclick=()=>void generateGreeting('refine');
 q('undo').onclick=()=>{const d=work.get(index);if(d?.undo==null){note('没有上一版本。');return;}q('result').value=d.undo;d.undo=null;remember();note('已撤销。');};
 q('copy').onclick=async()=>{try{await navigator.clipboard.writeText(q('result').value);note('已复制。');}catch{q('result').select();note('请长按复制。');}};
 q('save').onclick=async()=>{
  if(running)return;remember();const text=q('result').value.trim();if(!text){note('结果为空。');return;}
  if(slots[index]?.trim()&&slots[index]!==text&&!confirm('替换开场白 '+(index+1)+'？'))return;
  setRunning(true);try{const n=index+1;const r=await saveGreetingNative(editor,index,text,slots);slots=r.slots;work.set(index,{...work.get(index),result:slots[index],refine:''});draw();cache();note(r.created?'开场白 '+n+' 已保存至角色卡。':'开场白 '+n+' 已加入新建角色，请最后通过酒馆原生保存角色。');}catch(e){note('保存失败：'+e.message);}finally{setRunning(false);}
 };
 q('user').checked=Boolean(saved?.refs?.user);q('world').checked=Boolean(saved?.refs?.world);q('worldName').value=saved?.refs?.worldName||'';q('worldName').hidden=!q('world').checked;
 draw();note(saved?'已恢复本地草稿。'+(saved.baseline!==JSON.stringify(slots)?' 原生开场白曾变化，保存前请核对。':''):'自动读取当前编辑中的 Char，不读取聊天历史。');
 pwActionContrast(root,'.cwg-main');
 try{for(const n of await greetingPresetOptions()){const o=document.createElement('option');o.value='name:'+n;o.textContent=n;q('preset').append(o);}if([...q('preset').options].some(o=>o.value===preset))q('preset').value=preset;else if(preset.startsWith('name:')){const o=document.createElement('option');o.value=preset;o.textContent=preset.slice(5)+'（当前未找到）';q('preset').append(o);q('preset').value=preset;}}catch{}
}


/* Native world-info editor integration. No separate modal or global activation. */
let cwWorldJumping=false,cwWorldPanel=null,cwWorldSourceActive=null;
function cwWorldSource(greeting=null){
 const key=greeting?.editor.key||cwEditorDraftKey();
 const cached=cwDraftRead('profile',key);
 const p=cached?.drafts;
 const live=target==='profile'&&profileDraftKey===key&&dialog?.open?drafts:p;
 const cardName=read('character_name_pole').trim();
 const name=String(live?.personal?.name||cardName||profileName(live?.personal?.result??'')||'').trim();
 const source={key,name,cardName,personal:live?.personal?.result||profileRef(),npc:live?.npc?.result||'',greetings:[],currentGreeting:greeting?.index??null,from:greeting?'greeting':'profile'};
 const stored=cwDraftRead('greeting',key);
 const editor=greeting?.editor;
 const id=globalThis.jQuery?.('.open_alternate_greetings')?.data('chid')??ctx()?.characterId;
 const native=editor?greeting.slots:[read('firstmessage_textarea'),...(ctx()?.characters?.[id]?.data?.alternate_greetings??[])];
 const work=greeting?.work??new Map(Array.isArray(stored?.work)?stored.work:[]);
 const max=Math.max(native.length,...[...work.keys()].filter(Number.isInteger).map(i=>i+1),0);
 for(let i=0;i<max;i++){const draft=work.get(i)?.result;const text=String(draft||native[i]||'').trim();if(text)source.greetings.push({index:i,text,draft:Boolean(draft&&draft!==native[i])});}
 return source;
}
async function cwWorldHeaders(){const st=await import('/script.js');const h=st.getRequestHeaders?.()??ctx()?.getRequestHeaders?.();if(!h)throw Error('无法获取酒馆接口。');return h;}
async function cwWorldRead(name){
 const response=await fetch('/api/worldinfo/get',{method:'POST',headers:await cwWorldHeaders(),body:JSON.stringify({name}),cache:'no-cache'});
 if(!response.ok)throw Error('读取世界书失败（'+response.status+'）。');
 const data=await response.json();if(!data?.entries||typeof data.entries!=='object')throw Error('世界书数据无效。');return data;
}
function cwNativeWorldName(){const select=$id('world_editor_select');return select?.value!==''?select?.selectedOptions?.[0]?.textContent?.trim()||'':'';}
async function cwOpenNativeWorld(w,name){
 if(typeof w.openWorldInfoEditor==='function')w.openWorldInfoEditor(name);
 else{const icon=$id('WIDrawerIcon');if(!$id('WorldInfo')?.classList.contains('openDrawer'))icon?.click();const select=$id('world_editor_select');if(!select)throw Error('找不到原生世界书编辑器。');const opt=[...select.options].find(x=>x.textContent.trim()===name);if(!opt)throw Error('世界书未出现在原生列表中。');select.value=opt.value;select.dispatchEvent(new Event('change',{bubbles:true}));}
 if(cwNativeWorldName()!==name)throw Error('原生世界书选择未成功，请手动选择 '+name+'。');
}
async function jumpToWorld(source,close){
 if(cwWorldJumping)return;
 if(!source.name){globalThis.toastr?.warning('请先填写或生成人物姓名。');return;}
 cwWorldJumping=true;
 try{
  const w=await import('/scripts/world-info.js');
  if(typeof w.createNewWorldInfo!=='function'||typeof w.updateWorldInfoList!=='function')throw Error('当前酒馆版本不支持原生世界书创建接口。');
  await w.updateWorldInfoList();
  const names=[...(w.world_names??[])];
  const linked=cwDraftRead('worldLink',source.key);
  let name=linked?.name&&names.includes(linked.name)?linked.name:'';
  if(!name){
   name=cwWorldName(source.name,names);
   if(!await w.createNewWorldInfo(name,{interactive:false}))throw Error('未能创建世界书。');
   await w.updateWorldInfoList();
   if(!(w.world_names??[]).includes(name))throw Error('世界书创建结果未确认。');
   await cwWorldRead(name);
   cwDraftWrite('worldLink',source.key,{name});
  }
  // Preserve an existing primary link rather than replacing it silently.
  const current=read('character_world');let linkNote='';
  if(!current||current===name){
   if(current!==name&&typeof w.charUpdatePrimaryWorld==='function'){
    // New character stays a native creation draft. Existing card only updates its world link.
    const ed=await greetingEditor();
    if(ed.key!==source.key)throw Error('编辑角色已变化，世界书已创建但未关联。');
    if(ed.creating){await w.charUpdatePrimaryWorld(name);linkNote='已关联新建角色，保存角色卡后生效。';}
    else{
     const res=await fetch('/api/characters/merge-attributes',{method:'POST',headers:await cwWorldHeaders(),body:JSON.stringify({avatar:ed.avatar,data:{extensions:{world:name}}})});
     if(!res.ok)throw Error('世界书已创建，但关联角色失败（'+res.status+'）。');
     const check=await fetch('/api/characters/get',{method:'POST',headers:await cwWorldHeaders(),body:JSON.stringify({avatar_url:ed.avatar})});
     if(!check.ok||(await check.json()).data?.extensions?.world!==name)throw Error('世界书已创建，但角色关联未能核对。');
     const card=ed.st.characters?.[ed.id];if(card?.avatar===ed.avatar){card.data??={};card.data.extensions??={};card.data.extensions.world=name;}
     $id('character_world').value=name;w.setWorldInfoButtonClass?.(ed.id,true);
     linkNote='已关联当前角色。';
    }
   }else linkNote=current===name?'已关联当前角色。':'请在角色卡中关联此世界书。';
  }else linkNote='角色已有主世界书「'+current+'」，未替换；请按需关联新书。';
  cwWorldSourceActive={...source,nameOfBook:name,linkNote};
  close();
  await cwOpenNativeWorld(w,name);
  mountWorldGenerator();
  if(cwWorldPanel){cwWorldPanel.dispatchEvent(new Event('cw-world-sync'));cwWorldPanel.scrollIntoView({block:'nearest'});}
 }catch(e){globalThis.toastr?.error(e.message??String(e));}finally{cwWorldJumping=false;}
}
function mountWorldGenerator(){
 const popup=$id('world_popup'),select=$id('world_editor_select');if(!popup||!select)return;
 if($id('cw-world-generator'))return;
 const root=document.createElement('section');root.id='cw-world-generator';
 root.innerHTML='<div class="cw-wi-head"><strong>世界书生成器</strong><button type="button" data-w="toggle">展开</button></div><div data-w="panel" hidden><div class="cw-work-nav"><button type="button" data-w="profile">人设</button><button type="button" data-w="greeting">开场白</button><button type="button" class="cw-nav-active">世界书</button></div><small data-w="book"></small><div class="cw-wi-label">生成范围</div><div data-w="categories" class="cw-wi-categories"></div><textarea data-w="request" rows="3" placeholder="描述想补充的世界书内容……"></textarea><details open><summary>参考资料</summary><label><input type="checkbox" data-w="personal" checked> 当前 Char 人设</label><label><input type="checkbox" data-w="npc" checked> NPC 档案</label><label><input type="checkbox" data-w="greetingRef"> 指定开场白</label><select data-w="greetingSlot" hidden></select><label><input type="checkbox" data-w="existing"> 现有世界书</label></details><button type="button" class="cw-wi-main" data-w="gen">生成条目</button><div data-w="results"></div><div class="cw-wi-refine"><textarea data-w="refine" rows="2" placeholder="补充或润色选中条目……"></textarea><button type="button" class="cw-wi-main" data-w="polish">润色</button></div><button type="button" class="cw-wi-main" data-w="save">保存选中条目</button><small data-w="status" aria-live="polite"></small></div>';
 popup.insertBefore(root,$id('world_popup_entries_list')||null);cwWorldPanel=root;
 const q=k=>root.querySelector('[data-w="'+k+'"]');const note=s=>q('status').textContent=s;
 let book='',entries=[],source=null,running=false;
 const categories=q('categories');
 for(const title of cwWorldCategories){const label=document.createElement('label');const check=document.createElement('input');check.type='checkbox';check.value=title;const span=document.createElement('span');span.textContent=title;label.append(check,span);categories.append(label);}
 function selectedCategories(){return [...categories.querySelectorAll('input:checked')].map(x=>x.value);}
 function persist(){if(!book)return;cwDraftWrite('world',book,{entries,request:q('request').value,refine:q('refine').value,categories:selectedCategories(),personal:q('personal').checked,npc:q('npc').checked,greetingRef:q('greetingRef').checked,greetingSlot:q('greetingSlot').value,existing:q('existing').checked});}
 function draw(){
  const target=q('results');target.replaceChildren();
  for(const [i,item] of entries.entries()){
   const box=document.createElement('div');box.className='cw-wi-entry';
   const head=document.createElement('div');head.className='cw-wi-entry-head';
   const check=document.createElement('input');check.type='checkbox';check.checked=item.selected!==false;check.setAttribute('aria-label','选择条目 '+(i+1));check.onchange=()=>{item.selected=check.checked;persist();};
   const name=document.createElement('input');name.value=item.name;name.placeholder='条目名称';name.oninput=()=>{item.name=name.value;persist();};
   const del=document.createElement('button');del.type='button';del.textContent='删除';del.onclick=()=>{if(running)return;entries.splice(i,1);draw();persist();};head.append(check,name,del);
   const keys=document.createElement('input');keys.value=item.keys.join('、');keys.placeholder='触发关键词（用顿号或逗号分隔）';keys.oninput=()=>{item.keys=keys.value.split(/[、,，\n]+/).map(x=>x.trim()).filter(Boolean);persist();};
   const text=document.createElement('textarea');text.value=item.content;text.rows=4;text.placeholder='条目正文';text.oninput=()=>{item.content=text.value;persist();};box.append(head,keys,text);target.append(box);
  }
 }
 function sync(){
  if(running)return;
  const name=cwNativeWorldName();
  const newSource=cwWorldSourceActive?.nameOfBook===name?cwWorldSourceActive:null;
  if(name===book&&source===newSource&&book)return;
  if(book)persist();
  book=name;source=newSource;
  const saved=book?cwDraftRead('world',book):null;
  entries=Array.isArray(saved?.entries)?saved.entries.filter(x=>x&&Array.isArray(x.keys)&&typeof x.content==='string'):[];q('request').value=saved?.request||'';q('refine').value=saved?.refine||'';
  for(const check of categories.querySelectorAll('input'))check.checked=Boolean(saved?.categories?.includes(check.value));
  q('personal').checked=saved?.personal??Boolean(source?.personal);q('personal').disabled=!source?.personal;
  q('npc').checked=saved?.npc??Boolean(source?.npc);q('npc').disabled=!source?.npc;
  q('existing').checked=Boolean(saved?.existing);
  q('greetingSlot').replaceChildren(new Option('请选择开场白',''));
  for(const item of source?.greetings??[])q('greetingSlot').append(new Option('开场白 '+(item.index+1)+(item.draft?' · 草稿':''),String(item.index)));
  q('greetingRef').disabled=!source?.greetings?.length;q('greetingRef').checked=saved?.greetingRef??Boolean(source?.greetings?.some(x=>x.index===source.currentGreeting));q('greetingSlot').hidden=!q('greetingRef').checked;
  q('greetingSlot').value=saved?.greetingSlot??String(source?.currentGreeting??'');
  q('book').textContent=book?'保存至：'+book+(source?.linkNote?' · '+source.linkNote:''):'请先选择世界书。';
  q('profile').disabled=!source;q('greeting').disabled=!source;
  draw();note('');if(source){q('panel').hidden=false;q('toggle').textContent='收起';}
 }
 function lock(v){running=v;for(const n of q('panel').querySelectorAll('button,input,select,textarea'))n.disabled=v;if(!v){q('personal').disabled=!source?.personal;q('npc').disabled=!source?.npc;q('greetingRef').disabled=!source?.greetings?.length;q('profile').disabled=!source;q('greeting').disabled=!source;}}
 q('toggle').onclick=()=>{q('panel').hidden=!q('panel').hidden;q('toggle').textContent=q('panel').hidden?'展开':'收起';sync();};
 root.addEventListener('input',persist);root.addEventListener('change',persist);q('greetingRef').onchange=()=>{q('greetingSlot').hidden=!q('greetingRef').checked;persist();};
 select.addEventListener('change',sync);
 root.addEventListener('cw-world-sync',sync);
 async function returnTo(kind){
  if(running||!source)return;
  if(cwEditorDraftKey()!==source.key){note('当前角色已变化，请从对应角色编辑页重新进入。');return;}
  persist();
  const drawer=$id('rm_ch_create_block')?.closest('.drawer-content');const toggle=drawer?.closest('.drawer')?.querySelector('.drawer-toggle');
  if(drawer&&!drawer.classList.contains('openDrawer'))toggle?.click();
  if(kind==='profile')open('profile');else void openGreeting();
 }
 q('profile').onclick=()=>void returnTo('profile');q('greeting').onclick=()=>void returnTo('greeting');
 async function generateWorld(mode){
  if(running)return;sync();if(!book){note('请先选择世界书。');return;}
  const selected=entries.filter(x=>x.selected!==false);
  const requestText=q(mode==='refine'?'refine':'request').value.trim();
  if(mode==='refine'&&(!selected.length||!requestText)){note('请选择条目并输入润色意见。');return;}
  if(mode==='create'&&!selectedCategories().length&&!requestText){note('请选择生成范围或输入要求。');return;}
  const targetBook=book,refs={};lock(true);note('正在生成……');
  try{
   if(q('personal').checked&&source?.personal)refs.personal=source.personal;if(q('npc').checked&&source?.npc)refs.npc=source.npc;
   if(q('greetingRef').checked){const item=source?.greetings?.find(x=>String(x.index)===q('greetingSlot').value);if(!item)throw Error('请选择参考开场白。');refs.greeting={number:item.index+1,text:item.text};}
   if(q('existing').checked){const d=await cwWorldRead(book);refs.existing=Object.values(d.entries).map(x=>({name:x.comment,keys:x.key,content:x.content}));}
   const req=cwBuildWorldRequest({mode,request:requestText,categories:selectedCategories(),references:refs,previous:mode==='refine'?selected:undefined});
   const output=cwParseWorldEntries(await request(req));
   if(mode==='refine'){const first=entries.findIndex(x=>x.selected!==false);entries=entries.filter(x=>x.selected===false);entries.splice(Math.max(0,first),0,...output);}
   else entries.push(...output);
   q('refine').value='';draw();persist();note('生成完成，请核对条目后保存。');
  }catch(e){note('生成失败：'+e.message);}finally{lock(false);if(cwNativeWorldName()!==targetBook)sync();}
 }
 q('gen').onclick=()=>void generateWorld('create');q('polish').onclick=()=>void generateWorld('refine');
 q('save').onclick=async()=>{
  if(running||!book)return;
  const selected=entries.filter(x=>x.selected!==false);if(!selected.length){note('请选择需要保存的条目。');return;}
  const targetBook=book;lock(true);
  try{
   const w=await import('/scripts/world-info.js');const server=await cwWorldRead(book);
   const cached=await w.loadWorldInfo(book);
   if(cached&&JSON.stringify(cached.entries)!==JSON.stringify(server.entries))throw Error('原生世界书有尚未同步的编辑，请稍后再保存。');
   const data=structuredClone(server);const canonical=x=>String(x??'').trim().normalize('NFKC').toLowerCase();
   const names=new Set(Object.values(data.entries).map(x=>canonical(x.comment)));const added=[],skipped=[];
   for(const item of selected){const name=item.name.trim(),content=item.content.trim(),keys=[...new Set(item.keys.map(x=>x.trim()).filter(Boolean))];if(!name||!content||!keys.length)throw Error('每个条目必须有名称、关键词和正文。');
    if(names.has(canonical(name))){skipped.push(name);continue;}
    const entry=w.createWorldInfoEntry(book,data);if(!entry)throw Error('无法分配条目编号。');Object.assign(entry,{comment:name,key:keys,content,addMemo:true});names.add(canonical(name));added.push({item,uid:entry.uid,content,name,keys});
   }
   if(!added.length){note('没有新增条目；同名条目已跳过。');return;}
   await w.saveWorldInfo(book,data,true);
   const checked=await cwWorldRead(book);for(const a of added){const e=checked.entries[a.uid];if(e?.comment!==a.name||e?.content!==a.content||JSON.stringify(e?.key)!==JSON.stringify(a.keys))throw Error('保存结果未核对成功，草稿保留，请检查原生世界书。');}
   entries=entries.filter(x=>!added.some(a=>a.item===x));draw();persist();
   if(cwNativeWorldName()===book)await w.showWorldEditor(book);
   note('已保存 '+added.length+' 条'+(skipped.length?'；同名跳过 '+skipped.length+' 条':'')+'。');
  }catch(e){note('保存失败：'+e.message);}finally{lock(false);if(cwNativeWorldName()!==targetBook)sync();}
 };
 sync();
}

function mountButtons(){
 mountWorldGenerator();
 for(const [field,kind,label] of [['description_textarea','profile','生成人设'],['firstmessage_textarea','greeting','生成开场白']]){
  if($id('cw-entry-'+kind))continue;
  const area=$id(field),header=area?.previousElementSibling,host=header?.querySelector('.flex-container.alignitemscenter')||header;if(!area||!host||!area.closest('#rm_ch_create_block'))continue;
  const b=document.createElement('button');b.id='cw-entry-'+kind;b.type='button';b.className='menu_button menu_button_icon cw-entry fa-solid fa-wand-magic-sparkles';b.title=label;b.setAttribute('aria-label',label);cwShieldDrawerEvents(b);b.onclick=e=>{e.preventDefault();e.stopPropagation();if(kind==='greeting')void openGreeting();else open(kind);};host.append(b);
 }
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mountButtons,{once:true});else mountButtons();
const obs=new MutationObserver(()=>mountButtons());obs.observe(document.body??document.documentElement,{childList:true,subtree:true});
