create table if not exists offices(id serial primary key,name text not null unique);
insert into offices(name) values
('Waajjira Karooraa fi Maallaqaa'),('Waajjira Bulchiinsaa'),('Waajjira Dhimmoota Gurmaa''insa Uummataa'),
('Waajjira Industirii fi Interpiraayizii'),('Waajjira Lafaa'),('Waajjira Koonistiraakshinii'),('Waajjira Galii'),
('Waajjira Barnootaa'),('Waajjira Fayyaa'),('Waajjira Daldalaa fi Invastimantii'),('Waajjira Daandii fi Geejjibaa'),
('Waajjira Mana Qopheessaa'),('Waajjira Nageenyaa'),('Waajjira Eegumsa Naannoo'),('Waajjira Qonnaa'),('Waajjira Buusaa Gonofaa')
on conflict do nothing;
create table if not exists users(id serial primary key,name text,username text unique not null,password_hash text not null,
 role text not null check(role in('team_leader','office_head','higher_manager','admin_office','monitoring','sysadmin','president','zone_leader','mayor','subcity_leader','woreda_leader','city_office_head','subcity_office_head','woreda_office_head','zone_office_head','office_committee','city_office_committee','subcity_office_committee','woreda_office_committee','zone_office_committee')),
 office_id int references offices(id),level text);
do $$ begin
 alter table users drop constraint if exists users_role_check;
 alter table users add constraint users_role_check check(role in('team_leader','office_head','higher_manager','admin_office','monitoring','sysadmin','president','zone_leader','mayor','subcity_leader','woreda_leader','city_office_head','subcity_office_head','woreda_office_head','zone_office_head','office_committee','city_office_committee','subcity_office_committee','woreda_office_committee','zone_office_committee'));
exception when others then null; end $$;
create table if not exists feedback_categories(code text primary key,label text);
insert into feedback_categories values('encouragement','Yaada Jajjabinaa'),('appreciation','Galata'),('complaint','Komii'),('improvement','Yaada Fooyya''iinsaa') on conflict do nothing;
create table if not exists feedbacks(id serial primary key,tracking_no text unique not null,level text not null,
 office_id int not null references offices(id),kind text not null references feedback_categories(code),
 target_type text not null,title text not null,body text not null,anonymous boolean default false,
 contact_name text,phone text,email text,status text default 'new',due_at timestamptz,created_at timestamptz default now());
alter table feedbacks add column if not exists location_name text;
alter table feedbacks add column if not exists state_id int;
alter table feedbacks add column if not exists zone_id int;
alter table feedbacks add column if not exists city_id int;
alter table feedbacks add column if not exists sub_city_id int;
alter table feedbacks add column if not exists woreda_id int;
create table if not exists feedback_targets(feedback_id int references feedbacks(id),target_type text,target_name text);
create table if not exists feedback_recipients(id serial primary key,feedback_id int references feedbacks(id),role text,office_id int,level text);
create table if not exists feedback_responses(id serial primary key,feedback_id int references feedbacks(id),user_id int references users(id),body text,created_at timestamptz default now());
create table if not exists feedback_attachments(id serial primary key,feedback_id int references feedbacks(id),filename text,path text);
create table if not exists feedback_status_history(id serial primary key,feedback_id int references feedbacks(id),status text,user_id int,created_at timestamptz default now());
create table if not exists feedback_escalations(id serial primary key,feedback_id int references feedbacks(id),to_level text,created_at timestamptz default now());
create table if not exists feedback_ratings(feedback_id int primary key references feedbacks(id),stars int check(stars between 1 and 5),created_at timestamptz default now());
create table if not exists feedback_notifications(id serial primary key,feedback_id int references feedbacks(id),channel text,message text,created_at timestamptz default now());
create table if not exists audit_trail(id serial primary key,user_id int,action text,feedback_id int,created_at timestamptz default now());
alter table feedback_notifications add column if not exists status text;
alter table feedback_notifications add column if not exists error text;
create table if not exists staff_messages(id serial primary key,from_user_id int references users(id),to_user_id int references users(id),body text,created_at timestamptz default now());
create table if not exists staff_message_files(id serial primary key,message_id int references staff_messages(id),filename text,path text);
create table if not exists feedback_comments(id serial primary key,feedback_id int references feedbacks(id),body text,created_at timestamptz default now());
create table if not exists public_messages(id serial primary key,name text,contact text,body text not null,status text default 'new',created_at timestamptz default now());
-- Naannoo: state -> (zone -> woreda) OR (city -> sub-city -> woreda)
create table if not exists states(id serial primary key,name text not null unique);
create table if not exists zones(id serial primary key,name text not null unique);
create table if not exists cities(id serial primary key,name text not null unique);
create table if not exists sub_cities(id serial primary key,city_id int not null references cities(id) on delete cascade,name text not null,unique(city_id,name));
create table if not exists woredas(id serial primary key,region_type text not null check(region_type in('zone','city')),
 zone_id int references zones(id) on delete cascade,sub_city_id int references sub_cities(id) on delete cascade,name text not null,
 check((region_type='zone' and zone_id is not null and sub_city_id is null) or (region_type='city' and sub_city_id is not null and zone_id is null)));
alter table zones add column if not exists state_id int references states(id) on delete set null;
alter table cities add column if not exists state_id int references states(id) on delete set null;
alter table users add column if not exists region_type text;
alter table users add column if not exists state_id int references states(id) on delete set null;
alter table users add column if not exists zone_id int references zones(id) on delete set null;
alter table users add column if not exists city_id int references cities(id) on delete set null;
alter table users add column if not exists sub_city_id int references sub_cities(id) on delete set null;
alter table users add column if not exists woreda_id int references woredas(id) on delete set null;
alter table users add column if not exists rank text;
alter table users add column if not exists email text;
do $$ begin
 alter table users drop constraint if exists users_role_check;
 alter table users add constraint users_role_check check(role in('team_leader','office_head','higher_manager','admin_office','monitoring','sysadmin','president','zone_leader','mayor','subcity_leader','woreda_leader','city_office_head','subcity_office_head','woreda_office_head','office_committee'));
exception when others then null; end $$;
