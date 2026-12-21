const $=s=>document.querySelector(s),api=(u,o)=>fetch(u,o).then(async r=>{const d=await r.json();if(!r.ok)throw d;return d});
const t=(k,f)=>(window.i18n?i18n.t(k,f):(f!=null?f:k));
const esc=t=>String(t??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
api('/api/offices').then(o=>{const el=$('#office'); if(!el) return; const cur=el.value; el.innerHTML='<option value="" selected disabled>-- Select office --</option>'+o.map(x=>`<option value="${x.id}">${esc(x.name)}</option>`).join(''); if(cur) el.value=cur;});
$('#anon').onchange=e=>$('#contact').hidden=e.target.checked;

let REG={states:[],zones:[],cities:[],subCities:[],woredas:[]};
const opt=(items,ph)=>`<option value="">${esc(ph||'--')}</option>`+items.map(x=>`<option value="${x.id}">${esc(x.name)}</option>`).join('');
function show(id,on){const el=$(id); if(el) el.hidden=!on;}
function setOpts(sel,items,ph,auto){ if(!sel) return; sel.innerHTML=opt(items,ph); if(auto && items.length>0) sel.value=String(items[0].id); }
function syncLevel(){const el=$('#level'); if(!el) return ''; if($('#pWoreda')?.value) el.value='aanaa'; else if($('#pSub')?.value) el.value='kutaa_magaalaa'; else el.value='magaalaa'; const hint=$('#officeScope'); if(hint)hint.textContent=t(!$('#pCity')?.value?'form.scope.selectCity':'form.scope.'+el.value); return el.value;}
function setPath(){const parts=[]; const s=REG.states.find(x=>String(x.id)===$('#pState')?.value); if(s)parts.push(t('region.state')+': '+s.name);
 const z=REG.zones&&REG.zones.find(x=>String(x.id)===$('#pZone')?.value); if(z)parts.push(t('region.zone')+': '+z.name);
 const c=REG.cities.find(x=>String(x.id)===$('#pCity')?.value); if(c)parts.push(t('region.city')+': '+c.name);
 const sc=REG.subCities.find(x=>String(x.id)===$('#pSub')?.value); if(sc)parts.push(t('region.subCity')+': '+sc.name);
 const w=REG.woredas.find(x=>String(x.id)===$('#pWoreda')?.value); if(w)parts.push(t('region.woreda')+': '+w.name);
 const loc=parts.join(' -> ');
 const specific=(w&&w.name)||(sc&&sc.name)||(c&&c.name)||(z&&z.name)||(s&&s.name)||'';
  $('#locPath').textContent=loc; const ln=$('#locationName'); if(ln) ln.value=specific;
  const ids={locationStateId:s&&s.id,locationZoneId:z&&z.id,locationCityId:c&&c.id,locationSubId:sc&&sc.id,locationWoredaId:w&&w.id};
  for(const [id,val] of Object.entries(ids)){const el=$('#'+id); if(el) el.value=val||'';}
  syncLevel();}
function fillCities(auto){const sid=$('#pState').value; let cs=REG.cities.filter(c=>!sid||!c.state_id||String(c.state_id)===sid); if(!cs.length) cs=REG.cities.slice(); setOpts($('#pCity'),cs,'-- Select city --',auto); if($('#pCity').value) fillSubs(auto); else { setOpts($('#pSub'),[], '-- Select sub-city --', false); setOpts($('#pWoreda'),[], '-- Select woreda --', false); setPath(); } }
function fillSubs(auto){const cid=$('#pCity').value; const ss=cid?REG.subCities.filter(s=>String(s.city_id)===cid):[]; setOpts($('#pSub'),ss,cid?'-- Select sub-city --':'-- Select city first --',auto); if($('#pSub').value) fillCityWoredas(auto); else { setOpts($('#pWoreda'),[], cid?'-- Select woreda --':'-- Select sub-city first --', false); setPath(); } }
function fillCityWoredas(auto){const sid=$('#pSub').value; const ws=sid?REG.woredas.filter(w=>w.region_type==='city'&&String(w.sub_city_id)===sid):[]; setOpts($('#pWoreda'),ws,sid?'-- Select woreda --':'-- Select sub-city first --',auto); setPath();}
function resetLoc(){ ['pState','pCity','pSub','pWoreda'].forEach(id=>{const el=$('#'+id); if(el) el.value='';}); }
function applyLevel(){
 const l=$('#level')?$('#level').value:'aanaa';
 const citySel=!!$('#pCity')?.value, subSel=!!$('#pSub')?.value;
  show('#rowState', l==='naannoo' || l==='magaalaa' || l==='kutaa_magaalaa' || l==='aanaa');
  show('#rowCity', l==='magaalaa' || l==='kutaa_magaalaa' || l==='aanaa' || l==='naannoo');
  if($('#pCity')) $('#pCity').required=!$('#rowCity').hidden;
 show('#rowSub', (l==='magaalaa' || l==='kutaa_magaalaa' || l==='aanaa') && citySel);
  show('#rowWoreda', (l==='magaalaa' || l==='kutaa_magaalaa' || l==='aanaa') && subSel);
  if($('#pCity') && !$('#pCity').options.length) fillCities(false);
  if(citySel && $('#pSub') && !$('#pSub').options.length) fillSubs(false);
  if(subSel && $('#pWoreda') && !$('#pWoreda').options.length) fillCityWoredas(false);
  if(!citySel){ if($('#pSub')) $('#pSub').innerHTML=opt([], '-- Select sub-city --'); if($('#pWoreda')) $('#pWoreda').innerHTML=opt([], '-- Select woreda --'); }
  else if(!subSel){ if($('#pWoreda')) $('#pWoreda').innerHTML=opt([], '-- Select woreda --'); }
  setPath();
}
function pickByName(list, names){ const lower=names.map(n=>n.toLowerCase()); return list.find(x=>lower.includes(String(x.name||'').trim().toLowerCase())); }
function applyDefaults(){
  const st=pickByName(REG.states,['oromia','oromiyaa']); if(st && $('#pState')) $('#pState').value=String(st.id);
  fillCities(false);
  // keep dependent selects empty until parent selected
  if($('#pCity')) $('#pCity').value='';
  if($('#pSub')) $('#pSub').innerHTML=opt([], '-- Select sub-city --');
  if($('#pWoreda')) $('#pWoreda').innerHTML=opt([], '-- Select woreda --');
}
async function loadRegions(){try{REG=await api('/api/regions'); if($('#pState')) $('#pState').innerHTML=opt(REG.states,'--'); applyDefaults(); applyLevel();}catch(e){}}
if($('#level')) $('#level').onchange=()=>{ resetLoc(); if($('#pCity')) $('#pCity').innerHTML=opt([], '-- Select city --'); if($('#pSub')) $('#pSub').innerHTML=opt([], '-- Select sub-city --'); if($('#pWoreda')) $('#pWoreda').innerHTML=opt([], '-- Select woreda --'); applyDefaults(); applyLevel(); };
if($('#pState')) $('#pState').onchange=()=>{ if($('#pCity')) $('#pCity').value=''; if($('#pSub')) $('#pSub').innerHTML=opt([], '-- Select sub-city --'); if($('#pWoreda')) $('#pWoreda').innerHTML=opt([], '-- Select woreda --'); fillCities(false); applyLevel(); };
if($('#pCity')) $('#pCity').onchange=()=>{ if($('#pSub')) { $('#pSub').value=''; $('#pSub').innerHTML=opt([], '-- Select sub-city --'); } if($('#pWoreda')) { $('#pWoreda').value=''; $('#pWoreda').innerHTML=opt([], '-- Select woreda --'); } fillSubs(false); applyLevel(); };
if($('#pSub')) $('#pSub').onchange=()=>{ if($('#pWoreda')) { $('#pWoreda').value=''; $('#pWoreda').innerHTML=opt([], '-- Select woreda --'); } fillCityWoredas(false); applyLevel(); };
if($('#pWoreda')) $('#pWoreda').onchange=setPath;
loadRegions();

const picked=[];
const MAX_FILES=3,MAX_SIZE=5*1024*1024;
const ALLOWED={image:['image/jpeg','image/png','image/gif','image/webp','image/bmp'],video:['video/mp4','video/webm','video/ogg','video/quicktime'],audio:['audio/mpeg','audio/mp4','audio/ogg','audio/wav','audio/webm','audio/aac']};
const ALLOWED_EXT=/\.(jpg|jpeg|png|gif|webp|bmp|mp4|webm|ogg|mov|mp3|m4a|wav|aac|pdf|doc|docx|txt|xls|xlsx)$/i;
const fileKind=f=>f.type.startsWith('image/')?'image':f.type.startsWith('video/')?'video':f.type.startsWith('audio/')?'audio':'file';
function showFileErr(msg){const el=$('#fileErr'); if(!el) return; el.style.display=msg?'block':'none'; el.textContent=msg||'';}
function syncFiles(){const dt=new DataTransfer(); picked.forEach(f=>dt.items.add(f)); $('#files').files=dt.files;
  $('#fileList').innerHTML=picked.map((f,i)=>`<span class="file-chip">${esc(f.name)} <button type="button" class="file-remove" data-rm="${i}" aria-label="remove">x</button></span>`).join('');
  $('#fileList').querySelectorAll('[data-rm]').forEach(b=>b.onclick=()=>{picked.splice(+b.dataset.rm,1);syncFiles();showFileErr('');});}
function addPicked(file,expected){
  showFileErr('');
  if(!file) return;
  const kind=fileKind(file);
  const okType=(expected==='image'?file.type.startsWith('image/') : expected==='video'?file.type.startsWith('video/') : expected==='audio'?file.type.startsWith('audio/') : (file.type.startsWith('image/')||file.type.startsWith('video/')||file.type.startsWith('audio/')||file.type==='application/pdf'||file.type==='text/plain'||file.type==='application/msword'||file.type==='application/vnd.openxmlformats-officedocument.wordprocessingml.document'||file.type==='application/vnd.ms-excel'||file.type==='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'||ALLOWED_EXT.test(file.name)));
  if(!okType){showFileErr(t('form.fileTypeError','Invalid file type for this icon.')); return;}
  if(file.size>MAX_SIZE){showFileErr(t('form.fileSizeError','File too large (max 5MB).')); return;}
  if(picked.length>=MAX_FILES){showFileErr(t('form.fileCountError','Maximum 3 files allowed.')); return;}
  if(picked.some(p=>p.name===file.name&&p.size===file.size)){showFileErr(t('form.fileDupError','File already added.')); return;}
  picked.push(file); syncFiles();
}
const addBtn=$('#add2'), icons=$('#attachIcons');
if(addBtn){addBtn.onclick=()=>{const open=icons.hidden; icons.hidden=!open; addBtn.setAttribute('aria-expanded',String(open));};}
document.querySelectorAll('[data-pick]').forEach(btn=>btn.onclick=()=>{const map={image:'#pickImage',file:'#pickFile',audio:'#pickAudio',video:'#pickVideo'}; const inp=$(map[btn.dataset.pick]); if(inp){inp.value=''; inp.click();}});
[['#pickImage','image'],['#pickFile','file'],['#pickAudio','audio'],['#pickVideo','video']].forEach(([sel,kind])=>{const inp=$(sel); if(inp) inp.onchange=e=>{Array.from(e.target.files||[]).forEach(f=>addPicked(f,kind)); e.target.value='';};});

$('#f').onsubmit=async e=>{e.preventDefault();$('#res').innerHTML=''; syncLevel();
 try{syncFiles(); const d=await api('/api/feedback',{method:'POST',body:new FormData(e.target)});
  $('#res').innerHTML=`<div class="msg">${esc(t('track.thanks'))}<br><b>${d.tracking_no}</b></div>`;
   e.target.reset();picked.length=0;syncFiles();$('#contact').hidden=false;showFileErr(''); if(icons) icons.hidden=true;
   setTimeout(()=>{applyDefaults();applyLevel();},0);
 }catch(x){$('#res').innerHTML=`<div class="msg">${esc(x.error||t('msg.error'))}</div>`}};
async function track(){let no=$('#tn').value.trim().toUpperCase();
 if(!no)return;
 if(/^[0-9A-F]{8}$/.test(no))no='YU-'+no;
 if(!/^YU-[0-9A-F]{8}$/.test(no)){$('#tr').innerHTML=`<div class="msg">${esc(t('track.invalid'))}</div>`;return}
 $('#tn').value=no;
 try{const d=await api('/api/track/'+encodeURIComponent(no));
  const responses=d.responses.length?`<strong>${esc(t('track.responses'))}:</strong>`+d.responses.map(r=>`<p>${esc(r.body)}</p>`).join(''):`<p>${esc(t('track.none'))}</p>`;
  const comments=(d.comments&&d.comments.length)?`<strong>${esc(t('track.comments'))}:</strong>`+d.comments.map(c=>`<p>${esc(c.body)}</p>`).join(''):'';
  $('#tr').innerHTML=`<div class="msg"><b>${d.tracking_no}</b><br>${esc(d.office)} · ${esc(t('kind.'+d.kind,d.kind))} · <span class="tag">${esc(t('status.'+d.status,d.status))}</span><p>${esc(d.title)}</p>`+
   responses+comments+
   (d.responses.length&&!d.rated?`<div class="stars" aria-label="Rating">${[1,2,3,4,5].map(n=>`<button data-n="${n}" aria-label="${n}">★</button>`).join('')}</div>`:'')+
   `<label for="cm">${esc(t('track.commentLabel'))}</label><textarea id="cm" rows="3"></textarea><button class="go" id="cb" type="button">${esc(t('track.commentSend'))}</button><div id="ce"></div>`+'</div>';
  document.querySelectorAll('.stars button').forEach(b=>b.onclick=async()=>{await api(`/api/track/${no}/rate`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({stars:b.dataset.n})});track()});
  $('#cb').onclick=async()=>{const v=$('#cm').value.trim();if(!v)return;
   try{await api(`/api/track/${encodeURIComponent(no)}/comment`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({body:v})});track()}
   catch(x){$('#ce').innerHTML=`<div class="msg">${esc(x.error||t('msg.error'))}</div>`}};
 }catch(x){$('#tr').innerHTML=`<div class="msg">${esc(x.error||t('msg.error'))}</div>`}}
$('#tb').onclick=track;$('#tn').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();track()}};
document.addEventListener('langchange',()=>{if($('#tn').value.trim())track()});
