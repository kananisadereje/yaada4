require('dotenv').config();
const express=require('express'),{Pool}=require('pg'),multer=require('multer'),bcrypt=require('bcryptjs'),
 jwt=require('jsonwebtoken'),nodemailer=require('nodemailer'),crypto=require('crypto'),fs=require('fs');
const pool=new Pool({connectionString:process.env.DATABASE_URL}),SECRET=process.env.JWT_SECRET||'change-me';
fs.mkdirSync('uploads',{recursive:true});
const upload=multer({dest:'uploads/',limits:{fileSize:5e6,files:3}});
const app=express();app.use(express.json());app.use(express.static('public'));
const q=(t,p)=>pool.query(t,p);
const wrap=f=>(req,res)=>f(req,res).catch(e=>{console.error(e);res.status(500).json({error:'Rakkoon sirnaa uumame'})});
const LEVELS=['aanaa','kutaa_magaalaa','magaalaa','godina','naannoo'],up=l=>LEVELS[Math.min(LEVELS.indexOf(l)+1,LEVELS.length-1)];
const ROLE_LEVEL={president:'naannoo',zone_leader:'godina',mayor:'magaalaa',subcity_leader:'kutaa_magaalaa',woreda_leader:'aanaa',higher_manager:null,admin_office:null,office_committee:null,city_office_committee:'magaalaa',subcity_office_committee:'kutaa_magaalaa',woreda_office_committee:'aanaa',zone_office_committee:'godina',monitoring:null,team_leader:null,office_head:null,city_office_head:'magaalaa',subcity_office_head:'kutaa_magaalaa',woreda_office_head:'aanaa',zone_office_head:'godina',sysadmin:null};
const REGION_LEADER_ROLES=['president','zone_leader','mayor','subcity_leader','woreda_leader'];
const OFFICE_HEAD_ROLES=['office_head','city_office_head','subcity_office_head','woreda_office_head','zone_office_head'];
const REGION_OFFICE_HEAD_ROLES=['city_office_head','subcity_office_head','woreda_office_head','zone_office_head'];
const OFFICE_COMMITTEE_ROLES=['office_committee','city_office_committee','subcity_office_committee','woreda_office_committee','zone_office_committee'];
// Routing: yaadni eenyu irratti dhiyaate -> eenyu bira ga'a (sadarkaa fi gosa yaadaa irratti hundaa'a)
function officeHeadRoleForLevel(level){
 if(level==='aanaa')return 'woreda_office_head';
 if(level==='kutaa_magaalaa')return 'subcity_office_head';
 if(level==='magaalaa')return 'city_office_head';
 return 'office_head';
}
function leaderRoleForLevel(level){
 if(level==='aanaa')return 'woreda_leader';
 if(level==='kutaa_magaalaa')return 'subcity_leader';
 if(level==='magaalaa')return 'mayor';
 if(level==='godina')return 'zone_leader';
 if(level==='naannoo')return 'president';
 return 'higher_manager';
}
function committeeRoleForLevel(level){
 if(level==='aanaa')return 'woreda_office_committee';
 if(level==='kutaa_magaalaa')return 'subcity_office_committee';
 if(level==='magaalaa')return 'city_office_committee';
 if(level==='godina')return 'zone_office_committee';
 return 'office_committee';
}
function routeRoles(targetType,level){
 const committee=committeeRoleForLevel(level);
 if(targetType==='office_head')return [leaderRoleForLevel(level),committee,'office_committee'];
 if(targetType==='team_leader')return [officeHeadRoleForLevel(level),committee,'office_committee'];
 if(targetType==='staff'||targetType==='office')return [officeHeadRoleForLevel(level),committee,'office_committee'];
 return ['monitoring'];
}
const SELF={team_leader:'team_leader',office_head:'office_head',city_office_head:'city_office_head',zone_office_head:'zone_office_head',subcity_office_head:'subcity_office_head',woreda_office_head:'woreda_office_head'}; // qaamni ofii isaa irratti yaada cufuu hin danda'u

// ---- Beeksisa SMS fi Email ----
const mailer=process.env.SMTP_HOST?nodemailer.createTransport({host:process.env.SMTP_HOST,port:+process.env.SMTP_PORT||587,
 secure:process.env.SMTP_SECURE==='true',auth:{user:process.env.SMTP_USER,pass:process.env.SMTP_PASS}}):null;
const phone=p=>{p=(p||'').replace(/[\s-]/g,'');return /^0[79]\d{8}$/.test(p)?'+251'+p.slice(1):/^\+\d{10,14}$/.test(p)?p:null};
async function sendSms(to,text){
 if(!process.env.SMS_API_KEY)throw new Error('SMS hin qindaa’in');
 const r=await fetch(process.env.SMS_URL||'https://api.africastalking.com/version1/messaging',{method:'POST',
  headers:{apiKey:process.env.SMS_API_KEY,Accept:'application/json','Content-Type':'application/x-www-form-urlencoded'},
  body:new URLSearchParams({username:process.env.SMS_USERNAME||'sandbox',to,message:text,...(process.env.SMS_SENDER?{from:process.env.SMS_SENDER}:{})})});
 if(!r.ok)throw new Error('SMS '+r.status);
}
async function notify(fid,text){
 const f=(await q('select anonymous,phone,email,tracking_no from feedbacks where id=$1',[fid])).rows[0];
 if(!f||f.anonymous)return; // maqaa dhoksee ergeef beeksisni hin ergamu
 const jobs=[];
 const to=phone(f.phone);if(to)jobs.push(['sms',()=>sendSms(to,text)]);
 if(f.email)jobs.push(['email',()=>{if(!mailer)throw new Error('Email hin qindaa’in');
  return mailer.sendMail({from:process.env.MAIL_FROM||process.env.SMTP_USER,to:f.email,subject:'Yaada Uummataa '+f.tracking_no,text})}]);
 for(const [ch,fn] of jobs){let st='sent',err=null;
  try{await fn()}catch(e){st='failed';err=e.message;console.error(ch,err)}
  await q('insert into feedback_notifications(feedback_id,channel,message,status,error) values($1,$2,$3,$4,$5)',[fid,ch,text,st,err]);}
}
const bg=(fid,t)=>notify(fid,t).catch(console.error); // deebii uummataa hin harkisu
const SITE=()=>process.env.SITE_URL||'';
const audit=(u,a,f)=>q('insert into audit_trail(user_id,action,feedback_id) values($1,$2,$3)',[u,a,f]);

