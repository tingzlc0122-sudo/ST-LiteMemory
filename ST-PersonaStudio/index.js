import {assembleRequest,readProfile,profileName,cardV2} from './studio-core.mjs';
const ctx=()=>globalThis.SillyTavern?.getContext?.();
let panel,busy=false,resultKind='',worldNames=[],lastRaw='',undo=null;
const id=k=>panel.querySelector('#ps_'+k);
const value=k=>id(k).value.trim();
function status(s){id('status').textContent=s;}
function currentChar(c){
    if(c.groupId||c.characterId==null||c.characterId==='')return null;
    const ch=c.characters?.[c.characterId];if(!ch)return null;
    const d=ch.data??ch;
    const o={};for(const k of ['name','description','personality','scenario']){const v=d[k]??ch[k];if(typeof v==='string'&&v.trim())o[k]=v;}
    return Object.keys(o).length?o:null;
}
function currentUser(c){
    const description=c.powerUserSettings?.persona_description;
    return typeof description==='string'&&description.trim()?{name:c.name1??'',description}:null;
}
async function refreshWorlds(){
    try{
        const runtime=await import('/scripts/world-info.js');
        worldNames=Array.isArray(runtime.world_names)?runtime.world_names.filter(x=>typeof x==='string'):[];
        const list=id('worldOptions');list.replaceChildren();
        for(const name of worldNames){const opt=document.createElement('option');opt.value=name;list.append(opt);}
        id('worldStatus').textContent=worldNames.length?'已读取 '+worldNames.length+' 本世界书名称，可选择或填写准确文件名。':'没有可用列表，可以手动填写准确世界书名称。';
    }catch{ id('worldStatus').textContent='此版本不能读取列表，可手动填写准确世界书名称。'; }
}
async function readWorld(c,name){
    if(!name.trim())throw Error('请先选择世界书名称。');
    const loader=typeof c.loadWorldInfo==='function'?c.loadWorldInfo.bind(c):(await import('/scripts/world-info.js')).loadWorldInfo;
    const book=await loader(name);
    if(!book?.entries)throw Error('世界书读取失败，请检查名称。');
    const entries=Object.values(book.entries).filter(e=>e&&e.disable!==true&&e.enabled!==false&&typeof e.content==='string'&&e.content.trim()).map(e=>({title:e.comment??e.key??'',content:e.content}));
    if(!entries.length)throw Error('世界书没有启用且含正文的条目。');
    const n=entries.reduce((a,e)=>a+e.content.length,0);
    if(n>40000)throw Error('所选世界书超过 40000 字。基础版不静默截断；请先使用较小的世界书。');
    return entries;
}

