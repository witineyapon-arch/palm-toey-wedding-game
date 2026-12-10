# ผลการทดสอบ (11 ธันวาคม 2026)

ทดสอบในเครื่อง: PostgreSQL จริง + migration ทุกไฟล์ + โค้ด Edge Function จริง + เบราว์เซอร์ Chromium
ไม่รวมการทดสอบบน iPhone/Android ตัวจริง

## Backend และความปลอดภัย
```
PASS  Admin: wrong password refused 
PASS  Admin: login works 
PASS  Admin: signed-in non-admin refused (overview) 
PASS  Admin: signed-in non-admin refused (players) 
PASS  Admin: signed-in non-admin refused (images) 
PASS  Admin: signed-in non-admin refused (game) 
PASS  Admin: signed-in non-admin refused (recover) 
PASS  Admin: signed-in non-admin refused (settings) 
PASS  Admin: signed-in non-admin refused (image-upload) 
PASS  Admin: anonymous refused 
PASS  Draw refused before 20 images 
PASS  Upload: non-image refused 
PASS  Images: 20 stored, 1 bride, 1 groom 
PASS  Images: 21st refused 
PASS  Guest refused before opening 
PASS  Cannot open before draw is locked 
PASS  Regenerating before lock gives a different order 
PASS  Draw: 200 results = 1 bride + 1 groom + 198 normal 
PASS  Draw: 18 normal images dealt 11 times each 
PASS  Draw cannot be regenerated after lock 
PASS  Images cannot be deleted after draw 
PASS  DB refuses editing a result 
PASS  DB refuses deleting a result 
PASS  DB refuses a second bride even with guard off 
PASS  230 people register simultaneously: exactly 200 get a slot (1208 ms)
PASS  The other 30 are told the game is full 
PASS  200 unique Player IDs 
PASS  Registration reveals neither result nor image 
PASS  Guest 201 refused 
PASS  Public status says full 
PASS  Public status leaks nothing {"status":200,"state":"full","wedding_url":""}
PASS  Re-sending registration returns the same player, no new slot 
PASS  Cannot jump to the result without playing 
PASS  Refreshing / repeating begin gives the same image 
PASS  Image link does not reveal its type 
PASS  Unknown session refused 
PASS  Exactly 1 bride winner 
PASS  Exactly 1 groom winner 
PASS  198 normal results → 2 winners in total 
PASS  All 200 reload: every result unchanged 
PASS  Draw order untouched by play 
PASS  Every slot belongs to a different player 
PASS  RLS: anon cannot read players 
PASS  RLS: anon cannot read draw_results 
PASS  RLS: anon cannot read images 
PASS  RLS: anon cannot read game_settings 
PASS  RLS: anon cannot read game_logs 
PASS  RLS: anon cannot read admin_users 
PASS  anon cannot call game_register directly 
PASS  anon cannot call game_me directly 
PASS  anon cannot call game_complete directly 
PASS  anon cannot call game_status directly 
PASS  RLS: authenticated cannot read players 
PASS  RLS: authenticated cannot read draw_results 
PASS  RLS: authenticated cannot read images 
PASS  RLS: authenticated cannot read game_settings 
PASS  RLS: authenticated cannot read game_logs 
PASS  RLS: authenticated cannot read admin_users 
PASS  authenticated cannot call game_register directly 
PASS  authenticated cannot call game_me directly 
PASS  authenticated cannot call game_complete directly 
PASS  authenticated cannot call game_status directly 
PASS  Dashboard totals are right 
PASS  Player list has all 200 rows for export 
PASS  Recovery link restores the same player 
PASS  Close works 
PASS  Guests still see their result after closing 
PASS  Reset refused without step 1 
PASS  Reset refused with wrong phrase 
PASS  Two-step reset works 
PASS  Reset keeps a full snapshot in the audit log 
PASS  Audit log cannot be erased 
PASS  Restoring from the audit log brings every result back 
PASS  Same name 10× at once: only one accepted 
PASS  Nickname + team registers 
PASS  Team is stored once, cannot be switched, and is counted for Admin 
PASS  Invalid team refused 
PASS  Duplicate nickname refused 
PASS  Empty name refused 
PASS  Honeypot blocks bots 
PASS  Admin cannot see a result before the card is scratched 
PASS  Admin login is rate limited 
PASS  60 draws: winner position is spread evenly (avg 105, ideal 100)
83 passed, 0 failed
```

## หน้าเว็บ
```
PASS  Admin: wrong password shows an error 
PASS  Admin: 20 images uploaded, bride and groom assigned 
PASS  Guest: start disabled until opened 
PASS  Admin: generate → lock → open 
PASS  Layout 320×568: no sideways scroll, start button visible 473
PASS  Layout 375×667: no sideways scroll, start button visible 555
PASS  Layout 430×932: no sideways scroll, start button visible 720
PASS  Layout 820×1180: no sideways scroll, start button visible 1054
PASS  Layout 1366×768: no sideways scroll, start button visible 686
PASS  Guest: cannot start without nickname and team 
PASS  Guest: cannot start without choosing a team 
PASS  Guest: nickname + team enables the button 
PASS  Guest: photo is not downloaded before scratching 
PASS  Guest: progress shown 37%
PASS  Guest: refresh mid-game returns to the same card 
PASS  Guest: comes back after losing the connection 
PASS  Wrong answer: the photo stays visible next to the cross 
PASS  Sound: fail sound really plays after the result 
PASS  Sound: silent after refresh 
PASS  Sound: OFF is remembered 
PASS  Guest: refresh keeps the result OOPS!NOT THIS TIME!
PASS  Winner page: bride, recovery link works 
PASS  Share card: bride 
PASS  Winner page: groom, recovery link works 
PASS  Share card: groom 
PASS  Guest 201 sees that the game is full 
PASS  Admin: table lists 200 players 
PASS  Admin: export players.csv 
PASS  Admin: export players.xlsx 
PASS  Admin: team filter 
PASS  Admin: winner filter shows 2 
PASS  Admin: search 
PASS  Admin: fits a phone screen 
PASS  Reset: an open result page returns to the cover by itself 
PASS  Reset: the same phone and nickname can play again 
PASS  No JavaScript errors 
ALL PASSED
```