app.get('/api/offices',wrap(async(_,res)=>res.json((await q('select * from offices order by id')).rows)));
app.get('/api/regions',wrap(async(_,res)=>{
 res.json({
  states:(await q('select id,name from states order by name')).rows,
  zones:(await q('select id,state_id,name from zones order by name')).rows,
  cities:(await q('select id,state_id,name from cities order by name')).rows,
  subCities:(await q('select id,city_id,name from sub_cities order by name')).rows,
  woredas:(await q('select id,region_type,zone_id,sub_city_id,name from woredas order by name')).rows});
}));

app.post('/api/feedback',upload.array('files',3),wrap(async(req,res)=>{
  const b=req.body,anon=b.anonymous==='on'||b.anonymous==='true';
  const locId=v=>{const n=parseInt(v,10);return Number.isFinite(n)?n:null};
  const stateId=locId(b.state_id),subId=locId(b.sub_city_id),woredaId=locId(b.woreda_id),cityId=locId(b.city_id);
  const expectedLevel=woredaId?'aanaa':subId?'kutaa_magaalaa':cityId?'magaalaa':stateId?'naannoo':null;
  if(!b.office_id||!b.kind||!b.title||!b.body||!['office','staff','team_leader','office_head'].includes(b.target_type)||!LEVELS.includes(b.level)||!cityId||b.level!==expectedLevel)
   return res.status(400).json({error:'Bakka duwwaa hunda guuti'});
   if(subId&&!cityId)return res.status(400).json({error:'Magaalaa filadhu'});
   if(woredaId&&!subId)return res.status(400).json({error:'Kutaa magaalaa filadhu'});
   if(subId&&!(await q('select 1 from sub_cities where id=$1 and city_id=$2',[subId,cityId])).rowCount)
    return res.status(400).json({error:'Kutaa magaalaa filatame magaalaa kana keessa hin jiru'});
   if(woredaId&&!(await q("select 1 from woredas where id=$1 and region_type='city' and sub_city_id=$2",[woredaId,subId])).rowCount)
    return res.status(400).json({error:'Aanaan filatame kutaa magaalaa kana keessa hin jiru'});
   const no='YU-'+crypto.randomBytes(4).toString('hex').toUpperCase();
  const location=String(b.location_name||'').trim().slice(0,200)||null;
  const id=(await q(`insert into feedbacks(tracking_no,level,office_id,kind,target_type,title,body,anonymous,contact_name,phone,email,location_name,state_id,zone_id,city_id,sub_city_id,woreda_id,due_at)
   values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,now()+interval '7 days') returning id`,
   [no,b.level,b.office_id,b.kind,b.target_type,b.title,b.body,anon,anon?null:b.name,anon?null:b.phone,anon?null:b.email,location,
    stateId,locId(b.zone_id),cityId,subId,woredaId])).rows[0].id;
 const roles=[...new Set(routeRoles(b.target_type,b.level))];
 for(const role of roles){
  const lvl=role==='monitoring'||role==='admin_office'||role==='office_committee'?null:role==='higher_manager'?up(b.level):(ROLE_LEVEL[role]||b.level);
  const off=(['team_leader','office_head','admin_office','office_committee',...REGION_OFFICE_HEAD_ROLES].includes(role))?b.office_id:null;
  await q('insert into feedback_recipients(feedback_id,role,office_id,level) values($1,$2,$3,$4)',[id,role,off,lvl]);
 }
 for(const f of req.files||[]) await q('insert into feedback_attachments(feedback_id,filename,path) values($1,$2,$3)',[id,f.originalname,f.path]);
 await q('insert into feedback_status_history(feedback_id,status) values($1,$2)',[id,'new']);
 bg(id,`Yaadni kee argameera. Lakkoofsa hordoffii: ${no}. ${SITE()}`);
 res.json({tracking_no:no});
}));

app.post('/api/message',wrap(async(req,res)=>{
 const body=String(req.body.body||'').trim();
 if(!body)return res.status(400).json({error:'Ergaa kee barreessi'});
 await q('insert into public_messages(name,contact,body) values($1,$2,$3)',[req.body.name||null,req.body.contact||null,body.slice(0,2000)]);
 res.json({ok:true});
}));
app.get('/api/track/:no',wrap(async(req,res)=>{
 const no=req.params.no.toUpperCase();
 if(!/^YU-[0-9A-F]{8}$/.test(no))return res.status(400).json({error:'Lakkoofsi hordoffii sirrii hin taane. Fakkeenya: YU-1A2B3C4D'});
 const f=(await q(`select f.id,tracking_no,kind,title,status,due_at,created_at,o.name office from feedbacks f join offices o on o.id=f.office_id where tracking_no=$1`,[no])).rows[0];
 if(!f)return res.status(404).json({error:'Lakkoofsi hin argamne'});
 f.responses=(await q('select body,created_at from feedback_responses where feedback_id=$1 order by id',[f.id])).rows;
 f.replied_at=f.responses.length?f.responses[f.responses.length-1].created_at:null;
 f.comments=(await q('select body,created_at from feedback_comments where feedback_id=$1 order by id',[f.id])).rows;
 f.rated=!!(await q('select 1 from feedback_ratings where feedback_id=$1',[f.id])).rowCount;
 delete f.id;res.json(f);
}));
app.post('/api/track/:no/comment',wrap(async(req,res)=>{
 const body=String(req.body.body||'').trim();
 if(!body)return res.status(400).json({error:'Yaada kee barreessi'});
 const f=(await q('select id from feedbacks where tracking_no=$1',[req.params.no.toUpperCase()])).rows[0];
 if(!f)return res.status(404).json({error:'Hin argamne'});
 await q('insert into feedback_comments(feedback_id,body) values($1,$2)',[f.id,body.slice(0,2000)]);
 res.json({ok:true});
}));
app.post('/api/track/:no/rate',wrap(async(req,res)=>{
 const s=+req.body.stars;if(!(s>=1&&s<=5))return res.status(400).json({error:'Urjii 1-5 filadhu'});
 const f=(await q('select id from feedbacks where tracking_no=$1',[req.params.no.toUpperCase()])).rows[0];
 if(!f)return res.status(404).json({error:'Hin argamne'});
 await q('insert into feedback_ratings(feedback_id,stars) values($1,$2) on conflict do nothing',[f.id,s]);res.json({ok:true});
}));
app.get('/api/stats',wrap(async(_,res)=>{
 const kinds=(await q('select kind,count(*)::int n from feedbacks group by kind')).rows;
 const offices=(await q(`select o.name,count(f.id)::int n,round(avg(r.stars),1) rating from offices o left join feedbacks f on f.office_id=o.id
  left join feedback_ratings r on r.feedback_id=f.id group by o.id order by o.id`)).rows;
 res.json({kinds,offices});
}));

