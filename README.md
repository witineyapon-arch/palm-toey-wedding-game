# PALM & TOEY – Find the Real Bride & Groom

เกมขูดภาพงานแต่งงาน 12 ธันวาคม 2026: แขก 200 คน, QR เดียว, 20 ภาพ, ผู้ชนะ 2 คน

| ส่วน | ที่อยู่ | เทคโนโลยี |
|---|---|---|
| Frontend (แขก `/`, Admin `/admin`) | `frontend/` | TypeScript + Vite, deploy บน Vercel |
| Backend API | `supabase/functions/wedding-game/` | Supabase Edge Function |
| Database, RLS, ระบบสุ่ม | `supabase/migrations/` | PostgreSQL |
| การทดสอบ | `tests/` | PostgreSQL จริง + Playwright |

คู่มือ: [Admin](docs/ADMIN.md) · [สำรองและกู้คืนข้อมูล](docs/BACKUP.md) · [ติดตั้ง](docs/SETUP.md) · [ผลทดสอบ](docs/TEST-REPORT.md)

## พัฒนาต่อ

```bash
cd frontend && npm ci && npm run dev
```

## หลักความปลอดภัย

- ผลลัพธ์ทั้งหมดถูกสุ่มล่วงหน้าใน database ด้วย `gen_random_bytes` (CSPRNG) แล้วล็อกด้วย trigger
- การลงทะเบียนกับการจองผลอยู่ใน transaction เดียว และ unique index กันผู้ชนะซ้ำ
- เบราว์เซอร์ไม่มี Supabase key เลย ทุกคำขอผ่าน Edge Function; ตาราง `draw_results` ไม่มี policy ให้ใครอ่าน แม้แต่ Admin
- ผลลัพธ์ออกจาก server หลังเริ่มขูดเท่านั้น และชื่อไฟล์ภาพเป็น UUID แบบสุ่ม
- Session ของแขกเป็นกุญแจ 256 บิต server เก็บเฉพาะ hash
