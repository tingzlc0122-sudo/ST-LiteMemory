import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {patchUser} from './patch-user.mjs';
const here=path.dirname(fileURLToPath(import.meta.url));
const args=process.argv.slice(2);
const flag=k=>{const i=args.indexOf(k);return i>=0?args[i+1]:null;};
const root=path.resolve(flag('--root')||path.join(os.homedir(),'SillyTavern'));
const explicit=flag('--user-plugin');
const dry=args.includes('--dry-run');
const exist=p=>fs.existsSync(p);
const dirs=p=>exist(p)?fs.readdirSync(p,{withFileTypes:true}).filter(e=>e.isDirectory()).map(e=>path.join(p,e.name)):[];
const candidates=explicit?[path.resolve(explicit)]:[path.join(root,'public/scripts/extensions/third-party'),...dirs(path.join(root,'data')).map(d=>path.join(d,'extensions'))].map(d=>path.join(d,'st-persona-weaver')).filter(d=>exist(path.join(d,'manifest.json')));
if(candidates.length!==1)throw Error('需要唯一的原 Persona Weaver 目录，找到 '+candidates.length+' 个。可使用 --user-plugin /完整目录 指定。');
const user=candidates[0],char=path.join(path.dirname(user),'ST-CharWeaver');
const original=fs.readFileSync(path.join(user,'index.js'),'utf8').replace(/\r\n/g,'\n'),oldManifest=fs.readFileSync(path.join(user,'manifest.json'),'utf8');
const installedManifest=JSON.parse(oldManifest);
const userAlreadyCurrent=installedManifest.name==='st-persona-weaver'&&installedManifest.version==='3.5.11'&&original.includes('function pwLocalSplitJoint(')&&original.includes('const CURRENT_VERSION = "3.5.11";');
const patched=userAlreadyCurrent?{source:original,manifest:oldManifest}:patchUser(original,oldManifest);
const srcChar=path.join(here,'ST-CharWeaver');
for(const f of ['manifest.json','index.js','style.css','core.mjs'])if(!exist(path.join(srcChar,f)))throw Error('安装包缺少 '+f);
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'pw-upgrade-'));
try{
 fs.writeFileSync(path.join(temp,'user.mjs'),patched.source);
 execFileSync(process.execPath,['--check',path.join(temp,'user.mjs')],{stdio:'inherit'});
 fs.copyFileSync(path.join(srcChar,'index.js'),path.join(temp,'char.mjs'));
 execFileSync(process.execPath,['--check',path.join(temp,'char.mjs')],{stdio:'inherit'});
 execFileSync(process.execPath,[path.join(srcChar,'test.mjs')],{stdio:'inherit'});
 if(dry){console.log('预检查通过，未修改：',user,char);process.exit(0);}
 const charFiles=['manifest.json','index.js','style.css','core.mjs'];
 const charExists=exist(char);
 if(charExists){
  const versions=[{"manifest.json":"ec71d58188f89e29f4771404fe880d0a9a80177d","index.js":"6108d837dc597da4b33b8776f4d6b723f1e0dfce","core.mjs":"d60eb4bdca01f1d915b307d64951dc404b90c6ff","style.css":"c7d57a1008edbc0467eda3dc0be76a1e1d317aab"},{"manifest.json":"78896dd4c6d7053e024982af7f00d3f67c4371d3","index.js":"f7f91eec6f7b7160d2fde9eca7ff8e39e7a7c052","core.mjs":"318fcbb11d53534febbc5e8f371297b9fbb266a8","style.css":"c7d57a1008edbc0467eda3dc0be76a1e1d317aab"},{"manifest.json":"4ec5c33f50162525875e00b3f18f99373373ada5","index.js":"82f42c788385c92f9620e97c21db3560423e6090","core.mjs":"318fcbb11d53534febbc5e8f371297b9fbb266a8","style.css":"30093cd043a329467709cefc1cc9a691ef391a00"},{"manifest.json":"92c49ffff6e6c8f60295e58066398010c3c301a6","index.js":"56cbfb4fa21ff2fe74976c9bb450de9037a2159c","core.mjs":"d2ad2a0b1d194b64c844f724548286daa7b5cf72","style.css":"a7276e2eb9ea4590339af0dc08418baa71e69ba2"},{"manifest.json":"9d5198c9021c0e9364abd813dade4c10f5976808","index.js":"5a661ae8c20acc6e25e913b0db69da50efc9e1aa","core.mjs":"d2ad2a0b1d194b64c844f724548286daa7b5cf72","style.css":"92b8f5c1addf225048abcb061ce4236d549b5c55"},{"manifest.json":"2729fb11cd4fa35fff820108e308187184df53b4","index.js":"6a0dec585df3e5921d61e197ff9b647da597cb39","core.mjs":"d2ad2a0b1d194b64c844f724548286daa7b5cf72","style.css":"f7fbe0b7d99eb7686e5563b6c1e874f8b6d4d775"},{"manifest.json":"1ab9f56367ab9d1499f52d0368ed8c83e63ddaf8","index.js":"ba75f3446a3492b1180837b517f3e805d8e42077","core.mjs":"d2ad2a0b1d194b64c844f724548286daa7b5cf72","style.css":"84721e2f4045f6cb278cbda32944503e3901e111"},{"manifest.json":"44782001fe715f41eb2526e83532db9b40e0f088","index.js":"ba75f3446a3492b1180837b517f3e805d8e42077","core.mjs":"d2ad2a0b1d194b64c844f724548286daa7b5cf72","style.css":"d77141f35ae5508ee48b924ce843734ec305f4f5"},{"manifest.json":"abbde0b81881f40d81ea25d380e2ace199f488af","index.js":"4a8accc95d24badb811d2ef7a779831be37d4181","core.mjs":"d2ad2a0b1d194b64c844f724548286daa7b5cf72","style.css":"672bbbe509d62748082dc77dc568ab2766a92644"},{"manifest.json":"5736b555eea654c8e6c294469cb6f06d52d092c1","index.js":"9fb17d79b33803b3257112c578100eb59c9a814f","core.mjs":"9cf1e5127574a81d88a312d1c1d2f35b2c1cceeb","style.css":"caeb921d83c32a6968b63d2c8e5f05fbc6223880"},{"manifest.json":"87a8d242808ad6f2a997c63ef36f0262d1224bc5","index.js":"1e795460deeeeb6163fe1c47a401e439e14ad954","core.mjs":"9cf1e5127574a81d88a312d1c1d2f35b2c1cceeb","style.css":"ba8e2c78b204a7a95fe3a6991897b6fa3aa14425"},{"manifest.json":"7e3e3cbfcf9934cc715e950f107a23e854aa3dad","index.js":"1e795460deeeeb6163fe1c47a401e439e14ad954","core.mjs":"5b59f6235f41b192e40c17e58578fabd44510bd1","style.css":"ba8e2c78b204a7a95fe3a6991897b6fa3aa14425"},{"manifest.json":"7080528cfc03af22a0b6956f9f55bfb1325c2000","index.js":"4768b1db352c302bdafed4978d74c812f032e96a","core.mjs":"5b59f6235f41b192e40c17e58578fabd44510bd1","style.css":"308f191a255b98b26db217720d3410da220141de"},{"manifest.json":"3abe42b3e8b3dae8a682d146a21297909579d791","index.js":"33dd7daac3e3bc4eab4b3104c8cd54ade520f456","core.mjs":"5b59f6235f41b192e40c17e58578fabd44510bd1","style.css":"157acd4c9487836cbba7d666d39d018fa5c676b3"},{"manifest.json":"341238f0b82b7e1e4c51e423fb94c7f334c6e93f","index.js":"786b836d08fc7ad8d6ac3d069675b3fdc7f9d83a","core.mjs":"5b59f6235f41b192e40c17e58578fabd44510bd1","style.css":"a8efb2878b17daa9b2cb24be1541c40d7261b6c8"},{"manifest.json":"1340a1404112f8ba9064e7d9da44582d48608002","index.js":"ce1a7402923d03f8e3ebbf3e88a97407b77d0160","core.mjs":"5b59f6235f41b192e40c17e58578fabd44510bd1","style.css":"69276199b7b1fd57fe5481b4ea10dcdf883cde83"},{"manifest.json":"e338c2529358c3b60796f6bff3d97de8e68e6169","index.js":"fd3ed4cc8e87706e0798efe47e5dfaf54415d788","core.mjs":"5b59f6235f41b192e40c17e58578fabd44510bd1","style.css":"69276199b7b1fd57fe5481b4ea10dcdf883cde83"},{"manifest.json":"475180d517be0b078f52ac6c4bc6d5368507ff94","index.js":"ebb96da6c6977169e39f129a241f21d42e8ce0cc","core.mjs":"5b59f6235f41b192e40c17e58578fabd44510bd1","style.css":"69276199b7b1fd57fe5481b4ea10dcdf883cde83"},{"manifest.json":"1b0f944c66c5479b17cd1b35ae52b5d586d3c325","index.js":"f01c03b52fe21687e00294e23ff3754ef04012bd","core.mjs":"59e3c86614faa73737a4b3b688d62abe37f1f49a","style.css":"69276199b7b1fd57fe5481b4ea10dcdf883cde83"},{"manifest.json":"6edeef4ad554f965ec48197b7aae62cc2e9eff34","index.js":"d77973613e918441aae854ffb99b1e583c7a7dfb","core.mjs":"59e3c86614faa73737a4b3b688d62abe37f1f49a","style.css":"869f0ac3a5269ec3ca577a0d3508e082c96dd8f4"},{"manifest.json":"c28deb08eb86d763169ba37515600ea50531479b","index.js":"b6906950d7ba495e02bafb2f686f7c8d9f24a926","core.mjs":"e6ec677596a4f8088223f8b76161b946f610cee0","style.css":"e91533f3db6a092c3623d8c481396466e6bfca3a"},{"manifest.json":"a0bcec318e3beb13da1ab25c1171fe108927ae83","index.js":"3a6ded412ba019ca2f31a750db0020ab40fcf15c","core.mjs":"e6ec677596a4f8088223f8b76161b946f610cee0","style.css":"847f833006e2d2345040c9bcf41c137adef874de"}];
  const manifestHash=execFileSync('git',['hash-object','--no-filters',path.join(char,'manifest.json')],{encoding:'utf8'}).trim();
  const expected=versions.find(v=>v['manifest.json']===manifestHash);
  if(!expected)throw Error('Char 版本不匹配，停止升级。');
  for(const [f,sha] of Object.entries(expected)){
   const actual=execFileSync('git',['hash-object','--no-filters',path.join(char,f)],{encoding:'utf8'}).trim();
   if(actual!==sha)throw Error('Char 原文件已修改或版本不匹配：'+f+'；停止升级。');
  }
 }
 const backup=path.join(root,'persona-weaver-program-backups',new Date().toISOString().replace(/[:.]/g,'-'));
 fs.mkdirSync(backup,{recursive:true});
 fs.copyFileSync(path.join(user,'index.js'),path.join(backup,'index.js'));
 fs.copyFileSync(path.join(user,'manifest.json'),path.join(backup,'manifest.json'));
 if(charExists){fs.mkdirSync(path.join(backup,'ST-CharWeaver'));for(const f of charFiles)fs.copyFileSync(path.join(char,f),path.join(backup,'ST-CharWeaver',f));}
 let charCreated=false;
 try{
  if(!charExists){fs.mkdirSync(char);charCreated=true;}
  for(const f of charFiles)fs.copyFileSync(path.join(srcChar,f),path.join(char,f));
  if(!userAlreadyCurrent)for(const [f,t] of [['index.js',patched.source],['manifest.json',patched.manifest]]){const dst=path.join(user,f);fs.writeFileSync(dst+'.pw-upgrade-tmp',t);fs.renameSync(dst+'.pw-upgrade-tmp',dst);}
 }catch(e){
  for(const f of ['index.js','manifest.json'])fs.copyFileSync(path.join(backup,f),path.join(user,f));
  if(charCreated)fs.rmSync(char,{recursive:true,force:true});
  if(charExists)for(const f of charFiles)fs.copyFileSync(path.join(backup,'ST-CharWeaver',f),path.join(char,f));
  throw e;
 }
 console.log('安装完成。原 User 目录：'+user+'\n新 Char 目录：'+char+'\n程序备份：'+backup+'\n保留原有浏览器数据；重新加载酒馆页面。');
}catch(e){console.error('升级失败：'+e.message);process.exitCode=1;}finally{fs.rmSync(temp,{recursive:true,force:true});}
