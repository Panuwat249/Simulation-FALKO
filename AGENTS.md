# AGENTS.md

สำหรับ AI agent ทุกตัว (Claude, Codex, Copilot ฯลฯ) ที่มาทำงานในโฟลเดอร์นี้:

1. อ่าน `AI_GUIDE.md` ก่อนแก้อะไร (สถาปัตยกรรม, โครงสร้างข้อมูล, ไฟล์ที่ต้องแก้)
2. ไวยากรณ์โค้ดแผน: `docs/DSL_REFERENCE.md`
3. รูปแบบไฟล์ FALKO ต้นฉบับ: `docs/FALKO_FILE_FORMATS.md`
4. หลังแก้ `js/core` หรือ `js/data` ต้องเปิด `tests/core-test.html` ให้ขึ้น ALL PASS
5. ห้ามเพิ่ม build step, npm package หรือ CDN: เว็ปต้องเปิดด้วยดับเบิลคลิก index.html ได้แบบออฟไลน์