// ---- Staff ----
app.post('/api/staff/login',wrap(async(req,res)=>{
 const u=(await q('select * from users where username=$1',[req.body.username])).rows[0];
 if(!u||!bcrypt.compareSync(req.body.password||'',u.password_hash))return res.status(401).json({error:'Maqaa ykn jecha icciitii dogoggora'});
  res.json({token:jwt.sign({id:u.id,role:u.role,office_id:u.office_id,level:u.level,name:u.name,region_type:u.region_type,state_id:u.state_id,zone_id:u.zone_id,city_id:u.city_id,sub_city_id:u.sub_city_id,woreda_id:u.woreda_id},SECRET,{expiresIn:'8h'}),id:u.id,name:u.name,role:u.role,level:u.level,office_id:u.office_id});
}));
const auth=(req,res,next)=>{try{req.user=jwt.verify((req.headers.authorization||'').slice(7),SECRET);next()}catch{res.status(401).json({error:'Duraan seeni'})}};
const visible=`($1='sysadmin'
 or exists(select 1 from feedback_recipients r where r.feedback_id=f.id and (r.role=$1 and (r.office_id is null or r.office_id=$2) and (r.level is null or r.level=$3)))
 or ($1='president' and ($4::int is null or f.state_id is null or f.state_id=$4::int))
 or ($1='zone_leader' and f.level in ('godina','aanaa') and ($4::int is null or f.state_id is null or f.state_id=$4::int) and ($5::int is null or f.zone_id is null or f.zone_id=$5::int))
 or ($1='mayor' and f.level in ('magaalaa','kutaa_magaalaa','aanaa') and ($4::int is null or f.state_id is null or f.state_id=$4::int) and ($6::int is null or f.city_id is null or f.city_id=$6::int))
 or ($1='subcity_leader' and f.level in ('kutaa_magaalaa','aanaa') and ($4::int is null or f.state_id is null or f.state_id=$4::int) and ($6::int is null or f.city_id is null or f.city_id=$6::int) and ($7::int is null or f.sub_city_id is null or f.sub_city_id=$7::int))
 or ($1='woreda_leader' and f.level='aanaa' and ($4::int is null or f.state_id is null or f.state_id=$4::int) and ($6::int is null or f.city_id is null or f.city_id=$6::int) and ($7::int is null or f.sub_city_id is null or f.sub_city_id=$7::int) and ($8::int is null or f.woreda_id is null or f.woreda_id=$8::int)))`;
const P=u=>[u.role,u.office_id,u.level,u.state_id||null,u.zone_id||null,u.city_id||null,u.sub_city_id||null,u.woreda_id||null];
const MANAGER_ROLES=['president','zone_leader','mayor','subcity_leader','woreda_leader','higher_manager','admin_office','office_committee','city_office_committee','subcity_office_committee','woreda_office_committee','zone_office_committee','monitoring','sysadmin'];

app.get('/api/staff/feedback',auth,wrap(async(req,res)=>{
 res.json((await q(`select f.id,tracking_no,level,location_name,kind,target_type,title,status,due_at,created_at,
  (select max(r.created_at) from feedback_responses r where r.feedback_id=f.id) as replied_at,
  o.name office from feedbacks f
  join offices o on o.id=f.office_id where ${visible} order by f.id desc limit 200`,P(req.user))).rows);
}));
app.get('/api/staff/feedback/:id',auth,wrap(async(req,res)=>{
 const f=(await q(`select f.*,o.name office from feedbacks f join offices o on o.id=f.office_id where f.id=$9 and ${visible}`,[...P(req.user),req.params.id])).rows[0];
 if(!f)return res.status(404).json({error:'Hin argamne'});
 if(f.anonymous){delete f.contact_name;delete f.phone;delete f.email}
 f.responses=(await q('select body,created_at from feedback_responses where feedback_id=$1 order by id',[f.id])).rows;
 f.files=(await q('select id,filename from feedback_attachments where feedback_id=$1',[f.id])).rows;
 await audit(req.user.id,'view',f.id);res.json(f);
}));
app.post('/api/staff/feedback/:id/respond',auth,wrap(async(req,res)=>{
 const f=(await q('select id,target_type from feedbacks where id=$1',[req.params.id])).rows[0];
 if(!f)return res.status(404).json({error:'Hin argamne'});
 if(SELF[f.target_type]===req.user.role)return res.status(403).json({error:'Yaada ofii kee irratti dhiyaate cufuu hin dandeessu'});
 const st=['in_review','responded','closed'].includes(req.body.status)?req.body.status:'responded';
 if(req.body.body)await q('insert into feedback_responses(feedback_id,user_id,body) values($1,$2,$3)',[f.id,req.user.id,req.body.body]);
 await q('update feedbacks set status=$1 where id=$2',[st,f.id]);
 await q('insert into feedback_status_history(feedback_id,status,user_id) values($1,$2,$3)',[f.id,st,req.user.id]);
 await audit(req.user.id,'respond:'+st,f.id);
 if(req.body.body||st==='closed')bg(f.id,`Yaada keetiif deebii argatteetta. Haala: ${st}. Lakkoofsa hordoffii fayyadamuun ilaali. ${SITE()}`);
 res.json({ok:true});
}));
app.get('/api/staff/file/:id',auth,wrap(async(req,res)=>{
 const a=(await q('select * from feedback_attachments where id=$1',[req.params.id])).rows[0];
 a?res.download(a.path,a.filename):res.sendStatus(404);
}));
const onlyAdmin=(req,res,next)=>req.user.role==='sysadmin'?next():res.sendStatus(403);

