const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {createRequire} = require('node:module');
const {DatabaseSync} = require('node:sqlite');
(async()=>{
 for(const asyncMode of [false,true]){
 const db=new DatabaseSync(':memory:');
 const adapter=asyncMode?{exec:async sql=>db.exec(sql),prepare(sql){const stmt=db.prepare(sql);return Object.fromEntries(['all','get','run'].map(key=>[key,async(...args)=>stmt[key](...args)]));}}:db;
 const root=path.join(__dirname,'..'),localRequire=createRequire(path.join(root,'server.js')),module={exports:{}};
 vm.runInNewContext(fs.readFileSync(path.join(root,'server.js'),'utf8'),{require:name=>name==='./database'?{openDatabase:()=>adapter}:localRequire(name),module,__dirname:root,Buffer,URL,console,process:{env:{ADMIN_EMAIL:'admin@example.test',ADMIN_PASSWORD:'test-password-long'}}});
 await module.exports.initializeDatabase();
 async function request(method,url,body,token){let status,data;await module.exports.handler({method,url,body,headers:{authorization:token?'Bearer '+token:''}},{writeHead(code){status=code;},end(value){data=JSON.parse(value);}});return{status,data};}
 const login=await request('POST','/api/auth/login',{email:'admin@example.test',password:'test-password-long'}),token=login.data.token;
 const body={name:'Size inventory tee',price:500,stock:99,category:'T-Shirts',brand:'Other',image:'images/hoodie.jpeg',sizes:['S','M'],colors:[],sizeStock:{S:0,M:3}};
 const created=await request('POST','/api/products',body,token);assert.equal(created.status,201);assert.equal(created.data.stock,3);assert.equal(created.data.sizeStock.M,3);
 const id=created.data.id;
 assert.equal((await request('POST','/api/products',{...body,sizeStock:{S:-1,M:2}},token)).status,400);
 assert.equal((await request('POST','/api/products',{...body,sizeStock:{S:1.5,M:2}},token)).status,400);
 assert.equal((await request('POST','/api/products',{...body,sizeStock:{M:2}},token)).status,400);
 const edited=await request('PUT','/api/products/'+id,{...body,sizeStock:{S:2,M:4}},token);assert.equal(edited.data.stock,6);
 const preserved=await request('PUT','/api/products/'+id,{...body,sizeStock:undefined,bestSeller:true},token);assert.equal(preserved.data.sizeStock.M,4);
 const order={name:'Customer Test',email:'customer@example.test',phone:'01000000000',address:'Test street Cairo',governorate:'asyut',paymentMethod:'cash_deposit',depositChannel:'instapay',paymentScreenshot:'data:image/png;base64,aGVsbG8=',items:[{id,size:'S',quantity:3}]};
 assert.equal((await request('POST','/api/orders',order)).status,400);
 assert.equal((await request('POST','/api/orders',{...order,items:[{id,size:'S',quantity:2},{id,size:'S',quantity:1}]})).status,400);
 assert.equal((await request('POST','/api/orders',{...order,items:[{id,size:'S',quantity:2}]})).status,201);
 const legacy=(await request('GET','/api/products/1')).data;assert.equal(legacy.sizeStock,null);
 db.close();
 }
 console.log('Passed: sync/async size stock migration, totals, validation, editing, visibility preservation, legacy products and aggregate size limits on orders.');
})().catch(error=>{console.error(error);process.exitCode=1;});
