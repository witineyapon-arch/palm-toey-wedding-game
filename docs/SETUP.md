# ติดตั้งระบบ

1. **Database** รัน `supabase/migrations/20261210153000_wedding_game.sql` ใน Supabase SQL Editor (หรือ `supabase db push`) เป็นการเพิ่มตารางใหม่เท่านั้น
2. **Backend** `supabase functions deploy wedding-game --no-verify-jwt` ไม่ต้องตั้ง secret เพิ่ม
3. **กำหนด Admin** ผู้ใช้ต้องมีใน Supabase → Authentication → Users ก่อน แล้วรัน
   ```sql
   insert into public.admin_users (user_id) select id from auth.users where email = 'อีเมลของ admin';
   ```
4. **เว็บไซต์** Vercel → Add New Project → Import repository นี้ → Deploy (ค่าทั้งหมดอยู่ใน `vercel.json` แล้ว Root Directory ต้องเป็นค่าว่าง)
5. **ลิงก์เข้าสู่ระบบทางอีเมล** Supabase → Authentication → URL Configuration → Redirect URLs เพิ่ม `https://<โดเมนจริง>/admin`

ถ้าใช้ Supabase project อื่น ต้องแก้ `frontend/src/config.ts` (หรือตั้ง `VITE_API_BASE`) และโดเมนใน `vercel.json`

## รันทดสอบในเครื่อง
PostgreSQL 16+, Node 22.18+
```bash
createdb game && psql -d game -f tests/local-shim.sql -f supabase/migrations/20261210153000_wedding_game.sql
cd tests && npm ci && DATABASE_URL=postgresql://localhost/game node simulate.mjs
```
`simulate.mjs` ล้างข้อมูลใน database ที่ชี้ไป **ห้ามใช้กับ database จริง**
