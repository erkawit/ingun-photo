// The words of the user guide. {{Copy}} draws a button name, [[Ctrl+Z]] a key (Mac keys are worked out).
// data-p limits a part to some devices; a page with such parts shows the device switch.
// data-shot shows a screenshot (SHOT in demos.js); its text becomes the caption. Button names are the words in the apps.
{
const G = (id, th, en) => ({ id, th, en });
const PC = `data-p="windows mac linux"`, AND = `data-p="android"`;
window.MANUAL = {
GROUPS: [G("start", "เริ่มต้น", "Getting started"), G("photo", "แต่งรูป", "Editing photos"), G("video", "วิดีโอ", "Video"), G("files", "จัดการไฟล์", "Your files"), G("help", "ช่วยเหลือ", "Help")],

// f: the CSS filter that spoils the photo
QUIZ: [
  { th: "เพิ่มความสว่าง", en: "Raise brightness", f: "brightness(.45)", why: "ภาพที่แล้วมืดไป", whyEn: "The last photo was too dark." },
  { th: "ลดความสว่าง", en: "Lower brightness", f: "brightness(1.7)", why: "ภาพที่แล้วสว่างจ้าไป", whyEn: "The last photo was too bright." },
  { th: "เพิ่มคอนทราสต์", en: "Raise contrast", f: "contrast(.4)", why: "ภาพที่แล้วดูหมอก ส่วนมืดไม่มืดจริง", whyEn: "The last photo was hazy, with no true darks." },
  { th: "ลดความสดของสี", en: "Lower saturation", f: "saturate(3.4)", why: "ภาพที่แล้วสีจัดเกินจริง", whyEn: "The colours in the last photo were too strong." }
],

PAGES: [
{ id: "start", g: "start", mood: "happy",
th: { t: "หน้าแรก", h: "สวัสดี มาแต่งรูปกับน้อง IngUn กัน", s: "อ่านทีละบทสั้นๆ ลองเล่นกับภาพตัวอย่างได้เลย แล้วทำตามขั้นตอนในแอพ", b: `
<div class="warn"><b>แอพยังอยู่ระหว่างทดสอบ</b>IngUn Photos ยังไม่เปิดให้ดาวน์โหลด ชื่อปุ่มและภาพในคู่มือมาจากรุ่นที่กำลังทดสอบ จึงอาจเปลี่ยนได้ <a href="#status">ดูสถานะแอพ</a></div>
<h2>อยากทำอะไร</h2><div data-cards="tour light crop touch save video film organise opens"></div>
<h2>แต่งรูปให้ดูดีใน 3 ขั้น</h2><ol class="steps"><li>จัดกรอบก่อน ตัดสิ่งที่รบกวนสายตาออก</li><li>ปรับความสว่างและคอนทราสต์ให้เห็นรายละเอียด</li><li>แต่งสีเป็นอย่างสุดท้าย แล้วเทียบกับภาพเดิม</li></ol>
<div class="tip"><b>น้อง IngUn กระซิบ</b>อ่านถึงท้ายบทแล้วจะได้เครื่องหมายถูกในสารบัญ ลองเก็บให้ครบทุกบทนะ</div>` },
en: { t: "Welcome", h: "Hello! Let’s edit some photos together", s: "Short pages to read one at a time, with sample photos to play with right here and steps for the app.", b: `
<div class="warn"><b>The app is still being tested</b>IngUn Photos is not open for download yet. Button names and pictures in this guide come from the version in testing, so they may change. <a href="#status">See the app’s status</a></div>
<h2>What would you like to do?</h2><div data-cards="tour light crop touch save video film organise opens"></div>
<h2>A better photo in 3 steps</h2><ol class="steps"><li>Frame it first, and cut away anything distracting.</li><li>Set brightness and contrast until the details show.</li><li>Leave colour for last, then compare with the original.</li></ol>
<div class="tip"><b>A tip from the IngUn cat</b>Reach the end of a page and it gets a tick in the contents. Can you collect them all?</div>` } },

{ id: "status", g: "start", mood: "open",
th: { t: "สถานะแอพ", s: "ตอนนี้ถึงไหนแล้ว และจะรู้ได้อย่างไรเมื่อพร้อม", b: `
<h2>ตอนนี้</h2><p>รุ่นแรกสำหรับ Windows, Mac, Linux และ Android ใช้งานได้แล้วในขั้นทดสอบ แต่ยังไม่มีไฟล์ให้ดาวน์โหลด ถ้าพบไฟล์ที่ใช้ชื่อ IngUn Photos จากที่อื่นในช่วงนี้ อย่าเปิด เพราะไม่ได้มาจากเรา</p>
<h2>เครื่องของคุณใช้ได้ไหม</h2><div class="wide"><table><tr><th>ระบบ</th><th>รุ่นต่ำสุด</th></tr><tr><td><b>Windows</b></td><td>Windows 10 รุ่น 1809 หรือ Windows 11 แบบ 64 บิต</td></tr><tr><td><b>Mac</b></td><td>macOS 12 ทั้งชิป Apple และ Intel</td></tr><tr><td><b>Linux</b></td><td>Ubuntu 22.04, Debian 12 หรือ Fedora 38 ขึ้นไป</td></tr><tr><td><b>Android</b></td><td>Android 8.0 ถังขยะใช้ได้ตั้งแต่ Android 11</td></tr></table></div>
<h2>ส่วนที่ยังรอทดสอบ</h2><ul><li>การใช้บน Mac ที่ใช้ชิป Apple ส่วนชิป Intel ทดสอบติดตั้งและเปิดใช้แล้ว</li><li>การใส่เพลงและอัดเสียงบน Android</li><li>การส่งไฟล์ไปยังแอพ IngUn ตัวอื่น</li></ul>
<h2>เมื่อพร้อมให้ดาวน์โหลด</h2><p>ปุ่มดาวน์โหลดจะขึ้นที่<a href="/#download">หน้าดาวน์โหลด</a> และคู่มือนี้จะมีบทวิธีติดตั้ง ไฟล์รุ่นแรกยังไม่มีลายเซ็นดิจิทัล Windows และ Mac จึงจะเตือนตอนเปิดครั้งแรก ดู<a href="/#plan">ตารางความสามารถของแต่ละระบบ</a>ได้ที่หน้าเว็บ</p>` },
en: { t: "App status", s: "How far along it is, and how you will know it is ready", b: `
<h2>Right now</h2><p>The first version for Windows, Mac, Linux and Android works and is being tested, but there is nothing to download yet. If you come across a file called IngUn Photos somewhere else for now, do not open it. It is not from us.</p>
<h2>Will it run on your device?</h2><div class="wide"><table><tr><th>System</th><th>Lowest version</th></tr><tr><td><b>Windows</b></td><td>Windows 10 version 1809, or Windows 11, 64-bit</td></tr><tr><td><b>Mac</b></td><td>macOS 12, with an Apple or Intel chip</td></tr><tr><td><b>Linux</b></td><td>Ubuntu 22.04, Debian 12 or Fedora 38</td></tr><tr><td><b>Android</b></td><td>Android 8.0. The trash needs Android 11</td></tr></table></div>
<h2>Still waiting for tests</h2><ul><li>Macs with an Apple chip. Installing and opening were tested on an Intel Mac</li><li>Music and voice recording on Android</li><li>Handing files to other IngUn apps</li></ul>
<h2>When it is ready</h2><p>Download buttons will appear in the <a href="/#download">download section</a>, and this guide will gain a chapter on installing. The first installers carry no digital signature, so Windows and macOS will warn you the first time you open the app. The main page has <a href="/#plan">a table of what each system can do</a>.</p>` } },

{ id: "tour", g: "start", mood: "look",
th: { t: "รู้จักหน้าจอหลัก", s: "เปิดแอพครั้งแรกแล้วทำอะไรก่อน และอะไรอยู่ตรงไหน", b: `
<h2>เปิดครั้งแรก</h2>
<div ${PC}><p>แอพจะแสดงรูปจากโฟลเดอร์ที่คุณเลือก ถ้ายังไม่เห็นรูป ให้กดเครื่องหมาย + ข้าง {{โฟลเดอร์}} แล้วเลือกโฟลเดอร์ที่เก็บรูปไว้ ไฟล์จะอยู่ที่เดิม และรูปใหม่ในโฟลเดอร์นั้นจะขึ้นมาเอง</p></div>
<div ${AND}><p>แตะ {{อนุญาต}} แล้วเลือกให้เข้าถึงรูปทั้งหมด ถ้าเลือกแค่บางรูป แอพจะเห็นเฉพาะรูปเหล่านั้น เพิ่มภายหลังได้โดยแตะ {{อนุญาตเพิ่ม}} รูปทั้งหมดอยู่ในเครื่องของคุณ</p></div>
<h2>อะไรอยู่ตรงไหน</h2>
<div ${PC}><figure class="pic" data-shot="pc-library">หน้าคลังภาพบนคอมพิวเตอร์</figure><ul><li><b>ด้านซ้าย</b> คลังภาพ อัลบั้ม โฟลเดอร์ และเครื่องมือ เช่น {{ตัดต่อวิดีโอ}} กับ {{ภาพคอลลาจ}}</li><li><b>ด้านบน</b> ค้นหาด้วยชื่อ วันที่ กล้อง หรือป้ายกำกับ เลือกการเรียงลำดับ และปรับขนาดภาพตัวอย่าง</li><li><b>มุมซ้ายล่าง</b> {{ตั้งค่า}} สำหรับธีม ภาษา และการอัปเดต</li></ul></div>
<div ${AND}><figure class="pic ph" data-shot="android-gallery">หน้ารูปภาพบน Android</figure><ul><li><b>{{รูปภาพ}}</b> รูปและวิดีโอทั้งหมดเรียงตามวัน</li><li><b>{{อัลบั้ม}}</b> รายการโปรด วิดีโอ ถังขยะ และทุกโฟลเดอร์ในเครื่อง</li><li><b>{{สร้างสรรค์}}</b> แต่งรูป ตัดต่อวิดีโอ ทำคอลลาจ และหารูปซ้ำ</li><li><b>ด้านบน</b> ปุ่มค้นหา และปุ่มสามจุดที่มี {{ตั้งค่า}}</li></ul></div>
<h2>ดูและเลือกรูป</h2>
<ul ${PC}><li>คลิกรูปเพื่อเปิดดู กดลูกศรเพื่อเลื่อนรูป และกด [[Esc]] เพื่อกลับ</li><li>ชี้ที่รูปแล้วคลิกเครื่องหมายถูกเพื่อเลือก ลากคลุมหลายรูปก็ได้</li><li>คลิกขวาที่รูปเพื่อดูคำสั่งทั้งหมด</li></ul>
<ul ${AND}><li>แตะรูปเพื่อเปิดดู ปัดซ้ายขวาเพื่อเลื่อนรูป ใช้สองนิ้วขยาย</li><li>แตะรูปค้างไว้เพื่อเลือก แล้วลากต่อเพื่อเลือกหลายรูป</li></ul>
<h2>เปลี่ยนธีมและภาษา</h2><p>เปิด {{ตั้งค่า}} แล้วเลือก {{ธีม}} หรือ {{ภาษา}} มีโทนมืด โทนสว่าง และ 12 ภาษา</p>` },
en: { t: "Around the main screen", s: "What to do the first time you open the app, and where things are", b: `
<h2>The first time</h2>
<div ${PC}><p>The app shows photos from the folders you choose. If you do not see any, press the + next to {{Folders}} and pick the folder that holds them. Files stay where they are, and new photos in that folder appear by themselves.</p></div>
<div ${AND}><p>Tap {{Allow access}} and let the app see all photos. If you choose only some, those are all it can show. You can add more later with {{Allow more}}. Your photos stay on your phone.</p></div>
<h2>Where things are</h2>
<div ${PC}><figure class="pic" data-shot="pc-library">The library, on a computer</figure><ul><li><b>On the left:</b> your library, albums, folders and tools such as {{Video editor}} and {{Collage}}.</li><li><b>At the top:</b> search by name, date, camera or label, choose the order, and set the size of the pictures.</li><li><b>Bottom left:</b> {{Settings}}, with theme, language and updates.</li></ul></div>
<div ${AND}><figure class="pic ph" data-shot="android-gallery">Photos, on Android</figure><ul><li><b>{{Photos}}</b> has every photo and video by day.</li><li><b>{{Albums}}</b> has favorites, videos, the trash and every folder on the phone.</li><li><b>{{Create}}</b> has the photo and video editors, collages and duplicates.</li><li><b>At the top</b> are search and a three-dot button that leads to {{Settings}}.</li></ul></div>
<h2>View and choose photos</h2>
<ul ${PC}><li>Click a photo to open it, use the arrow keys to move on, and press [[Esc]] to go back.</li><li>Point at a photo and click its tick to choose it, or drag across several.</li><li>Right-click a photo for every command.</li></ul>
<ul ${AND}><li>Tap a photo to open it, swipe to move on, and zoom with two fingers.</li><li>Hold a photo to choose it, then keep dragging to choose more.</li></ul>
<h2>Theme and language</h2><p>Open {{Settings}} and choose {{Theme}} or {{Language}}. There are dark and light themes and 12 languages.</p>` } },

{ id: "light", g: "photo", mood: "happy",
th: { t: "ปรับแสงและสี", s: "สี่ตัวปรับที่ใช้บ่อยที่สุด และวิธีดูว่าภาพต้องการอะไร", b: `
<div data-demo="adjust"></div>
<h2>ตัวปรับแต่ละตัวทำอะไร</h2><div class="wide"><table><tr><th>ตัวปรับ</th><th>ใช้เมื่อ</th></tr><tr><td><b>ความสว่าง</b></td><td>ภาพมืดหรือจ้าไปทั้งภาพ</td></tr><tr><td><b>คอนทราสต์</b></td><td>ภาพดูหมอก หรือส่วนมืดกับส่วนสว่างใกล้กันเกินไป</td></tr><tr><td><b>ความสดของสี</b></td><td>สีจืดหรือจัดเกินจริง ลดจนสุดจะได้ภาพขาวดำ</td></tr><tr><td><b>ความอุ่น</b></td><td>ภาพอมฟ้าให้เพิ่ม ภาพอมเหลืองให้ลด</td></tr></table></div>
<h2>ปรับตามลำดับนี้</h2><ol class="steps"><li>ปรับความสว่างจนเห็นใบหน้าหรือสิ่งสำคัญชัด</li><li>เพิ่มคอนทราสต์ทีละน้อย ระวังส่วนมืดจะดำสนิทจนไม่เห็นรายละเอียด</li><li>แก้ความอุ่นให้สีขาวในภาพดูขาวจริง</li><li>เพิ่มความสดของสีเป็นอย่างสุดท้าย ถ้าผิวคนเริ่มเป็นสีส้มแปลว่ามากไป</li></ol>
<h2>ฝึกดูภาพ</h2><div data-demo="quiz"></div>
<h2>ทำในแอพ</h2>
<div ${PC}><ol class="steps"><li>เปิดรูป แล้วกด {{แก้ไข}}</li><li>เลือก {{ปรับแสงสี}} ด้านซ้าย แล้วเลื่อนค่าที่ต้องการ หรือกด {{อัตโนมัติ}} ให้แอพเริ่มให้</li><li>กดปุ่มเทียบใต้ภาพค้างไว้เพื่อดูต้นฉบับ</li><li>กด {{บันทึก}}</li></ol><figure class="pic" data-shot="pc-photo-adjust">หน้าปรับแสงสีบนคอมพิวเตอร์</figure><p>หัวข้อ {{เส้นโค้งแสงสี}} และ {{ปรับแยกสี}} อยู่ด้านล่างของแผงเดียวกัน ใช้เมื่อต้องการแก้เฉพาะช่วงแสงหรือเฉพาะสี</p></div>
<div ${AND}><ol class="steps"><li>เปิดรูป แล้วแตะ {{แก้ไข}}</li><li>แตะ {{ปรับแต่ง}} เลือกค่า แล้วเลื่อนแถบ หรือแตะ {{อัตโนมัติ}} ให้แอพเริ่มให้</li><li>แตะปุ่มเทียบด้านบนค้างไว้เพื่อดูรูปก่อนแก้</li><li>แตะ {{บันทึก}}</li></ol><figure class="pic ph" data-shot="android-editor-adjust">หน้าปรับแต่งบน Android</figure><p>{{เส้นโค้ง}} และ {{แยกปรับสี}} อยู่ในแถวเดียวกัน ใช้เมื่อต้องการแก้เฉพาะช่วงแสงหรือเฉพาะสี</p></div>` },
en: { t: "Light and colour", s: "The four settings you will use most, and how to tell what a photo needs", b: `
<div data-demo="adjust"></div>
<h2>What each setting is for</h2><div class="wide"><table><tr><th>Setting</th><th>Use it when</th></tr><tr><td><b>Brightness</b></td><td>The whole photo is too dark or too bright</td></tr><tr><td><b>Contrast</b></td><td>The photo looks hazy, or its darks and lights are too close</td></tr><tr><td><b>Saturation</b></td><td>Colours look dull or unnaturally strong. All the way down gives black and white</td></tr><tr><td><b>Warmth</b></td><td>Raise it if the photo looks blue, lower it if it looks yellow</td></tr></table></div>
<h2>Work in this order</h2><ol class="steps"><li>Set brightness until the face, or whatever matters most, is clear.</li><li>Add contrast a little at a time. Stop before the dark parts turn solid black.</li><li>Correct the warmth until white things look white.</li><li>Add saturation last. If skin starts to look orange, it is too much.</li></ol>
<h2>Train your eye</h2><div data-demo="quiz"></div>
<h2>In the app</h2>
<div ${PC}><ol class="steps"><li>Open a photo and press {{Edit}}.</li><li>Choose {{Adjust}} on the left and move the sliders, or press {{Auto}} and let the app start for you.</li><li>Hold the compare button below the photo to see the original.</li><li>Press {{Save}}.</li></ol><figure class="pic" data-shot="pc-photo-adjust">Adjust, on a computer</figure><p>{{Curves}} and {{Color mixer}} are further down the same panel, for changing only some tones or some colours.</p></div>
<div ${AND}><ol class="steps"><li>Open a photo and tap {{Edit}}.</li><li>Tap {{Adjust}}, choose a setting and move the slider, or tap {{Auto}} and let the app start for you.</li><li>Hold the compare button at the top to see the photo before your changes.</li><li>Tap {{Save}}.</li></ol><figure class="pic ph" data-shot="android-editor-adjust">Adjust, on Android (shown in Thai)</figure><p>{{Curves}} and {{Color mix}} are in the same row, for changing only some tones or some colours.</p></div>` } },

{ id: "crop", g: "photo", mood: "wink",
th: { t: "ตัดภาพและหมุนให้ตรง", s: "เลือกสัดส่วนให้ตรงกับที่จะใช้ แล้ววางจุดสนใจให้ถูกที่", b: `
<div data-demo="crop"></div>
<h2>เลือกสัดส่วนไหนดี</h2><div class="wide"><table><tr><th>สัดส่วน</th><th>เหมาะกับ</th></tr><tr><td><b>1:1</b></td><td>รูปโปรไฟล์ รูปสินค้า</td></tr><tr><td><b>4:5</b></td><td>โพสต์แนวตั้งในโซเชียล</td></tr><tr><td><b>3:2</b></td><td>อัดรูปขนาด 4 × 6 นิ้ว</td></tr><tr><td><b>16:9</b></td><td>ปกวิดีโอ สไลด์ พื้นหลังจอคอมพิวเตอร์</td></tr><tr><td><b>9:16</b></td><td>สตอรี่ และวิดีโอสั้นแนวตั้ง</td></tr></table></div>
<h2>วางจุดสนใจด้วยกฎสามส่วน</h2><p>เส้นบางในกรอบแบ่งภาพเป็นเก้าช่อง ลองวางคนหรือสิ่งสำคัญไว้ใกล้จุดที่เส้นตัดกัน ภาพมักดูน่าสนใจกว่าวางไว้ตรงกลาง</p>
<h2>หมุนให้ตรง</h2><p>เทียบเส้นขอบฟ้าหรือขอบตึกกับเส้นในกรอบ แล้วค่อยๆ เลื่อนจนขนานกัน การหมุนจะเสียขอบภาพไปเล็กน้อย จึงควรเผื่อที่รอบตัวแบบไว้ตั้งแต่ตอนถ่าย</p>
<div class="tip"><b>ตัดแล้วภาพเล็กลง</b>ยิ่งตัดออกมาก จำนวนพิกเซลยิ่งเหลือน้อย อัดรูป 4 × 6 นิ้วให้คมควรมีอย่างน้อย 1800 × 1200 พิกเซล</div>
<h2>ทำในแอพ</h2>
<ol class="steps" ${PC}><li>เปิดรูป กด {{แก้ไข}} แล้วเลือก {{ครอบตัด}}</li><li>เลือก {{สัดส่วน}} แล้วลากขอบหรือลากกรอบบนภาพ มี {{รูปติดบัตร}} และ {{ภาพปก}} ให้เลือกด้วย</li><li>เลื่อน {{ปรับให้ตรง}} ถ้าภาพเอียง</li><li>กด {{บันทึก}}</li></ol>
<div ${AND}><ol class="steps"><li>เปิดรูป แตะ {{แก้ไข}} แล้วแตะ {{ครอป}}</li><li>แตะสัดส่วน เช่น 1:1 แล้วลากขอบหรือลากกรอบบนภาพ</li><li>เลื่อน {{ปรับให้ตรง}} ถ้าภาพเอียง ถ้าถ่ายตึกแล้วดูล้ม ให้ลอง {{เอียงหน้าหลัง}}</li><li>แตะ {{บันทึก}}</li></ol><figure class="pic ph" data-shot="android-editor-crop">หน้าครอปบน Android</figure></div>` },
en: { t: "Crop and straighten", s: "Pick the shape that suits where the photo is going, then place the subject well", b: `
<div data-demo="crop"></div>
<h2>Which shape to choose</h2><div class="wide"><table><tr><th>Shape</th><th>Good for</th></tr><tr><td><b>1:1</b></td><td>Profile and product pictures</td></tr><tr><td><b>4:5</b></td><td>Upright posts on social media</td></tr><tr><td><b>3:2</b></td><td>4 × 6 inch prints</td></tr><tr><td><b>16:9</b></td><td>Video covers, slides and desktop backgrounds</td></tr><tr><td><b>9:16</b></td><td>Stories and short upright videos</td></tr></table></div>
<h2>Place the subject with the rule of thirds</h2><p>The thin lines split the frame into nine parts. Try putting a person or the main subject near a point where the lines cross. It often looks livelier than the middle.</p>
<h2>Straighten</h2><p>Compare the horizon or the edge of a building with the lines in the frame, and turn slowly until they run parallel. Turning loses a little at the edges, so leave some room around your subject when you take the photo.</p>
<div class="tip"><b>Cropping makes a photo smaller</b>The more you cut, the fewer pixels are left. For a sharp 4 × 6 inch print, keep at least 1800 × 1200 pixels.</div>
<h2>In the app</h2>
<ol class="steps" ${PC}><li>Open a photo, press {{Edit}} and choose {{Crop}}.</li><li>Choose a {{Shape}}, then drag the edges or the whole frame. There is also {{ID photo}} and {{Cover}}.</li><li>Move {{Straighten}} if the photo leans.</li><li>Press {{Save}}.</li></ol>
<div ${AND}><ol class="steps"><li>Open a photo, tap {{Edit}}, then {{Crop}}.</li><li>Tap a shape, such as 1:1, then drag the edges or the whole frame.</li><li>Move {{Straighten}} if the photo leans. If a building seems to fall over, try {{Tilt back}}.</li><li>Tap {{Save}}.</li></ol><figure class="pic ph" data-shot="android-editor-crop">Crop, on Android (shown in Thai)</figure></div>` } },

{ id: "touch", g: "photo", mood: "happy",
th: { t: "ฟิลเตอร์ ข้อความ และลบจุด", s: "ใส่ลูกเล่นให้รูป และซ่อนสิ่งที่ไม่อยากให้คนอื่นเห็น", b: `
<p>ทุกอย่างในบทนี้อยู่ในหน้าแก้ไข เปิดรูปแล้วกด {{แก้ไข}} ก่อน</p>
<h2>ใส่ฟิลเตอร์</h2>
<div ${PC}><p>เลือก {{ฟิลเตอร์}} แล้วคลิกแบบที่ชอบ ภาพตัวอย่างแต่ละช่องทำจากรูปของคุณเอง ถ้าแรงไปให้ลด {{ความเข้ม}}</p><figure class="pic" data-shot="pc-photo-filters">ฟิลเตอร์บนคอมพิวเตอร์</figure></div>
<div ${AND}><p>แตะ {{ฟิลเตอร์}} แล้วแตะแบบที่ชอบ ถ้าแรงไปให้ลด {{ความเข้ม}}</p><figure class="pic ph" data-shot="android-editor-filters">ฟิลเตอร์บน Android</figure></div>
<h2>เขียนข้อความบนรูป</h2>
<p ${PC}>เลือก {{ข้อความ}} แล้วกดเครื่องหมาย + พิมพ์คำที่ต้องการในแผงด้านขวา ลากข้อความเพื่อย้าย ลากมุมเพื่อย่อขยาย และลากจุดกลมเหนือข้อความเพื่อหมุน</p>
<p ${AND}>แตะ {{ข้อความ}} แล้วพิมพ์ ลากข้อความเพื่อย้าย แตะข้อความเพื่อแก้คำ และลากปุ่มลูกศรที่มุมเพื่อย่อขยายหรือหมุน</p>
<h2>ปิดบังเลขบัตร ใบหน้า หรือทะเบียนรถ</h2>
<p ${PC}>เลือก {{สติกเกอร์}} แล้วดูหัวข้อ {{ปิดบังข้อมูล}} เลือก {{โมเสก}} {{เบลอ}} หรือ {{ทึบ}} แล้วลากไปวางทับ</p>
<div ${AND}><p>แตะ {{โมเสก}} เลือก {{โมเสก}} หรือ {{เบลอ}} แล้วใช้นิ้วระบายทับ</p><figure class="pic ph" data-shot="android-editor-mosaic">โมเสกบน Android</figure></div>
<div class="tip"><b>เลขสำคัญให้ปิดทึบ</b>โมเสกหรือเบลอบางๆ อาจยังเดาตัวเลขได้ สำหรับเลขบัตรหรือรหัส ให้ใช้แบบทึบ หรือวาดทับจนมองไม่เห็นเลย</div>
<h2>ลบจุดหรือรอยบนรูป</h2>
<p ${PC}>เลือก {{ลบจุด}} แล้วระบายทับสิว สายไฟ หรือของชิ้นเล็ก เลือก {{ตาแดง}} เพื่อแก้ตาแดงจากแฟลช</p>
<p ${AND}>แตะ {{ลบรอย}} แล้วแตะที่รอยนั้น ใช้สองนิ้วขยายภาพก่อนจะแตะได้แม่นกว่า</p>
<div ${PC}><h2>ลบพื้นหลัง</h2><p>เลือก {{ลบพื้นหลัง}} แล้วกด {{ลบพื้นหลังอัตโนมัติ}} ได้ผลดีที่สุดกับพื้นหลังเรียบสีเดียว ถ้าลบเกินให้ใช้ {{นำกลับมา}} แล้วบันทึกเป็น PNG เพื่อให้พื้นหลังโปร่งใส</p></div>` },
en: { t: "Filters, text and spots", s: "Add a finishing touch, and hide what others should not see", b: `
<p>Everything here is in the editor, so open a photo and press {{Edit}} first.</p>
<h2>Add a filter</h2>
<div ${PC}><p>Choose {{Filters}} and click one you like. Each sample is made from your own photo. If it is too much, lower {{Strength}}.</p><figure class="pic" data-shot="pc-photo-filters">Filters, on a computer</figure></div>
<div ${AND}><p>Tap {{Filters}}, then one you like. If it is too much, lower {{Strength}}.</p><figure class="pic ph" data-shot="android-editor-filters">Filters, on Android</figure></div>
<h2>Write on a photo</h2>
<p ${PC}>Choose {{Text}} and press +. Type your words in the panel on the right. Drag the text to move it, a corner to resize it, and the round handle above it to turn it.</p>
<p ${AND}>Tap {{Text}} and type. Drag the text to move it, tap it to change the words, and drag the arrow handle at its corner to resize or turn it.</p>
<h2>Hide a card number, a face or a number plate</h2>
<p ${PC}>Choose {{Stickers}} and look for {{Hide something}}. Pick {{Pixels}}, {{Blurred}} or {{Solid}}, then drag it into place.</p>
<div ${AND}><p>Tap {{Mosaic}}, choose {{Mosaic}} or {{Blur}}, and paint over it with a finger.</p><figure class="pic ph" data-shot="android-editor-mosaic">Mosaic, on Android (shown in Thai)</figure></div>
<div class="tip"><b>Cover important numbers completely</b>Digits can sometimes be guessed through a light mosaic or blur. For card numbers and passwords, use a solid cover or draw over them until nothing shows.</div>
<h2>Remove a spot or mark</h2>
<p ${PC}>Choose {{Retouch}} and paint over a spot, a wire or another small thing. {{Red eye}} corrects eyes turned red by the flash.</p>
<p ${AND}>Tap {{Remove spots}}, then tap the mark. It is easier to hit if you zoom in with two fingers first.</p>
<div ${PC}><h2>Cut out the background</h2><p>Choose {{Cut out}}, then {{Remove background}}. It works best with a plain background of one colour. If it takes too much, use {{Bring back}}. Save as PNG to keep the background see-through.</p></div>` } },

{ id: "save", g: "photo", mood: "wink",
th: { t: "บันทึกโดยไม่เสียต้นฉบับ", s: "เลือกบันทึกเป็นรูปใหม่หรือบันทึกทับ และวิธีย้อนกลับ", b: `
<h2>เลือกวิธีบันทึก</h2>
<div ${PC}><ul><li><b>{{บันทึกเป็นไฟล์ใหม่}}</b> ได้ไฟล์เพิ่มอีกหนึ่งไฟล์ เลือกชื่อ ชนิดไฟล์ คุณภาพ และขนาดได้</li><li><b>{{บันทึก}}</b> เปลี่ยนไฟล์เดิม แต่แอพเก็บต้นฉบับไว้ให้</li></ul></div>
<div ${AND}><figure class="pic ph" data-shot="android-editor-save">ตัวเลือกตอนบันทึกบน Android</figure><ul><li><b>{{บันทึกเป็นรูปใหม่}}</b> ได้รูปเพิ่มอีกหนึ่งรูป รูปเดิมไม่เปลี่ยน แนะนำแบบนี้</li><li><b>{{บันทึกทับต้นฉบับ}}</b> แทนที่รูปเดิม</li></ul><div class="warn"><b>บันทึกทับแล้วย้อนกลับไม่ได้</b>บน Android รูปเดิมจะหายไปถาวร ถ้าไม่แน่ใจให้เลือกบันทึกเป็นรูปใหม่</div></div>
<div ${PC}><h2>กลับเป็นต้นฉบับ</h2><ol class="steps"><li>เปิดรูปที่เคยบันทึกทับ แล้วกด {{แก้ไข}}</li><li>กดปุ่มสามจุดด้านบน แล้วเลือก {{กลับเป็นต้นฉบับ}}</li></ol></div>
<h2>ทำผิดระหว่างแก้</h2><p ${PC}>กด [[Ctrl+Z]] เพื่อเลิกทำ และ [[Ctrl+Y]] เพื่อทำซ้ำ</p><p ${AND}>แตะลูกศรย้อนกลับด้านบนเพื่อเลิกทำ และลูกศรข้างกันเพื่อทำซ้ำ</p>
<div ${PC}><h2>แก้หลายรูปพร้อมกัน</h2><p>เลือกหลายรูปในคลังภาพ แล้วเลือก {{แก้ไขหลายรูปพร้อมกัน}} ย่อขนาด เปลี่ยนชนิดไฟล์ เปลี่ยนชื่อ หรือใส่ลายน้ำได้ในครั้งเดียว</p></div>` },
en: { t: "Save without losing the original", s: "Save as a new photo or over the old one, and how to go back", b: `
<h2>Choose how to save</h2>
<div ${PC}><ul><li><b>{{Save a copy}}</b> gives you one more file. Choose its name, type, quality and size.</li><li><b>{{Save}}</b> changes the file itself, but the app keeps the original for you.</li></ul></div>
<div ${AND}><figure class="pic ph" data-shot="android-editor-save">Choices when saving on Android (shown in Thai)</figure><ul><li><b>{{Save as a new photo}}</b> gives you one more photo and leaves the first alone. We recommend this one.</li><li><b>{{Replace the original}}</b> puts the new photo in place of the old.</li></ul><div class="warn"><b>Replacing cannot be undone</b>On Android the old photo is gone for good. If in doubt, save as a new photo.</div></div>
<div ${PC}><h2>Go back to the original</h2><ol class="steps"><li>Open the photo you saved over and press {{Edit}}.</li><li>Press the three-dot button at the top and choose {{Back to original}}.</li></ol></div>
<h2>If you slip while editing</h2><p ${PC}>Press [[Ctrl+Z]] to undo and [[Ctrl+Y]] to redo.</p><p ${AND}>Tap the curved arrow at the top to undo, and the one beside it to redo.</p>
<div ${PC}><h2>Edit many photos at once</h2><p>Choose several photos in the library, then {{Edit many at once}}. You can shrink them, change the file type, rename them or add a watermark in one go.</p></div>` } },

{ id: "collage", g: "photo", mood: "happy",
th: { t: "ทำคอลลาจ", s: "รวมหลายรูปไว้ในภาพเดียว", b: `
<div ${PC}><ol class="steps"><li>เลือก 2 ถึง 12 รูปในคลังภาพ แล้วเลือก {{ภาพคอลลาจ}}</li><li>เลือก {{การจัดวาง}} และ {{สัดส่วน}}</li><li>ลากรูปเพื่อเลื่อนในช่อง ลากไปทับรูปอื่นเพื่อสลับที่ หมุนล้อเมาส์เพื่อซูม</li><li>ปรับ {{ระยะห่าง}} กับ {{มุมโค้ง}} แล้วกด {{บันทึก}}</li></ol><figure class="pic" data-shot="pc-collage">คอลลาจบนคอมพิวเตอร์</figure></div>
<ol class="steps" ${AND}><li>แตะ {{สร้างสรรค์}} แล้วแตะ {{คอลลาจ}}</li><li>เลือก 2 ถึง 9 รูป</li><li>เลือกรูปแบบและสัดส่วน แตะรูปค้างไว้แล้วลากเพื่อสลับที่</li><li>แตะ {{บันทึก}}</li></ol>
<div class="tip"><b>เลือกรูปให้เข้ากัน</b>รูปที่แสงและโทนสีใกล้กันจะดูเป็นชุดเดียว วางรูปที่เด่นที่สุดไว้ในช่องใหญ่</div>` },
en: { t: "Make a collage", s: "Bring several photos together in one picture", b: `
<div ${PC}><ol class="steps"><li>Choose 2 to 12 photos in the library, then {{Collage}}.</li><li>Choose a {{Layout}} and a {{Shape}}.</li><li>Drag a photo to move it inside its place, or onto another to swap them. Turn the mouse wheel to zoom.</li><li>Set the {{Gap}} and {{Round corners}}, then press {{Save}}.</li></ol><figure class="pic" data-shot="pc-collage">A collage, on a computer</figure></div>
<ol class="steps" ${AND}><li>Tap {{Create}}, then {{Collage}}.</li><li>Choose 2 to 9 photos.</li><li>Choose a layout and shape. Hold a photo and drag it to swap places.</li><li>Tap {{Save}}.</li></ol>
<div class="tip"><b>Pick photos that go together</b>Photos with similar light and colour look like one set. Give the strongest one the largest place.</div>` } },

{ id: "video", g: "video", mood: "open",
th: { t: "ตัดวิดีโอ", s: "เก็บเฉพาะช่วงที่ดีที่สุด แล้วเลือกความเร็วให้เข้ากับเรื่อง", b: `
<div data-demo="trim"></div>
<h2>หาจุดเริ่มและจุดจบ</h2><ol class="steps"><li>เล่นดูทั้งคลิปหนึ่งรอบ แล้วจำช่วงที่อยากเก็บ</li><li>ลากขอบซ้ายไปก่อนเหตุการณ์สำคัญเล็กน้อย คนดูจะได้ตั้งตัวทัน</li><li>ลากขอบขวาให้จบทันทีที่เรื่องจบ</li><li>เล่นซ้ำอีกรอบก่อนบันทึก</li></ol>
<h2>ช้าหรือเร็วดี</h2><ul><li><b>0.5×</b> เหมาะกับการเคลื่อนไหวที่เร็วจนดูไม่ทัน ถ้าต้นฉบับถ่ายไว้ 60 เฟรมต่อวินาทีขึ้นไปจะดูลื่นกว่า</li><li><b>2×</b> เหมาะกับช่วงที่ยาวแต่ไม่มีอะไรเปลี่ยนมาก เช่น เดินทางหรือทำอาหาร</li></ul>
<div class="tip"><b>เก็บต้นฉบับไว้เสมอ</b>อย่าเพิ่งลบคลิปเดิมหลังส่งออก ถ้าเปลี่ยนใจจะได้กลับมาตัดใหม่ได้</div>
<h2>ทำในแอพ</h2>
<ol class="steps" ${PC}><li>เปิดวิดีโอ แล้วกด {{แก้ไข}}</li><li>ลากขอบซ้ายหรือขวาของคลิปบนไทม์ไลน์</li><li>ถ้าจะตัดตรงกลาง เลื่อนเส้นไปที่จุดนั้นแล้วกด [[S]] เลือกส่วนที่ไม่ต้องการ แล้วกด [[Delete]]</li><li>ปรับ {{ความเร็ว}} ได้ในแผง {{คลิป}}</li><li>กด {{ส่งออก}} แล้วตั้งชื่อไฟล์</li></ol>
<ol class="steps" ${AND}><li>เปิดวิดีโอ แล้วแตะ {{แก้ไข}}</li><li>แตะคลิปบนไทม์ไลน์ แล้วลากขอบซ้ายหรือขวา</li><li>ถ้าจะตัดตรงกลาง เลื่อนไทม์ไลน์ให้เส้นอยู่ตรงจุดนั้น แตะ {{ตัดแบ่ง}} เลือกส่วนที่ไม่ต้องการ แล้วแตะ {{ลบ}}</li><li>แตะคลิป แล้วแตะ {{ความเร็ว}} ถ้าอยากให้ช้าหรือเร็ว</li><li>แตะ {{ส่งออก}} แล้วแตะ {{บันทึกวิดีโอ}}</li></ol>
<p>วิดีโอที่ส่งออกเป็นไฟล์ใหม่ ต้นฉบับไม่เปลี่ยน ถ้าต้องการต่อหลายคลิป อ่านต่อที่<a href="#film">ตัดต่อหลายคลิป</a></p>` },
en: { t: "Trim a video", s: "Keep only the best part, at a speed that suits the story", b: `
<div data-demo="trim"></div>
<h2>Find the start and end</h2><ol class="steps"><li>Watch the whole clip once and note the part you want.</li><li>Drag the left edge to just before the action, so viewers have a moment to settle in.</li><li>Drag the right edge to finish as soon as the story does.</li><li>Play it once more before you save.</li></ol>
<h2>Slower or faster?</h2><ul><li><b>0.5×</b> suits movement too quick to follow. It looks smoother if the original was filmed at 60 frames per second or more.</li><li><b>2×</b> suits long stretches where little changes, such as travelling or cooking.</li></ul>
<div class="tip"><b>Always keep the original</b>Do not delete the first clip right after exporting. You may want to cut it again.</div>
<h2>In the app</h2>
<ol class="steps" ${PC}><li>Open a video and press {{Edit}}.</li><li>Drag the left or right edge of the clip on the timeline.</li><li>To cut out the middle, move the line to the spot and press [[S]]. Then choose the part you do not want and press [[Delete]].</li><li>{{Speed}} is in the {{Clip}} panel.</li><li>Press {{Export}} and name the file.</li></ol>
<ol class="steps" ${AND}><li>Open a video and tap {{Edit}}.</li><li>Tap the clip on the timeline, then drag its left or right edge.</li><li>To cut out the middle, slide the timeline until the line is at the spot and tap {{Split}}. Then choose the part you do not want and tap {{Delete}}.</li><li>For slow or fast motion, tap the clip, then {{Speed}}.</li><li>Tap {{Export}}, then {{Save video}}.</li></ol>
<p>The export is a new file and the original stays as it was. To join several clips, go on to <a href="#film">Edit several clips</a>.</p>` } },

{ id: "film", g: "video", mood: "happy",
th: { t: "ตัดต่อหลายคลิป", s: "รวมคลิปและรูปเป็นเรื่องเดียว ใส่ข้อความและเพลง แล้วส่งออก", b: `
<h2>เริ่มวิดีโอใหม่</h2>
<div ${PC}><ol class="steps"><li>เลือกรูปและวิดีโอในคลังภาพ แล้วกด {{สร้างวิดีโอ}}</li><li>ลากคลิปบนไทม์ไลน์เพื่อเรียงลำดับ</li><li>เพิ่มไฟล์ภายหลังได้ที่ {{สื่อ}} แล้วกด {{เพิ่มรูปภาพและวิดีโอ}}</li></ol><figure class="pic" data-shot="pc-film">หน้าตัดต่อวิดีโอบนคอมพิวเตอร์</figure></div>
<div ${AND}><ol class="steps"><li>แตะ {{สร้างสรรค์}} แล้วแตะ {{ตัดต่อวิดีโอ}} เลือกคลิปและรูป</li><li>แตะคลิปค้างไว้แล้วลากเพื่อเรียงลำดับ</li><li>แตะเครื่องหมาย + เพื่อเพิ่มคลิปภายหลัง</li></ol></div>
<h2>เชื่อมคลิปด้วยทรานซิชัน</h2>
<p ${PC}>กดเครื่องหมาย + ระหว่างสองคลิป แล้วเลือกแบบ กด {{ใช้กับทุกคลิป}} ถ้าต้องการให้เหมือนกันทั้งเรื่อง</p>
<div ${AND}><p>แตะรอยต่อระหว่างสองคลิป แล้วเลือกแบบ แตะ {{ใช้กับทุกคลิป}} ถ้าต้องการให้เหมือนกันทั้งเรื่อง</p><figure class="pic ph" data-shot="android-video-transition">เลือกทรานซิชันบน Android</figure></div>
<h2>ใส่ข้อความ</h2>
<p ${PC}>เลื่อนเส้นไปยังช่วงที่ต้องการ เลือก {{ข้อความ}} แล้วกดเครื่องหมาย + ลากขอบของแถบข้อความบนไทม์ไลน์เพื่อกำหนดเวลา</p>
<div ${AND}><p>เลื่อนไปยังช่วงที่ต้องการ แตะ {{ข้อความ}} แล้วพิมพ์ ลากขอบของแถบข้อความบนไทม์ไลน์เพื่อกำหนดเวลา แตะ {{การเคลื่อนไหว}} ถ้าอยากให้ข้อความลอยหรือเด้งเข้ามา</p><figure class="pic ph" data-shot="android-video-title">ใส่ข้อความบนวิดีโอบน Android</figure></div>
<h2>ใส่เพลงและเสียง</h2>
<p ${PC}>เลือก {{สื่อ}} แล้วกด {{เพิ่มเพลงหรือเสียง}} ถ้ามีไฟล์คำบรรยาย SRT หรือ VTT ให้กด {{เพิ่มซับไตเติล (SRT, VTT)}} แอพบนคอมพิวเตอร์ยังอัดเสียงเองไม่ได้ ให้อัดด้วยแอพอื่นแล้วเพิ่มเป็นไฟล์เสียง</p>
<p ${AND}>แตะ {{เพลง}} เพื่อเลือกไฟล์เพลงในเครื่อง หรือแตะ {{อัดเสียง}} เพื่อพูดทับวิดีโอ แล้วแตะ {{หยุด}} เมื่อพูดจบ สองอย่างนี้ยังรอทดสอบบนเครื่องจริง</p>
<h2>ส่งออก</h2>
<div ${PC}><ol class="steps"><li>กด {{ส่งออก}}</li><li>เลือกชนิดไฟล์ ความละเอียด และคุณภาพ ถ้าไม่แน่ใจให้ใช้ MP4 1080p</li><li>ตั้งชื่อไฟล์ แล้วกด {{ส่งออก}} อีกครั้ง</li></ol><p>อยากกลับมาแก้ต่อ ให้กด {{บันทึกโปรเจกต์}} ไว้ด้วย</p></div>
<div ${AND}><figure class="pic ph" data-shot="android-video-export">ตัวเลือกส่งออกบน Android</figure><ol class="steps"><li>แตะ {{ส่งออก}}</li><li>เลือกความละเอียดและคุณภาพ ถ้าไม่แน่ใจให้ใช้ 1080p และ MP4 (H.264)</li><li>แตะ {{บันทึกวิดีโอ}} ระหว่างนี้ใช้แอพอื่นได้</li></ol><p>ถ้าส่งออกไม่สำเร็จ ให้ลดขนาดหรือเลือก H.264 แล้วลองใหม่ งานที่แก้ไว้ยังอยู่ ส่งออกให้เสร็จก่อนปิดหน้านี้ เพราะแอพบน Android ยังไม่มีการบันทึกโปรเจกต์</p></div>` },
en: { t: "Edit several clips", s: "Turn clips and photos into one story, add titles and music, and export", b: `
<h2>Start a video</h2>
<div ${PC}><ol class="steps"><li>Choose photos and videos in the library, then press {{Make a video}}.</li><li>Drag clips on the timeline to put them in order.</li><li>To add more later, choose {{Media}}, then {{Add photos and videos}}.</li></ol><figure class="pic" data-shot="pc-film">The video editor, on a computer</figure></div>
<div ${AND}><ol class="steps"><li>Tap {{Create}}, then {{Video editor}}, and choose clips and photos.</li><li>Hold a clip and drag it to change the order.</li><li>Tap + to add clips later.</li></ol></div>
<h2>Join clips with a transition</h2>
<p ${PC}>Press the + between two clips and choose one. Press {{Use for all clips}} for the same one throughout.</p>
<div ${AND}><p>Tap the join between two clips and choose one. Tap {{Use for all clips}} for the same one throughout.</p><figure class="pic ph" data-shot="android-video-transition">Choosing a transition on Android (shown in Thai)</figure></div>
<h2>Add a title</h2>
<p ${PC}>Move the line to the right moment, choose {{Text}} and press +. Drag the ends of the text bar on the timeline to set how long it shows.</p>
<div ${AND}><p>Move to the right moment, tap {{Text}} and type. Drag the ends of the text bar on the timeline to set how long it shows. Tap {{Motion}} to make it rise or pop in.</p><figure class="pic ph" data-shot="android-video-title">A title on a video, on Android (shown in Thai)</figure></div>
<h2>Add music and sound</h2>
<p ${PC}>Choose {{Media}}, then {{Add music or sound}}. If you have a subtitle file, SRT or VTT, use {{Add subtitles (SRT, VTT)}}. The computer app cannot record your voice yet, so record it in another app and add the file.</p>
<p ${AND}>Tap {{Music}} to pick a song on your phone, or {{Voice}} to talk over the video, then {{Stop}} when you finish. Both are still waiting for tests on a real phone.</p>
<h2>Export</h2>
<div ${PC}><ol class="steps"><li>Press {{Export}}.</li><li>Choose the file type, resolution and quality. If you are not sure, use MP4 at 1080p.</li><li>Name the file and press {{Export}} again.</li></ol><p>To go on editing another day, press {{Save project}} too.</p></div>
<div ${AND}><figure class="pic ph" data-shot="android-video-export">Export choices on Android (shown in Thai)</figure><ol class="steps"><li>Tap {{Export}}.</li><li>Choose the resolution and quality. If you are not sure, use 1080p and MP4 (H.264).</li><li>Tap {{Save video}}. You can use other apps meanwhile.</li></ol><p>If the export fails, choose a smaller size or H.264 and try again. Your work is still there. Export before you leave this screen, because the Android app cannot save projects yet.</p></div>` } },

{ id: "organise", g: "files", mood: "look",
th: { t: "จัดระเบียบรูป", s: "อัลบั้ม รายการโปรด ค้นหา ลบ และหารูปซ้ำ", b: `
<h2>อัลบั้มและรายการโปรด</h2>
<div ${PC}><p>กดเครื่องหมาย + ข้าง {{อัลบั้ม}} เพื่อสร้าง แล้วคลิกขวาที่รูปเลือก {{เพิ่มลงในอัลบั้ม}} ไฟล์จะยังอยู่ที่เดิม รูปหนึ่งอยู่ได้หลายอัลบั้ม</p><p>กด [[F]] เพื่อเพิ่มในรายการโปรด หรือกด [[1]] ถึง [[5]] เพื่อให้ดาว</p></div>
<div ${AND}><p>แตะรูปค้างไว้เพื่อเลือก แตะ {{เพิ่มเติม}} แล้วเลือก {{ย้ายไปอัลบั้ม}} หรือ {{คัดลอกไปอัลบั้ม}} อัลบั้มบน Android คือโฟลเดอร์จริง การย้ายจึงย้ายไฟล์ไปด้วย</p><p>แตะรูปหัวใจตอนเปิดดูรูปเพื่อเพิ่มในรายการโปรด</p><figure class="pic ph" data-shot="android-albums">หน้าอัลบั้มบน Android</figure></div>
<h2>ค้นหารูป</h2><p ${PC}>กด [[Ctrl+F]] แล้วพิมพ์ชื่อไฟล์ วันที่ รุ่นกล้อง หรือป้ายกำกับ</p><p ${AND}>แตะแว่นขยาย แล้วพิมพ์ชื่อ อัลบั้ม หรือวันที่ แตะ {{ไฟล์ใหญ่}} เพื่อหาไฟล์ที่กินพื้นที่</p>
<h2>ลบและกู้คืน</h2><p ${PC}>เลือกรูปแล้วกด [[Delete]] ไฟล์จะไปอยู่ในถังขยะของเครื่อง เปิดถังขยะแล้วกู้คืนได้เหมือนไฟล์ทั่วไป</p>
<div ${AND}><p>แตะ {{ลบ}} รูปจะไปอยู่ในถังขยะ 30 วัน กู้คืนได้ที่ {{อัลบั้ม}} แล้วเปิด {{ถังขยะ}} แตะรูปค้างไว้แล้วเลือก {{กู้คืน}}</p><div class="warn"><b>Android 10 หรือเก่ากว่าไม่มีถังขยะ</b>ลบแล้วกู้คืนไม่ได้ แอพจะเตือนก่อนลบทุกครั้ง</div></div>
<h2>หารูปซ้ำ</h2>
<ol class="steps" ${PC}><li>เลือก {{ค้นหารูปซ้ำ}} ที่ด้านซ้าย</li><li>กด {{เลือกไฟล์ที่ซ้ำ}} แอพจะเลือกเฉพาะไฟล์ที่เหมือนกันทุกประการ และเหลือไว้หนึ่งไฟล์</li><li>ดูรูปที่เลือกอีกครั้ง แล้วกด {{ลบ}} กลุ่มที่ภาพแค่คล้ายกันให้เลือกเอง</li></ol>
<ol class="steps" ${AND}><li>แตะ {{สร้างสรรค์}} แล้วแตะ {{หารูปซ้ำ}}</li><li>แอพแสดงเฉพาะไฟล์ที่เกินมา ไฟล์เก่าสุดของแต่ละชุดไม่อยู่ในรายการ</li><li>เลือกไฟล์ที่ไม่ต้องการ แล้วแตะ {{ลบ}}</li></ol>` },
en: { t: "Keep photos in order", s: "Albums, favourites, search, deleting and duplicates", b: `
<h2>Albums and favourites</h2>
<div ${PC}><p>Press the + next to {{Albums}} to make one, then right-click a photo and choose {{Add to album}}. The file stays where it is, and a photo can be in several albums.</p><p>Press [[F]] to add a photo to your favourites, or [[1]] to [[5]] to give it stars.</p></div>
<div ${AND}><p>Hold a photo to choose it, tap {{More}}, then {{Move to album}} or {{Copy to album}}. On Android an album is a real folder, so moving a photo moves its file.</p><p>Tap the heart while viewing a photo to add it to your favourites.</p><figure class="pic ph" data-shot="android-albums">Albums, on Android</figure></div>
<h2>Search</h2><p ${PC}>Press [[Ctrl+F]] and type a file name, date, camera or label.</p><p ${AND}>Tap the magnifying glass and type a name, album or date. Tap {{Large files}} to find what takes up space.</p>
<h2>Delete and bring back</h2><p ${PC}>Choose photos and press [[Delete]]. They go to your computer’s trash, where you can restore them like any other file.</p>
<div ${AND}><p>Tap {{Delete}} and the photo goes to the trash for 30 days. To bring it back, open {{Trash}} in {{Albums}}, hold the photo and choose {{Restore}}.</p><div class="warn"><b>No trash on Android 10 and older</b>Deleted photos cannot be brought back. The app warns you each time.</div></div>
<h2>Find duplicates</h2>
<ol class="steps" ${PC}><li>Choose {{Find duplicates}} on the left.</li><li>Press {{Choose the extra copies}}. The app only selects files that are exactly the same, and leaves one of each.</li><li>Look over the selection and press {{Delete}}. Where photos merely look alike, choose for yourself.</li></ol>
<ol class="steps" ${AND}><li>Tap {{Create}}, then {{Find duplicates}}.</li><li>The app lists only the extra files. The oldest of each set is not in the list.</li><li>Choose those you do not need and tap {{Delete}}.</li></ol>` } },

{ id: "files", g: "files", mood: "look",
th: { t: "ชนิดไฟล์และการส่งรูป", s: "เลือกชนิดไฟล์ให้เหมาะ และส่งรูปโดยไม่บอกตำแหน่งที่ถ่าย", b: `
<h2>ภาพนิ่ง</h2><div class="wide"><table><tr><th>ชนิด</th><th>เหมาะกับ</th><th>ควรรู้</th></tr><tr><td><b>JPG</b></td><td>ภาพถ่ายทั่วไป ส่งให้ใครก็เปิดได้</td><td>บันทึกซ้ำหลายรอบภาพจะค่อยๆ เสียรายละเอียด</td></tr><tr><td><b>PNG</b></td><td>ภาพหน้าจอ โลโก้ ภาพพื้นหลังโปร่งใส</td><td>ภาพถ่ายจะไฟล์ใหญ่กว่า JPG มาก</td></tr><tr><td><b>WebP</b></td><td>ภาพบนเว็บ ไฟล์เล็ก ทำพื้นหลังโปร่งใสได้</td><td>โปรแกรมเก่าบางตัวเปิดไม่ได้</td></tr><tr><td><b>HEIC</b></td><td>ภาพจากกล้องมือถือบางรุ่น ไฟล์เล็กและสวย</td><td>คอมพิวเตอร์บางเครื่องเปิดไม่ได้ ให้แปลงเป็น JPG ก่อนส่ง</td></tr></table></div>
<h2>วิดีโอ</h2><p>ถ้าไม่แน่ใจ ให้เลือก MP4 แบบ H.264 เพราะเปิดได้เกือบทุกเครื่อง ส่วน H.265 ได้ไฟล์เล็กกว่าที่คุณภาพใกล้กัน แต่เครื่องเก่าบางรุ่นเล่นไม่ได้</p>
<h2>ก่อนส่งรูปให้คนอื่น</h2><p>รูปจากมือถืออาจมีตำแหน่งที่ถ่ายติดไปกับไฟล์ ถ้าถ่ายที่บ้านและจะส่งให้คนที่ไม่รู้จัก ให้ลบข้อมูลตำแหน่งออกก่อน</p><p ${AND}>เปิดรูป แตะ {{เพิ่มเติม}} แล้วเลือก {{แชร์โดยไม่มีตำแหน่งและข้อมูลการถ่าย}}</p><p ${PC}>แก้ไขรูปแล้วบันทึกเป็นไฟล์ใหม่ แอพจะไม่ใส่ตำแหน่งลงในไฟล์ใหม่ เว้นแต่คุณเปิด {{เก็บตำแหน่งที่ถ่าย}} ใน {{ตั้งค่า}}</p>
<h2>ส่งต่อให้แอพ IngUn ตัวอื่น</h2><p>เปิดเมนู {{เพิ่มเติม}} ของรูป แล้วเลือกแอพที่ต้องการ ต้องติดตั้งแอพนั้นไว้ก่อน ส่วนนี้ยังรอทดสอบ</p><ul><li><b>IngUn Compress</b> บีบอัดหลายรูปเป็นไฟล์เดียวก่อนส่ง</li><li><b>IngUn Antivirus</b> ตรวจไฟล์ที่ได้รับมา</li><li><b>IngUn Explorer</b> เปิดโฟลเดอร์ที่เก็บรูปไว้</li><li><b>IngUn Media</b> เล่นวิดีโอที่เครื่องเปิดเองไม่ได้</li></ul>` },
en: { t: "File types and sending", s: "Pick the right type, and send photos without their location", b: `
<h2>Pictures</h2><div class="wide"><table><tr><th>Type</th><th>Good for</th><th>Good to know</th></tr><tr><td><b>JPG</b></td><td>Everyday photos that anyone can open</td><td>Saving over and over slowly loses detail</td></tr><tr><td><b>PNG</b></td><td>Screenshots, logos, see-through backgrounds</td><td>Photos come out much larger than JPG</td></tr><tr><td><b>WebP</b></td><td>Pictures on the web. Small, and can be see-through</td><td>Some older programs cannot open it</td></tr><tr><td><b>HEIC</b></td><td>Photos from some phone cameras. Small and good-looking</td><td>Some computers cannot open it, so convert to JPG before sending</td></tr></table></div>
<h2>Video</h2><p>If you are not sure, choose MP4 with H.264, which plays almost everywhere. H.265 makes smaller files of similar quality, but some older devices cannot play them.</p>
<h2>Before you send a photo</h2><p>Photos from a phone can carry the place they were taken. If you took one at home and are sending it to someone you do not know, remove the location first.</p><p ${AND}>Open the photo, tap {{More}} and choose {{Share without location and details}}.</p><p ${PC}>Edit the photo and save a copy. The app leaves the place out of the new file, unless you turn on {{Keep the place}} in {{Settings}}.</p>
<h2>Hand it to another IngUn app</h2><p>Open the photo’s {{More}} menu and choose the app. It has to be installed first. This part is still waiting for tests.</p><ul><li><b>IngUn Compress</b> packs several photos into one file before you send them.</li><li><b>IngUn Antivirus</b> checks a file you received.</li><li><b>IngUn Explorer</b> opens the folder the photo is in.</li><li><b>IngUn Media</b> plays videos your device cannot.</li></ul>` } },

{ id: "opens", g: "files", mood: "wink",
th: { t: "ตั้งแอพเปิดรูปเริ่มต้น", s: "เปลี่ยนแอพที่เปิดขึ้นมาเมื่อแตะหรือดับเบิลคลิกรูป", b: `
<h2>ตั้งจากใน IngUn Photos</h2>
<ol class="steps" ${PC}><li>เปิด {{ตั้งค่า}} แล้วหาหัวข้อ {{แอปเริ่มต้น}}</li><li>กด {{ตั้งเป็นแอปเริ่มต้น}}</li><li data-p="windows">Windows จะเปิดหน้าตั้งค่าของระบบ เลือก IngUn Photos ในหน้านั้น</li></ol>
<div ${AND}><ol class="steps"><li>แตะปุ่มสามจุด แล้วแตะ {{ตั้งค่า}}</li><li>ใต้หัวข้อ {{แอปหลักของเครื่อง}} แตะ {{เปิดรูปภาพ}}</li><li>เมื่อเครื่องถาม ให้เลือก IngUn Photos แล้วแตะ {{ทุกครั้ง}}</li><li>ทำแบบเดียวกันกับ {{เปิดวิดีโอ}}</li></ol><figure class="pic ph" data-shot="android-settings">หน้าตั้งค่าบน Android (ภาพเป็นภาษาอังกฤษ)</figure></div>
<h2>ตั้งจากระบบของเครื่อง</h2><p>วิธีนี้ใช้ได้กับแอพดูรูปทุกตัว ชื่อเมนูอาจต่างไปตามรุ่นและภาษาของเครื่อง</p>
<ol class="steps" data-p="windows"><li>เปิด {{Settings}} เลือก {{Apps}} แล้วเลือก {{Default apps}}</li><li>พิมพ์ <code>.jpg</code> ในช่องค้นหาชนิดไฟล์ด้านบน แล้วเลือกแอพที่แสดงอยู่</li><li>เลือกแอพที่ต้องการ แล้วกด {{Set default}}</li><li>ทำซ้ำกับชนิดอื่นที่ใช้ เช่น <code>.png</code> และ <code>.webp</code></li></ol>
<ol class="steps" data-p="mac"><li>คลิกเลือกรูปใน Finder แล้วเปิดเมนู {{File}} เลือก {{Get Info}}</li><li>คลิกลูกศรข้าง {{Open with}} แล้วเลือกแอพที่ต้องการ</li><li>กด {{Change All}} เพื่อใช้กับไฟล์ชนิดเดียวกันทั้งหมด</li><li>ทำซ้ำกับชนิดอื่น เช่น PNG และ HEIC</li></ol>
<div data-p="linux"><p>ขั้นตอนนี้สำหรับเดสก์ท็อป GNOME เช่น Ubuntu และ Fedora</p><ol class="steps"><li>คลิกขวาที่รูปในแอพ Files แล้วเลือก {{Open With…}}</li><li>เลือกแอพที่ต้องการ แล้วเปิด {{Always use for this file type}}</li><li>กด {{Open}}</li></ol><p>ถ้าไม่มีตัวเลือกนี้ ให้คลิกขวา เลือก {{Properties}} เปิดแท็บ {{Open With}} เลือกแอพ แล้วกด {{Set as default}}</p></div>
<ol class="steps" data-p="android"><li>แตะรูปจากแอพจัดการไฟล์ เมื่อเครื่องถามว่าจะเปิดด้วยแอพไหน ให้เลือกแอพที่ต้องการ</li><li>แตะ {{Always}} เพื่อใช้แอพนี้ทุกครั้ง หรือ {{Just once}} ถ้าใช้แค่ครั้งนี้</li></ol>
<h2>เปลี่ยนกลับ</h2><p data-p="windows mac linux">ทำขั้นตอนเดิมอีกครั้ง แล้วเลือกแอพเดิม</p><p data-p="android">เปิด {{Settings}} เลือก {{Apps}} แล้วแตะแอพที่ตั้งไว้ เลือก {{Open by default}} แล้วแตะ {{Clear default preferences}} ครั้งต่อไปเครื่องจะถามใหม่</p>` },
en: { t: "Choose what opens photos", s: "Change the app that appears when you open a picture", b: `
<h2>From inside IngUn Photos</h2>
<ol class="steps" ${PC}><li>Open {{Settings}} and find {{Default app}}.</li><li>Press {{Make default}}.</li><li data-p="windows">Windows opens its own settings page. Choose IngUn Photos there.</li></ol>
<div ${AND}><ol class="steps"><li>Tap the three-dot button, then {{Settings}}.</li><li>Under {{Main app of the phone}}, tap {{Open photos}}.</li><li>When the phone asks, choose IngUn Photos and tap {{Always}}.</li><li>Do the same with {{Open videos}}.</li></ol><figure class="pic ph" data-shot="android-settings">Settings, on Android</figure></div>
<h2>From your system’s settings</h2><p>This works for any photo app. Menu names can differ with your system’s version and language.</p>
<ol class="steps" data-p="windows"><li>Open {{Settings}}, choose {{Apps}}, then {{Default apps}}.</li><li>Type <code>.jpg</code> in the file type box at the top, then select the app shown.</li><li>Choose the app you want and press {{Set default}}.</li><li>Do the same for other types you use, such as <code>.png</code> and <code>.webp</code>.</li></ol>
<ol class="steps" data-p="mac"><li>Select a picture in Finder, then choose {{File}} and {{Get Info}}.</li><li>Click the arrow next to {{Open with}} and choose the app you want.</li><li>Click {{Change All}} to use it for every file of that type.</li><li>Do the same for other types, such as PNG and HEIC.</li></ol>
<div data-p="linux"><p>These steps are for the GNOME desktop, as on Ubuntu and Fedora.</p><ol class="steps"><li>Right-click a picture in Files and choose {{Open With…}}.</li><li>Choose the app you want and turn on {{Always use for this file type}}.</li><li>Press {{Open}}.</li></ol><p>If you do not see that option, right-click, choose {{Properties}}, go to the {{Open With}} tab, choose the app and press {{Set as default}}.</p></div>
<ol class="steps" data-p="android"><li>Tap a picture in your files app. When the phone asks which app to use, choose the one you want.</li><li>Tap {{Always}} to use it every time, or {{Just once}} for now.</li></ol>
<h2>Change it back</h2><p data-p="windows mac linux">Follow the same steps and choose the earlier app.</p><p data-p="android">Open {{Settings}}, choose {{Apps}} and tap the app you set. Choose {{Open by default}}, then {{Clear default preferences}}. The phone will ask again next time.</p>` } },

{ id: "keys", g: "help", mood: "happy",
th: { t: "ปุ่มลัด", s: "ทำงานเร็วขึ้นด้วยคีย์บอร์ด", b: `
<p ${AND}>ปุ่มลัดใช้กับแอพบนคอมพิวเตอร์ เลือกระบบของคอมพิวเตอร์ด้านบนเพื่อดูรายการ</p>
<div ${PC}><p>ดูรายการนี้ในแอพได้ที่ {{ตั้งค่า}} หัวข้อ {{เกี่ยวกับ}} แล้วกด {{ปุ่มลัด}}</p><h2>ในคลังภาพ</h2><div class="wide"><table><tr><td>[[Ctrl+F]]</td><td>ค้นหา</td></tr><tr><td>[[Ctrl+A]]</td><td>เลือกทั้งหมด</td></tr><tr><td>[[Ctrl+E]]</td><td>แก้ไข</td></tr><tr><td>[[F]]</td><td>เพิ่มในรายการโปรด</td></tr><tr><td>[[1]]</td><td>ให้ดาว กดได้ถึง 5 กด 0 เพื่อล้าง</td></tr><tr><td>[[R]]</td><td>หมุนขวา</td></tr><tr><td>[[F2]]</td><td>เปลี่ยนชื่อ</td></tr><tr><td>[[Delete]]</td><td>ลบ</td></tr></table></div><h2>ตอนดูรูปและวิดีโอ</h2><div class="wide"><table><tr><td>[[←]]</td><td>รูปก่อนหน้า กด → เพื่อไปรูปถัดไป</td></tr><tr><td>[[Ctrl++]]</td><td>ซูมเข้า</td></tr><tr><td>[[Ctrl+1]]</td><td>ขนาดจริง</td></tr><tr><td>[[F5]]</td><td>สไลด์โชว์</td></tr><tr><td>[[F11]]</td><td>เต็มจอ</td></tr><tr><td>[[I]]</td><td>ดูรายละเอียด</td></tr><tr><td>[[Space]]</td><td>เล่นหรือหยุดวิดีโอ</td></tr><tr><td>[[S]]</td><td>บันทึกเฟรมของวิดีโอเป็นรูป</td></tr></table></div><h2>ตอนแต่งรูป</h2><div class="wide"><table><tr><td>[[Ctrl+Z]]</td><td>เลิกทำ</td></tr><tr><td>[[Ctrl+Y]]</td><td>ทำซ้ำ</td></tr><tr><td>[[\\]]</td><td>ดูต้นฉบับ กดอีกครั้งเพื่อกลับ</td></tr><tr><td>[[C]]</td><td>ครอบตัด</td></tr><tr><td>[[T]]</td><td>ข้อความ</td></tr><tr><td>[[B]]</td><td>วาด</td></tr><tr><td>[[]]]</td><td>ขยายแปรง กด [ เพื่อย่อ</td></tr><tr><td>[[Ctrl+S]]</td><td>บันทึก</td></tr><tr><td>[[Ctrl+Shift+S]]</td><td>บันทึกเป็นไฟล์ใหม่</td></tr></table></div><h2>ตอนตัดต่อวิดีโอ</h2><div class="wide"><table><tr><td>[[Space]]</td><td>เล่นหรือหยุด</td></tr><tr><td>[[S]]</td><td>แยกคลิป</td></tr><tr><td>[[←]]</td><td>ถอยหนึ่งเฟรม กด → เพื่อไปข้างหน้า</td></tr><tr><td>[[Shift+←]]</td><td>ถอย 1 วินาที</td></tr><tr><td>[[Ctrl+D]]</td><td>ทำสำเนา</td></tr><tr><td>[[Ctrl+S]]</td><td>บันทึกโปรเจกต์</td></tr><tr><td>[[Ctrl+E]]</td><td>ส่งออก</td></tr></table></div></div>` },
en: { t: "Keyboard shortcuts", s: "Work faster from the keyboard", b: `
<p ${AND}>Shortcuts are for the computer app. Choose your computer’s system above to see them.</p>
<div ${PC}><p>The app has this list too: open {{Settings}}, go to {{About}} and press {{Shortcuts}}.</p><h2>In the library</h2><div class="wide"><table><tr><td>[[Ctrl+F]]</td><td>Search</td></tr><tr><td>[[Ctrl+A]]</td><td>Choose all</td></tr><tr><td>[[Ctrl+E]]</td><td>Edit</td></tr><tr><td>[[F]]</td><td>Add to favourites</td></tr><tr><td>[[1]]</td><td>Give stars, up to 5. 0 clears them</td></tr><tr><td>[[R]]</td><td>Turn right</td></tr><tr><td>[[F2]]</td><td>Rename</td></tr><tr><td>[[Delete]]</td><td>Delete</td></tr></table></div><h2>While viewing</h2><div class="wide"><table><tr><td>[[←]]</td><td>Previous photo. → goes to the next</td></tr><tr><td>[[Ctrl++]]</td><td>Zoom in</td></tr><tr><td>[[Ctrl+1]]</td><td>Actual size</td></tr><tr><td>[[F5]]</td><td>Slideshow</td></tr><tr><td>[[F11]]</td><td>Full screen</td></tr><tr><td>[[I]]</td><td>Show details</td></tr><tr><td>[[Space]]</td><td>Play or pause a video</td></tr><tr><td>[[S]]</td><td>Save a frame of the video as a photo</td></tr></table></div><h2>While editing a photo</h2><div class="wide"><table><tr><td>[[Ctrl+Z]]</td><td>Undo</td></tr><tr><td>[[Ctrl+Y]]</td><td>Redo</td></tr><tr><td>[[\\]]</td><td>See the original. Press again to return</td></tr><tr><td>[[C]]</td><td>Crop</td></tr><tr><td>[[T]]</td><td>Text</td></tr><tr><td>[[B]]</td><td>Draw</td></tr><tr><td>[[]]]</td><td>Larger brush. [ makes it smaller</td></tr><tr><td>[[Ctrl+S]]</td><td>Save</td></tr><tr><td>[[Ctrl+Shift+S]]</td><td>Save a copy</td></tr></table></div><h2>While editing a video</h2><div class="wide"><table><tr><td>[[Space]]</td><td>Play or pause</td></tr><tr><td>[[S]]</td><td>Split the clip</td></tr><tr><td>[[←]]</td><td>Back one frame. → goes forward</td></tr><tr><td>[[Shift+←]]</td><td>Back one second</td></tr><tr><td>[[Ctrl+D]]</td><td>Duplicate</td></tr><tr><td>[[Ctrl+S]]</td><td>Save the project</td></tr><tr><td>[[Ctrl+E]]</td><td>Export</td></tr></table></div></div>` } },

{ id: "help", g: "help", mood: "open",
th: { t: "คำถามที่พบบ่อย", s: "เรื่องแอพ และปัญหาที่เจอบ่อยตอนแต่งรูป", b: `
<h2>เรื่องแอพ</h2>
<details><summary>ดาวน์โหลด IngUn Photos ได้หรือยัง</summary><div><p>ยัง กำลังทดสอบรุ่นแรกอยู่ เมื่อพร้อมจะมีปุ่มที่<a href="/#download">หน้าดาวน์โหลด</a></p></div></details>
<details><summary>จะใช้บนระบบไหนได้บ้าง</summary><div><p>Windows, Mac, Linux และ Android ดูรุ่นต่ำสุดได้ที่<a href="#status">สถานะแอพ</a></p></div></details>
<details><summary>ตัวอย่างที่ลองเล่นในคู่มือคือแอพจริงไหม</summary><div><p>ไม่ใช่ เป็นตัวอย่างที่ทำงานในเบราว์เซอร์ เพื่อให้ลองหลักการแต่งรูป ส่วนภาพหน้าจอในคู่มือมาจากแอพจริงรุ่นที่กำลังทดสอบ</p></div></details>
<details><summary>รูปของฉันถูกส่งขึ้นอินเทอร์เน็ตไหม</summary><div><p>ไม่ การดูและแต่งรูปทำในเครื่องของคุณ และไม่ต้องสมัครบัญชี แอพใช้อินเทอร์เน็ตเมื่อตรวจหารุ่นใหม่ ซึ่งปิดได้ใน {{ตั้งค่า}}</p></div></details>
<details><summary>ปิดการตรวจหารุ่นใหม่อัตโนมัติได้ไหม</summary><div><p>ได้ เปิด {{ตั้งค่า}} แล้วปิด {{ตรวจหาอัปเดตอัตโนมัติ}} อยากตรวจเองเมื่อไร ให้กดปุ่มตรวจที่อยู่ใต้กัน</p></div></details>
<h2>เรื่องแต่งรูป</h2>
<details><summary>แต่งแล้วสีดูไม่เหมือนกันในแต่ละจอ</summary><div><p>แต่ละจอแสดงสีไม่เท่ากัน ลองปิดโหมดถนอมสายตาก่อนแต่งสี แล้วเปิดดูบนมือถืออีกเครื่องก่อนส่งหรืออัดรูป</p></div></details>
<details><summary>ภาพแตกหลังจากตัด</summary><div><p>ภาพเหลือพิกเซลน้อยเกินไป ให้กลับไปตัดจากไฟล์ต้นฉบับ และตัดออกให้น้อยลง ดูเพิ่มใน<a href="#crop">ตัดภาพและหมุนให้ตรง</a></p></div></details>
<details><summary>ส่งรูปทางแชทแล้วไม่ชัด</summary><div><p>แอพแชทส่วนใหญ่ย่อภาพก่อนส่ง ถ้าต้องการภาพเต็มให้ส่งเป็นไฟล์ หรือเลือกส่งแบบคุณภาพต้นฉบับถ้าแอพนั้นมีให้</p></div></details>` },
en: { t: "Questions and fixes", s: "About the app, and common snags when editing", b: `
<h2>About the app</h2>
<details><summary>Can I download IngUn Photos yet?</summary><div><p>Not yet. The first version is being tested. When it is ready, there will be a button in the <a href="/#download">download section</a>.</p></div></details>
<details><summary>Which systems will it run on?</summary><div><p>Windows, Mac, Linux and Android. The lowest version of each is under <a href="#status">App status</a>.</p></div></details>
<details><summary>Are the demos in this guide the real app?</summary><div><p>No. They run in your browser so you can try the ideas. The screenshots in this guide are from the real app, in the version being tested.</p></div></details>
<details><summary>Are my photos sent over the internet?</summary><div><p>No. Viewing and editing happen on your device, and there is no account. The app goes online to look for new versions, which you can turn off in {{Settings}}.</p></div></details>
<details><summary>Can I turn off the automatic update check?</summary><div><p>Yes. Open {{Settings}} and turn off the switch for looking for updates. To check yourself, use {{Check now}} below it.</p></div></details>
<h2>About editing</h2>
<details><summary>My photo’s colours differ from screen to screen</summary><div><p>Every screen shows colour a little differently. Turn off night or eye-comfort mode before editing colour, and check on another phone before you send or print.</p></div></details>
<details><summary>My photo looks blocky after cropping</summary><div><p>Too few pixels are left. Go back to the original file and cut away less. See <a href="#crop">Crop and straighten</a>.</p></div></details>
<details><summary>Photos I send in chat look blurry</summary><div><p>Most chat apps shrink pictures before sending. Send it as a file, or choose original quality if the app offers it.</p></div></details>` } }
]};
}