app.post('/api/staff/offices',auth,onlyAdmin,wrap(async(req,res)=>{
 const name=String(req.body.name||'').trim();
 if(!name)return res.status(400).json({error:'Waajjira maqaa galchi'});
 const r=await q('insert into offices(name) values($1) returning *',[name]);
 res.json(r.rows[0]);
}));
app.put('/api/staff/offices/:id',auth,onlyAdmin,wrap(async(req,res)=>{
 const name=String(req.body.name||'').trim();
 if(!name)return res.status(400).json({error:'Waajjira maqaa galchi'});
 const r=await q('update offices set name=$1 where id=$2 returning *',[name,+req.params.id]);
 if(!r.rowCount)return res.status(404).json({error:'Waajjira hin argamne'});
 res.json(r.rows[0]);
}));
app.delete('/api/staff/offices/:id',auth,onlyAdmin,wrap(async(req,res)=>{
 await q('delete from offices where id=$1',[+req.params.id]);
 res.json({ok:true});
}));

// ---- Naannoo: state -> (zone -> woreda) OR (city -> sub-city -> woreda) ----
const REGION_TABLES={state:'states',zone:'zones',city:'cities',subcity:'sub_cities',woreda:'woredas'};
app.get('/api/staff/regions',auth,wrap(async(_,res)=>{
 res.json({
  states:(await q('select id,name from states order by name')).rows,
  zones:(await q('select id,state_id,name from zones order by name')).rows,
  cities:(await q('select id,state_id,name from cities order by name')).rows,
  subCities:(await q('select id,city_id,name from sub_cities order by name')).rows,
  woredas:(await q('select id,region_type,zone_id,sub_city_id,name from woredas order by name')).rows});
}));
app.post('/api/staff/regions',auth,onlyAdmin,wrap(async(req,res)=>{
 const b=req.body||{},name=String(b.name||'').trim();
 if(!name)return res.status(400).json({error:'Maqaa galchi'});
 try{
  if(b.type==='state')await q('insert into states(name) values($1)',[name]);
  else if(b.type==='zone')await q('insert into zones(state_id,name) values($1,$2)',[b.state_id?+b.state_id:null,name]);
  else if(b.type==='city')await q('insert into cities(state_id,name) values($1,$2)',[b.state_id?+b.state_id:null,name]);
   else if(b.type==='subcity'){
    if(!b.city_id)return res.status(400).json({error:'Magaalaa filadhu'});
    if(b.state_id){
     const city=(await q('select state_id from cities where id=$1',[+b.city_id])).rows[0];
     if(!city)return res.status(400).json({error:'Magaalaa hin argamne'});
     if(+b.state_id!==city.state_id)return res.status(400).json({error:'Magaalaa filatame naannoo kana keessa hin jiru'});
    }
    await q('insert into sub_cities(city_id,name) values($1,$2)',[+b.city_id,name]);
   }else if(b.type==='woreda'){
    if(b.under==='zone'){
     if(!b.zone_id)return res.status(400).json({error:'Godina filadhu'});
     if(b.state_id){
      const z=(await q('select state_id from zones where id=$1',[+b.zone_id])).rows[0];
      if(!z)return res.status(400).json({error:'Godina hin argamne'});
      if(+b.state_id!==z.state_id)return res.status(400).json({error:'Godina filatame naannoo kana keessa hin jiru'});
     }
     await q("insert into woredas(region_type,zone_id,name) values('zone',$1,$2)",[+b.zone_id,name]);
    }else if(b.under==='subcity'){
     if(!b.city_id)return res.status(400).json({error:'Magaalaa filadhu'});
     if(!b.sub_city_id)return res.status(400).json({error:'Kutaa magaalaa filadhu'});
     const city=(await q('select state_id from cities where id=$1',[+b.city_id])).rows[0];
     if(!city)return res.status(400).json({error:'Magaalaa hin argamne'});
     if(b.state_id&&+b.state_id!==city.state_id)return res.status(400).json({error:'Magaalaa filatame naannoo kana keessa hin jiru'});
     if(!(await q('select 1 from sub_cities where id=$1 and city_id=$2',[+b.sub_city_id,+b.city_id])).rowCount)
      return res.status(400).json({error:'Kutaa magaalaa filatame magaalaa kana keessa hin jiru'});
     await q("insert into woredas(region_type,sub_city_id,name) values('city',$1,$2)",[+b.sub_city_id,name]);
    }else return res.status(400).json({error:'Aanaa eessatti akka galchu filadhu'});
   }else return res.status(400).json({error:'Gosa sirrii hin taane'});
  res.json({ok:true});
 }catch(e){if(e.code==='23505')return res.status(400).json({error:'Maqaan kun duraan jira'});throw e;}
}));
app.put('/api/staff/regions/:type/:id',auth,onlyAdmin,wrap(async(req,res)=>{
 const type=req.params.type,tbl=REGION_TABLES[type],id=+req.params.id,name=String(req.body.name||'').trim();
 if(!tbl)return res.status(400).json({error:'Gosa sirrii hin taane'});
 if(!name)return res.status(400).json({error:'Maqaa galchi'});
 if(!(await q(`select 1 from ${tbl} where id=$1`,[id])).rowCount)return res.status(404).json({error:'Naannoo hin argamne'});
 if(type==='zone'||type==='city'){
  if(req.body.state_id){
   if(!(await q('select 1 from states where id=$1',[+req.body.state_id])).rowCount)return res.status(400).json({error:'Naannoo hin argamne'});
   await q(`update ${tbl} set name=$1,state_id=$2 where id=$3`,[name,+req.body.state_id,id]);
  }else await q(`update ${tbl} set name=$1 where id=$2`,[name,id]);
 }else if(type==='subcity'){
  if(req.body.city_id){
   if(!(await q('select 1 from cities where id=$1',[+req.body.city_id])).rowCount)return res.status(400).json({error:'Magaalaa hin argamne'});
   await q('update sub_cities set name=$1,city_id=$2 where id=$3',[name,+req.body.city_id,id]);
  }else await q('update sub_cities set name=$1 where id=$2',[name,id]);
 }else if(type==='woreda'){
  if(req.body.under==='zone'&&req.body.zone_id){
   if(!(await q('select 1 from zones where id=$1',[+req.body.zone_id])).rowCount)return res.status(400).json({error:'Godina hin argamne'});
   await q("update woredas set name=$1,region_type='zone',zone_id=$2,sub_city_id=null where id=$3",[name,+req.body.zone_id,id]);
  }else if(req.body.sub_city_id){
   if(!(await q('select 1 from sub_cities where id=$1',[+req.body.sub_city_id])).rowCount)return res.status(400).json({error:'Kutaa magaalaa hin argamne'});
   await q("update woredas set name=$1,region_type='city',sub_city_id=$2,zone_id=null where id=$3",[name,+req.body.sub_city_id,id]);
  }else await q('update woredas set name=$1 where id=$2',[name,id]);
 }else await q(`update ${tbl} set name=$1 where id=$2`,[name,id]);
 res.json({ok:true});
}));
app.delete('/api/staff/regions/:type/:id',auth,onlyAdmin,wrap(async(req,res)=>{
 const tbl=REGION_TABLES[req.params.type];
 if(!tbl)return res.status(400).json({error:'Gosa sirrii hin taane'});
 await q(`delete from ${tbl} where id=$1`,[+req.params.id]);
 res.json({ok:true});
}));

