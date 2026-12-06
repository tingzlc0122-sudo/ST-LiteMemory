import {relationGroups,bodyGroups,nsfwGroups,buildRequest,extractResult,profileName} from './core.mjs';
const $id=id=>document.getElementById(id);
const ctx=()=>globalThis.SillyTavern?.getContext?.();
const read=id=>String($id(id)?.value??'');
const identity=()=>JSON.stringify([ctx()?.characterId??null,ctx()?.chatId??null,$id('form_create')?.getAttribute('actiontype'),read('avatar_url_pole'),read('character_name_pole')]);
let dialog,busy=false,target='profile',origin='',original='',originDescription='',undo=null;
const el=k=>$id('cw-'+k);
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
 const prev=el('result').value;
 const o={target,mode,request:el(mode==='refine'?'refine':'request').value.trim(),previous:prev,name:read('character_name_pole').trim(),charProfile:profileRef(),useUser:el('useUser').checked,useWorld:el('useWorld').checked,relations:[...dialog.querySelectorAll('[data-cw-relation]:checked')].map(x=>x.value),body:[...dialog.querySelectorAll('[data-cw-body]:checked')].map(x=>x.value),nsfw:[...dialog.querySelectorAll('[data-cw-nsfw]:checked')].map(x=>x.value)};
 const refs={};setBusy(true);status('正在生成，请勿切换角色。');
 try{
  if(o.useUser){refs.user=read('persona_description')||ctx()?.powerUserSettings?.persona_description;if(!refs.user)throw Error('当前User没有人设。');}
  if(o.useWorld)refs.world=await worldRef();
  const raw=await request(buildRequest(o,refs));
  el('raw').value=String(raw??'');el('rawBox').hidden=false;
  const result=extractResult(raw,target==='profile');
  if(identity()!==origin){status('角色已切换，结果保留在原始响应中，不会写入。');return;}
  undo=prev;el('result').value=result;el('resultBox').hidden=false;
  if(target==='profile')el('outName').value=profileName(result)||read('character_name_pole');
  status('生成完成。核对后应用，或继续修改。');
 }catch(e){status('生成失败：'+(e?.message??e));}finally{setBusy(false);}
}
function open(kind){
 if(busy)return;
 if(!dialog)mountDialog();
 target=kind;origin=identity();original=read(kind==='profile'?'description_textarea':'firstmessage_textarea');originDescription=read('description_textarea');undo=null;
 el('title').textContent=kind==='profile'?'Char 人设生成器':'Char 开场白生成器';
 el('request').value='';el('refine').value='';el('result').value=original;el('resultBox').hidden=!original;el('raw').value='';el('rawBox').hidden=true;el('extensions').hidden=kind!=='profile';el('outNameWrap').hidden=kind!=='profile';el('outName').value=read('character_name_pole');el('useUser').checked=false;el('useWorld').checked=false;el('worldBox').hidden=true;el('worldName').value='';dialog.querySelectorAll('[data-cw-relation],[data-cw-body],[data-cw-nsfw]').forEach(x=>x.checked=false);
 status(kind==='profile'?'通用模式 · 默认不参考当前User及世界书。':'自动读取当前编辑中的Char，不读取聊天历史。');
 dialog.showModal();
}
function mountDialog(){
 dialog=document.createElement('dialog');dialog.id='cw-dialog';
 dialog.innerHTML='<div class="cw-top"><strong id="cw-title"></strong><button type="button" id="cw-close" class="menu_button">关闭</button></div><div class="cw-body"><label>你的想法<textarea id="cw-request" class="text_pole" rows="4" placeholder="直接描述想要的人物或开场，留空可自由创作。"></textarea></label><details><summary>参考资料（选填）</summary><label class="cw-check"><input id="cw-useUser" type="checkbox">参考当前 User</label><label class="cw-check"><input id="cw-useWorld" type="checkbox">参考指定世界书</label><div id="cw-worldBox" hidden><input id="cw-worldName" class="text_pole" list="cw-worldList" placeholder="输入准确世界书文件名"><datalist id="cw-worldList"></datalist></div></details><details id="cw-extensions"><summary>人设扩展（选填）</summary><div class="cw-grid">'+relationGroups.map(t=>'<label class="cw-check"><input type="checkbox" data-cw-relation value="'+t+'">'+t+'</label>').join('')+'</div><details><summary>身体设定</summary><div class="cw-grid">'+bodyGroups.map(t=>'<label class="cw-check"><input type="checkbox" data-cw-body value="'+t+'">'+t+'</label>').join('')+'</div></details><details><summary>NSFW</summary><div class="cw-grid">'+nsfwGroups.map(t=>'<label class="cw-check"><input type="checkbox" data-cw-nsfw value="'+t+'">'+t+'</label>').join('')+'</div></details></details><button type="button" id="cw-gen" class="menu_button cw-main">一键生成</button><p id="cw-status" aria-live="polite"></p><div id="cw-resultBox" hidden><label id="cw-outNameWrap">角色姓名（可编辑）<input id="cw-outName" class="text_pole"></label><label>生成结果（可直接编辑）<textarea id="cw-result" class="text_pole" rows="12"></textarea></label><label>补充或润色意见<textarea id="cw-refine" rows="3" class="text_pole" placeholder="其他内容不变，增加……"></textarea></label><div class="cw-grid"><button id="cw-refineBtn" type="button" class="menu_button">继续完善</button><button id="cw-undo" type="button" class="menu_button">撤销上次生成</button><button id="cw-diff" type="button" class="menu_button">查看修改前</button><button id="cw-copy" type="button" class="menu_button">复制</button></div><details id="cw-beforeBox" hidden><summary>修改前原文</summary><textarea id="cw-before" readonly rows="7" class="text_pole"></textarea></details><button type="button" id="cw-apply" class="menu_button cw-main">应用到当前编辑框</button></div><details id="cw-rawBox" hidden><summary>原始响应（排错）</summary><textarea id="cw-raw" readonly rows="4" class="text_pole"></textarea></details></div>';
 document.body.append(dialog);
 dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
 el('close').onclick=()=>{if(!busy)dialog.close();};
 el('useWorld').onchange=()=>{el('worldBox').hidden=!el('useWorld').checked;if(el('useWorld').checked)void listWorlds();};
 el('gen').onclick=()=>void generate('create');el('refineBtn').onclick=()=>void generate('refine');
 el('undo').onclick=()=>{if(undo===null){status('没有上一版本。');return;}el('result').value=undo;undo=null;if(target==='profile')el('outName').value=profileName(el('result').value)||read('character_name_pole');status('已撤销。');};
 el('diff').onclick=()=>{el('before').value=undo??original;el('beforeBox').hidden=false;el('beforeBox').open=true;};
 el('copy').onclick=async()=>{try{await navigator.clipboard.writeText(el('result').value);status('已复制。');}catch{el('result').select();status('请长按复制。');}};
 el('apply').onclick=()=>{
  if(busy||identity()!==origin){status('当前编辑对象已改变，请重新打开。');return;}
  const field=target==='profile'?'description_textarea':'firstmessage_textarea';const text=el('result').value.trim();if(!text){status('结果为空。');return;}
  if(read(field)!==original||target==='greeting'&&read('description_textarea')!==originDescription){status('原编辑内容已变化；请复制结果后重新打开，避免覆盖。');return;}
  if(read(field)&&!confirm('确认将结果替换到当前编辑框？'))return;
  try{if(target==='profile'&&!read('character_name_pole').trim()&&el('outName').value.trim())writeNative('character_name_pole',el('outName').value.trim());writeNative(field,text);dialog.close();globalThis.toastr?.success('已填入编辑框，请通过酒馆原生方式保存。');}catch(e){status(e.message);}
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
