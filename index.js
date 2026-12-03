import {KEY, DEFAULTS, SYSTEM_PROMPT, planBatch, fingerprint, parseSummary, renderArchive, renderBatch, validateArchive, countRounds, autoDue, floorRanges, floorStats} from './core.mjs';
const ctx=()=>globalThis.SillyTavern.getContext();
const empty=()=>({version:1,auto:false,batches:[],notes:'',roundStart:0,pendingSweep:false});
const settings=()=>{const c=ctx();const cfg=c.extensionSettings[KEY]??=structuredClone(DEFAULTS);if(cfg.revision!==2){cfg.keep=10;cfg.revision=2;}return cfg;};
const state=(c=ctx())=>c.chatId?(c.chatMetadata[KEY]??=empty()):empty();
const current=(c)=>{const d=ctx();return !!c.chatId&&c.chatId===d.chatId&&c.chatMetadata===d.chatMetadata;};
const service=c=>c.ConnectionManagerRequestService;
function profiles(c=ctx()) {try{return service(c)?.getSupportedProfiles()?.filter(p=>c.CONNECT_API_MAP?.[p.api]?.selected==='openai')??[];}catch{return [];}}
function refreshProfiles(){const el=$id('profile');if(!el)return;const cfg=settings();el.replaceChildren(new Option('请选择总结连接配置',''),new Option('明确使用当前正文模型（可能较贵）','__current__'));for(const p of profiles())el.add(new Option(`${p.name??p.id} · ${p.model??''}`,p.id));if(cfg.profileId&&!Array.from(el.options).some(o=>o.value===cfg.profileId))el.add(new Option('已选配置不可用，请重新选择',cfg.profileId));el.value=cfg.profileId??'';}

