import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const source=readFileSync('discover.js','utf8');
const check=vm.runInNewContext('('+source.slice(source.indexOf('function classifyListing'),source.indexOf('function startDiscovery'))+')');
const match=(description,title='Network technician')=>check({description,title,location:'Rock Springs, WY'});
assert.equal(match('$20.00 to $49.00 per hour').floor,20);
assert.equal(match('Pay of $40/hr + benefits.').floor,40);
assert.equal(match('Up to $55 per hour').floor,null);
assert.equal(match('Base pay $100,000 per year').floor,null);
assert.equal(match('75–100% travel').pct,75);
assert.equal(match('Travel up to 100%').pct,0);
assert.equal(match('Travel extensively (up to 75–100%)').pct,0);
assert.equal(match('100% travel').pct,100);
assert.equal(match('No per diem, no lodging.').diem,false);
assert.equal(match('Company paid hotel stays.').lodging,true);
assert.equal(match('Per-Diem paid $125 a day for food and lodging.').lodging,false);
assert.equal(match('Per-Diem paid $125 a day for food and lodging.').diem,true);
assert.equal(match('An electrical license is required.').license,true);
assert.equal(match('','Senior wind technician').senior,true);
const read=p=>JSON.parse(readFileSync(p,'utf8'));
const directory=read('directory.json');
assert.equal(new Set(directory.map(d=>d.id)).size,directory.length);
for(const d of directory)for(const [label,url] of d.links){
 const u=new URL(url);assert.ok(label&&u.protocol==='https:'&&!u.username&&!u.password);
}
const feed=read('jobs.json');
assert.ok(feed.jobs.length>0);
assert.ok(!feed.jobs.some(j=>/\bparsons\b/i.test(j.title+' '+j.company)));
assert.ok(feed.jobs.every(j=>new URL(j.url).protocol==='https:'));
const html=readFileSync('index.html','utf8');
const ids=[...html.matchAll(/\bid="(.*?)"/g)].map(m=>m[1]);
assert.equal(ids.length,new Set(ids).size);
for(const file of ['discover.js','app.js','private.js']){
 const code=readFileSync(file,'utf8');new vm.Script(code);
 for(const [,id] of code.matchAll(/(?<!\.)\bget\('([^']+)'\)/g))assert.ok(ids.includes(id),id);
}
console.log('Passed pay, travel, lodging, qualifications, exclusions, links and interface tests.');
const priv=readFileSync('private.js','utf8');
const missing=vm.runInNewContext('('+priv.slice(priv.indexOf('function missingApplications'),priv.indexOf("get('import-applications').onclick"))+')',{categoryOf:r=>r.category||'Applications'});
const example={company:'Example Co',role:'Technician',date:'2026-01-01',status:'Applied'};
const batch={format:'Jobbies-applications-1',records:[example,{...example,company:'example co'}]};
assert.equal(missing([],batch).length,1);
assert.equal(missing([{...example,status:'Interview'}],batch).length,0);
assert.equal(missing([{...example,role:'Engineer'}],batch).length,1);
assert.throws(()=>missing([],{...batch,records:[{...example,posting:'javascript:void(0)'}]}));
assert.throws(()=>missing([],{format:'Jobbies-1',records:[example]}));
console.log('Passed application import, deduplication and validation tests.');