async function normalizeRegion(b){
 const r={region_type:null,state_id:null,zone_id:null,city_id:null,sub_city_id:null,woreda_id:null};
 if(!b.region_type)return r;
 if(!['state','zone','city'].includes(b.region_type))return {error:'Gosa naannoo sirrii hin taane'};
 r.region_type=b.region_type;
 if(b.state_id){ if(!(await q('select 1 from states where id=$1',[+b.state_id])).rowCount)return {error:'Naannoo hin argamne'}; r.state_id=+b.state_id; }
 if(b.region_type==='state'){
  if(!r.state_id)return {error:'Naannoo filadhu'};
  return r;
 }
 if(b.region_type==='zone'){
  if(!b.zone_id)return {error:'Godina filadhu'};
  const z=(await q('select id,state_id from zones where id=$1',[+b.zone_id])).rows[0];
  if(!z)return {error:'Godina hin argamne'}; r.zone_id=+b.zone_id; r.state_id=r.state_id||z.state_id||null;
  if(b.woreda_id){
   if(!(await q("select 1 from woredas where id=$1 and region_type='zone' and zone_id=$2",[+b.woreda_id,r.zone_id])).rowCount)
    return {error:'Aanaan filatame godina kana keessa hin jiru'};
   r.woreda_id=+b.woreda_id;
  }
  }else{
   if(!b.city_id)return {error:'Magaalaa filadhu'};
   const c=(await q('select id,state_id from cities where id=$1',[+b.city_id])).rows[0];
   if(!c)return {error:'Magaalaa hin argamne'}; r.city_id=+b.city_id; r.state_id=r.state_id||c.state_id||null;
   if(b.sub_city_id){
    if(!(await q('select 1 from sub_cities where id=$1 and city_id=$2',[+b.sub_city_id,r.city_id])).rowCount)
     return {error:'Kutaan magaalaa filatame magaalaa kana keessa hin jiru'};
    r.sub_city_id=+b.sub_city_id;
    if(b.woreda_id){
     if(!(await q("select 1 from woredas where id=$1 and region_type='city' and sub_city_id=$2",[+b.woreda_id,r.sub_city_id])).rowCount)
      return {error:'Aanaan filatame kutaa magaalaa kana keessa hin jiru'};
     r.woreda_id=+b.woreda_id;
    }
    } else if(b.woreda_id){
     const w=(await q(`select w.id,w.sub_city_id from woredas w join sub_cities sc on sc.id=w.sub_city_id
      where w.id=$1 and w.region_type='city' and sc.city_id=$2`,[+b.woreda_id,r.city_id])).rows[0];
     if(!w)return {error:'Aanaan filatame magaalaa kana keessa hin jiru'};
     r.woreda_id=+b.woreda_id;r.sub_city_id=w.sub_city_id; // sub-city optional in UI
    }
  }
  return r;
}
async function normalizeUserRegion(b){
 const r=await normalizeRegion(b);
 if(r.error)return r;
 if(b.role==='woreda_office_head'||b.role==='woreda_office_committee'||b.role==='woreda_leader'){
  const needOffice=b.role!=='woreda_leader';
  if(needOffice&&!b.office_id)return {error:'Godina ykn magaalaa, aanaa fi waajjira filadhu'};
  if(r.region_type==='zone'){
   if(!r.zone_id||!r.woreda_id)return {error:'Godina, aanaa fi waajjira filadhu'};
   r.city_id=null;r.sub_city_id=null;r.state_id=r.state_id||null;
  }else{
   if(!r.state_id||!r.city_id||!r.woreda_id)return {error:'Naannoo, magaalaa, aanaa fi waajjira filadhu'};
   r.zone_id=null; // sub_city optional
  }
  return r;
 }
 if(REGION_OFFICE_HEAD_ROLES.includes(b.role)||OFFICE_COMMITTEE_ROLES.includes(b.role)){
  const rules={
   city_office_head:{type:'city',need:['state_id','city_id'],clear:['zone_id','sub_city_id','woreda_id'],error:'Naannoo, magaalaa fi waajjira filadhu'},
   subcity_office_head:{type:'city',need:['state_id','city_id','sub_city_id'],clear:['zone_id','woreda_id'],error:'Naannoo, magaalaa, kutaa magaalaa fi waajjira filadhu'},
   zone_office_head:{type:'zone',need:['state_id','zone_id'],clear:['city_id','sub_city_id','woreda_id'],error:'Naannoo, godina fi waajjira filadhu'},
   city_office_committee:{type:'city',need:['state_id','city_id'],clear:['zone_id','sub_city_id','woreda_id'],error:'Naannoo, magaalaa fi waajjira filadhu'},
   subcity_office_committee:{type:'city',need:['state_id','city_id','sub_city_id'],clear:['zone_id','woreda_id'],error:'Naannoo, magaalaa, kutaa magaalaa fi waajjira filadhu'},
   zone_office_committee:{type:'zone',need:['state_id','zone_id'],clear:['city_id','sub_city_id','woreda_id'],error:'Naannoo, godina fi waajjira filadhu'},
   office_committee:{type:null,need:['state_id'],clear:[],error:'Naannoo fi waajjira filadhu'}
  };
  const rule=rules[b.role];
  if(!rule)return r;
  if(rule.type)r.region_type=rule.type;
  for(const k of rule.need)if(!r[k])return {error:rule.error};
  for(const k of rule.clear)r[k]=null;
  if(!b.office_id)return {error:rule.error};
  return r;
 }
 if(!REGION_LEADER_ROLES.includes(b.role))return r;
 const rules={
  president:{type:'state',need:['state_id'],clear:['zone_id','city_id','sub_city_id','woreda_id'],error:'Naannoo filadhu'},
  zone_leader:{type:'zone',need:['zone_id'],clear:['city_id','sub_city_id','woreda_id'],error:'Godina filadhu'},
  mayor:{type:'city',need:['city_id'],clear:['zone_id','sub_city_id','woreda_id'],error:'Magaalaa filadhu'},
  subcity_leader:{type:'city',need:['city_id','sub_city_id'],clear:['zone_id','woreda_id'],error:'Magaalaa fi kutaa magaalaa filadhu'}
 };
 const rule=rules[b.role];
 if(!rule)return r;
 if(r.region_type!==rule.type)return {error:rule.error};
 for(const k of rule.need)if(!r[k])return {error:rule.error};
 for(const k of rule.clear)r[k]=null;
 return r;
}
const RANK=v=>v?String(v).trim().slice(0,100):null;

