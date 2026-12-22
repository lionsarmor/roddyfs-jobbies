/* Public listing aggregation. No candidate data, credentials, or application writes. */
import {readFile,writeFile} from 'node:fs/promises';
import {jobFeedSources} from './job-feed-sources.mjs';
import {listingSources,publicListings} from './public-listing-adapters.mjs';
const feedFile = new URL('../jobs.json',import.meta.url);
const previous = JSON.parse(await readFile(feedFile,'utf8').catch(()=> '{}'));
const clean=value=>String(value||'').replace(/<\/(?:p|div|li|h\d|ul|section)>|<br\s*\/?>/gi,'\n').replace(/<[^>]*>/g,' ').replace(/&nbsp;/g,' ').replace(/&amp;/g,'&').replace(/&#39;/g,"'").replace(/&quot;/g,'"').replace(/[ \t]+/g,' ').trim();
const technical=title=>/fiber|fibre|splic|telecom|cabling|low.voltage|technician|field service|commissioning|infrastructure|network|electronics|installation|rollout/i.test(title)&&!/(?:director|vice president|sales|recruiter|account executive)/i.test(title);
const us=location=>/\bUS\b|\bUSA\b|United States|^US[- ,]|\bRemote\b|\b[A-Z]{2}\b/.test(location||'')&&!/India|Malaysia|China|Germany|France|United Kingdom|Australia|Japan|Singapore|Brazil/i.test(location||'');
async function read(url,options={}){const r=await fetch(url,{...options,headers:{'User-Agent':'Jobbies public employer discovery',...options.headers},signal:AbortSignal.timeout(25000)});if(!r.ok)throw Error('Employer feed returned '+r.status);return r.json();}
async function concurrent(list,count,fn){let index=0;const out=[];await Promise.all(Array.from({length:Math.min(count,list.length)},async()=>{while(index<list.length){const value=await fn(list[index++]);if(value)out.push(value);}}));return out;}
async function listings(source){
 if(source.kind==='greenhouse'){
  const raw=await read('https://boards-api.greenhouse.io/v1/boards/'+source.board+'/jobs?content=true');
  return raw.jobs.filter(j=>technical(j.title)&&us(j.location?.name)).map(j=>({title:j.title,company:source.company,location:j.location.name,description:clean(j.content.replaceAll('&lt;','<').replaceAll('&gt;','>')),url:j.absolute_url}));
 }
 if(source.kind==='remote'){
  const raw=await read(source.home);
  return raw.jobs.map(j=>({title:j.title||j.jobTitle,company:j.company_name||j.companyName,location:j.candidate_required_location||j.jobGeo||'Remote',description:clean(j.description||j.jobDescription),url:j.url}));
 }
 if(['dice','phenom','remoteok','himalayas','arbeitnow','rss','freelancer'].includes(source.kind))return publicListings(source);
 if(source.kind==='lever'){
  const raw=await read('https://api.lever.co/v0/postings/'+source.board+'?mode=json');if(!Array.isArray(raw))throw Error('Invalid Lever response');
  return raw.filter(j=>technical(j.text)).map(j=>({externalId:j.id,title:j.text,company:source.company,location:j.categories?.location||'United States',description:clean(j.descriptionPlain||j.description)+'\n'+(j.lists||[]).map(l=>l.text+'\n'+clean(l.content)).join('\n'),url:j.hostedUrl||j.applyUrl,employment:j.categories?.commitment||'',published:new Date(j.createdAt).toISOString()}));
 }
 if(source.kind==='smartrecruiters'){
  const url='https://api.smartrecruiters.com/v1/companies/'+source.board+'/postings';const raw=await read(url+'?limit=100'+(source.query?'&q='+encodeURIComponent(source.query):''));if(!Array.isArray(raw.content))throw Error('Invalid SmartRecruiters response');
  return concurrent(raw.content.filter(j=>technical(j.name)&&(!j.location?.country||j.location.country.toLowerCase()==='us')).slice(0,30),3,async item=>{
   const j=await read(url+'/'+item.id);if(!j.id||!j.jobAd?.sections)return null;return {externalId:j.id,title:j.name,company:source.company,location:[j.location?.city,j.location?.region,j.location?.country?.toUpperCase()].filter(Boolean).join(', '),description:Object.values(j.jobAd.sections).map(s=>clean(s.text)).join('\n'),url:j.applyUrl||'https://jobs.smartrecruiters.com/'+source.board+'/'+j.id,employment:j.typeOfEmployment?.label||'',published:j.releasedDate||''};
  });
 }
 const origin='https://'+source.host+'.myworkdayjobs.com',endpoint=origin+'/wday/cxs/'+source.tenant+'/'+source.board;
 const search=body=>read(endpoint+'/jobs',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 const first=await search({appliedFacets:{},limit:20,offset:0,searchText:source.queries[0]});if(!Array.isArray(first.jobPostings))throw Error('Invalid Workday response');
 const country=first.facets?.find(f=>f.values?.some(v=>/United States/i.test(v.descriptor)));const usCountry=country?.values.find(v=>/United States/i.test(v.descriptor));const appliedFacets=usCountry?{[country.facetParameter]:[usCountry.id]}:{};
 const found=new Map();
 for(const query of source.queries){for(let offset=0;offset<40;offset+=20){const result=await search({appliedFacets,limit:20,offset,searchText:query});for(const j of result.jobPostings||[])if(technical(j.title)&&(usCountry||us(j.locationsText)||/^\d+ Locations?$/i.test(j.locationsText||'')))found.set(j.externalPath,j);if(offset+20>=result.total)break;}}
 return concurrent([...found.values()].slice(0,25),3,async item=>{
  if(!item.externalPath?.startsWith('/job/'))return null;const {jobPostingInfo:j}=await read(endpoint+item.externalPath);if(!j?.canApply)return null;
  return {externalId:j.jobReqId,title:j.title,company:source.company,location:j.location||item.locationsText,description:clean(j.jobDescription),url:j.externalUrl||origin+'/'+source.board+item.externalPath,employment:j.timeType||'',published:j.startDate||''};
 });
}

const allSources=[...jobFeedSources,...listingSources,
 ...[['CoreWeave','coreweave'],['Astranis','astranis'],['Anduril','andurilindustries']].map(([company,board])=>({company,board,kind:'greenhouse'})),
 {kind:'remote',company:'Remotive',home:'https://remotive.com/api/remote-jobs'},
 {kind:'remote',company:'Jobicy',home:'https://jobicy.com/api/v2/remote-jobs?count=100'}];
const now=new Date().toISOString();
const reports=await concurrent(allSources,5,async source=>{
 const label=source.company;
 try{
  const all=await listings(source);
  const jobs=all.filter(j=>j && j.title && j.company && /^https:\/\//i.test(j.url) && !/\bparsons\b/i.test(j.company+' '+j.title) &&
    (technical(j.title)||(/remote|worldwide|united states|\bUSA?\b/i.test(j.location)&&/developer|systems admin|software engineer/i.test(j.title))))
  .map(j=>({company:String(j.company).slice(0,130),title:clean(j.title).slice(0,175),location:clean(j.location).slice(0,145),url:j.url,description:clean(j.description).replace(/\s+/g,' ').slice(0,22000),source:label,checked:now}));
  console.log(label,all.length,jobs.length);
  return {label,read:all.length,ok:true,checked:now,jobs};
 }catch(e){
  console.log(label,'unavailable',e.message.slice(0,65));
  const jobs=(previous.jobs||[]).filter(j=>j.source===label && Date.now()-Date.parse(j.checked)<72*3600000);
  return {label,ok:false,read:0,checked:now,jobs};
 }
});
if(!reports.some(s=>s.ok&&s.jobs.length))throw Error('No new results. Last snapshot preserved.');
const jobs=[...new Map(reports.flatMap(s=>s.jobs).map(j=>[j.url,j])).values()];
const sources=reports.map(({jobs,...s})=>({...s,count:jobs.length})).sort((a,b)=>a.label.localeCompare(b.label));
await writeFile(feedFile,JSON.stringify({updated:now,sources,jobs})+'\n');
console.log('Saved',jobs.length,'jobs.');
