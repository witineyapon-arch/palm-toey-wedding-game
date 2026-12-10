# สำรองและกู้คืนข้อมูล

**ระหว่างงาน** กด Export Excel ทุก 30 นาที และหลังปิดเกมหนึ่งครั้ง

**สำรองทั้งหมด** ใน Supabase SQL Editor รันแล้วบันทึกผล JSON (เปิดเผยตำแหน่งผู้ชนะ ห้ามส่งต่อก่อนจบงาน)
```sql
select jsonb_build_object(
  'settings', (select to_jsonb(s) from game_settings s),
  'players',  (select jsonb_agg(p) from players p),
  'draw',     (select jsonb_agg(d) from draw_results d),
  'images',   (select jsonb_agg(i) from images i));
```
ภาพต้นฉบับ: เก็บไฟล์ 20 ภาพไว้ในเครื่องด้วย

**กู้คืนหลังกด Reset ผิด** ระบบเก็บสำเนาไว้ใน `game_logs` ทุกครั้ง รันโค้ดนี้ขณะเกมเป็น draft และภาพยังอยู่ครบ
```sql
begin;
set local game.draw_write = 'on';
create temp table snap on commit drop as
  select details->'snapshot' s from game_logs where action = 'reset' order by id desc limit 1;
insert into players      select r.* from snap, jsonb_populate_recordset(null::players, s->'players') r;
insert into draw_results select r.* from snap, jsonb_populate_recordset(null::draw_results, s->'draw') r;
update game_settings set status = 'closed', capacity = (select (s->'settings'->>'capacity')::int from snap);
commit;
```
แล้วกด Open Game ในหน้า Admin แขกทุกคนเล่นต่อได้ด้วยผลเดิม
