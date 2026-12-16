const $=s=>document.querySelector(s),api=(u,o)=>fetch(u,o).then(async r=>{const d=await r.json();if(!r.ok)throw d;return d});
const t=(k,f)=>(window.i18n?i18n.t(k,f):(f!=null?f:k));
const esc=t=>String(t??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
api('/api/offices').then(o=>$('#office').innerHTML=o.map(x=>`<option value="${x.id}">${esc(x.name)}</option>`).join(''));
$('#anon').onchange=e=>$('#contact').hidden=e.target.checked;

let REG={states:[],zones:[],cities:[],subCities:[],woredas:[]};
const opt=(items,ph)=>`<option value="">${esc(ph||'--')}</option>`+items.map(x=>`<option value="${x.id}">${esc(x.name)}</option>`).join('');
function show(id,on){const el=$(id); if(el) el.hidden=!on;}
function setPath(){const parts=[]; const s=REG.states.find(x=>String(x.id)===$('#pState')?.value); if(s)parts.push(t('region.state')+': '+s.name);
 const z=REG.zones.find(x=>String(x.id)===$('#pZone')?.value); if(z)parts.push(t('region.zone')+': '+z.name);
 const c=REG.cities.find(x=>String(x.id)===$('#pCity')?.value); if(c)parts.push(t('region.city')+': '+c.name);
 const sc=REG.subCities.find(x=>String(x.id)===$('#pSub')?.value); if(sc)parts.push(t('region.subCity')+': '+sc.name);
 const w=REG.woredas.find(x=>String(x.id)===$('#pWoreda')?.value); if(w)parts.push(t('region.woreda')+': '+w.name);
 $('#locPath').textContent=parts.join(' -> ');}
function fillZones(){const sid=$('#pState').value; const zs=REG.zones.filter(z=>!sid||String(z.state_id||'')===sid); $('#pZone').innerHTML=opt(zs,'--'); $('#pZone').value=''; fillZoneWoredas();}
function fillZoneWoredas(){const zid=$('#pZone').value; const ws=REG.woredas.filter(w=>w.region_type==='zone'&&String(w.zone_id)===zid); $('#pWoreda').innerHTML=opt(ws,'--'); $('#pWoreda').value=''; setPath();}
function fillCities(){const sid=$('#pState').value; const cs=REG.cities.filter(c=>!sid||String(c.state_id||'')===sid); $('#pCity').innerHTML=opt(cs,'--'); $('#pCity').value=''; fillSubs();}
function fillSubs(){const cid=$('#pCity').value; const ss=REG.subCities.filter(s=>String(s.city_id)===cid); $('#pSub').innerHTML=opt(ss,'--'); $('#pSub').value=''; fillCityWoredas();}
function fillCityWoredas(){const sid=$('#pSub').value; const ws=REG.woredas.filter(w=>w.region_type==='city'&&String(w.sub_city_id)===sid); $('#pWoreda').innerHTML=opt(ws,'--'); $('#pWoreda').value=''; setPath();}
function applyLevel(){
 const l=$('#level').value;
 const viaZone=$('#pZone').value, viaCity=$('#pCity').value;
 show('#rowState', ['naannoo','godina','magaalaa','kutaa_magaalaa','aanaa'].includes(l));
 if(l==='naannoo'){ show('#rowZone',false); show('#rowCity',false); show('#rowSub',false); show('#rowWoreda',false); }
 else if(l==='godina'){ show('#rowZone',true); show('#rowCity',false); show('#rowSub',false); show('#rowWoreda',!!viaZone); }
 else if(l==='magaalaa'){ show('#rowZone',false); show('#rowCity',true); show('#rowSub',!!viaCity); show('#rowWoreda',!!$('#pSub').value); }
 else if(l==='kutaa_magaalaa'){ show('#rowZone',false); show('#rowCity',true); show('#rowSub',!!viaCity); show('#rowWoreda',!!$('#pSub').value); }
 else if(l==='aanaa'){
  // allow either path: state->zone->woreda OR state->city->subcity->woreda
  const useCity = !!viaCity || (!viaZone && !!viaCity);
  show('#rowZone', !useCity); show('#rowCity', !viaZone);
  show('#rowSub', !!viaCity && !viaZone);
  show('#rowWoreda', (!!viaZone) || (!!$('#pSub').value));
 }
 else { ['#rowZone','#rowCity','#rowSub','#rowWoreda'].forEach(id=>show(id,false)); }
 setPath();
}
async function loadRegions(){try{REG=await api('/api/regions'); $('#pState').innerHTML=opt(REG.states,'--'); fillZones(); fillCities(); applyLevel();}catch(e){}}
$('#level').onchange=()=>{applyLevel(); if($('#level').value==='godina') fillZoneWoredas(); else fillCityWoredas();};
$('#pState').onchange=()=>{fillZones();fillCities();applyLevel();};
$('#pZone').onchange=()=>{fillZoneWoredas(); $('#pCity').value=''; $('#pSub').innerHTML=opt([], '--'); applyLevel();};
$('#pCity').onchange=()=>{fillSubs(); $('#pZone').value=''; $('#pWoreda').innerHTML=opt([], '--'); applyLevel();};
$('#pSub').onchange=()=>{fillCityWoredas(); applyLevel();};
$('#pWoreda').onchange=setPath;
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

$('#f').onsubmit=async e=>{e.preventDefault();$('#res').innerHTML='';
 try{syncFiles(); const d=await api('/api/feedback',{method:'POST',body:new FormData(e.target)});
  $('#res').innerHTML=`<div class="msg">${esc(t('track.thanks'))}<br><b>${d.tracking_no}</b></div>`;
  e.target.reset();picked.length=0;syncFiles();$('#contact').hidden=false;showFileErr(''); if(icons) icons.hidden=true;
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
