'use strict';
// Only the public directory and the original encrypted tracker are downloaded.
// All partner notes, imported data, documents and modifications stay on this origin.
(()=>{
  const enc=new TextEncoder(),dec=new TextDecoder(),iterations=600000;
  const bytes=s=>Uint8Array.from(atob(s),v=>v.charCodeAt(0));
  function b64(array){
    const parts=[];for(let i=0;i<array.length;i+=16384)parts.push(String.fromCharCode(...array.subarray(i,i+16384)));
    return btoa(parts.join(''));
  }
  let db,session,profile,part='history',localVault,saving=false;
  const random=n=>crypto.getRandomValues(new Uint8Array(n));
  const openStore=new Promise((resolve,reject)=>{
    try{
      const req=indexedDB.open('jobbies-private',1);
      req.onupgradeneeded=()=>req.result.createObjectStore('vault');
      req.onerror=()=>reject(req.error);
      req.onsuccess=()=>{
        db=req.result;
        const read=db.transaction('vault').objectStore('vault').get('current');
        read.onerror=()=>reject(read.error);
        read.onsuccess=()=>{localVault=read.result;resolve(true)};
      };
    }catch(e){reject(e)}
  }).catch(()=>false);
  async function keyFor(password,salt,rounds=iterations){
    if(!Number.isInteger(rounds)||rounds<100000||rounds>2000000)throw Error('Invalid backup');
    const material=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveKey']);
    const key=await crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:rounds,hash:'SHA-256'},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
    return {key,salt,rounds};
  }
  async function decrypt(v,password){
    const ctx=await keyFor(password,bytes(v.salt),v.iterations);
    const raw=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(v.iv)},ctx.key,bytes(v.data));
    return [ctx,JSON.parse(dec.decode(raw))];
  }
  async function store(value,ctx,replace=false){
    if(!await openStore)throw Error('Enable browser storage to save changes.');
    const iv=random(12);
    const data=await crypto.subtle.encrypt({name:'AES-GCM',iv},ctx.key,enc.encode(JSON.stringify(value)));
    const vault={format:'Jobbies-encrypted-1',salt:b64(ctx.salt),iterations:ctx.rounds,iv:b64(iv),data:b64(new Uint8Array(data))};
    await new Promise((resolve,reject)=>{
      const tx=db.transaction('vault','readwrite'),table=tx.objectStore('vault'),read=table.get('current');
      read.onsuccess=()=>{
        if(!replace && read.result?.iv!==localVault?.iv){tx.abort();return}
        table.put(vault,'current');
      };
      tx.oncomplete=resolve;tx.onabort=()=>reject(Error('Storage full or another tab changed this workspace. Reload before retrying.'));
    });
    localVault=vault;
  }
  const notice=text=>get('notice').textContent=text;
  const stages={partners:['Prospect','Public','Needs you','Contacted','Account created','Prepared','Submitted','Approved','Inactive'],bids:['Lead','Qualifying','Draft','Submitted','Won','Lost','Archived']};
  const validate=p=>{
    if(p.format!=='Jobbies-1'||!['partners','answers','files','records','bids'].every(k=>Array.isArray(p[k])&&p[k].every(v=>v&&typeof v==='object')))throw Error('Invalid workspace');
    if(p.files.some(f=>typeof f.body!=='string'||!/^[-\w ,.()\u0080-\uFFFF]+\.(docx?|pdf|txt)$/i.test(f.name)))throw Error('Invalid file');
    if(p.records.some(r=>!r.company||!r.date||!r.status))throw Error('Invalid records');
  };
  function begin(data,ctx){
    validate(data);profile=data;session=ctx;
    get('restore').reset();get('unlock-form').reset();get('unlock-message').textContent='';
    openTracker(data.records);switchPart('history');openBid();
  }
  async function starter(items){
    const contacts=(await directory).filter(x=>x.partner);
    return {format:'Jobbies-1',records:items,partners:contacts.map(c=>({name:c.name,category:c.group,url:c.links[0][1],services:c.about,stage:'Prospect'})),
      bids:items.filter(r=>r.category==='RoddyFS contracts').map(r=>({stage:'Lead',company:r.company,name:r.role,scope:r.notes,url:r.posting,contact:r.email})),files:[],answers:[]};
  }
  openStore.then(ok=>{
    if(!window.isSecureContext){
      get('lock-copy').textContent='Open Jobbies over HTTPS to use private records.';
      get('unlock-form').hidden=get('setup').hidden=true;return;
    }
    if(new URLSearchParams(location.search).get('setup')==='1'&&!localVault)get('setup').open=true;
    if(localVault){
      get('lock-copy').textContent='Unlock the encrypted workspace saved in this browser.';
      get('setup').querySelector('summary').textContent='Restore a backup';
    }else if(!ok)get('lock-copy').textContent='Storage is unavailable. You can read the original tracker, but edits require browser storage.';
    else get('lock-copy').textContent='Use your existing tracker password, or import your private file below to bring over partner history and résumés.';
  });
  get('unlock-form').onsubmit=async e=>{
    e.preventDefault();
    const btn=get('unlock-submit'),msg=get('unlock-message'),password=get('passphrase').value;
    btn.disabled=true;msg.textContent='Unlocking…';
    try{
      await openStore;
      const [ctx,raw]=await decrypt(localVault||await readJSON('records.enc.json'),password);
      const data=Array.isArray(raw)?await starter(raw):raw;
      if(location.hash!=='#tracker')return;
      begin(data,ctx);
      if(!localVault)notice('Original tracker with public partner links. To load saved contacts, bids, answers and documents, lock and choose Import private workspace.');
    }catch(e){msg.textContent=e.name==='OperationError'?'Incorrect password. Please try again.':'Unable to open your tracker. Check the site connection and try again.'}
    finally{btn.disabled=false}
  };
  get('restore-file').onchange=async()=>{
    const file=get('restore-file').files[0];if(!file)return;
    get('restore-note').textContent=file.name;
    const backup=(await file.slice(0,120).text()).includes('Jobbies-encrypted-1');
    get('key-label').textContent=backup?'Backup password':'New local password (10+ characters)';
    get('new-key').minLength=backup?1:10;
    get('new-key').autocomplete=backup?'current-password':'new-password';
  };
  get('restore').onsubmit=async e=>{
    e.preventDefault();
    const file=get('restore-file').files[0],password=get('new-key').value,btn=get('import-btn'),msg=get('restore-note');
    btn.disabled=true;msg.textContent='Checking file…';
    try{
      if(!await openStore)throw Error('Browser storage is unavailable.');
      if(!file||file.size>50000000)throw Error('Choose a Jobbies file under 50 MB.');
      const raw=JSON.parse(await file.text()),backup=raw.format==='Jobbies-encrypted-1';
      if(!backup&&password.length<10)throw Error('Use at least 10 characters for your local password.');
      const [ctx,data]=backup?await decrypt(raw,password):[await keyFor(password,random(16)),raw];
      validate(data);
      if(localVault&&!confirm('Replace this browser’s saved workspace? Back up your changes first.')){msg.textContent='Import cancelled.';return}
      await store(data,ctx,true);
      if(data.preferences)window.dispatchEvent(new CustomEvent('restore-preferences',{detail:data.preferences}));
      begin(data,ctx);msg.textContent='';
      notice('Imported '+data.partners.length+' partners, '+data.bids.length+' bids and leads, '+data.answers.length+' answers and '+data.files.length+' files. Saved encrypted in this browser.');
    }catch(e){msg.textContent=e.name==='OperationError'?'Incorrect backup password.':e instanceof SyntaxError?'Choose the Jobbies private file or an exported backup.':e.message}
    finally{btn.disabled=false}
  };
  function download(blob,name){
    const a=node('a');a.href=URL.createObjectURL(blob);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);
  }
  get('backup').onclick=async()=>{
    try{
      let preferences;
      try{preferences=JSON.parse(localStorage.getItem('jobbies-filters-1'))}catch{}
      await store({...profile,preferences},session);
      download(new Blob([JSON.stringify(localVault)],{type:'application/json'}),'Jobbies-'+new Date().toISOString().slice(0,10)+'.jobbies');
      notice('Encrypted backup downloaded. Use your workspace password to restore it.');
    }catch(e){notice(e.message)}
  };
  async function change(fn){
    if(saving)return;
    saving=true;
    try{
      const data=structuredClone(profile);fn(data);validate(data);
      if(data.files.reduce((sum,f)=>sum+f.body.length,0)>34000000)throw Error('File library full. Remove an older copy before adding this one.');
      await store(data,session);
      profile=data;get('editor').close();notice('Saved in this browser.');renderPart();
      return true;
    }catch(e){
      if(get('editor').open)get('editor-content').append(node('p',e.message,'notice'));
      else notice(e.message);
      return false;
    }finally{saving=false}
  }
  function missingApplications(existing, batch){
    if(batch?.format!=='Jobbies-applications-1'||!Array.isArray(batch.records)||!batch.records.length||batch.records.length>500)
      throw Error('Choose a Jobbies application update file.');
    const identity=r=>JSON.stringify([r.date,r.company.trim().toLowerCase(),(r.role||'').trim().toLowerCase()]);
    const seen=new Set(existing.filter(r=>categoryOf(r)==='Applications').map(identity));
    const additions=[];
    for(const r of batch.records){
      if(!r || !['company','role','date','status'].every(k=>typeof r[k]==='string'&&r[k].trim())
          || !/^\d{4}-\d{2}-\d{2}$/.test(r.date) || categoryOf(r)!=='Applications'
          || Object.values(r).some(x=>x!=null&&!['string','number'].includes(typeof x))
          || [r.posting,r.source,r.update].some(u=>u && !/^https:\/\//i.test(u)))
        throw Error('Invalid application record. No changes saved.');
      const id=identity(r);
      if(!seen.has(id)){seen.add(id);additions.push(r)}
    }
    return additions;
  }
  get('import-applications').onclick=()=>get('application-file').click();
  get('application-file').onchange=async e=>{
    const file=e.target.files[0];e.target.value='';
    if(!file||!profile||saving)return;
    try{
      if(file.size>2000000)throw Error('Choose an application update under 2 MB.');
      const rows=missingApplications(profile.records,JSON.parse(await file.text()));
      if(!rows.length){notice('All applications in this file are already saved.');return}
      if(!await change(data=>data.records.push(...rows)))return;
      category='Applications';sort='date';order=-1;
      filters.forEach(el=>el.value='');
      categories.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.category===category)));
      openTracker(profile.records);switchPart('history');
      notice('Saved '+rows.length+' new application'+(rows.length===1?'':'s')+' in this browser. Existing records were preserved.');
    }catch(err){notice(err instanceof SyntaxError?'Choose a valid application update file.':err.message)}
  };
  function switchPart(k){
    part=k;notice('');
    document.querySelectorAll('[data-part]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.part===k)));
    get('history').hidden=k!=='history';get('manage').hidden=!stages[k];get('library').hidden=k!=='files';
    if(stages[k]){
      get('stage').replaceChildren(new Option('All statuses',''),...stages[k].map(s=>new Option(s,s)));
      get('manage-search').value='';get('manage-search').placeholder=k==='partners'?'Search partners, contacts, requirements or notes':'Search bids, projects, deadlines or proposals';
      get('add-item').textContent=k==='partners'?'Add partner':'Add bid';
    }
    renderPart();
  }
  for(const button of document.querySelectorAll('[data-part]'))button.onclick=()=>switchPart(button.dataset.part);
  const fields={
    partners:[['name','Company'],['stage','Status'],['category','Trade or category'],['contact','Contact name, email or phone'],['due','Follow up on','date'],['url','Company or signup link','url'],['requirements','Onboarding requirements',3],['follow','Next step',2],['services','Services',2],['notes','Contact history and notes',4]],
    bids:[['name','Project'],['stage','Status'],['company','Customer or contractor'],['contact','Contact name, email or phone'],['due','Deadline (local time)','datetime-local'],['url','Bid portal or listing','url'],['scope','Scope',4],['proposal','Proposal draft',8]],
    answers:[['name','Question'],['text','Saved answer',5]]
  };
  let pendingBid=null;
  window.addEventListener('start-bid',e=>{
    pendingBid={name:e.detail.name,company:e.detail.company,scope:e.detail.scope,url:e.detail.url,stage:'Lead'};
    location.hash='#tracker';
    if(unlocked)openBid();
  });
  function openBid(){
    if(!pendingBid)return;
    switchPart('bids');edit('bids',-1,pendingBid);pendingBid=null;
  }
  function edit(kind,index=-1,initial={}){
    const data=index<0?initial:profile[kind][index],form=node('form');form.id='edit-form';form.method='dialog';
    for(const [name,caption,type] of fields[kind]){
      const label=node('label',caption,typeof type==='number'||kind==='answers'?'full':'');
      const input=node(name==='stage'?'select':typeof type==='number'?'textarea':'input');
      if(name==='stage')input.append(...stages[kind].map(s=>new Option(s,s)));
      else if(typeof type==='number')input.rows=type;
      else input.type=type||'text';
      input.required=['name','text'].includes(name);input.name=name;
      if(data[name])input.value=data[name];label.append(input);form.append(label);
    }
    const controls=node('div','','actions full');
    const save=node('button','Save','solid');save.type='submit';controls.append(save);
    if(data.url)controls.append(external('Open source',data.url));
    if(kind==='partners'&&index>=0)controls.append(action('Start a bid',async()=>{
      const value={...data,...Object.fromEntries(new FormData(form))};
      if(!form.reportValidity())return;
      if(!await change(d=>{d.partners[index]=value}))return;
      switchPart('bids');edit('bids',-1,{company:value.name,contact:value.contact,url:value.url});
    }));
    if(kind==='bids'){
      const draft=form.elements.namedItem('proposal');
      controls.append(action('Draft proposal',()=>{
        const x=Object.fromEntries(new FormData(form));
        if(draft.value&&!confirm('Replace the current draft with a new outline?'))return;
        draft.value=['Roddy Field Services',x.name||'[Project name]','', 'Prepared for '+(x.company||'[Customer]'),'','Scope of work',x.scope||'[List work, materials and deliverables]','','Schedule and access','[Confirm site access, start date and completion]','','Price and terms','[Add labor, materials, travel, exclusions and payment terms]','','James Weeks','James@roddyfs.com'].join('\n');
        if(form.elements.namedItem('stage').value==='Lead')form.elements.namedItem('stage').value='Draft';
        draft.focus();
      }),copyButton('Copy proposal',()=>draft.value));
    }
    if(index>=0)controls.append(action('Remove',()=>remove(kind,index)));
    form.append(controls);
    form.onsubmit=e=>{
      e.preventDefault();const value={...data,...Object.fromEntries(new FormData(form))};
      if(value.url&&!/^https:\/\//i.test(value.url)){form.append(node('p','Use a secure https:// link.','full'));return}
      change(d=>{if(index<0)d[kind].unshift(value);else d[kind][index]=value});
    };
    modal((index<0?'New ':'Edit ')+({partners:'partner',bids:'bid',answers:'answer'})[kind],form);
  }
  function remove(key,index){
    if(confirm('Remove “'+profile[key][index].name+'” from this browser?'))change(d=>d[key].splice(index,1));
  }
  function copyButton(text,value){
    const b=action(text,async()=>{try{await navigator.clipboard.writeText(value());b.textContent='Copied'}catch{b.textContent='Select and copy manually'}});return b;
  }
  function renderPart(){
    if(!profile||part==='history')return;
    if(part==='files')return renderLibrary();
    const box=get('manage-list'),wanted=get('stage').value,q=get('manage-search').value;
    box.replaceChildren();
    const rows=profile[part].map((r,i)=>({r,i})).filter(({r})=>(!wanted||r.stage===wanted)&&matches(q,...Object.values(r)));
    const active=r=>!['Archived','Won','Lost','Inactive'].includes(r.stage);
    rows.sort((a,b)=>Number(active(b.r))-Number(active(a.r))||(a.r.due||'z').localeCompare(b.r.due||'z')||a.r.name.localeCompare(b.r.name));
    const counts=part==='bids'?['Submitted','Won','Lost'].map(status=>profile.bids.filter(b=>b.stage===status).length+' '+status.toLowerCase()).join(' · '):'';
    get('manage-count').textContent=rows.length+' of '+profile[part].length+' '+part+(counts?' · '+counts:'');
    if(!rows.length)box.append(node('p','No matching '+part+'.'));
    for(const {r,i} of rows){
      const el=node('article','','entry'),line=node('div','','line'),controls=node('div','','actions');
      line.append(node('h3',r.name),node('span',r.stage,'pill'));
      el.append(line,node('p',[r.company||r.category,r.contact].filter(Boolean).join(' · ')));
      if(r.due)el.append(node('p',(part==='partners'?'Follow up ':'Due ')+r.due.replace('T',' ')));
      if(r.follow||r.scope)el.append(node('p',(r.follow||r.scope).slice(0,185)));
      controls.append(action(part==='partners'?'View / edit':'Review bid',()=>edit(part,i)));
      if(r.url)controls.append(external('Open source',r.url));
      el.append(controls);box.append(el);
    }
  }
  function renderLibrary(){
    const q=get('library-search').value;
    for(const key of ['files','answers']){
      const box=get(key+'-list');box.replaceChildren();
      profile[key].forEach((r,i)=>{
        if(!matches(q,r.name,r.text||''))return;
        const el=node('article','','entry'),buttons=node('div','','actions');
        el.append(node('h3',r.name));
        if(key==='files')buttons.append(action('Download',()=>download(new Blob([bytes(r.body)],{type:'application/octet-stream'}),r.name)));
        else {el.append(node('p',r.text));buttons.append(copyButton('Copy answer',()=>r.text),action('Edit',()=>edit(key,i)))}
        buttons.append(action('Remove',()=>remove(key,i)));el.append(buttons);box.append(el);
      });
      if(!box.children.length)box.append(node('p','No '+key+' to show.'));
    }
  }
  get('add-item').onclick=()=>edit(part);
  get('manage-search').oninput=get('stage').onchange=renderPart;
  get('library-search').oninput=renderLibrary;
  get('add-answer').onclick=()=>edit('answers');
  get('upload').onclick=()=>get('document').click();
  get('document').onchange=async e=>{
    const f=e.target.files[0];e.target.value='';if(!f)return;
    if(f.size>10000000||!/[.](docx?|pdf|txt)$/i.test(f.name))return notice('Choose a PDF, Word or text file up to 10 MB.');
    const name=f.name.replace(/[^-\w ,.()\u0080-\uFFFF]/g,'_');
    const i=profile.files.findIndex(v=>v.name===name);
    if(i>=0&&!confirm('Replace the existing copy of '+name+'?'))return;
    const body=b64(new Uint8Array(await f.arrayBuffer()));
    await change(d=>{if(i<0)d.files.push({name,body});else d.files[i]={name,body}});
  };
})();
