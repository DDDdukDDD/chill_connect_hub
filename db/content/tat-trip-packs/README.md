# แพ็กไอเดียความทรงจำจาก ททท. (TAT Data API · ภาพถ่ายจริง)

รวม **13 แพ็ก (70 ภาพถ่ายสถานที่จริงจาก การท่องเที่ยวแห่งประเทศไทย)** จาก TAT Data API v2 (`/api/v2/articles` หมวด Destination/Food + `/api/v2/routes` เส้นทางที่มีจุดแวะและภาพจริงครบ) คัดกรองแล้วไม่มีภาพ Shutterstock และไม่มีเส้นทางเปล่า

> **เครดิตตามเงื่อนไข ททท. (`docs/TAT_IMPORT.md`):**
> - ภาพทั้งหมดเป็นภาพถ่ายจริงจาก ททท. (คัดลอกมาเก็บเป็นไฟล์จริงแล้ว ไม่ hotlink `dmc.tatdataapi.io`)
> - คำเกริ่นใช้คำนำหน้า `ไอเดียเที่ยวจาก Chillwaa (เรียบเรียงจากข้อมูล ททท. · ภาพ: การท่องเที่ยวแห่งประเทศไทย)` (ไม่ใช่ `(ภาพประกอบ)` เหมือนแพ็ก AI เดิม)
> - ทุกภาพฝัง EXIF `DateTimeOriginal` + พิกัด GPS ครบ และเก็บสัดส่วนภาพจริงไว้ใน `ratios` ใน `packs.json` เพื่อให้ `TripPlayer` แสดงภาพแนวนอนเต็มใบได้สวยงาม

| # | โฟลเดอร์ | ชื่อความทรงจำ | จำนวนภาพ | แหล่งที่มา TAT |
| :-: | :--- | :--- | :-: | :--- |
| 1 | `01-tat-local-craft-5-regions` | 5 พิกัดงานคราฟต์และวิถีชุมชนทั่วไทย เที่ยวช้าๆ 5 ภาค | 5 | `/api/v2/articles/5-places-to-explore-local-life-th` |
| 2 | `02-tat-natural-wonders-5-regions` | 5 มหัศจรรย์ธรรมชาติทั่วไทย พิกัดออกทริปปลายปี | 5 | `/api/v2/articles/5-natural-wonders-th` |
| 3 | `03-tat-waterfalls-5-regions` | 5 พิกัดน้ำตกสวย 5 ภาค ชวนเพื่อนหนีร้อนไปแช่น้ำเย็น | 5 | `/api/v2/articles/take-a-dip-th` |
| 4 | `04-tat-sukhothai-cycling` | วันเดย์ทริปสุโขทัย ปั่นจักรยานชมเมืองเก่า วาดสังคโลก กินข้าวเปิ๊บ | 6 | `/api/v2/articles/ride-through-time-sukhothai-th` |
| 5 | `05-tat-thale-noi-phatthalung` | วันเดย์ทริปทะเลน้อย พัทลุง ตื่นเช้าล่องเรือชมบัวแดงและนกน้ำ | 7 | `/api/v2/articles/1d-thale-noi-th` |
| 6 | `06-tat-forest-bathing-trails` | 5 เส้นทางอาบป่าเดินเขาฮีลใจทั่วไทย สายธรรมชาติห้ามพลาด | 5 | `/api/v2/articles/forest-bathing-th` |
| 7 | `07-tat-chiang-dao-trek` | เดินป่าดอยหลวงเชียงดาว สัมผัสยอดเขาหินปูนและพืชกึ่งอัลไพน์ | 4 | `/api/v2/articles/chiang-dao-th` |
| 8 | `08-tat-songkhla-food-trip` | วันเดย์ทริปสายกินสงขลา – หาดใหญ่ เมืองเก่า เกาะยอ เขาคอหงส์ | 4 | `/api/v2/articles/songkhla-gastronomad` |
| 9 | `09-tat-indoor-6-styles` | 6 พิกัดที่เที่ยวในร่มทั่วไทย ฝนตกแดดแรงก็เที่ยวสนุกได้ทั้งปี | 6 | `/api/v2/articles/6-place-to-travel-th` |
| 10 | `10-tat-refreshing-nature-4-spots` | 4 พิกัดธรรมชาติเติมความสดชื่น จากเหนือจรดใต้ | 4 | `/api/v2/articles/5-refreshing-nature-th` |
| 11 | `11-tat-bkk-chonburi-2d` | กรุงเทพฯ – ชลบุรี 2 วัน 1 คืน ป่าในกรุง บางแสน และสวนสัตว์เขาเขียว | 6 | `/api/v2/routes/157` |
| 12 | `12-tat-saraburi-ayutthaya-chonburi-3d` | สระบุรี – อยุธยา – ชลบุรี 3 วัน 2 คืน น้ำตก ไหว้พระ และสวนนงนุช | 7 | `/api/v2/routes/158` |
| 13 | `13-tat-prachin-pattaya-3d` | ปราจีนบุรี – พัทยา 3 วัน 2 คืน เขาเขียว หาดพัทยา และจุดชมวิวพระตำหนัก | 6 | `/api/v2/routes/152` |
