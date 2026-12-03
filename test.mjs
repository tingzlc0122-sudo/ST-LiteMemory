import assert from 'node:assert/strict';
import {KEY,DEFAULTS,cleanText,planBatch,parseSummary,renderArchive,validateArchive,fingerprint,countRounds,autoDue} from './core.mjs';
const m=(i)=>({name:i%2?'小林':'User',is_user:i%2===0,mes:`第${i}楼：`+'剧情文字。'.repeat(80),extra:{},is_system:false,send_date:String(i)});
const chat=Array.from({length:70},(_,i)=>m(i));
assert.equal(cleanText('<cot>不应保留</cot><bookmark>标题</bookmark><content><!-- draft: P1 -->正文</content><摘要>重复</摘要>'),'正文');
assert.equal(cleanText('<content>用户原文</content>',true),'<content>用户原文</content>');
let p=planBatch(chat,DEFAULTS);assert.equal(p.rows.length,20);assert.equal(p.oldCount,60);assert.equal(p.rows[0].i,0);
const response=JSON.stringify({covered:p.rows.map(r=>r.i),complete:true,events:['用户给小林一支钢笔。'],characters:['小林收到礼物。'],relationships:[],details:['钢笔由用户赠送给小林。'],open_threads:[],scene:['两人在客厅。']});
const parsed=parseSummary(response,p.rows);assert.equal(parsed.details.length,1);
assert.throws(()=>parseSummary(response.slice(0,-3),p.rows));assert.throws(()=>parseSummary(response.replace('true','false'),p.rows));
const b={id:'batch1',refs:p.rows.map(({i,hash})=>({i,hash})),summary:parsed};
const state={batches:[b],notes:'保持称呼'};
for(const r of b.refs){chat[r.i].is_system=true;chat[r.i].extra[KEY]=b.id;}
assert(validateArchive(chat,state));assert(renderArchive(state).includes('钢笔'));assert(renderArchive(state).includes('保持称呼'));
p=planBatch(chat,DEFAULTS);assert.equal(p.rows[0].i,20);assert.equal(p.oldCount,40);
chat[3].mes+='改动';assert(!validateArchive(chat,state));chat[3].mes=chat[3].mes.slice(0,-2);assert(validateArchive(chat,state));
chat[1].is_system=false;assert(!validateArchive(chat,state));chat[1].is_system=true;
const manuallyHidden=chat[20];manuallyHidden.is_system=true;assert.equal(planBatch(chat,DEFAULTS).rows[0].i,21);
const tooBig=[{...m(0),mes:'a'.repeat(26000)},...Array.from({length:13},(_,i)=>m(i+1))];assert(planBatch(tooBig,DEFAULTS).blocked);
const attachment=[{...m(0),extra:{files:[{}]}},...Array.from({length:13},(_,i)=>m(i+1))];assert(planBatch(attachment,DEFAULTS).blocked);
assert.equal(planBatch(Array.from({length:10},(_,i)=>m(i)),DEFAULTS).rows.length,0);
console.log('核心逻辑测试通过：正文清理、分批、保留近期、覆盖校验、截断拒绝、旧消息修改识别、已有隐藏保护、超限及附件保护。');

const fresh=Array.from({length:30},(_,i)=>m(i));
assert.equal(countRounds(fresh,10),10);
assert(!autoDue(fresh.slice(0,28),{roundStart:10},DEFAULTS));
assert(autoDue(fresh,{roundStart:10},DEFAULTS));
assert(autoDue(fresh.slice(0,11),{roundStart:11,pendingSweep:true},DEFAULTS));
assert(!autoDue(fresh.slice(0,10),{pendingSweep:true},DEFAULTS));
assert.equal(countRounds([m(0),m(1),m(3),m(2),m(4),m(5)]),2);
console.log('10轮触发测试通过。');

const structured=JSON.parse(response);
structured.characters=[{name:'小林',identity:'医生',knowledge:['钢笔是用户赠送的'],relation:{User:'朋友'}}];
assert.deepEqual(JSON.parse(parseSummary(JSON.stringify(structured),b.refs).characters[0]),structured.characters[0]);
structured.characters={小林:{身份:'医生',已知:['收到钢笔']}};
assert.deepEqual(JSON.parse(parseSummary(JSON.stringify(structured),b.refs).characters[0]),structured.characters);
structured.characters='小林是医生';
assert.equal(parseSummary(JSON.stringify(structured),b.refs).characters[0],'小林是医生');
for(const bad of [null,42,' ',{},[null],['']]){
    structured.characters=bad;
    assert.throws(()=>parseSummary(JSON.stringify(structured),b.refs));
}
delete structured.characters;
assert.throws(()=>parseSummary(JSON.stringify(structured),b.refs));
structured.characters=[];
structured.covered=[999];
assert.throws(()=>parseSummary(JSON.stringify(structured),b.refs));
structured.covered=b.refs.map(r=>r.i);
structured.complete=false;
assert.throws(()=>parseSummary(JSON.stringify(structured),b.refs));
console.log('格式兼容测试：字符串、对象、对象数组；缺失、空白、覆盖错误仍拒绝。');
