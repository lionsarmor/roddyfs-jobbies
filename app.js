'use strict';
const get = id => document.getElementById(id);
const filters = ['search', 'status', 'type', 'travel'].map(get);
const [search, statusFilter, typeFilter, travelFilter] = filters;
const money = new Intl.NumberFormat('en-US', {style:'currency',currency:'USD',maximumFractionDigits:2});
let category = 'Applications';
const categoryOf = row => row.category || 'Applications';
let records = [], visible = [], sort = 'date', order = -1;
const node = (tag, value, cls) => {
  const item = document.createElement(tag);
  if (value) item.textContent = value;
  if (cls) item.className = cls;
  return item;
};
const pay = row => {
  const amounts = [row.payMin, row.payMax].filter(v => v !== '' && v != null).map(v => money.format(v));
  return amounts.length ? [...new Set(amounts)].join(' – ') + (row.payUnit ? ' / ' + row.payUnit : '') : row.payNote || '';
};
const travel = row => row.travelPct == null ? row.travel : row.travelPct + '% travel';
function details(row) {
  get('detail-title').textContent = row.company;
  const list = node('dl');
  const values = {
    Position:row.role, Status:row.status, Date:row.date, 'Date source':row.basis,
    'Work type':row.workType, Location:row.location, 'Work arrangement':row.workMode,
    Travel:travel(row), 'Pay range':pay(row), 'Required license':row.license, 'License progress':row.licenseStatus, Notes:row.notes, Recruiter:row.contactName,
    'Contact email':row.email, 'Contact phone':row.phone, 'Email sender':row.evidenceEmail
  };
  for (const [label, value] of Object.entries(values)) {
    if (!value && ['Required license','License progress','Notes'].includes(label)) continue;
    list.append(node('dt',label),node('dd',value || '—'));
  }
  const links = node('div','','links');
  for (const [label, url] of [['Open source email',row.source],['Open status update',row.update]]) {
    if (!/^https:\/\/mail\.google\.com\/mail\//.test(url)) continue;
    const link = node('a',label);
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    links.append(link);
  }
  if (row.posting && /^https:\/\//.test(row.posting)) {
    const link=node('a',row.category === 'RoddyFS contracts' ? 'Open contract lead source' : 'Employer posting or careers page');
    link.href=row.posting; link.target='_blank'; link.rel='noopener noreferrer'; links.append(link);
  }
  get('detail-body').replaceChildren(list,links);
  get('detail').showModal();
}
function render() {
  const terms = search.value.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const travelPredicate = {
    '100': row => row.travelPct === 100,
    required: row => Boolean(travel(row)),
    unknown: row => !travel(row)
  }[travelFilter.value] || (() => true);
  const scope = records.filter(row => categoryOf(row) === category);
  visible = scope.filter(row => {
    const index = Object.values(row).concat(pay(row),travel(row)).join(' ').toLowerCase();
    return terms.every(term => index.includes(term)) &&
      (!statusFilter.value || row.status === statusFilter.value) &&
      (!typeFilter.value || row.workType === typeFilter.value) && travelPredicate(row);
  }).sort((a,b) => {
    const x=a[sort], y=b[sort];
    if (x === y) return b.date.localeCompare(a.date);
    if (x === '' || x == null) return 1;
    if (y === '' || y == null) return -1;
    return order * String(x).localeCompare(String(y),undefined,{numeric:true,sensitivity:'base'});
  });
  document.querySelectorAll('[data-sort]').forEach(button => {
    const active = button.dataset.sort === sort;
    button.closest('th').setAttribute('aria-sort',active ? (order === 1 ? 'ascending' : 'descending') : 'none');
  });
  const fragment = document.createDocumentFragment();
  for (const row of visible) {
    const tr = node('tr');
    const company = node('td');
    company.append(node('strong',row.company),node('span',row.role || 'Role unspecified','secondary'));
    const status = node('td');
    status.append(node('span',row.status,'pill '+row.status.toLowerCase()));
    const location = node('td',row.location || '—');
    const secondary = [travel(row),row.workMode].filter(Boolean).join(' · ');
    if (secondary) location.append(node('span',secondary,'secondary'));
    const control = node('td');
    const button = node('button','View');
    button.setAttribute('aria-label','View '+row.company+' record'+(row.role?' for '+row.role:''));
    button.addEventListener('click',() => details(row));
    control.append(button);
    tr.append(node('td',row.date),company,status,node('td',row.workType || '—'),location,node('td',pay(row) || '—'),control);
    fragment.append(tr);
  }
  if (!visible.length) {
    const tr = node('tr'), cell = node('td','No records match these filters.','empty');
    cell.colSpan = 7;
    tr.append(cell);
    fragment.append(tr);
  }
  get('rows').replaceChildren(fragment);
  get('shown').textContent = visible.length + ' of ' + scope.length + ' ' + category.toLowerCase() + (category==='License required'?' jobs':'');
  get('export').disabled = !visible.length;
}
function options(select, key) {
  for (const value of [...new Set(records.filter(r=>categoryOf(r)===category).map(r => r[key]).filter(Boolean))].sort()) {
    select.append(new Option(value,value));
  }
}
filters.forEach(el => el.addEventListener('input',render));
get('reset').addEventListener('click',() => {filters.forEach(el => {el.value='';}); render();});
document.querySelectorAll('[data-sort]').forEach(button => button.addEventListener('click',() => {
  const selected = button.dataset.sort;
  order = selected === sort ? -order : selected === 'date' ? -1 : 1;
  sort = selected;
  render();
}));
get('export').addEventListener('click',() => {
  if (!visible.length) return;
  const keys = [...new Set(visible.flatMap(row=>Object.keys(row)))];
  const cell = v => {
    const value = String(v ?? '');
    return '"' + (/^[=+@\-\t\r]/.test(value) ? "'" : '') + value.replaceAll('"','""') + '"';
  };
  const csv = [keys, ...visible.map(row => keys.map(key => row[key]))].map(row => row.map(cell).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['\ufeff',csv],{type:'text/csv;charset=utf-8'}));
  const link = node('a');
  link.href = url;
  link.download = 'jobbies-2026.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url),1000);
});
get('export').disabled = true;
function refreshOptions() {
  for (const [select,key] of [[statusFilter,'status'],[typeFilter,'workType']]) {
    select.length=1; options(select,key);
  }
}
const categories = [...document.querySelectorAll('[data-category]')];
let unlocked = false;
function updateSection() {
  const tracker = location.hash === '#tracker';
  get('contractor-resources').hidden = tracker;
  get('workspace').hidden = !tracker || !unlocked;
  get('lock').hidden = !tracker || unlocked;
  const active = tracker ? 'tracker-tab' : 'resource-tab';
  for (const id of ['tracker-tab', 'resource-tab']) {
    if (active === id) get(id).setAttribute('aria-current','page');
    else get(id).removeAttribute('aria-current');
  }
  document.title = tracker ? 'Jobbies · Job tracker' : 'Jobbies · Contractor Resources';
  if (!tracker) {
    get('passphrase').value = '';
    get('unlock-message').textContent = '';
    get('business-dialog').close();
    get('detail').close();
  }
}
window.addEventListener('hashchange', () => {
  updateSection();
  window.scrollTo(0, 0);
});
get('business').addEventListener('click', () => get('business-dialog').showModal());
get('relock').addEventListener('click', () => location.reload());
updateSection();
for (const button of categories) button.addEventListener('click',()=>{
  category=button.dataset.category;
  categories.forEach(b=>b.setAttribute('aria-pressed',String(b===button)));
  filters.forEach(el=>{el.value='';});
  refreshOptions(); render();
});
function openTracker(data) {
  records=data;
  const applied=records.filter(r=>categoryOf(r)==='Applications');
  get('total').textContent=applied.length;
  get('companies').textContent=new Set(applied.map(r=>r.company)).size;
  get('interviews').textContent=applied.filter(r=>r.status==='Interview').length;
  for (const b of categories) b.textContent=b.dataset.category+' ('+records.filter(r=>categoryOf(r)===b.dataset.category).length+')';
  unlocked=true;
  refreshOptions(); render(); updateSection();
}
const bytes = value => Uint8Array.from(atob(value),ch=>ch.charCodeAt(0));
get('unlock-form').addEventListener('submit',async event=>{
  event.preventDefault();
  const button=get('unlock-submit'), message=get('unlock-message');
  button.disabled=true; message.textContent='Opening tracker…';
  try {
    const res=await fetch('records.enc.json',{cache:'no-store'});
    if (!res.ok) throw new Error('load');
    const vault=await res.json();
    const material=await crypto.subtle.importKey('raw',new TextEncoder().encode(get('passphrase').value),'PBKDF2',false,['deriveKey']);
    const key=await crypto.subtle.deriveKey({name:'PBKDF2',salt:bytes(vault.salt),iterations:vault.iterations,hash:'SHA-256'},material,{name:'AES-GCM',length:256},false,['decrypt']);
    const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(vault.iv)},key,bytes(vault.data));
    if (location.hash !== '#tracker') return;
    openTracker(JSON.parse(new TextDecoder().decode(plain)));
    get('passphrase').value=''; message.textContent=''; get('search').focus();
  } catch(error) {
    message.textContent=error.name==='OperationError'?'Incorrect password. Try again.':'Could not open the tracker. Reload and try again.';
  } finally {button.disabled=false;}
});
