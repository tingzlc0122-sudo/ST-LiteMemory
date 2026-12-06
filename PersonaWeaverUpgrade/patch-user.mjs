export function patchUser(source, manifestText){
 const m=JSON.parse(manifestText);
 if(m.name!=='st-persona-weaver'||!['3.4.6','3.4.7'].includes(m.version))throw Error('仅支持 Persona Weaver 3.4.6 或本地试用版 3.4.7；未修改任何文件。');
 function one(a,b){const n=source.split(a).length-1;if(n!==1)throw Error('原版源码不匹配：'+a.slice(0,80)+'（'+n+'处）');source=source.replace(a,()=>b);}
 const helper=String.raw`
// PW_LOCAL_UPGRADE_1: optional reference sources and relationship expansion.
function pwLocalRefs(){
    const checked=k=>document.getElementById('pw-local-'+k)?.checked===true;
    return {char:checked('char'),world:checked('world'),user:checked('user'),preset:checked('preset'),avatar:checked('avatar')};
}
function pwLocalExpansion(){
    const selected=[...document.querySelectorAll('[data-pw-local-relation]:checked')].map(e=>e.value);
    const body=[...document.querySelectorAll('[data-pw-local-body]:checked')].map(e=>e.value);
    const adult=[...document.querySelectorAll('[data-pw-local-nsfw]:checked')].map(e=>e.value);
    const parts=[];
    if(selected.length)parts.push('按要求扩展关系网络：'+selected.join('、')+'。如果原模板没有这些栏目，可新增。每个重要人物包含姓名、年龄（适用时）、身份、外貌特点、性格、相识经过、相处方式、双方真实态度和人物自己的生活目标；已有关系事实优先。不要强制编造与设定冲突的关系。');
    if(body.length)parts.push('按选定栏目扩展身体设定：'+body.join('、')+'。以客观人物档案形式描述。');
    if(adult.length)parts.push('按选定栏目补充成年人物的NSFW档案字段：'+adult.join('、')+'。仅使用非露骨、概括性人物资料，不描写性行为过程；未成年角色不适用。');
    return parts.join('\n');
}
const pwLocalPanel = '<details style="margin:8px 0"><summary>通用生成 / 人设扩展（选填）</summary><div style="display:flex;flex-direction:column;gap:7px;padding:8px 2px"><small>默认通用，不引用当前角色、世界书、聊天、头像或当前预设；原有参考设置仍保留。聊天推断仅在开启当前角色后生效。</small><label><input type="checkbox" id="pw-local-char">参考当前角色（包括原有开场和聊天推断选项）</label><label><input type="checkbox" id="pw-local-world">参考世界书（未参考角色时仅手动添加的世界书）</label><label><input type="checkbox" id="pw-local-user">参考当前 User（NPC 时可用）</label><label><input type="checkbox" id="pw-local-preset">沿用原先选择的生成预设</label><label><input type="checkbox" id="pw-local-avatar">使用原先已选的形象参考</label><small>关系网络：选择需要丰富的项目，也可直接在要求中描述。</small><div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px">'+['父母或监护人','兄弟姐妹','朋友','前任','现任伴侣','情敌','仇敌','竞争对手','同事及下属','其他重要NPC','宠物'].map(x=>'<label><input type="checkbox" data-pw-local-relation value="'+x+'">'+x+'</label>').join('')+'</div><details><summary>身体设定</summary><div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px">'+["身高与体型","身体比例","胸部","生殖器","第二性征","疤痕、纹身与特殊特征","声音、气味与动作习惯"].map(x=>'<label><input type="checkbox" data-pw-local-body value="'+x+'">'+x+'</label>').join('')+'</div></details><details><summary>NSFW</summary><div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px">'+["性欲水平","性取向","性癖与偏好","主动或被动倾向","做爱时的反应","身体敏感点","喜欢的节奏与氛围","禁区","事后互动"].map(x=>'<label><input type="checkbox" data-pw-local-nsfw value="'+x+'">'+x+'</label>').join('')+'</div></details></div></details>';
`;
 if(m.version==='3.4.7'){
    const previousHelper="\n// PW_LOCAL_UPGRADE_1: optional reference sources and relationship expansion.\nfunction pwLocalRefs(){\n    const checked=k=>document.getElementById('pw-local-'+k)?.checked===true;\n    return {char:checked('char'),world:checked('world'),user:checked('user'),preset:checked('preset'),avatar:checked('avatar')};\n}\nfunction pwLocalExpansion(){\n    const selected=[...document.querySelectorAll('[data-pw-local-relation]:checked')].map(e=>e.value);\n    const intimate=document.getElementById('pw-local-intimate')?.checked===true;\n    const parts=[];\n    if(selected.length)parts.push('按要求扩展关系网络：'+selected.join('、')+'。如果原模板没有这些栏目，可新增。每个重要人物包含姓名、年龄（适用时）、身份、外貌特点、性格、相识经过、相处方式、双方真实态度和人物自己的生活目标；已有关系事实优先。不要强制编造与设定冲突的关系。');\n    if(intimate)parts.push('扩展非露骨的亲密关系设定：情感需求、恋爱经历、性取向（适用时）、表达亲密的方式、相处习惯、信任建立、边界、尊重与沟通。');\n    return parts.join('\\n');\n}\nconst pwLocalPanel = '<details style=\"margin:8px 0\"><summary>通用生成 / 人设扩展（选填）</summary><div style=\"display:flex;flex-direction:column;gap:7px;padding:8px 2px\"><small>默认通用，不引用当前角色、世界书、聊天、头像或当前预设；原有参考设置仍保留。聊天推断仅在开启当前角色后生效。</small><label><input type=\"checkbox\" id=\"pw-local-char\">参考当前角色（包括原有开场和聊天推断选项）</label><label><input type=\"checkbox\" id=\"pw-local-world\">参考世界书（未参考角色时仅手动添加的世界书）</label><label><input type=\"checkbox\" id=\"pw-local-user\">参考当前 User（NPC 时可用）</label><label><input type=\"checkbox\" id=\"pw-local-preset\">沿用原先选择的生成预设</label><label><input type=\"checkbox\" id=\"pw-local-avatar\">使用原先已选的形象参考</label><small>关系网络：选择需要丰富的项目，也可直接在要求中描述。</small><div style=\"display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px\">'+['父母或监护人','兄弟姐妹','朋友','前任','现任伴侣','情敌','仇敌','竞争对手','同事及下属','其他重要NPC','宠物'].map(x=>'<label><input type=\"checkbox\" data-pw-local-relation value=\"'+x+'\">'+x+'</label>').join('')+'</div><label><input type=\"checkbox\" id=\"pw-local-intimate\">亲密关系与情感边界（非露骨）</label></div></details>';\n";
    if(!source.includes('PW_LOCAL_UPGRADE_1'))throw Error('3.4.7 不是本地试用版，停止升级。');
    one(previousHelper,helper);
    one('const CURRENT_VERSION = "3.4.7";','const CURRENT_VERSION = "3.4.8";');
    m.version='3.4.8';m.notes='修正扩展栏目；保留所有旧数据。';
    return {source,manifest:JSON.stringify(m,null,2)+'\n'};
 }
 if(source.includes('PW_LOCAL_UPGRADE_1'))throw Error('源码与版本不一致，停止升级。');

 one('const BUTTON_ID = \'pw_persona_tool_btn\';', "const BUTTON_ID = 'pw_persona_tool_btn';\n"+helper);
 one('const CURRENT_VERSION = "3.4.6";','const CURRENT_VERSION = "3.4.8";');
 one('async function checkForUpdates() {','async function checkForUpdates() {\n    if (true) return null; // Local derivative: update through the local installer, not upstream.');
 one('async function collectContextData() {\n    let wiContent = [];','async function collectContextData() {\n    const localRefs = pwLocalRefs();\n    if (!localRefs.world && !localRefs.char) return {wi:"", greetings:""};\n    let wiContent = [];');
 one('const boundBooks = await getContextWorldBooks();\n        const manualBooks = window.pwExtraBooks || [];\n        const allBooks = [...new Set([...boundBooks, ...manualBooks])];','const boundBooks = localRefs.world && localRefs.char ? await getContextWorldBooks() : [];\n        const manualBooks = localRefs.world ? (window.pwExtraBooks || []) : [];\n        const allBooks = [...new Set([...boundBooks, ...manualBooks])];');
 one('if (selectedIdx !== "" && selectedIdx !== null && currentGreetingsList[selectedIdx]) {','if (localRefs.char && selectedIdx !== "" && selectedIdx !== null && currentGreetingsList[selectedIdx]) {');
 one('async function runGeneration(data, apiConfig, isTemplateMode = false) {\n    let charName = "Char";\n    if (window.TavernHelper && window.TavernHelper.getCharData) {','async function runGeneration(data, apiConfig, isTemplateMode = false) {\n    const localRefs = pwLocalRefs();\n    let charName = "Char";\n    if (localRefs.char && window.TavernHelper && window.TavernHelper.getCharData) {');
 one('const rawCharInfo = getCharacterInfoText(); \n    const rawWi = data.wiText || ""; \n    const rawGreetings = data.greetingsText || "";','const rawCharInfo = localRefs.char ? getCharacterInfoText() : "";\n    const rawWi = localRefs.world ? (data.wiText || "") : "";\n    const rawGreetings = localRefs.char ? (data.greetingsText || "") : "";');
 one('const requestText = data.request || "";','const requestText = [data.request || "", pwLocalExpansion()].filter(Boolean).join("\\n\\n");');
 one('const chatInferEnabled = chatHistConf.enabled && !isTemplateMode;','const chatInferEnabled = localRefs.char && chatHistConf.enabled && !isTemplateMode;');
 one('rawUserPersona = getActivePersonaDescription();\n    } else if (isNpcMode && !isTemplateMode) {','rawUserPersona = localRefs.user ? getActivePersonaDescription() : "";\n    } else if (isNpcMode && !isTemplateMode && localRefs.user) {');
 one('let activeSystemPrompt = getRealSystemPrompt(uiStateCache.generationPreset);','const effectivePreset = localRefs.preset ? uiStateCache.generationPreset : "pure";\n    let activeSystemPrompt = getRealSystemPrompt(effectivePreset);');
 one("if (!activeSystemPrompt && uiStateCache.generationPreset !== 'pure') {","if (!activeSystemPrompt && effectivePreset !== 'pure') {");
 one('    // NPC多角色指令已在 defaultNpcGenPrompt 中包含，无需运行时注入','    if (!localRefs.char) userMessageContent += "\\n独立通用人设：没有提供当前角色资料，不得推断或绑定具体 Char；人物应拥有独立生活。";\n    if (!localRefs.world) userMessageContent += "\\n没有指定现有世界书；按用户描述的题材合理创作。";\n    if (pwLocalExpansion()) userMessageContent += "\\n扩展要求优先于旧模板的栏目范围，可添加必要字段；原有未要求修改的内容保留。";\n    // NPC多角色指令已在 defaultNpcGenPrompt 中包含，无需运行时注入');
 one('if (!isTemplateMode && avatarConf.selectedIds && avatarConf.selectedIds.length > 0) {','if (localRefs.avatar && !isTemplateMode && avatarConf.selectedIds && avatarConf.selectedIds.length > 0) {');
 one('            <textarea id="pw-request" class="pw-textarea pw-auto-height"','            ${pwLocalPanel}\n            <textarea id="pw-request" class="pw-textarea pw-auto-height"');
 one("const chatInferOn = uiStateCache.chatHistory && uiStateCache.chatHistory.enabled && !isEditingTemplate;","const chatInferOn = pwLocalRefs().char && uiStateCache.chatHistory && uiStateCache.chatHistory.enabled && !isEditingTemplate;");
 one("const chatInferOn = uiStateCache.chatHistory && uiStateCache.chatHistory.enabled && !isTemplateGen;","const chatInferOn = pwLocalRefs().char && uiStateCache.chatHistory && uiStateCache.chatHistory.enabled && !isTemplateGen;");
 one("if (!req && !isTemplateGen && !chatInferOn) {","if (!req && !pwLocalExpansion() && !isTemplateGen && !chatInferOn) {");
 m.version='3.4.8';m.display_name='Persona Weaver (User人设生成器 · 增强版)';m.notes='本地增强：可选参考资料、通用人设、关系网络、身体设定及NSFW档案栏目；保留原数据与原有功能。';
 return {source,manifest:JSON.stringify(m,null,2)+'\n'};
}