app.get('/api/staff/users',auth,onlyAdmin,wrap(async(_,res)=>{
 res.json((await q(`select u.id,u.name,u.username,u.role,u.office_id,u.level,u.email,u.region_type,u.state_id,u.zone_id,u.city_id,u.sub_city_id,u.woreda_id,u.rank,
  o.name office,st.name state_name,z.name zone_name,c.name city_name,sc.name sub_city_name,w.name woreda_name from users u
  left join offices o on o.id=u.office_id left join states st on st.id=u.state_id left join zones z on z.id=u.zone_id left join cities c on c.id=u.city_id
  left join sub_cities sc on sc.id=u.sub_city_id left join woredas w on w.id=u.woreda_id order by u.id`)).rows);
}));
app.post('/api/staff/users',auth,onlyAdmin,wrap(async(req,res)=>{
 const b=req.body;
 const needsRegion=REGION_LEADER_ROLES.includes(b.role)||REGION_OFFICE_HEAD_ROLES.includes(b.role);
 if(!b.name||!b.username||!b.password||!b.role||!b.email||(needsRegion&&!b.region_type))return res.status(400).json({error:'Bakka duwwaa guuti'});
  const r=await normalizeUserRegion(b);if(r.error)return res.status(400).json({error:r.error});
  const leader=REGION_LEADER_ROLES.includes(b.role);
  const officeHead=REGION_OFFICE_HEAD_ROLES.includes(b.role);
  await q(`insert into users(name,username,password_hash,role,office_id,level,email,rank,region_type,state_id,zone_id,city_id,sub_city_id,woreda_id)
   values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
   [b.name,b.username,bcrypt.hashSync(b.password,10),b.role,leader?null:b.office_id||null,(leader||officeHead)?ROLE_LEVEL[b.role]:b.level||null,String(b.email).trim().slice(0,200),
    RANK(b.rank),r.region_type||null,r.state_id,r.zone_id,r.city_id,r.sub_city_id,r.woreda_id]);
 res.json({ok:true});
}));
app.put('/api/staff/users/:id',auth,onlyAdmin,wrap(async(req,res)=>{
 const b=req.body,cur=(await q('select * from users where id=$1',[req.params.id])).rows[0];
 if(!cur)return res.status(404).json({error:'Hin argamne'});
 const m={...cur,...b};
 if(b.region_type!==undefined){m.region_type=b.region_type;m.state_id=b.state_id;m.zone_id=b.zone_id;m.city_id=b.city_id;m.sub_city_id=b.sub_city_id;m.woreda_id=b.woreda_id}
  const r=await normalizeUserRegion(m);if(r.error)return res.status(400).json({error:r.error});
  const leader=REGION_LEADER_ROLES.includes(m.role);
  const officeHead=REGION_OFFICE_HEAD_ROLES.includes(m.role);
  await q(`update users set name=$1,username=$2,role=$3,office_id=$4,level=$5,email=$6,rank=$7,region_type=$8,state_id=$9,zone_id=$10,city_id=$11,sub_city_id=$12,woreda_id=$13 where id=$14`,
   [b.name||cur.name,b.username||cur.username,b.role||cur.role,
    leader?null:(b.office_id===undefined?cur.office_id:(b.office_id||null)),(leader||officeHead)?ROLE_LEVEL[m.role]:(b.level===undefined?cur.level:(b.level||null)),
   b.email!==undefined?String(b.email||'').trim().slice(0,200):cur.email,
   b.rank===undefined?RANK(cur.rank):RANK(b.rank),r.region_type||null,r.state_id,r.zone_id,r.city_id,r.sub_city_id,r.woreda_id,req.params.id]);
 if(b.password)await q('update users set password_hash=$1 where id=$2',[bcrypt.hashSync(b.password,10),req.params.id]);
 res.json({ok:true});
}));
app.delete('/api/staff/users/:id',auth,onlyAdmin,wrap(async(req,res)=>{
 const id=+req.params.id;
 if(id===+req.user.id)return res.status(400).json({error:'Ofii kee haquu hin dandeessu'});
 await q('delete from staff_message_files where message_id in (select id from staff_messages where from_user_id=$1 or to_user_id=$1)',[id]);
 await q('delete from staff_messages where from_user_id=$1 or to_user_id=$1',[id]);
 await q('update feedback_responses set user_id=null where user_id=$1',[id]);
 await q('delete from users where id=$1',[id]);
 res.json({ok:true});
}));

// ---- Istaatistiksii fi garaafii gosa yaadaa ----
// Office heads/leaders see own office. Managers see scope under their jurisdiction by level.
function regionScope(u){
 const parts=[],p=[];
 const add=(col,val)=>{if(val){p.push(val);parts.push(`(f.${col} is null or f.${col}=$${p.length})`)}};
 add('state_id',u.state_id);add('zone_id',u.zone_id);add('city_id',u.city_id);add('sub_city_id',u.sub_city_id);add('woreda_id',u.woreda_id);
 return {sql:parts.length?parts.join(' and '):'true',p};
}
function scopeSql(u){
  if(['office_head','team_leader','office_committee','admin_office',...REGION_OFFICE_HEAD_ROLES,...OFFICE_COMMITTEE_ROLES].includes(u.role))return {sql:'f.office_id=$1',p:[u.office_id],byOffice:true};
  if(u.role==='sysadmin'||u.role==='monitoring')return {sql:'true',p:[]};
  const rs=regionScope(u);let level='true';
  const lvl=ROLE_LEVEL[u.role]||u.level;
  if(lvl==='aanaa')level="f.level='aanaa'";
  else if(lvl==='kutaa_magaalaa')level="f.level in ('kutaa_magaalaa','aanaa')";
  else if(lvl==='magaalaa')level="f.level in ('magaalaa','kutaa_magaalaa','aanaa')";
  else if(lvl==='godina')level="f.level in ('godina','aanaa')";
  return {sql:`(${level}) and (${rs.sql})`,p:rs.p};
}
app.get('/api/staff/stats',auth,wrap(async(req,res)=>{
 const {sql,p,byOffice}=scopeSql(req.user);
 const total=(await q(`select count(*)::int n from feedbacks f where ${sql}`,p)).rows[0].n;
 const kinds=(await q(`select kind,count(*)::int n from feedbacks f where ${sql} group by kind`,p)).rows;
 const status=(await q(`select status,count(*)::int n from feedbacks f where ${sql} group by status`,p)).rows;
 let offices;
 if(byOffice)offices=(await q(`select o.name,count(f.id)::int n,round(avg(r.stars),1) rating from offices o
  left join feedbacks f on f.office_id=o.id left join feedback_ratings r on r.feedback_id=f.id
  where o.id=$1 group by o.id,o.name`,[req.user.office_id])).rows;
 else{
  offices=(await q(`select o.name,count(f.id)::int n,round(avg(r.stars),1) rating from offices o
   left join feedbacks f on f.office_id=o.id and ${sql} left join feedback_ratings r on r.feedback_id=f.id
   group by o.id,o.name order by n desc,o.name`,p)).rows;
  if(sql!=='true')offices=offices.filter(o=>o.n>0);
 }
 res.json({total,kinds,status,offices});
}));

// ---- Ranking: managers rank child administrative units under their jurisdiction ----
function childRankConfig(u){
 const role=u.role, lvl=ROLE_LEVEL[role]||u.level;
 if(role==='president'||lvl==='naannoo'){
  return {title:'state',
   sql:`select f.level as unit_level, o.name as unit_name, count(f.id)::int n, round(avg(r.stars),1) rating
    from offices o left join feedbacks f on f.office_id=o.id
    left join feedback_ratings r on r.feedback_id=f.id
    group by f.level,o.id,o.name having count(f.id)>0 order by f.level, n desc, rating desc nulls last`,p:[]};
 }
 if(role==='zone_leader'||lvl==='godina'){
  return {title:'zone',
   sql:`select f.level as unit_level, o.name as unit_name, count(f.id)::int n, round(avg(r.stars),1) rating
    from offices o left join feedbacks f on f.office_id=o.id and f.level in ('godina','aanaa')
    left join feedback_ratings r on r.feedback_id=f.id
    group by f.level,o.id,o.name having count(f.id)>0 order by f.level, n desc, rating desc nulls last`,p:[]};
 }
 if(role==='mayor'||lvl==='magaalaa'){
  return {title:'city',
   sql:`select f.level as unit_level, o.name as unit_name, count(f.id)::int n, round(avg(r.stars),1) rating
    from offices o left join feedbacks f on f.office_id=o.id and f.level in ('magaalaa','kutaa_magaalaa','aanaa')
    left join feedback_ratings r on r.feedback_id=f.id
    group by f.level,o.id,o.name having count(f.id)>0 order by f.level, n desc, rating desc nulls last`,p:[]};
 }
 if(role==='subcity_leader'||lvl==='kutaa_magaalaa'){
  return {title:'subcity',
   sql:`select f.level as unit_level, o.name as unit_name, count(f.id)::int n, round(avg(r.stars),1) rating
    from offices o left join feedbacks f on f.office_id=o.id and f.level in ('kutaa_magaalaa','aanaa')
    left join feedback_ratings r on r.feedback_id=f.id
    group by f.level,o.id,o.name having count(f.id)>0 order by f.level, n desc, rating desc nulls last`,p:[]};
 }
 if(role==='woreda_leader'||lvl==='aanaa'){
  return {title:'woreda',
   sql:`select 'aanaa'::text as unit_level, o.name as unit_name, count(f.id)::int n, round(avg(r.stars),1) rating
    from offices o left join feedbacks f on f.office_id=o.id and f.level='aanaa'
    left join feedback_ratings r on r.feedback_id=f.id
    group by o.id,o.name order by n desc, rating desc nulls last`,p:[]};
 }
 return null;
}
app.get('/api/staff/ranking',auth,wrap(async(req,res)=>{
 const cfg=childRankConfig(req.user);
 if(!cfg)return res.json({title:null,items:[]});
 const rows=(await q(cfg.sql,cfg.p)).rows;
 const items=rows.filter(r=>r.unit_name).map(r=>({level:r.unit_level,name:r.unit_name,count:+r.n,rating:r.rating}));
 res.json({title:cfg.title,items});
}));

// ---- Ergaa/suggestion hojjettootaa gidduutti (faayilii waliin) ----
app.get('/api/staff/recipients',auth,wrap(async(req,res)=>{
 const u=req.user;let rows;
 if(u.role==='team_leader')rows=(await q(`select id,name,role from users where role='office_head' and (office_id=$1 or office_id is null) and id<>$2 order by name`,[u.office_id,u.id])).rows;
 else if(u.role==='office_head')rows=(await q(`select id,name,role from users where role='team_leader' and (office_id=$1 or office_id is null) and id<>$2 order by name`,[u.office_id,u.id])).rows;
 else if(u.role==='woreda_leader')rows=(await q(`select id,name,role from users where role='subcity_leader' and id<>$1 order by name`,[u.id])).rows;
 else if(u.role==='subcity_leader')rows=(await q(`select id,name,role from users where role in ('woreda_leader','mayor') and id<>$1 order by role,name`,[u.id])).rows;
 else if(u.role==='mayor')rows=(await q(`select id,name,role from users where role='subcity_leader' and id<>$1 order by name`,[u.id])).rows;
 else rows=(await q('select id,name,role from users where id<>$1 order by role,name',[u.id])).rows;
 res.json(rows);
}));
app.get('/api/staff/messages',auth,wrap(async(req,res)=>{
 const me=req.user.id;
 const rows=(await q(`select m.id,m.body,m.created_at,m.from_user_id,m.to_user_id,fu.name from_name,tu.name to_name
  from staff_messages m join users fu on fu.id=m.from_user_id join users tu on tu.id=m.to_user_id
  where m.from_user_id=$1 or m.to_user_id=$1 order by m.id desc limit 200`,[me])).rows;
 const ids=rows.map(r=>r.id),files=ids.length?(await q('select id,message_id,filename from staff_message_files where message_id=any($1)',[ids])).rows:[];
 for(const r of rows)r.files=files.filter(f=>f.message_id===r.id);
 res.json(rows);
}));
app.post('/api/staff/messages',auth,upload.array('files',3),wrap(async(req,res)=>{
 const to=+req.body.to_user_id;
 if(!to||!req.body.body)return res.status(400).json({error:'Bakka duwwaa guuti'});
 if(!(await q('select 1 from users where id=$1',[to])).rowCount)return res.status(400).json({error:'Fayyadamaan hin argamne'});
 const id=(await q('insert into staff_messages(from_user_id,to_user_id,body) values($1,$2,$3) returning id',[req.user.id,to,req.body.body])).rows[0].id;
 for(const f of req.files||[])await q('insert into staff_message_files(message_id,filename,path) values($1,$2,$3)',[id,f.originalname,f.path]);
 res.json({ok:true});
}));
app.get('/api/staff/messages/file/:id',auth,wrap(async(req,res)=>{
 const a=(await q('select * from staff_message_files where id=$1',[req.params.id])).rows[0];
 a?res.download(a.path,a.filename):res.sendStatus(404);
}));
app.get('/api/staff/public-messages',auth,wrap(async(_,res)=>{
 res.json((await q('select id,name,contact,body,status,created_at from public_messages order by id desc limit 200')).rows);
}));

// Deebii yeroo isaa eeggate hin kennamne -> hogganaa/bulchaa itti gaafatamuutti dabarsuu
function escalationTarget(level){
 if(level==='aanaa') return {role:'woreda_leader', level:'aanaa'};
 if(level==='kutaa_magaalaa') return {role:'subcity_leader', level:'kutaa_magaalaa'};
 if(level==='magaalaa') return {role:'mayor', level:'magaalaa'};
 return {role:'higher_manager', level:up(level)};
}
async function escalate(){
 const r=await q(`select id,level,target_type from feedbacks where status in('new','in_review') and due_at<now()
  and not exists(select 1 from feedback_escalations e where e.feedback_id=feedbacks.id)`);
 for(const f of r.rows){
  const t=escalationTarget(f.level);
  await q('insert into feedback_recipients(feedback_id,role,office_id,level) values($1,$2,null,$3)',[f.id,t.role,t.level]);
  await q('insert into feedback_escalations(feedback_id,to_level) values($1,$2)',[f.id,t.level]);
  await q("update feedbacks set status='escalated' where id=$1",[f.id]);
  bg(f.id,'Yaadni kee yeroo keessatti deebii hin argatin bulchaa/hogganaa sadarkaa sanaatti darbameera.');
 }
}
setInterval(()=>escalate().catch(console.error),36e5);
(async()=>{
 if(!(await q('select 1 from users limit 1')).rowCount){
  await q("insert into users(name,username,password_hash,role) values('System Administrator','admin',$1,'sysadmin')",[bcrypt.hashSync('admin123',10)]);
  console.log('Fayyadamaa jalqabaa: admin / admin123 (battalumatti jijjiiri)');
 }
 app.listen(process.env.PORT||3000,()=>console.log('http://localhost:'+(process.env.PORT||3000)));
})();
