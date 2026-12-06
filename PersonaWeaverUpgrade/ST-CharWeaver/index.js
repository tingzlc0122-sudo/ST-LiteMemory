import {npcGroups,bodyGroups,nsfwGroups,buildRequest,buildJointRequest,buildJointRevision,splitJointRevision,splitJoint,extractResult,profileName} from './core.mjs';
const $id=id=>document.getElementById(id);
const ctx=()=>globalThis.SillyTavern?.getContext?.();
const read=id=>String($id(id)?.value??'');
const identity=()=>JSON.stringify([ctx()?.characterId??null,ctx()?.chatId??null,$id('form_create')?.getAttribute('actiontype'),read('avatar_url_pole'),read('character_name_pole')]);
let dialog,busy=false,target='profile',origin='',original='',originDescription='',undo=null;
const el=k=>$id('cw-'+k);
let pane='personal',resultPane='personal',drafts=null,lastProfile=null,genAnchor=null;
const blank=()=>({request:'',result:'',refine:'',undo:null});
function storePane(){if(target!=='profile'||!drafts)return;drafts[pane].request=el('request').value;drafts[resultPane].result=el('result').value;if(resultPane==='personal')drafts.personal.name=el('outName').value;}
function renderSettings(){if(target!=='profile'||!drafts)return;const npc=pane==='npc';el('personalTab').classList.toggle('cw-active',!npc);el('npcTab').classList.toggle('cw-active',npc);el('personalOptions').hidden=npc;el('npcOptions').hidden=!npc;el('requestLabel').textContent=npc?'补充要求':'个人设定';el('request').placeholder=npc?'例如：父母都是医生……':'描述人物身份、性格、外貌、经历……';el('request').value=drafts[pane].request;cwRefreshFlow();}
function chooseVisibleResult(mode,results){
 const other=mode==='npc'?'personal':'npc';
 return !String(results[mode]||'').trim()&&String(results[other]||'').trim()?other:mode;
}
function renderResult(){if(target!=='profile'||!drafts)return;const d=drafts[resultPane],npc=resultPane==='npc';for(const [id,active] of [['resultPersonalTab',!npc],['resultNpcTab',npc]]){el(id).classList.toggle('cw-active',active);el(id).setAttribute('aria-pressed',String(active));}el('result').value=d.result;el('result').scrollTop=0;el('resultBox').hidden=!d.result;el('resultActions').hidden=!d.result;el('resultActions').dataset.mode=resultPane;el('resultEmpty').hidden=Boolean(d.result);el('outNameWrap').hidden=npc;el('apply').hidden=npc;el('outName').value=drafts.personal.name||'';el('beforeBox').hidden=true;cwRefreshFlow();}
function renderPane(){renderSettings();renderResult();}
function switchPane(next){if(busy||target!=='profile'||pane===next)return;storePane();pane=next;renderSettings();}
function switchResultPane(next){if(busy||target!=='profile'||resultPane===next)return;storePane();resultPane=next;renderResult();}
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
 if(target==='profile')storePane();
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
   renderPane();requestAnimationFrame(()=>{pwActionContrast(dialog,'#cw-gen,#cw-refineBtn');el('resultTabs').scrollIntoView({block:'nearest'});});
  }else{undo=prev;el('result').value=result;el('resultBox').hidden=false;}
  status(target==='profile'?(drafts.personal.result&&drafts.npc.result?'个人与 NPC 档案已生成':drafts.personal.result?'个人档案已生成，本次无 NPC 档案':drafts.npc.result?'NPC 档案已生成，本次无个人档案':'生成完成，无可显示档案'):'生成完成。核对后应用，或继续修改。');
 }catch(e){if(target==='profile'&&el('raw').value)el('rawBox').open=true;status('生成失败：'+(e?.message??e));}finally{setBusy(false);if(target==='profile'&&mode==='create')el('gen').innerHTML='<i class="fa-solid fa-wand-magic-sparkles"></i> 生成';}
}
function open(kind){
 if(busy)return;
 if(!dialog)mountDialog();
 if(target==='profile'&&drafts){storePane();lastProfile={id:origin,drafts,pane,resultPane,description:original,sharedRefine:el('refine').value,selected:[...dialog.querySelectorAll('[data-cw-relation]:checked,[data-cw-body]:checked,[data-cw-nsfw]:checked')].map(x=>[x.hasAttribute('data-cw-relation')?'relation':x.hasAttribute('data-cw-body')?'body':'nsfw',x.value])};}
 target=kind;origin=identity();original=read(kind==='profile'?'description_textarea':'firstmessage_textarea');originDescription=read('description_textarea');undo=null;
 el('title').textContent=kind==='profile'?'Char 人设生成器':'Char 开场白生成器';
 el('request').value='';el('refine').value='';el('result').value=original;el('resultBox').hidden=!original;el('raw').value='';el('rawBox').hidden=true;el('rawBox').open=false;el('extensions').hidden=kind!=='profile';el('outNameWrap').hidden=kind!=='profile';el('outName').value=read('character_name_pole');el('useUser').checked=false;el('useWorld').checked=false;el('worldBox').hidden=true;el('worldName').value='';dialog.querySelectorAll('[data-cw-relation],[data-cw-body],[data-cw-nsfw]').forEach(x=>x.checked=false);
 dialog.classList.toggle('cw-profile-mode',kind==='profile');
 const refineRow=el('refineRow');
 if(kind==='profile'){refineRow.hidden=false;refineRow.append(el('refine'),el('refineBtn'));el('refineBtn').textContent='润色';}else{el('refineLabel').append(el('refine'));el('refineTools').prepend(el('refineBtn'));el('refineBtn').textContent='继续完善';refineRow.hidden=true;}
 const post=el('post'),scroll=el('postScroll'),body=dialog.querySelector('.cw-body'),actions=el('resultActions');
 if(kind==='profile'){post.hidden=false;genAnchor.after(el('genRow'));el('genRow').after(post);scroll.append(el('status'),el('resultTabs'),el('resultEmpty'),el('resultBox'));actions.append(el('refineTools'),el('apply'));post.append(refineRow,actions,el('beforeBox'),el('rawBox'));el('refineLabel').hidden=true;el('undo').textContent='撤销';el('diff').textContent='对比';el('copy').textContent='复制';el('apply').textContent='应用人设';el('undo').title='撤销上次生成';el('diff').title='查看修改前';el('apply').title='应用到当前编辑框';}
 else{genAnchor.after(el('genRow'));body.append(el('status'),el('resultBox'),el('rawBox'));el('resultBox').append(el('refineTools'),el('beforeBox'),el('apply'));el('refineLabel').after(refineRow);el('refineLabel').hidden=false;post.hidden=true;el('undo').textContent='撤销上次生成';el('diff').textContent='查看修改前';el('apply').textContent='应用到当前编辑框';}
 el('tabs').hidden=kind!=='profile';el('gen').innerHTML=kind==='profile'?'<i class="fa-solid fa-wand-magic-sparkles"></i> 生成':'一键生成';el('genRow').classList.toggle('cw-joint-gen',kind==='profile');el('apply').hidden=false;el('beforeBox').hidden=true;el('requestLabel').textContent='你的想法';
 if(kind==='profile'){const restore=lastProfile?.id===origin&&lastProfile.description===original;drafts=restore?lastProfile.drafts:{personal:{...blank(),result:original,name:read('character_name_pole')},npc:blank()};pane=restore?lastProfile.pane:'personal';resultPane=restore?(lastProfile.resultPane||pane):'personal';if(restore)el('refine').value=lastProfile.sharedRefine||'';if(restore)for(const [k,v] of lastProfile.selected)for(const input of dialog.querySelectorAll('[data-cw-'+k+']'))if(input.value===v)input.checked=true;renderPane();countNpc();}else{drafts=null;pane='personal';resultPane='personal';}
 status(kind==='profile'?'通用模式 · 默认不参考当前User及世界书。':'自动读取当前编辑中的Char，不读取聊天历史。');
 dialog.showModal();
 if(kind==='profile')cwRefreshFlow();
 if(kind==='profile')requestAnimationFrame(()=>pwActionContrast(dialog,'#cw-gen,#cw-refineBtn'));
}
function mountDialog(){
 dialog=document.createElement('dialog');dialog.id='cw-dialog';
 dialog.innerHTML='<div class="cw-top"><strong id="cw-title"></strong><button type="button" id="cw-close" class="menu_button">关闭</button></div><div class="cw-body"><div id="cw-tabs" class="cw-tabs" hidden><button id="cw-personalTab" type="button" class="menu_button">Char · 个人</button><button id="cw-npcTab" type="button" class="menu_button">NPC · 关系人物</button></div><label><span id="cw-requestLabel">你的想法</span><textarea id="cw-request" class="text_pole" rows="4" placeholder="直接描述想要的人物或开场，留空可自由创作。"></textarea></label><details><summary>参考资料（选填）</summary><label class="cw-check"><input id="cw-useUser" type="checkbox">参考当前 User</label><label class="cw-check"><input id="cw-useWorld" type="checkbox">参考指定世界书</label><div id="cw-worldBox" hidden><input id="cw-worldName" class="text_pole" list="cw-worldList" placeholder="输入准确世界书文件名"><datalist id="cw-worldList"></datalist></div></details><div id="cw-extensions"><section id="cw-personalOptions" class="cw-section"><strong>个人扩展</strong>'+chipGroup('身体设定','data-cw-body',bodyGroups)+chipGroup('NSFW','data-cw-nsfw',nsfwGroups)+'</section><section id="cw-npcOptions" class="cw-section"><div class="cw-section-head"><strong>关系人物</strong><small id="cw-npcCount">已选 0 项</small></div>'+npcGroups.map(([title,items],i)=>npcRow(['家庭','社会','情感','敌对','其他'][i],items)).join('')+'</section></div><div id="cw-genRow"><button type="button" id="cw-gen" class="menu_button cw-main">一键生成</button></div><p id="cw-status" aria-live="polite"></p><div id="cw-resultBox" hidden><label id="cw-outNameWrap">角色姓名（可编辑）<input id="cw-outName" class="text_pole"></label><label>生成结果（可直接编辑）<textarea id="cw-result" class="text_pole" rows="12"></textarea></label><label id="cw-refineLabel" for="cw-refine">补充或润色意见<textarea id="cw-refine" rows="3" class="text_pole" placeholder="其他内容不变，增加……"></textarea></label><div class="cw-grid" id="cw-refineTools"><button id="cw-refineBtn" type="button" class="menu_button">继续完善</button><button id="cw-undo" type="button" class="menu_button">撤销上次生成</button><button id="cw-diff" type="button" class="menu_button">查看修改前</button><button id="cw-copy" type="button" class="menu_button">复制</button></div><details id="cw-beforeBox" hidden><summary>修改前原文</summary><textarea id="cw-before" readonly rows="7" class="text_pole"></textarea></details><button type="button" id="cw-apply" class="menu_button cw-main">应用到当前编辑框</button></div><details id="cw-rawBox" hidden><summary>原始响应（排错）</summary><textarea id="cw-raw" readonly rows="4" class="text_pole"></textarea></details></div>';
 const body=dialog.querySelector('.cw-body');dialog.insertBefore(el('tabs')||dialog.querySelector('#cw-tabs'),body);
 genAnchor=document.createComment('cw-greeting-generate-position');dialog.querySelector('#cw-genRow').before(genAnchor);
 const refineRow=document.createElement('div');refineRow.id='cw-refineRow';refineRow.hidden=true;dialog.querySelector('#cw-refineLabel').after(refineRow);
 const tabs=document.createElement('div');tabs.id='cw-resultTabs';tabs.className='cw-tabs';tabs.innerHTML='<button type="button" id="cw-resultPersonalTab" class="menu_button">Char · 个人</button><button type="button" id="cw-resultNpcTab" class="menu_button">NPC · 关系人物</button>';const empty=document.createElement('div');empty.id='cw-resultEmpty';empty.textContent='尚无生成结果';
 const post=document.createElement('div');post.id='cw-post';post.hidden=true;const postScroll=document.createElement('div');postScroll.id='cw-postScroll';const actions=document.createElement('div');actions.id='cw-resultActions';actions.hidden=true;postScroll.append(tabs,empty);post.append(postScroll,actions);dialog.append(post);
 document.body.append(dialog);
 dialog.addEventListener('input',e=>{if(e.target.id==='cw-request'||e.target.id==='cw-result')cwRefreshFlow();});
 if(typeof ResizeObserver==='function'){let width=0;const observer=new ResizeObserver(()=>{if(width!==body.clientWidth){width=body.clientWidth;cwRefreshFlow();}});observer.observe(body);}
 const refreshAction=()=>{if(dialog.open&&target==='profile')requestAnimationFrame(()=>pwActionContrast(dialog,'#cw-gen,#cw-refineBtn'));};
 const themeObserver=new MutationObserver(refreshAction);themeObserver.observe(document.documentElement,{attributes:true,attributeFilter:['class','style','data-theme']});themeObserver.observe(document.body,{attributes:true,attributeFilter:['class','style','data-theme']});themeObserver.observe(document.head,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['href','media','disabled','class']});
 dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
 el('close').onclick=()=>{if(!busy)dialog.close();};
 el('useWorld').onchange=()=>{el('worldBox').hidden=!el('useWorld').checked;if(el('useWorld').checked)void listWorlds();};
 el('personalTab').onclick=()=>switchPane('personal');el('npcTab').onclick=()=>switchPane('npc');dialog.addEventListener('change',e=>{if(e.target.matches('[data-cw-relation]'))countNpc();});
 el('resultPersonalTab').onclick=()=>switchResultPane('personal');el('resultNpcTab').onclick=()=>switchResultPane('npc');
 el('gen').onclick=()=>void generate('create');el('refineBtn').onclick=()=>void generate('refine');
 el('undo').onclick=()=>{if(target==='profile'){storePane();const d=drafts[resultPane];if(d.undo===null){status('没有上一版本。');return;}d.result=d.undo;d.undo=null;if(resultPane==='personal')d.name=profileName(d.result)||read('character_name_pole');renderPane();status('已撤销。');return;}if(undo===null){status('没有上一版本。');return;}el('result').value=undo;undo=null;if(target==='profile')el('outName').value=profileName(el('result').value)||read('character_name_pole');status('已撤销。');};
 el('diff').onclick=()=>{el('before').value=target==='profile'?(drafts[resultPane].undo??(resultPane==='personal'?original:'')):(undo??original);el('beforeBox').hidden=false;el('beforeBox').open=true;};
 el('copy').onclick=async()=>{try{await navigator.clipboard.writeText(el('result').value);status('已复制。');}catch{el('result').select();status('请长按复制。');}};
 el('apply').onclick=()=>{
  if(target==='profile'&&resultPane==='npc')return;
  if(busy||identity()!==origin){status('当前编辑对象已改变，请重新打开。');return;}
  const field=target==='profile'?'description_textarea':'firstmessage_textarea';const text=el('result').value.trim();if(!text){status('结果为空。');return;}
  if(read(field)!==original||target==='greeting'&&read('description_textarea')!==originDescription){status('原编辑内容已变化；请复制结果后重新打开，避免覆盖。');return;}
  if(read(field)&&!confirm('确认将结果替换到当前编辑框？'))return;
  try{if(target==='profile'&&!read('character_name_pole').trim()&&el('outName').value.trim())writeNative('character_name_pole',el('outName').value.trim());writeNative(field,text);if(target==='profile'){origin=identity();original=read(field);originDescription=read('description_textarea');storePane();status('个人档案已填入；NPC 档案仍可切换查看及复制。');}else dialog.close();globalThis.toastr?.success('已填入编辑框，请通过酒馆原生方式保存。');}catch(e){status(e.message);}
 };
}
function mountButtons(){
 for(const [field,kind,label] of [['description_textarea','profile','生成人设'],['firstmessage_textarea','greeting','生成开场白']]){
  if($id('cw-entry-'+kind))continue;
  const area=$id(field),header=area?.previousElementSibling,host=header?.querySelector('.flex-container.alignitemscenter')||header;if(!area||!host||!area.closest('#rm_ch_create_block'))continue;
  const b=document.createElement('button');b.id='cw-entry-'+kind;b.type='button';b.className='menu_button menu_button_icon cw-entry fa-solid fa-wand-magic-sparkles';b.title=label;b.setAttribute('aria-label',label);b.onclick=e=>{e.preventDefault();e.stopPropagation();open(kind);};host.append(b);
 }
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mountButtons,{once:true});else mountButtons();
const obs=new MutationObserver(()=>mountButtons());obs.observe(document.body??document.documentElement,{childList:true,subtree:true});