function updateUi(){
    id('worldBox').hidden=!id('useWorld').checked;
    id('resultBox').hidden=!resultKind;
    id('exportCard').hidden=resultKind!=='char';
    id('cardFields').hidden=resultKind!=='char';
    id('undo').disabled=busy||!undo;
    id('rawBox').hidden=!lastRaw;
    panel.querySelectorAll('[data-ps-input]').forEach(el=>el.disabled=busy);
    for(const k of ['generate','refine','paste','copy','exportText','exportCard'])id(k).disabled=busy;
}
function snapshot(){
    return {kind:resultKind,profile:id('profile').value,name:id('name').value,personality:id('personality').value,scenario:id('scenario').value,first_mes:id('first_mes').value,mes_example:id('mes_example').value};
}
function display(p){
    resultKind=p.kind;
    for(const k of ['profile','name','personality','scenario','first_mes','mes_example'])id(k).value=p[k]??'';
    id('resultLabel').textContent=resultKind==='char'?'Char 人设':'User 人设';
    updateUi();
}
function safeName(n){return n.replace(/[\\/:*?"<>|]/g,'_').slice(0,80)||'未命名';}
function download(t,n,type){const u=URL.createObjectURL(new Blob([t],{type}));const a=document.createElement('a');a.href=u;a.download=n;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),2000);}
async function generate(mode){
    if(busy)return;const c=ctx();
    if(!c?.generateRaw){status('当前酒馆缺少独立生成接口。');return;}
    if(document.body?.dataset.generating==='true'||document.body?.classList.contains('generating')){status('请先完成正在生成的正文。');return;}
    const prev=snapshot();
    const o={kind:mode==='refine'?resultKind:value('kind'),mode,requirements:value(mode==='refine'?'revision':'requirements'),previous:mode==='refine'?prev.profile:'',useChar:id('useChar').checked,useUser:id('useUser').checked,useWorld:id('useWorld').checked};
    if(mode==='refine'&&(!o.previous.trim()||!o.requirements)){status('请填写已有设定及修改要求。');return;}
    busy=true;updateUi();status('正在准备生成…');
    try{
        const refs={};
        if(o.useChar)refs.character=currentChar(c);
        if(o.useUser)refs.persona=currentUser(c);
        if(o.useWorld)refs.world=await readWorld(c,value('worldName'));
        const req=assembleRequest(o,refs);
        status(mode==='refine'?'正在完善当前人设…':'正在生成新的人设…');
        lastRaw=await c.generateRaw({...req,trimNames:false});
        id('raw').value=lastRaw;
        const profile=readProfile(lastRaw);
        undo=prev.kind?prev:null;
        display({...mode==='refine'?prev:{},kind:o.kind,profile,name:profileName(profile)||(mode==='refine'?prev.name:'')});
        status(mode==='refine'?'修改完成。未满意可撤销上次修改。':'生成完成，可直接编辑或继续补充。');
    }catch(e){status('生成失败：'+String(e?.message??e));}finally{busy=false;updateUi();}
}
function mount(){
    if(document.getElementById('ps_root'))return;
    const host=document.getElementById('extensions_settings2')||document.getElementById('extensions_settings');if(!host)return;
    panel=document.createElement('div');panel.id='ps_root';
    panel.innerHTML='<div class="inline-drawer"><div class="inline-drawer-toggle inline-drawer-header"><b>人设工坊 · Persona Studio</b><div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div></div><div class="inline-drawer-content"><div class="ps-layout">'+
    '<section class="ps-card"><div class="ps-heading"><strong>生成人设</strong><small>默认通用</small></div><label>类型<select id="ps_kind" class="text_pole" data-ps-input><option value="char">Char 角色</option><option value="user">User 玩家</option></select></label><label>你想要怎样的人物？<textarea id="ps_requirements" class="text_pole" rows="4" data-ps-input placeholder="随便描述一下身份、性格、脑洞，或者粘贴已有设定。留空可以随机生成。"></textarea></label>'+
    '<details class="ps-sub"><summary>参考资料（可选）</summary><div class="ps-sub-body"><label class="ps-check"><input type="checkbox" id="ps_useChar" data-ps-input>参考当前 Char</label><label class="ps-check"><input type="checkbox" id="ps_useUser" data-ps-input>参考当前 User</label><label class="ps-check"><input type="checkbox" id="ps_useWorld" data-ps-input>参考指定世界书</label><div id="ps_worldBox" hidden><label>世界书<input id="ps_worldName" class="text_pole" list="ps_worldOptions" data-ps-input placeholder="选择或填写准确文件名"><datalist id="ps_worldOptions"></datalist></label><button id="ps_refreshWorlds" class="menu_button" type="button" data-ps-input>刷新世界书</button><small id="ps_worldStatus"></small></div><small>只读取已勾选资料，不自动绑定或修改现有设定。</small></div></details>'+
    '<button id="ps_generate" class="menu_button ps-primary" type="button">一键生成</button><button id="ps_paste" class="menu_button" type="button">使用已有设定进行润色</button><p id="ps_status" aria-live="polite">使用酒馆当前 API。</p></section>'+
    '<section id="ps_resultBox" class="ps-card" hidden><strong id="ps_resultLabel"></strong><label>姓名（导出用）<input id="ps_name" class="text_pole" data-ps-input></label><label>完整人设 · 可编辑<textarea id="ps_profile" class="text_pole" rows="13" data-ps-input></textarea></label><label>接着修改 / 补充<textarea id="ps_revision" class="text_pole" rows="3" data-ps-input placeholder="例如：加一点生活习惯，其他地方不要改。"></textarea></label><div class="ps-grid"><button id="ps_refine" class="menu_button ps-primary" type="button">继续完善</button><button id="ps_undo" class="menu_button" type="button">撤销上次修改</button></div><details id="ps_cardFields" class="ps-sub"><summary>角色卡附加字段（可选）</summary><div class="ps-sub-body">'+[['personality','性格概要'],['scenario','场景'],['first_mes','开场白'],['mes_example','示例对话']].map(([k,t])=>'<label>'+t+'<textarea id="ps_'+k+'" class="text_pole" rows="3" data-ps-input></textarea></label>').join('')+'</div></details><div class="ps-grid"><button id="ps_copy" class="menu_button" type="button">复制人设</button><button id="ps_exportText" class="menu_button" type="button">导出 TXT</button></div><button id="ps_exportCard" class="menu_button" type="button">导出 Char JSON</button></section>'+
    '<details id="ps_rawBox" class="ps-card" hidden><summary>原始响应 · 排错</summary><textarea id="ps_raw" rows="4" class="text_pole" readonly></textarea></details><small class="ps-version">Persona Studio · v0.2.0</small></div></div></div>';
    host.append(panel);
    id('useWorld').onchange=()=>{updateUi();if(id('useWorld').checked)void refreshWorlds();};
    id('refreshWorlds').onclick=()=>void refreshWorlds();
    id('generate').onclick=()=>void generate('create');
    id('refine').onclick=()=>void generate('refine');
    id('paste').onclick=()=>{if(busy)return;const p=value('requirements');undo=resultKind?snapshot():null;display({kind:value('kind'),profile:p,name:profileName(p)});status('已进入润色模式。请在完整人设中粘贴原文，再输入修改要求。');};
    id('undo').onclick=()=>{if(!undo||busy)return;const p=undo;undo=null;display(p);status('已恢复上一版本。');};
    id('copy').onclick=async()=>{try{await navigator.clipboard.writeText(id('profile').value);status('已复制。');}catch{status('剪贴板不可用，可导出 TXT。');}};
    id('exportText').onclick=()=>download(id('profile').value,safeName(value('name'))+'.txt','text/plain;charset=utf-8');
    id('exportCard').onclick=()=>{try{const p=snapshot();download(JSON.stringify(cardV2({...p,description:p.profile}),null,2),safeName(p.name)+'.json','application/json');}catch(e){status(e.message);}};
    updateUi();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
