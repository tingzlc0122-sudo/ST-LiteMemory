import {assembleRequest,readResult,cardV2} from './studio-core.mjs';
const ctx=()=>globalThis.SillyTavern?.getContext?.();
const sections=['基本身份','外貌与气质','性格及行为逻辑','成长经历与家庭','职业经济与资源','能力与局限','生活习惯与偏好','社交关系','目标与矛盾','语言及行为习惯'];
const resultFields=[['name','姓名'],['description','完整人设'],['personality','性格概要'],['scenario','场景'],['first_mes','开场白'],['mes_example','示例对话']];
let panel,busy=false,resultKind='',worldNames=[],lastRaw='';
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
function options(){
    const n=Number(id('length').value);
    if(!Number.isInteger(n)||n<300||n>6000)throw Error('目标篇幅请填写 300–6000 字。');
    const selected=[...panel.querySelectorAll('[data-ps-section]:checked')].map(e=>e.value);
    if(!selected.length)throw Error('至少选择一项人设内容。');
    return {kind:value('kind'),name:value('name'),gender:value('gender'),genre:value('genre'),requirements:value('requirements'),length:n,sections:selected,useChar:id('useChar').checked,useUser:id('useUser').checked,useWorld:id('useWorld').checked,optionalCharFields:[...panel.querySelectorAll('[data-ps-extra]:checked')].map(e=>e.value)};
}
function updateUi(){
    const char=value('kind')==='char';id('charOptions').hidden=!char;
    id('worldBox').hidden=!id('useWorld').checked;
    id('generate').disabled=busy;
    panel.querySelectorAll('[data-ps-input]').forEach(el=>el.disabled=busy);
    id('resultBox').hidden=!resultKind;
    id('exportCard').hidden=resultKind!=='char';
    panel.querySelectorAll('[data-ps-result-char]').forEach(el=>el.hidden=resultKind!=='char');
    id('rawBox').hidden=!lastRaw;
}
function displayResult(p,kind){
    resultKind=kind;
    for(const [k] of resultFields)id('out_'+k).value=p[k]??'';
    id('resultLabel').textContent=kind==='char'?'Char 角色卡 · 可编辑':'User 人设 · 可编辑';
    updateUi();
}
function getEdited(){
    const p={};for(const [k] of resultFields)p[k]=value('out_'+k);return p;
}
function asText(p){
    return resultFields.filter(([k])=>resultKind==='char'||['name','description','personality'].includes(k)).filter(([k])=>p[k]).map(([k,t])=>'【'+t+'】\n'+p[k]).join('\n\n');
}
function download(text,name,type){
    const u=URL.createObjectURL(new Blob([text],{type}));
    const a=document.createElement('a');a.href=u;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),2000);
}
function safeName(n){return n.replace(/[\\/:*?"<>|]/g,'_').slice(0,80)||'未命名';}
async function generate(){
    if(busy)return;const c=ctx();
    if(!c?.generateRaw){status('当前版本没有可用的独立生成接口。');return;}
    if(document.body?.dataset.generating==='true'||document.body?.classList.contains('generating')){status('正文正在生成，请先完成正文。');return;}
    let o;try{o=options();}catch(e){status(e.message);return;}
    busy=true;updateUi();status('准备生成资料…');
    try{
        const refs={};
        if(o.useChar){refs.character=currentChar(c);}
        if(o.useUser){refs.persona=currentUser(c);}
        if(o.useWorld){refs.world=await readWorld(c,value('worldName'));}
        const req=assembleRequest(o,refs);
        status('正在调用酒馆当前 API… '+(Object.keys(refs).length?'使用已选参考资料。':'通用模式，不读取聊天或现有人设。'));
        lastRaw=await c.generateRaw({...req,trimNames:false});
        id('raw').value=lastRaw;
        const p=readResult(lastRaw,o.kind,o);
        displayResult(p,o.kind);
        status('生成完成。可编辑、复制或导出；不会自动修改任何已有角色或 User。');
    }catch(e){status('生成失败：'+String(e?.message??e));}finally{busy=false;updateUi();}
}
function mount(){
    if(document.getElementById('ps_root'))return;
    const host=document.getElementById('extensions_settings2')||document.getElementById('extensions_settings');if(!host)return;
    panel=document.createElement('div');panel.id='ps_root';
    panel.innerHTML='<div class="inline-drawer"><div class="inline-drawer-toggle inline-drawer-header"><b>人设工坊 · Persona Studio</b><div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div></div><div class="inline-drawer-content"><div class="ps-layout">'+
    '<section class="ps-card"><strong>创作目标</strong><label>人设类型<select id="ps_kind" class="text_pole" data-ps-input><option value="char">Char 角色卡</option><option value="user">User 玩家人设</option></select></label><div class="ps-grid"><label>姓名（选填）<input id="ps_name" class="text_pole" data-ps-input placeholder="留空随机"></label><label>性别<select id="ps_gender" class="text_pole" data-ps-input><option>随机</option><option>男</option><option>女</option><option>其他或自定</option></select></label></div><label>题材 / 世界背景（选填）<input id="ps_genre" class="text_pole" data-ps-input placeholder="现代、古代、奇幻等"></label><label>创作要求（选填）<textarea id="ps_requirements" class="text_pole" rows="3" data-ps-input placeholder="例如：职业、性格、身份、必须保留的设定"></textarea></label><label>目标字数<input id="ps_length" type="number" min="300" max="6000" value="1500" class="text_pole" data-ps-input></label></section>'+
    '<section class="ps-card"><strong>参考资料 · 默认全部关闭</strong><small>不勾选即不读取；参考不等于自动绑定。</small><label class="ps-check"><input type="checkbox" id="ps_useChar" data-ps-input>参考当前 Char</label><label class="ps-check"><input type="checkbox" id="ps_useUser" data-ps-input>参考当前 User</label><label class="ps-check"><input type="checkbox" id="ps_useWorld" data-ps-input>参考指定世界书</label><div id="ps_worldBox" hidden><label>世界书文件名<input id="ps_worldName" class="text_pole" list="ps_worldOptions" data-ps-input placeholder="选择或输入准确名称"><datalist id="ps_worldOptions"></datalist></label><button id="ps_refreshWorlds" type="button" class="menu_button" data-ps-input>刷新世界书列表</button><small id="ps_worldStatus"></small></div></section>'+
    '<section class="ps-card"><strong>人设内容</strong><div class="ps-grid">'+sections.map(s=>'<label class="ps-check"><input type="checkbox" data-ps-section data-ps-input checked value="'+s+'">'+s+'</label>').join('')+'</div><div id="ps_charOptions"><strong>角色卡附加内容</strong><div class="ps-grid">'+[['scenario','故事场景'],['first_mes','开场白'],['mes_example','对话示例']].map(([k,t])=>'<label class="ps-check"><input type="checkbox" checked data-ps-extra data-ps-input value="'+k+'">'+t+'</label>').join('')+'</div></div></section>'+
    '<section class="ps-card"><button id="ps_generate" class="menu_button ps-primary" type="button">生成人设</button><p id="ps_status" aria-live="polite">使用当前酒馆 API。无需打开聊天即可生成通用人设。</p></section>'+
    '<section id="ps_resultBox" class="ps-card" hidden><strong id="ps_resultLabel"></strong>'+resultFields.map(([k,t])=>'<label '+(['scenario','first_mes','mes_example'].includes(k)?'data-ps-result-char':'')+'>'+t+(k==='name'?'<input id="ps_out_'+k+'" class="text_pole">':'<textarea id="ps_out_'+k+'" rows="'+(k==='description'?9:3)+'" class="text_pole"></textarea>')+'</label>').join('')+'<div class="ps-grid"><button id="ps_copy" type="button" class="menu_button">复制人设</button><button id="ps_exportText" type="button" class="menu_button">导出 TXT</button></div><button id="ps_exportCard" type="button" class="menu_button">导出 Char JSON</button></section>'+
    '<details id="ps_rawBox" class="ps-card" hidden><summary>模型原始响应 · 排错用</summary><textarea id="ps_raw" rows="5" class="text_pole" readonly></textarea></details><small class="ps-version">Persona Studio · v0.1.0</small></div></div></div>';
    host.append(panel);
    id('kind').onchange=updateUi;id('useWorld').onchange=()=>{updateUi();if(id('useWorld').checked)void refreshWorlds();};
    id('refreshWorlds').onclick=()=>void refreshWorlds();id('generate').onclick=()=>void generate();
    id('copy').onclick=async()=>{try{await navigator.clipboard.writeText(asText(getEdited()));status('已复制。');}catch{status('浏览器拒绝剪贴板操作，可导出 TXT。');}};
    id('exportText').onclick=()=>{const p=getEdited();download(asText(p),safeName(p.name)+'.txt','text/plain;charset=utf-8');};
    id('exportCard').onclick=()=>{try{const p=getEdited();download(JSON.stringify(cardV2(p),null,2),safeName(p.name)+'.json','application/json');}catch(e){status(e.message);}};
    updateUi();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
