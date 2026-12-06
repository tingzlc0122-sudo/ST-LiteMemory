import assert from 'node:assert/strict';
import {buildRequest,extractResult,profileName} from './core.mjs';
const a={target:'profile',mode:'create',request:'退休老师',useUser:false,useWorld:false,relations:['朋友']};
assert.deepEqual(JSON.parse(buildRequest(a,{user:'PRIVATE',world:'PRIVATE'}).prompt).references,{});
assert.deepEqual(JSON.parse(buildRequest({...a,useUser:true},{user:'U',world:'W'}).prompt).references,{user:'U'});
assert.throws(()=>buildRequest({...a,target:'greeting'},{}));
assert.throws(()=>buildRequest({...a,mode:'refine'},{}));
assert.equal(profileName(extractResult('基本信息:\n  姓名: 林青',true)),'林青');
console.log('Char core tests passed');