let fetchedModels=[], modelFetchSequence=0, modelFetchController=null;
function syncModelOptions(){
    const el=$id('modelList');if(!el)return;
    const query=($id('modelSearch')?.value??'').trim().toLowerCase();
    const selected=String(settings().summaryModel??'');
    const list=fetchedModels.filter(x=>x.toLowerCase().includes(query));
    el.replaceChildren(new Option('使用连接配置的默认模型',''));
    for(const id of list)el.add(new Option(id,id));
    if(selected&&!list.includes(selected))el.add(new Option(selected+'（当前设置）',selected));
    el.value=selected;
}
function modelControls(){
    const cfg=settings();
    const disabled=busy||!cfg.profileId||cfg.profileId==='__current__';
    $id('fetchModels').disabled=disabled||!!modelFetchController;
    $id('modelSearch').disabled=disabled||!fetchedModels.length;
    $id('modelList').disabled=disabled||(!fetchedModels.length&&!cfg.summaryModel);
}
function clearModelList(message='点击拉取模型，获取此连接的可用模型。'){
    modelFetchSequence++;modelFetchController?.abort();modelFetchController=null;
    fetchedModels=[];$id('modelSearch').value='';$id('modelStatus').textContent=message;
    syncModelOptions();modelControls();
}
async function fetchModels(){
    const c=ctx(),cfg=settings(),profileId=cfg.profileId;
    if(busy||modelFetchController||!profileId||profileId==='__current__')return;
    const p=profiles(c).find(x=>x.id===profileId);
    if(!p){clearModelList('连接配置不可用，请刷新配置。');return;}
    const source=c.CONNECT_API_MAP?.[p.api]?.source;
    if(!source){clearModelList('此连接暂不支持模型列表，仍可手动填写。');return;}
    const seq=++modelFetchSequence, controller=new AbortController();
    modelFetchController=controller;modelControls();
    $id('modelStatus').textContent='正在拉取模型列表…';
    const timeout=setTimeout(()=>controller.abort(),30000);
    try{
        const payload={chat_completion_source:source,secret_id:p['secret-id']};
        if(source==='custom'){
            if(!p['api-url'])throw new Error('连接配置未保存 API 地址');
            payload.custom_url=p['api-url'];
            // Reuse custom headers only for the same active profile and endpoint.
            if(c.extensionSettings.connectionManager?.selectedProfile===p.id&&c.chatCompletionSettings?.custom_url===p['api-url']){
                payload.custom_include_headers=c.chatCompletionSettings.custom_include_headers;
            }
        }else if(source==='siliconflow'){payload.siliconflow_endpoint=p['api-url'];}
        if(source==='azure_openai'||source==='workers_ai'||source==='vertexai')throw new Error('此类型暂不支持独立拉取，请手动输入模型 ID');
        if(p.proxy&&p.proxy!=='None'&&p.proxy!=='<None>'&&source!=='custom'){
            const {proxies}=await import('/scripts/openai.js');
            const proxy=proxies?.find(x=>x.name===p.proxy);
            if(!proxy)throw new Error('所选连接的代理配置不可用');
            payload.reverse_proxy=proxy.url;payload.proxy_password=proxy.password;
        }
        const response=await fetch('/api/backends/chat-completions/status',{
            method:'POST',headers:c.getRequestHeaders(),body:JSON.stringify(payload),signal:controller.signal,cache:'no-store'
        });
        if(!response.ok)throw new Error('HTTP '+response.status);
        const data=await response.json();
        if(data.error||!Array.isArray(data.data))throw new Error('API 未返回可用模型列表');
        const ids=[...new Set(data.data.map(x=>typeof x==='string'?x:x?.id).filter(x=>typeof x==='string'&&x.trim()).map(x=>x.trim()))].sort((a,b)=>a.localeCompare(b));
        if(seq!==modelFetchSequence||settings().profileId!==profileId)return;
        if(!ids.length)throw new Error('API 返回的模型列表为空');
        fetchedModels=ids;$id('modelSearch').value='';syncModelOptions();
        $id('modelStatus').textContent='已拉取 '+ids.length+' 个模型，可搜索或下拉选择。';
    }catch(e){
        if(seq!==modelFetchSequence)return;
        $id('modelStatus').textContent=(e.name==='AbortError'?'拉取超时':String(e.message??e))+'。可重试或手动输入模型 ID。';
    }finally{
        clearTimeout(timeout);
        if(seq===modelFetchSequence){modelFetchController=null;modelControls();}
    }
}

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
let busy=false, stop=false, epoch=0, timer, status='';
// Session-local smaller retry batch, only used after a user restarts a failed job.
let coverageRetry=null;
const toast=(kind,s)=>globalThis.toastr?.[kind]?.(s,'轻量剧情记忆');
// Use the live native generation state, not a latched GENERATION_STARTED event.
const active=()=>document.body?.dataset.generating==='true';
const errorMessage=e=>{
    const outer=String(e?.message??e);
    const inner=e?.cause?.message;
    return inner&&inner!==outer?outer+'：'+String(inner):outer;
};
function setStatus(s){status=s;refresh();}
function syncDom(c,i){document.querySelector(`.mes[mesid="${i}"]`)?.setAttribute('is_system',String(!!c.chat[i]?.is_system));}
function inject(c=ctx()){
    const s=state(c);const text=c.chatId?renderArchive(s):'';
    // IN_CHAT (1), depth 12, SYSTEM (0); scan for world-info keywords.
    c.setExtensionPrompt(KEY,text?'【剧情记忆档案：仅作既往事实参考，最新原文优先。不得将角色推测视作事实或用户授权。】\n'+text:'',1,Math.min(settings().keep,Math.max(0,c.chat.filter(m=>!m.is_system).length)),true,0);
}
function protectedStatus(p){
    if(!p.protectedFloors?.length)return '';
    const list=p.protectedFloors.slice(0,8).map(x=>'#'+x.i+' '+x.reason).join('、');
    return '\n另保留 '+p.protectedFloors.length+' 个旧楼层（'+list+(p.protectedFloors.length>8?' 等':'')+'），不阻塞其他楼层归档。';
}
function refresh(){
    if(!$id('status'))return;
    const c=ctx(),s=state(c),cfg=settings(),p=planBatch(c.chat,cfg);
    const stats=floorStats(c.chat,p,cfg.keep);
    $id('status').textContent=(c.chatId?`总楼层 ${stats.total} 条 · 最新 #${stats.last??'无'}\n实际隐藏 ${stats.hidden.length} 楼（本插件 ${stats.owned.length} 楼）\n可见 ${stats.visible.length} 楼 · 待归档 ${stats.pending} 楼\n已归档 ${s.batches.reduce((n,b)=>n+b.refs.length,0)} 楼 · ${s.batches.length} 批 · 摘要 ${renderArchive(s).length} 字符`:'请先打开一个聊天，再进行归档。模型设置仍可使用。')+(c.chatId?`\n距上次整理：${Math.min(10,countRounds(c.chat,s.roundStart??0))}/10 轮`:'')+(c.chatId?protectedStatus(p):'')+(status?'\n'+status:'');
    $id('floorDetails').textContent=c.chatId?[
        '本插件实际隐藏（'+stats.owned.length+'）：'+floorRanges(stats.owned),
        '其他已排除 / 系统消息（'+stats.other.length+'）：'+floorRanges(stats.other),
        '最近保留原文（'+stats.recent.length+'）：'+floorRanges(stats.recent),
        '例外保留（'+stats.protected.length+'）：'+(stats.protected.map(x=>'#'+x.i+' '+x.reason).join('、')||'无'),
        '编号从 #0 开始，与酒馆楼层一致。隐藏不等于删除。'
    ].join('\n'):'打开聊天后显示实际楼层明细。';
    $id('auto').checked=s.auto===true;
    $id('preview').value=renderArchive(s);
    // Model and batch settings are global; archive operations require a loaded chat.
    for(const k of ['one','all','undo','restore','saveNotes','auto','notes'])$id(k).disabled=busy||!c.chatId;
    for(const k of ['keep','batch','maxChars','responseTokens','profile','summaryModel','refreshProfiles'])$id(k).disabled=busy;
    $id('stop').disabled=!busy;
    modelControls();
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
    const retryLimit=coverageRetry?.metadata===c.chatMetadata?coverageRetry.limit:p.rows.length;
    const rows=p.rows.slice(0,retryLimit), requestEpoch=epoch;
    const oldScene=s.batches.at(-1)?.summary?.scene??[];
    const expected=rows.map(r=>r.i);
    const input=JSON.stringify({expected_covered:expected,previous_scene_for_reference:oldScene,messages:rows.map(({i,name,role,text})=>({floor:i,name,role,text})),final_check:{covered_must_equal:expected,complete:true}});
    setStatus(`正在整理第 ${rows[0].i}–${rows.at(-1).i} 楼（${rows.length} 楼）…`);
    const raw=await requestSummary(c,cfg,input);
    if(!current(c)||epoch!==requestEpoch||active()||stop){setStatus('聊天或生成状态发生变化，本批未隐藏。');return false;}
    if(!validateArchive(c.chat,s)||rows.some(r=>!c.chat[r.i]||c.chat[r.i].is_system||fingerprint(c.chat[r.i])!==r.hash))throw new Error('生成期间历史发生变化，本批未隐藏。');
    let summary;
    try{summary=parseSummary(raw,rows);}catch(e){
        if(e.code==='LM_COVERAGE'&&rows.length>1){
            const limit=Math.max(1,Math.floor(rows.length/2));
            coverageRetry={metadata:c.chatMetadata,limit};
            e.message+=' 下次点击整理将最多处理 '+limit+' 楼，不自动重试。';
        }
        throw e;
    }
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
    const c=ctx();
    if(busy){if(!automatic)toast('info','已有归档任务正在运行。');return;}
    if(!c.chatId){setStatus('请先打开一个聊天。');return;}
    if(active()){
        if(!automatic){setStatus('正文正在生成，请完成或停止正文生成后再整理。');toast('info','正文正在生成，暂不能整理。');}
        else schedule();
        return;
    }
    busy=true;stop=false;setStatus('开始检查待归档楼层…');
    try{
        let count=0;
        if(all){state(c).pendingSweep=true;await save(c);}
        do{
            if(!current(c)||stop||active())break;
            if(!await summarizeOne(c))break;
            count++;
        }while(all&&!stop&&current(c));
        if(current(c)&&!stop&&!active()&&planBatch(c.chat,settings()).oldCount===0){const s=state(c);s.roundStart=c.chat.length;s.pendingSweep=false;coverageRetry=null;await save(c);const p=planBatch(c.chat,settings());if(p.protectedFloors.length)setStatus('可处理的旧楼层已整理完毕；例外楼层保留原文。');}
        if(current(c)&&count)toast('success',`完成 ${count} 批归档，原始楼层未删除。`);
        else if(current(c)&&!count&&status==='开始检查待归档楼层…'){
            setStatus(planBatch(c.chat,settings()).oldCount?'归档未开始：聊天或生成状态发生变化，请重试。':'没有待归档楼层，最近10楼已保留。');
        }
    }catch(e){
        const message=errorMessage(e);
        if(current(c)){state(c).auto=false;setStatus('归档失败：'+message);await save(c).catch(()=>{});}
        toast('warning',message);
    }finally{busy=false;refresh();}
}
function schedule(){clearTimeout(timer);timer=setTimeout(()=>{
    const c=ctx();if(busy||!c.chatId||!state(c).auto)return;
    if(!autoDue(c.chat,state(c),settings()))return;
    if(active()){schedule();return;}
    void run(true,true);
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
    <div id="lm-layout" class="lm-body">
      <div class="lm-card lm-overview">
        <div class="lm-heading"><strong>剧情归档</strong><small>每10轮 · 保留10楼</small></div>
        <p id="lm_status" class="lm-status" aria-live="polite"></p>
        <details class="lm-sub lm-floor-sub"><summary><span>隐藏楼层明细</span><i class="fa-solid fa-chevron-down" aria-hidden="true"></i></summary><div class="lm-sub-body"><p id="lm_floorDetails" class="lm-floor-details"></p><button type="button" id="lm_refreshFloors" class="menu_button">刷新楼层状态</button></div></details>
        <label class="checkbox_label lm-switch" for="lm_auto"><input id="lm_auto" type="checkbox"><span>自动整理当前聊天</span></label>
        <div class="lm-actions"><button type="button" id="lm_one" class="menu_button lm-primary">整理一批</button><button type="button" id="lm_all" class="menu_button">整理全部</button><button type="button" id="lm_stop" class="menu_button lm-wide">停止整理</button></div>
      </div>
      <div class="lm-card">
        <div class="lm-heading"><strong>总结模型</strong><small>独立于正文模型</small></div>
        <label class="lm-field" for="lm_profile"><span>连接配置</span><select id="lm_profile" class="text_pole"></select></label>
        <div class="lm-actions"><button type="button" id="lm_refreshProfiles" class="menu_button"><i class="fa-solid fa-rotate" aria-hidden="true"></i> 刷新配置</button><button type="button" id="lm_fetchModels" class="menu_button"><i class="fa-solid fa-download" aria-hidden="true"></i> 拉取模型</button></div>
        <small id="lm_modelStatus" class="lm-hint" aria-live="polite">点击拉取模型，获取此连接的可用模型。</small>
        <div class="lm-model-fields">
          <label class="lm-field" for="lm_modelSearch"><span>搜索模型</span><input id="lm_modelSearch" class="text_pole" type="search" placeholder="按模型名称筛选"></label>
          <label class="lm-field" for="lm_modelList"><span>总结模型</span><select id="lm_modelList" class="text_pole"><option value="">使用连接配置的默认模型</option></select></label>
        </div>
        <details class="lm-manual"><summary>手动指定模型 ID</summary><div class="lm-sub-body"><label class="lm-field" for="lm_summaryModel"><span>模型 ID（选填）</span><input id="lm_summaryModel" class="text_pole" type="text" placeholder="留空使用配置中的模型"></label></div></details>
      </div>
      <div class="lm-card lm-more">
        <details class="lm-sub"><summary><span>记忆档案与补充</span><i class="fa-solid fa-chevron-down" aria-hidden="true"></i></summary>
          <div class="lm-sub-body">
            <label class="lm-field" for="lm_preview"><span>已注入记忆 · 只读</span><textarea id="lm_preview" class="text_pole" rows="5" readonly></textarea></label>
            <label class="lm-field" for="lm_notes"><span>手动补充 / 更正</span><textarea id="lm_notes" class="text_pole" rows="3" placeholder="例如礼物、称呼、明确决定"></textarea></label>
            <button type="button" id="lm_saveNotes" class="menu_button lm-full">保存补充</button>
          </div>
        </details>
        <details class="lm-sub"><summary><span>高级参数</span><i class="fa-solid fa-chevron-down" aria-hidden="true"></i></summary>
          <div class="lm-sub-body lm-grid">
            <label class="lm-field" for="lm_keep"><span>保留原文楼层</span><input id="lm_keep" class="text_pole" type="number" min="10" max="10" readonly></label>
            <label class="lm-field" for="lm_batch"><span>每批最多楼层</span><input id="lm_batch" class="text_pole" type="number" min="4" max="100"></label>
            <label class="lm-field" for="lm_maxChars"><span>单批字符上限</span><input id="lm_maxChars" class="text_pole" type="number" min="4000" max="100000" step="1000"></label>
            <label class="lm-field" for="lm_responseTokens"><span>摘要 Token 上限</span><input id="lm_responseTokens" class="text_pole" type="number" min="1000" max="12000" step="500"></label>
          </div>
        </details>
        <details class="lm-sub"><summary><span>撤销与恢复</span><i class="fa-solid fa-chevron-down" aria-hidden="true"></i></summary>
          <div class="lm-sub-body"><div class="lm-actions"><button type="button" id="lm_undo" class="menu_button">撤销上一批</button><button type="button" id="lm_restore" class="menu_button">恢复全部</button></div><small class="lm-hint">仅隐藏原文，不删除。卸载前请恢复全部。</small></div>
        </details>
      </div>
      <small class="lm-version">LiteMemory · v0.2.10</small>
    </div>
  </div>
</div>`;
    host.append(panel);
    const cfg=settings();
    for(const k of Object.keys(DEFAULTS)){const el=$id(k);el.value=cfg[k];el.onchange=()=>{const n=Number(el.value);cfg[k]=Math.min(Number(el.max),Math.max(Number(el.min),Number.isFinite(n)?Math.round(n):DEFAULTS[k]));el.value=cfg[k];ctx().saveSettingsDebounced();inject();refresh();};}
    refreshProfiles();
    $id('profile').onchange=()=>{
        const next=$id('profile').value;
        if(next!==cfg.profileId){cfg.profileId=next;cfg.summaryModel='';$id('summaryModel').value='';clearModelList();}
        ctx().saveSettingsDebounced();modelControls();
    };
    $id('summaryModel').value=cfg.summaryModel??'';
    $id('summaryModel').onchange=()=>{cfg.summaryModel=$id('summaryModel').value.trim();syncModelOptions();modelControls();ctx().saveSettingsDebounced();};
    $id('refreshProfiles').onclick=()=>{refreshProfiles();clearModelList();};
    $id('fetchModels').onclick=()=>void fetchModels();
    $id('refreshFloors').onclick=()=>refresh();
    panel.querySelector('.lm-floor-sub')?.addEventListener('toggle',()=>{if(panel.querySelector('.lm-floor-sub')?.open)refresh();});
    $id('modelSearch').oninput=syncModelOptions;
    $id('modelList').onchange=()=>{cfg.summaryModel=$id('modelList').value;$id('summaryModel').value=cfg.summaryModel;ctx().saveSettingsDebounced();};
    syncModelOptions();
    $id('auto').onchange=async()=>{const c=ctx(),s=state(c);s.auto=$id('auto').checked;if(s.auto){s.roundStart=c.chat.length;s.pendingSweep=planBatch(c.chat,cfg).oldCount>0;}await save(c);refresh();if(s.auto)schedule();};
    $id('one').onclick=()=>void run().catch(e=>{setStatus('归档失败：'+errorMessage(e));toast('warning',errorMessage(e));});
    $id('all').onclick=()=>{if(confirm('分批整理所有可归档旧楼层？将产生多次主 API 调用，保留最近原文。'))void run(true);};
    $id('stop').onclick=()=>{stop=true;setStatus('已请求停止；当前 API 请求返回后将丢弃未提交的摘要。');};
    $id('undo').onclick=()=>void undo().catch(e=>toast('error',String(e)));
    $id('restore').onclick=()=>void restore().catch(e=>toast('error',String(e)));
    $id('saveNotes').onclick=async()=>{const c=ctx();state(c).notes=$id('notes').value;inject(c);await save(c);setStatus('补充记忆已保存。');};
    $id('notes').value=state().notes??'';
    panel.querySelector('.inline-drawer-toggle')?.addEventListener('click',()=>refresh());
    refresh();
}
function init(){
    const c=ctx(),ev=c.eventTypes??c.event_types;
    if(!c.generateRaw||!c.setExtensionPrompt||!c.saveChat||!ev){toast('error','当前酒馆版本缺少所需扩展接口。');return;}
    const on=(k,fn)=>{if(ev[k])c.eventSource.on(ev[k],fn);};
    on('GENERATION_AFTER_COMMANDS',async()=>{const c=ctx();try{await check(c);if(current(c))inject(c);}catch(e){toast('error',String(e));}});
    on('GENERATION_STARTED',(_type,_options,dryRun)=>{if(!dryRun)epoch++;});
    on('GENERATION_ENDED',()=>{refresh();schedule();});
    on('GENERATION_STOPPED',()=>{epoch++;schedule();});
    on('CHAT_CHANGED',()=>{epoch++;clearTimeout(timer);status='';bind();if($id('notes'))$id('notes').value=state().notes??'';refresh();void check().then(()=>{inject();refresh();schedule();}).catch(e=>{refresh();toast('error',String(e));});});
    for(const k of ['MESSAGE_EDITED','MESSAGE_DELETED','MESSAGE_SWIPED'])on(k,()=>{epoch++;if(!busy)void check().then(()=>{inject();refresh();}).catch(e=>toast('error',String(e)));});
    on('APP_READY',()=>{bind();void check().then(()=>{inject();refresh();}).catch(e=>toast('error',String(e)));});
    bind();void check().then(()=>{inject();refresh();}).catch(e=>toast('error',String(e)));
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
