'use strict';
function action(text,fn,style=''){
  const el=node('button',text,style); el.type='button'; el.addEventListener('click',fn);return el;
}
function external(text,url){
  if(!/^https:\/\//i.test(url||''))return node('span','Link unavailable');
  const a=node('a',text);a.href=url;a.rel='noopener noreferrer';a.target='_blank';return a;
}
function matches(q,...parts){
  const norm=v=>v.toLowerCase().replace(/[,.\-–/]+/g,' ');
  const hay=norm(parts.join(' '));
  return norm(q.trim()).split(/\s+/).every(w=>hay.includes(w));
}
function modal(title,...items){
  get('edit-title').textContent=title;get('editor-content').replaceChildren(...items);
  get('editor').showModal();get('editor').scrollTop=0;
}
async function readJSON(path){
  const res=await fetch(path,{cache:'no-cache'});if(!res.ok)throw Error('Unavailable');return res.json();
}
const directory=readJSON('directory.json').catch(()=>[]);
const resourceGroup=get('resource-group'),resourceQuery=get('resource-query');
directory.then(data=>{
  const groups=[...new Set(data.map(r=>r.group))];
  for(const group of groups)resourceGroup.add(new Option(group,group));
  function list(){
    const needle=resourceQuery.value.toLowerCase().trim();
    const exact=data.find(r=>r.name.toLowerCase()===needle);
    const items=data.filter(r=>(!exact||r===exact)&&(!resourceGroup.value||r.group===resourceGroup.value)&&
      matches(resourceQuery.value,r.group,r.name,r.about,...r.links.flat()));
    const box=get('resource-list');box.replaceChildren();
    get('resource-count').textContent=data.length?items.length+' of '+data.length+' resources':'Unable to load resources. Reload to retry.';
    if(!items.length&&data.length)box.append(node('p','No matching resources. Try another search or clear filters.'));
    for(const group of groups){
      const rows=items.filter(r=>r.group===group);if(!rows.length)continue;
      const title=node('h2',group,'group');title.append(node('small',rows.length));
      const grid=node('div','','cards');box.append(title,grid);
      for(const r of rows){
        const card=node('article','','card'),links=node('div','','actions');
        links.append(...r.links.map(([label,url])=>external(label,url)));
        const header=node('div','','line');
        const bid=action('+ Bid',()=>startBid(r.name,r.name,r.about,r.links[0][1]),'quick-bid');
        bid.setAttribute('aria-label','Start bid for '+r.name);
        header.append(node('h3',r.name));if(!['Other job boards','Staffing'].includes(group))header.append(bid);
        card.append(header,node('p',r.about),links);grid.append(card);
      }
    }
  }
  resourceQuery.oninput=resourceGroup.onchange=list;
  get('resource-clear').onclick=()=>{resourceGroup.value=resourceQuery.value='';list();resourceQuery.focus()};
  list();
});
function startBid(name,company,scope,url){
  window.dispatchEvent(new CustomEvent('start-bid',{detail:{name,company,scope,url}}));
}
function classifyListing(j){
  const s=j.description||'',t=j.title+' '+s;
  const rate=s.match(/\$\s*(\d{1,3}(?:\.\d{1,2})?)\s*(?:(?:[-–—]|to)\s*\$?\s*(\d{1,3}(?:\.\d{1,2})?))?\s*(?:\/\s*(?:hours?|hr\b|h\b)|per\s+(?:hour|hr)|an hour|hourly|hr\b)/i);
  const floor=rate&&!/(?:up to|maximum|about|approximately)\s*$/i.test(s.slice(Math.max(0,rate.index-24),rate.index))?Number(rate[1]):null;
  const travelText=t.replace(/travel(?:\s+extensively)?\s*\(\s*(up to\s+)?(\d+\s*[%–-]+\s*\d*%?)\)/ig,'travel $1$2');
  const travelLine=travelText.match(/(?:travel(?:ling|ing)?(?:\s+(?:required|expectations|approximately|of|is|at|least|up|to|for|around|about|domestically|internationally|the|time))*\s*[:=\-–]?\s*(?:up to\s*)?\d{1,3}\s*%?(?:\s*(?:-|–|to)\s*\d{1,3})?\s*(?:%|percent)|(?:up to\s*)?\d{1,3}\s*%?(?:\s*(?:-|–|to)\s*\d{1,3})?\s*(?:%|percent)\s*(?:of the time\s+|overnight |national |domestic |or more |weekly |regional )?travel)/i)?.[0]||'';
  const pct=travelLine&&!/up to/i.test(travelLine)?Math.min(...travelLine.match(/\d+/g).map(Number)):0;
  const benefit=(test)=>t.split(/[!?\n;]|\.\s/).some(line=>test.test(line)&&!/(\bno\b|not (?:eligible|provided|covered|included|available|offer)|without|unpaid|own expense|ineligible|doesn.t|at your own cost|not pay)/i.test(line));
  const diem=benefit(/per[ -]?diem|subsistence allowance/i);
  const allowance=t.match(/per[ -]?diem\s*(?:of|paid|is|:)?\s*\$\s*\d+(?:\.\d+)?\s*(?:\/day|a day|per day|daily)?/i)?.[0];
  const includesLodging=/per[ -]?diem[^.]{0,60}(?:food and lodging|meals and lodging|includes lodging)/i.test(t);
  const lodging=!includesLodging&&benefit(/(?:company|paid|provided|covered|reimbursed|arranged|free|allowance|pay for).{0,28}(?:lodging|hotels?|housing|travel accommodations)|(?:lodging|hotels?|housing|travel accommodations).{0,30}(?:paid|provided|covered|reimbursed|allowance|included|expenses)/i);
  const senior=/\b(senior|sr\.?|principal|director|manager|journeyman|journeyperson|master electrician|licensed electrician|staff engineer|lead|superintendent)\b/i.test(j.title);
  const license=/\b(?:journeyman|journeyperson|licensed|master)\s+(?:electrician|electrical)|(?:electrician|electrical).{0,25}licen[cs]e.{0,24}(required|mandatory|must)|(?:require[ds]?|must (?:hold|have|possess)).{0,55}(?:electrician|electrical)\s+licen[cs]e/i.test(t);
  const field=/fiber|fibre|splic|field|install|technician|telecom|network|cabling|commissioning|low.voltage|data center|equipment|systems admin|maintenance|infrastructure|electronics/i.test(j.title);
  const rank=(/rock springs|green river|sweetwater|kemmerer/i.test(j.location)?120:/wyoming|\bWY\b/i.test(j.location)?80:0)+(field?25:0)+(/splice|fiber|telecom|cabling|network|low.voltage|access control|field service/i.test(j.title)?14:0)+(diem?12:0)+(lodging?7:0)+(pct>=100?15:0)+(floor>=35?10:0);
  return {floor,rate:rate?.[0],travelLine,pct,diem,lodging,senior,license,field,rank,allowance,includesLodging};
}
function startDiscovery(){
  const prefKey='jobbies-filters-1';
  let prefs={hidden:[],saved:[]},jobs=[],loaded=false,limit=25;
  try{const data=JSON.parse(localStorage.getItem(prefKey));if(Array.isArray(data?.hidden)&&Array.isArray(data?.saved))prefs=data}catch{}
  window.addEventListener('restore-preferences',e=>{
    const copy=e.detail;
    if(!copy||![copy.hidden,copy.saved].every(a=>Array.isArray(a)&&a.every(x=>typeof x==='string')))return;
    prefs={hidden:[...new Set([...prefs.hidden,...copy.hidden])],saved:[...new Set([...prefs.saved,...copy.saved])]};
    persist();showHidden();if(loaded)show();
  });
  const persist=()=>{try{localStorage.setItem(prefKey,JSON.stringify(prefs))}catch{get('freshness').textContent='Browser storage is full or unavailable. Preferences will last for this tab only.'}};
  const hide=name=>{
    if(!name.trim()||/\bparsons\b/i.test(name))return;
    if(!prefs.hidden.some(x=>x.toLowerCase()===name.trim().toLowerCase()))prefs.hidden.push(name.trim());
    persist();showHidden();show();
  };
  function showHidden(){
    const box=get('excluded');box.replaceChildren(node('span','Parsons · always hidden','pill'));
    for(const name of prefs.hidden)box.append(action('Restore '+name,()=>{prefs.hidden=prefs.hidden.filter(v=>v!==name);persist();showHidden();show()}));
  }
  get('hide-company').onsubmit=e=>{e.preventDefault();hide(get('exclude').value);get('exclude').value=''};
  get('show-filters').onclick=()=>{get('criteria').hidden=!get('criteria').hidden;get('show-filters').setAttribute('aria-expanded',String(!get('criteria').hidden))};
  get('criteria').onsubmit=e=>e.preventDefault();
  const ids=['find','hourly','travel-match','skills','diem','lodging','saved-only'];
  for(const id of ids)get(id).oninput=()=>{limit=25;show()};
  get('reset-match').onclick=()=>{get('find').value='';get('criteria').reset();limit=25;show()};
  get('next-jobs').onclick=()=>{limit+=25;show()};
  function show(){
    const query=get('find').value,min=Number(get('hourly').value),tv=Number(get('travel-match').value),skills=get('skills').value;
    const rows=jobs.filter(j=> !/\bparsons\b/i.test(j.company+' '+j.title)&&!prefs.hidden.some(x=>j.company.toLowerCase().includes(x.toLowerCase()))&&
      (!get('saved-only').checked||prefs.saved.includes(j.url))&&(!min||j.floor>=min)&&
      (!get('diem').checked||j.diem)&&(!get('lodging').checked||j.lodging)&&
      (!tv||(tv===1?/travel/i.test(j.description+' '+j.title):j.pct>=tv&&j.pct<=100))&&
      (skills==='all'||(!j.senior&&!j.license&&(skills!=='field'||j.field)))&&
      matches(query,j.company,j.title,j.location,j.source,j.description));
    const box=get('results');box.replaceChildren();get('next-jobs').hidden=rows.length<=limit;
    const active=ids.slice(1).filter(id=>{const x=get(id);return x.type==='checkbox'?x.checked:x.value&&x.value!=='standard'}).length;
    get('show-filters').textContent=active?'Filters ('+active+')':'Filters';
    get('job-count').textContent=rows.length+' matches · local and field work first';
    if(!rows.length)box.append(node('p','No matches. Try fewer filters or check hidden companies.'));
    for(const job of rows.slice(0,limit)){
      const card=node('article','','job'),line=node('div','','line'),actions=node('div','','actions');
      const details=[job.rate,job.travelLine||(/travel required/i.test(job.description)?'Travel required':''),job.diem?(job.allowance||'Per diem')+(job.includesLodging?' incl. lodging':''):'',job.lodging?'Lodging':'',job.license?'Check electrical license':'',job.senior?'Check seniority':''].filter(Boolean);
      line.append(node('h3',job.title));
      if(details.length)line.append(node('span',details.join(' · '),'pill'));
      card.append(line,node('p',[job.company,job.location,job.source!==job.company?job.source:'',Date.now()-Date.parse(job.checked)>36*3600000?'Last seen '+new Date(job.checked).toLocaleDateString():''].filter(Boolean).join(' · ')));
      const saved=prefs.saved.includes(job.url);
      const save=action(saved?'Saved ✓':'Save',()=>{prefs.saved=saved?prefs.saved.filter(u=>u!==job.url):[...prefs.saved,job.url];persist();show()});
      save.setAttribute('aria-pressed',String(saved));
      actions.append(external('Open posting',job.url),action('Details',()=>modal(job.title,node('p',job.company+' · '+job.location),external('View original posting',job.url),node('p',job.description||'See the employer posting for details.'))),save,action('Start bid',()=>startBid(job.title,job.company,job.description.slice(0,1800),job.url)),action('Hide company',()=>hide(job.company)));
      card.append(actions);box.append(card);
    }
  }
  async function load(){
    if(location.hash!=='#jobs'||loaded)return;loaded=true;showHidden();
    try{
      const data=await readJSON('jobs.json');
      jobs=data.jobs.map(j=>({...j,...classifyListing(j)})).sort((a,b)=>b.rank-a.rank||a.company.localeCompare(b.company));
      const time=new Date(data.updated);
      const ok=data.sources.filter(s=>s.ok).length;
      get('freshness').textContent=(Date.now()-time>36*3600000?'Refresh overdue. Last check ':'Checked ')+time.toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})+' · '+ok+' of '+data.sources.length+' sources responded.';
      get('feeds').replaceChildren(...data.sources.map(s=>{
        const el=node('span',s.label);el.append(node('b',s.ok?String(s.count):s.count?'Cached ('+s.count+')':'Unavailable'));return el;
      }));show();
    }catch{loaded=false;get('freshness').textContent='Could not load the job feed. Reload to retry.'}
  }
  window.addEventListener('hashchange',load);load();
}
startDiscovery();
