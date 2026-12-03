import {KEY, DEFAULTS, SYSTEM_PROMPT, planBatch, fingerprint, parseSummary, renderArchive, renderBatch, validateArchive, countRounds, autoDue} from './core.mjs';
const ctx=()=>globalThis.SillyTavern.getContext();
const empty=()=>({version:1,auto:false,batches:[],notes:'',roundStart:0,pendingSweep:false});
const settings=()=>{const c=ctx();const cfg=c.extensionSettings[KEY]??=structuredClone(DEFAULTS);if(cfg.revision!==2){cfg.keep=10;cfg.revision=2;}return cfg;};
const state=(c=ctx())=>c.chatMetadata[KEY]??=empty();
const current=(c)=>{const d=ctx();return !!c.chatId&&c.chatId===d.chatId&&c.chatMetadata===d.chatMetadata;};
const service=c=>c.ConnectionManagerRequestService;
function profiles(c=ctx()) {try{return service(c)?.getSupportedProfiles()?.filter(p=>c.CONNECT_API_MAP?.[p.api]?.selected==='openai')??[];}catch{return [];}}
function refreshProfiles(){const el=$id('profile');if(!el)return;const cfg=settings();el.replaceChildren(new Option('请选择总结连接配置',''),new Option('明确使用当前正文模型（可能较贵）','__current__'));for(const p of profiles())el.add(new Option(`${p.name??p.id} · ${p.model??''}`,p.id));if(cfg.profileId&&!Array.from(el.options).some(o=>o.value===cfg.profileId))el.add(new Option('已选配置不可用，请重新选择',cfg.profileId));el.value=cfg.profileId??'';}
async function requestSummary(c,cfg,input){
    if(!cfg.profileId)throw new Error('请先选择总结连接配置，避免误用高价正文模型。');
    if(cfg.profileId==='__current__'&&String(cfg.summaryModel??'').trim())throw new Error('指定模型 ID 需要先选择已保存的连接配置。未调用正文模型。');
    if(cfg.profileId==='__current__')return c.generateRaw({systemPrompt:SYSTEM_PROMPT,prompt:input,responseLength:cfg.responseTokens});
    const p=profiles(c).find(p=>p.id===cfg.profileId);
    if(!p)throw new Error('总结连接配置不可用，未调用正文模型，也未隐藏原文。');
    const model=String(cfg.summaryModel??'').trim();
    const res=await service(c).sendRequest(p.id,[{role:'system',content:SYSTEM_PROMPT},{role:'user',content:input}],cfg.responseTokens,{stream:false,extractData:true,includePreset:false,includeInstruct:false},model?{model}:{});
    if(typeof res?.content!=='string')throw new Error('总结 API 未返回正文。');
    return res.content;
}
const $id=id=>document.getElementById('lm_'+id);
let busy=false, generating=false, stop=false, epoch=0, timer, status='';
const toast=(kind,s)=>globalThis.toastr?.[kind]?.(s,'轻量剧情记忆');
const active=()=>generating||document.body?.dataset.generating==='true';
function setStatus(s){status=s;refresh();}
function syncDom(c,i){document.querySelector(`.mes[mesid="${i}"]`)?.setAttribute('is_system',String(!!c.chat[i]?.is_system));}
function inject(c=ctx()){
    const s=state(c);const text=c.chatId?renderArchive(s):'';
    // IN_CHAT (1), depth 12, SYSTEM (0); scan for world-info keywords.
    c.setExtensionPrompt(KEY,text?'【剧情记忆档案：仅作既往事实参考，最新原文优先。不得将角色推测视作事实或用户授权。】\n'+text:'',1,Math.min(settings().keep,Math.max(0,c.chat.filter(m=>!m.is_system).length)),true,0);
}
function refresh(){
    if(!$id('status'))return;
    const c=ctx(),s=state(c),cfg=settings(),p=planBatch(c.chat,cfg);
    $id('status').textContent=(c.chatId?`已归档 ${s.batches.reduce((n,b)=>n+b.refs.length,0)} 楼 · ${s.batches.length} 批 · 待归档 ${p.oldCount} 楼 · 摘要 ${renderArchive(s).length} 字符`:'请先打开一个聊天')+`\n距上次整理：${Math.min(10,countRounds(c.chat,s.roundStart??0))}/10 轮`+(status?'\n'+status:'');
    $id('auto').checked=s.auto===true;
    $id('preview').value=renderArchive(s);
    for(const k of ['one','all','undo','restore','saveNotes','auto','keep','batch','maxChars','responseTokens','profile','summaryModel','refreshProfiles'])$id(k).disabled=busy||!c.chatId;
    $id('stop').disabled=!busy;
}
async function save(c){if(!current(c))throw new Error('聊天已切换，取消当前操作');await c.saveChat();}
function restoreInMemory(c,s,keepNotes=true){
    for(let i=0;i<c.chat.length;i++){const m=c.chat[i];if(m?.extra?.[KEY]){delete m.extra[KEY];m.is_system=false;syncDom(c,i);}}
    const notes=keepNotes?s.notes:'';c.chatMetadata[KEY]={...empty(),notes};
    c.swipe?.refresh?.();inject(c);
}
async function check(c=ctx()){
    if(!c.chatId)return false;
    const s=state(c);
    if(validateArchive(c.chat,s))return true;
    restoreInMemory(c,s);await save(c);
    setStatus('检测到已归档历史被编辑、删除、换序或手动取消隐藏。已恢复本插件隐藏的原文，自动整理已暂停。请重新整理。');
    toast('warning','历史已变化，已恢复本插件隐藏的楼层。');return false;
}
async function summarizeOne(c){
    if(!current(c)||active()||stop)return false;
    if(!await check(c))return false;
    if(!current(c)||active()||stop)return false;
    const s=state(c),cfg=settings(),p=planBatch(c.chat,cfg);
    if(!p.rows.length){if(p.blocked)throw new Error(p.blocked);return false;}
    const rows=p.rows, requestEpoch=epoch;
    const oldScene=s.batches.at(-1)?.summary?.scene??[];
    const input=JSON.stringify({previous_scene_for_reference:oldScene,messages:rows.map(({i,name,role,text})=>({floor:i,name,role,text}))});
    setStatus(`正在整理第 ${rows[0].i}–${rows.at(-1).i} 楼（${rows.length} 楼）…`);
    const raw=await requestSummary(c,cfg,input);
    if(!current(c)||epoch!==requestEpoch||active()||stop){setStatus('聊天或生成状态发生变化，本批未隐藏。');return false;}
    if(!validateArchive(c.chat,s)||rows.some(r=>!c.chat[r.i]||c.chat[r.i].is_system||fingerprint(c.chat[r.i])!==r.hash))throw new Error('生成期间历史发生变化，本批未隐藏。');
    const summary=parseSummary(raw,rows);
    const b={id:`${Date.now()}_${Math.random().toString(36).slice(2)}`,refs:rows.map(({i,hash})=>({i,hash})),summary};
    if(renderBatch(b).length>=rows.reduce((n,r)=>n+String(c.chat[r.i].mes??'').length,0))throw new Error('本批摘要未比原文短，未隐藏；可增加每批楼层或检查摘要。');
    // Save summary and the hide markers together in the same chat file.
    s.batches.push(b);
    for(const r of b.refs){const m=c.chat[r.i];m.extra??={};m.extra[KEY]=b.id;m.is_system=true;syncDom(c,r.i);}
    c.swipe?.refresh?.();inject(c);
    try{await save(c);}catch(e){
        if(current(c)){s.batches.pop();for(const r of b.refs){const m=c.chat[r.i];if(m?.extra?.[KEY]===b.id){delete m.extra[KEY];m.is_system=false;syncDom(c,r.i);}}inject(c);}
        throw e;
    }
    setStatus(`本批已归档 ${rows.length} 楼。`);return true;
}
async function run(all=false,automatic=false){
    const c=ctx();if(busy||active()||!c.chatId)return;
    busy=true;stop=false;refresh();
    try{
        let count=0;
        if(all){state(c).pendingSweep=true;await save(c);}
        do{
            if(!current(c)||stop||active())break;
            if(!await summarizeOne(c))break;
            count++;
        }while(all&&!stop&&current(c));
        if(current(c)&&!stop&&!active()&&planBatch(c.chat,settings()).oldCount===0){const s=state(c);s.roundStart=c.chat.length;s.pendingSweep=false;await save(c);}
        if(current(c)&&count)toast('success',`完成 ${count} 批归档，原始楼层未删除。`);
    }catch(e){
        if(current(c)){state(c).auto=false;await save(c).catch(()=>{});setStatus(String(e.message??e));}
        toast('warning',String(e.message??e));
    }finally{busy=false;refresh();}
}
function schedule(){clearTimeout(timer);timer=setTimeout(()=>{
    const c=ctx();if(busy||active()||!c.chatId||!state(c).auto)return;
    const p=planBatch(c.chat,settings());
    if(autoDue(c.chat,state(c),settings()))void run(true,true);
},1800);}
async function undo(){
    const c=ctx();if(busy||active()||!c.chatId)return;
    if(!await check(c)||!current(c))return;
    const s=state(c),b=s.batches.pop();if(!b)return;
    s.auto=false;
    for(const r of b.refs){const m=c.chat[r.i];if(m?.extra?.[KEY]===b.id){delete m.extra[KEY];m.is_system=false;syncDom(c,r.i);}}
    c.swipe?.refresh?.();inject(c);await save(c);setStatus('已撤销上一批，自动整理已暂停。');
}
async function restore(){
    const c=ctx();if(busy||active()||!c.chatId)return;
    if(!confirm('恢复本插件隐藏的全部楼层并清除自动摘要？手动补充记忆保留。'))return;
    restoreInMemory(c,state(c));await save(c);setStatus('已恢复全部本插件归档楼层。');
}
function bind(){
    if($id('status'))return;
    const host=document.getElementById('extensions_settings2')||document.getElementById('extensions_settings');if(!host)return;
    const panel=document.createElement('div');panel.className='lm-panel';panel.innerHTML=`<div class="inline-drawer">
  <div class="inline-drawer-toggle inline-drawer-header"><b>轻量剧情记忆 · LiteMemory</b><div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div></div>
  <div class="inline-drawer-content">
    <div class="lm-body">
      <section class="lm-section lm-overview">
        <div class="lm-heading"><strong>归档状态</strong><small>每10轮 · 保留10楼</small></div>
        <p id="lm_status" class="lm-status" aria-live="polite"></p>
        <label class="checkbox_label lm-switch" for="lm_auto"><input id="lm_auto" type="checkbox"><span>自动整理当前聊天</span></label>
      </section>
      <section class="lm-section">
        <div class="lm-heading"><strong>总结模型</strong><button type="button" id="lm_refreshProfiles" class="menu_button lm-compact"><i class="fa-solid fa-rotate" aria-hidden="true"></i> 刷新</button></div>
        <label class="lm-field" for="lm_profile"><span>连接配置</span><select id="lm_profile" class="text_pole"></select></label>
        <label class="lm-field" for="lm_summaryModel"><span>模型 ID <small>选填</small></span><input id="lm_summaryModel" class="text_pole" type="text" placeholder="留空使用配置中的模型"></label>
        <small class="lm-hint">复用已有 API，不切换正文模型。</small>
      </section>
      <section class="lm-section">
        <div class="lm-heading"><strong>手动归档</strong></div>
        <div class="lm-actions"><button type="button" id="lm_one" class="menu_button">整理一批</button><button type="button" id="lm_all" class="menu_button">整理全部</button><button type="button" id="lm_stop" class="menu_button lm-wide">停止后续整理</button></div>
      </section>
      <details class="lm-sub"><summary>记忆档案与补充</summary>
        <div class="lm-sub-body">
          <label class="lm-field" for="lm_preview"><span>已注入记忆 · 只读</span><textarea id="lm_preview" class="text_pole" rows="5" readonly></textarea></label>
          <label class="lm-field" for="lm_notes"><span>手动补充 / 更正</span><textarea id="lm_notes" class="text_pole" rows="3" placeholder="例如礼物、称呼、明确决定"></textarea></label>
          <button type="button" id="lm_saveNotes" class="menu_button lm-full">保存补充</button>
        </div>
      </details>
      <details class="lm-sub"><summary>高级参数</summary>
        <div class="lm-sub-body lm-grid">
          <label class="lm-field" for="lm_keep"><span>保留原文楼层</span><input id="lm_keep" class="text_pole" type="number" min="10" max="10" readonly></label>
          <label class="lm-field" for="lm_batch"><span>每批最多楼层</span><input id="lm_batch" class="text_pole" type="number" min="4" max="100"></label>
          <label class="lm-field" for="lm_maxChars"><span>单批字符上限</span><input id="lm_maxChars" class="text_pole" type="number" min="4000" max="100000" step="1000"></label>
          <label class="lm-field" for="lm_responseTokens"><span>摘要 Token 上限</span><input id="lm_responseTokens" class="text_pole" type="number" min="1000" max="12000" step="500"></label>
        </div>
      </details>
      <details class="lm-sub"><summary>撤销与恢复</summary>
        <div class="lm-sub-body"><div class="lm-actions"><button type="button" id="lm_undo" class="menu_button">撤销上一批</button><button type="button" id="lm_restore" class="menu_button">恢复全部</button></div><small class="lm-hint">仅隐藏原文，不删除。卸载前请恢复全部。</small></div>
      </details>
    </div>
  </div>
</div>`;
    host.append(panel);
    const cfg=settings();
    for(const k of Object.keys(DEFAULTS)){const el=$id(k);el.value=cfg[k];el.onchange=()=>{const n=Number(el.value);cfg[k]=Math.min(Number(el.max),Math.max(Number(el.min),Number.isFinite(n)?Math.round(n):DEFAULTS[k]));el.value=cfg[k];ctx().saveSettingsDebounced();inject();refresh();};}
    refreshProfiles();
    $id('profile').onchange=()=>{cfg.profileId=$id('profile').value;ctx().saveSettingsDebounced();};
    $id('summaryModel').value=cfg.summaryModel??'';
    $id('summaryModel').onchange=()=>{cfg.summaryModel=$id('summaryModel').value.trim();ctx().saveSettingsDebounced();};
    $id('refreshProfiles').onclick=refreshProfiles;
    $id('auto').onchange=async()=>{const c=ctx(),s=state(c);s.auto=$id('auto').checked;if(s.auto){s.roundStart=c.chat.length;s.pendingSweep=planBatch(c.chat,cfg).oldCount>0;}await save(c);refresh();if(s.auto)schedule();};
    $id('one').onclick=()=>void run();
    $id('all').onclick=()=>{if(confirm('分批整理所有可归档旧楼层？将产生多次主 API 调用，保留最近原文。'))void run(true);};
    $id('stop').onclick=()=>{stop=true;setStatus('已请求停止；当前 API 请求返回后将丢弃未提交的摘要。');};
    $id('undo').onclick=()=>void undo().catch(e=>toast('error',String(e)));
    $id('restore').onclick=()=>void restore().catch(e=>toast('error',String(e)));
    $id('saveNotes').onclick=async()=>{const c=ctx();state(c).notes=$id('notes').value;inject(c);await save(c);setStatus('补充记忆已保存。');};
    $id('notes').value=state().notes??'';refresh();
}
function init(){
    const c=ctx(),ev=c.eventTypes??c.event_types;
    if(!c.generateRaw||!c.setExtensionPrompt||!c.saveChat||!ev){toast('error','当前酒馆版本缺少所需扩展接口。');return;}
    const on=(k,fn)=>{if(ev[k])c.eventSource.on(ev[k],fn);};
    on('GENERATION_AFTER_COMMANDS',async()=>{const c=ctx();try{await check(c);if(current(c))inject(c);}catch(e){toast('error',String(e));}});
    on('GENERATION_STARTED',()=>{generating=true;epoch++;});
    on('GENERATION_ENDED',()=>{generating=false;refresh();schedule();});
    on('GENERATION_STOPPED',()=>{generating=false;epoch++;});
    on('CHAT_CHANGED',()=>{epoch++;clearTimeout(timer);generating=false;status='';bind();if($id('notes'))$id('notes').value=state().notes??'';void check().then(()=>{inject();refresh();schedule();}).catch(e=>toast('error',String(e)));});
    for(const k of ['MESSAGE_EDITED','MESSAGE_DELETED','MESSAGE_SWIPED'])on(k,()=>{epoch++;if(!busy)void check().then(()=>{inject();refresh();}).catch(e=>toast('error',String(e)));});
    on('APP_READY',()=>{bind();void check().then(()=>{inject();refresh();}).catch(e=>toast('error',String(e)));});
    bind();void check().then(()=>{inject();refresh();}).catch(e=>toast('error',String(e)));
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
