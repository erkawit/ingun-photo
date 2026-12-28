// The words of the user guide. {{Copy}} draws a button name, [[Ctrl+Z]] a key (Mac keys are worked out).
// data-p limits a part to some devices; a page with such parts shows the device switch.
// Until the app is published, pages teach the ideas and say so. Add button names, steps and screenshots only from the published version.
{
const G = (id, th, en) => ({ id, th, en });
const noteTh = `<div class="warn"><b>ขั้นตอนในแอพจะตามมา</b>บทนี้สอนหลักการที่ใช้ได้กับแอพแต่งรูปทั่วไป ชื่อปุ่มและภาพหน้าจอของ IngUn Photos จะเพิ่มเมื่อเปิดให้ดาวน์โหลด</div>`;
const noteEn = `<div class="warn"><b>Steps in the app will follow</b>This chapter covers ideas that work in any photo app. Button names and screenshots of IngUn Photos will be added when it opens for download.</div>`;
window.MANUAL = {
GROUPS: [G("start", "เริ่มต้น", "Getting started"), G("photo", "แต่งรูป", "Editing photos"), G("video", "วิดีโอ", "Video"), G("files", "ไฟล์และแอพอื่น", "Files and other apps"), G("help", "ช่วยเหลือ", "Help")],

// f: the CSS filter that spoils the photo
QUIZ: [
  { th: "เพิ่มความสว่าง", en: "Raise brightness", f: "brightness(.45)", why: "ภาพที่แล้วมืดไป", whyEn: "The last photo was too dark." },
  { th: "ลดความสว่าง", en: "Lower brightness", f: "brightness(1.7)", why: "ภาพที่แล้วสว่างจ้าไป", whyEn: "The last photo was too bright." },
  { th: "เพิ่มคอนทราสต์", en: "Raise contrast", f: "contrast(.4)", why: "ภาพที่แล้วดูหมอก ส่วนมืดไม่มืดจริง", whyEn: "The last photo was hazy, with no true darks." },
  { th: "ลดความสดของสี", en: "Lower saturation", f: "saturate(3.4)", why: "ภาพที่แล้วสีจัดเกินจริง", whyEn: "The colours in the last photo were too strong." }
],

PAGES: [
{ id: "start", g: "start", mood: "happy",
th: { t: "หน้าแรก", h: "สวัสดี มาแต่งรูปกับน้อง IngUn กัน", s: "อ่านทีละบทสั้นๆ แล้วลองเล่นกับภาพตัวอย่างในหน้านี้ได้เลย ไม่ต้องมีแอพ", b: `
<div class="warn"><b>แอพยังอยู่ระหว่างพัฒนา</b>IngUn Photos ยังไม่เปิดให้ดาวน์โหลด คู่มือตอนนี้จึงเริ่มจากพื้นฐานการแต่งรูปและตัดวิดีโอก่อน <a href="#status">ดูสถานะแอพ</a></div>
<h2>อยากทำอะไร</h2><div data-cards="light crop video files opens help"></div>
<h2>แต่งรูปให้ดูดีใน 3 ขั้น</h2><ol class="steps"><li>จัดกรอบก่อน ตัดสิ่งที่รบกวนสายตาออก</li><li>ปรับความสว่างและคอนทราสต์ให้เห็นรายละเอียด</li><li>แต่งสีเป็นอย่างสุดท้าย แล้วเทียบกับภาพเดิม</li></ol>
<div class="tip"><b>น้อง IngUn กระซิบ</b>อ่านถึงท้ายบทแล้วจะได้เครื่องหมายถูกในสารบัญ ลองเก็บให้ครบทุกบทนะ</div>` },
en: { t: "Welcome", h: "Hello! Let’s edit some photos together", s: "Short pages to read one at a time, with sample photos to play with right here. You do not need the app.", b: `
<div class="warn"><b>The app is still in development</b>IngUn Photos is not open for download yet, so for now this guide starts with the basics of editing photos and trimming video. <a href="#status">See the app’s status</a></div>
<h2>What would you like to do?</h2><div data-cards="light crop video files opens help"></div>
<h2>A better photo in 3 steps</h2><ol class="steps"><li>Frame it first, and cut away anything distracting.</li><li>Set brightness and contrast until the details show.</li><li>Leave colour for last, then compare with the original.</li></ol>
<div class="tip"><b>A tip from the IngUn cat</b>Reach the end of a page and it gets a tick in the contents. Can you collect them all?</div>` } },

{ id: "status", g: "start", mood: "open",
th: { t: "สถานะแอพ", s: "ตอนนี้ถึงไหนแล้ว และจะรู้ได้อย่างไรเมื่อพร้อม", b: `
<h2>ตอนนี้</h2><p>รุ่นแรกสำหรับ Windows, Mac, Linux และ Android กำลังพัฒนา ยังไม่มีไฟล์ให้ดาวน์โหลด ถ้าพบไฟล์ที่ใช้ชื่อ IngUn Photos จากที่อื่นในช่วงนี้ อย่าเปิด เพราะไม่ได้มาจากเรา</p>
<h2>เมื่อพร้อมให้ดาวน์โหลด</h2><ul><li>ปุ่มดาวน์โหลดจะขึ้นที่<a href="/#download">หน้าดาวน์โหลด</a> พร้อมรุ่นของระบบที่ใช้ได้</li><li>คู่มือนี้จะมีวิธีติดตั้ง ทัวร์หน้าจอ และปุ่มลัด</li><li>แต่ละบทจะมีขั้นตอนและภาพจากแอพจริง</li></ul>
<h2>รุ่นแรกตั้งใจให้ทำอะไรได้</h2><p>ดู<a href="/#plan">รายการของรุ่นแรก</a>ได้ที่หน้าเว็บ รายการนี้เป็นแผน อาจเปลี่ยนได้ก่อนเปิดให้ดาวน์โหลด</p>` },
en: { t: "App status", s: "How far along it is, and how you will know it is ready", b: `
<h2>Right now</h2><p>The first version for Windows, Mac, Linux and Android is in development, and there is nothing to download yet. If you come across a file called IngUn Photos somewhere else for now, do not open it. It is not from us.</p>
<h2>When it is ready</h2><ul><li>Download buttons will appear in the <a href="/#download">download section</a>, with the system versions it needs.</li><li>This guide will gain installation steps, a tour of the screen and keyboard shortcuts.</li><li>Each chapter will have steps and pictures from the real app.</li></ul>
<h2>What the first version is meant to do</h2><p>See <a href="/#plan">the list for the first version</a> on the main page. It is a plan and may change before release.</p>` } },

{ id: "light", g: "photo", mood: "happy",
th: { t: "ปรับแสงและสี", s: "สี่ตัวปรับที่ใช้บ่อยที่สุด และวิธีดูว่าภาพต้องการอะไร", b: `
<div data-demo="adjust"></div>
<h2>ตัวปรับแต่ละตัวทำอะไร</h2><div class="wide"><table><tr><th>ตัวปรับ</th><th>ใช้เมื่อ</th></tr><tr><td><b>ความสว่าง</b></td><td>ภาพมืดหรือจ้าไปทั้งภาพ</td></tr><tr><td><b>คอนทราสต์</b></td><td>ภาพดูหมอก หรือส่วนมืดกับส่วนสว่างใกล้กันเกินไป</td></tr><tr><td><b>ความสดของสี</b></td><td>สีจืดหรือจัดเกินจริง ลดจนสุดจะได้ภาพขาวดำ</td></tr><tr><td><b>ความอุ่น</b></td><td>ภาพอมฟ้าให้เพิ่ม ภาพอมเหลืองให้ลด</td></tr></table></div>
<h2>ปรับตามลำดับนี้</h2><ol class="steps"><li>ปรับความสว่างจนเห็นใบหน้าหรือสิ่งสำคัญชัด</li><li>เพิ่มคอนทราสต์ทีละน้อย ระวังส่วนมืดจะดำสนิทจนไม่เห็นรายละเอียด</li><li>แก้ความอุ่นให้สีขาวในภาพดูขาวจริง</li><li>เพิ่มความสดของสีเป็นอย่างสุดท้าย ถ้าผิวคนเริ่มเป็นสีส้มแปลว่ามากไป</li></ol>
<h2>ฝึกดูภาพ</h2><div data-demo="quiz"></div>${noteTh}` },
en: { t: "Light and colour", s: "The four settings you will use most, and how to tell what a photo needs", b: `
<div data-demo="adjust"></div>
<h2>What each setting is for</h2><div class="wide"><table><tr><th>Setting</th><th>Use it when</th></tr><tr><td><b>Brightness</b></td><td>The whole photo is too dark or too bright</td></tr><tr><td><b>Contrast</b></td><td>The photo looks hazy, or its darks and lights are too close</td></tr><tr><td><b>Saturation</b></td><td>Colours look dull or unnaturally strong. All the way down gives black and white</td></tr><tr><td><b>Warmth</b></td><td>Raise it if the photo looks blue, lower it if it looks yellow</td></tr></table></div>
<h2>Work in this order</h2><ol class="steps"><li>Set brightness until the face, or whatever matters most, is clear.</li><li>Add contrast a little at a time. Stop before the dark parts turn solid black.</li><li>Correct the warmth until white things look white.</li><li>Add saturation last. If skin starts to look orange, it is too much.</li></ol>
<h2>Train your eye</h2><div data-demo="quiz"></div>${noteEn}` } },

{ id: "crop", g: "photo", mood: "wink",
th: { t: "ตัดภาพและหมุนให้ตรง", s: "เลือกสัดส่วนให้ตรงกับที่จะใช้ แล้ววางจุดสนใจให้ถูกที่", b: `
<div data-demo="crop"></div>
<h2>เลือกสัดส่วนไหนดี</h2><div class="wide"><table><tr><th>สัดส่วน</th><th>เหมาะกับ</th></tr><tr><td><b>1:1</b></td><td>รูปโปรไฟล์ รูปสินค้า</td></tr><tr><td><b>4:5</b></td><td>โพสต์แนวตั้งในโซเชียล</td></tr><tr><td><b>3:2</b></td><td>อัดรูปขนาด 4 × 6 นิ้ว</td></tr><tr><td><b>16:9</b></td><td>ปกวิดีโอ สไลด์ พื้นหลังจอคอมพิวเตอร์</td></tr><tr><td><b>9:16</b></td><td>สตอรี่ และวิดีโอสั้นแนวตั้ง</td></tr></table></div>
<h2>วางจุดสนใจด้วยกฎสามส่วน</h2><p>เส้นบางในกรอบแบ่งภาพเป็นเก้าช่อง ลองวางคนหรือสิ่งสำคัญไว้ใกล้จุดที่เส้นตัดกัน ภาพมักดูน่าสนใจกว่าวางไว้ตรงกลาง</p>
<h2>หมุนให้ตรง</h2><p>เทียบเส้นขอบฟ้าหรือขอบตึกกับเส้นในกรอบ แล้วค่อยๆ เลื่อนจนขนานกัน การหมุนจะเสียขอบภาพไปเล็กน้อย จึงควรเผื่อที่รอบตัวแบบไว้ตั้งแต่ตอนถ่าย</p>
<div class="tip"><b>ตัดแล้วภาพเล็กลง</b>ยิ่งตัดออกมาก จำนวนพิกเซลยิ่งเหลือน้อย อัดรูป 4 × 6 นิ้วให้คมควรมีอย่างน้อย 1800 × 1200 พิกเซล</div>${noteTh}` },
en: { t: "Crop and straighten", s: "Pick the shape that suits where the photo is going, then place the subject well", b: `
<div data-demo="crop"></div>
<h2>Which shape to choose</h2><div class="wide"><table><tr><th>Shape</th><th>Good for</th></tr><tr><td><b>1:1</b></td><td>Profile and product pictures</td></tr><tr><td><b>4:5</b></td><td>Upright posts on social media</td></tr><tr><td><b>3:2</b></td><td>4 × 6 inch prints</td></tr><tr><td><b>16:9</b></td><td>Video covers, slides and desktop backgrounds</td></tr><tr><td><b>9:16</b></td><td>Stories and short upright videos</td></tr></table></div>
<h2>Place the subject with the rule of thirds</h2><p>The thin lines split the frame into nine parts. Try putting a person or the main subject near a point where the lines cross. It often looks livelier than the middle.</p>
<h2>Straighten</h2><p>Compare the horizon or the edge of a building with the lines in the frame, and turn slowly until they run parallel. Turning loses a little at the edges, so leave some room around your subject when you take the photo.</p>
<div class="tip"><b>Cropping makes a photo smaller</b>The more you cut, the fewer pixels are left. For a sharp 4 × 6 inch print, keep at least 1800 × 1200 pixels.</div>${noteEn}` } },

{ id: "video", g: "video", mood: "open",
th: { t: "ตัดวิดีโอ", s: "เก็บเฉพาะช่วงที่ดีที่สุด แล้วเลือกความเร็วให้เข้ากับเรื่อง", b: `
<div data-demo="trim"></div>
<h2>หาจุดเริ่มและจุดจบ</h2><ol class="steps"><li>เล่นดูทั้งคลิปหนึ่งรอบ แล้วจำช่วงที่อยากเก็บ</li><li>ลากขอบซ้ายไปก่อนเหตุการณ์สำคัญเล็กน้อย คนดูจะได้ตั้งตัวทัน</li><li>ลากขอบขวาให้จบทันทีที่เรื่องจบ</li><li>เล่นซ้ำอีกรอบก่อนบันทึก</li></ol>
<h2>ช้าหรือเร็วดี</h2><ul><li><b>0.5×</b> เหมาะกับการเคลื่อนไหวที่เร็วจนดูไม่ทัน ถ้าต้นฉบับถ่ายไว้ 60 เฟรมต่อวินาทีขึ้นไปจะดูลื่นกว่า</li><li><b>2×</b> เหมาะกับช่วงที่ยาวแต่ไม่มีอะไรเปลี่ยนมาก เช่น เดินทางหรือทำอาหาร</li></ul>
<div class="tip"><b>เก็บต้นฉบับไว้เสมอ</b>บันทึกคลิปที่ตัดแล้วเป็นไฟล์ใหม่ ถ้าเปลี่ยนใจจะได้กลับมาตัดใหม่ได้</div>${noteTh}` },
en: { t: "Trim a video", s: "Keep only the best part, at a speed that suits the story", b: `
<div data-demo="trim"></div>
<h2>Find the start and end</h2><ol class="steps"><li>Watch the whole clip once and note the part you want.</li><li>Drag the left edge to just before the action, so viewers have a moment to settle in.</li><li>Drag the right edge to finish as soon as the story does.</li><li>Play it once more before you save.</li></ol>
<h2>Slower or faster?</h2><ul><li><b>0.5×</b> suits movement too quick to follow. It looks smoother if the original was filmed at 60 frames per second or more.</li><li><b>2×</b> suits long stretches where little changes, such as travelling or cooking.</li></ul>
<div class="tip"><b>Always keep the original</b>Save the trimmed clip as a new file, so you can cut it again if you change your mind.</div>${noteEn}` } },

{ id: "files", g: "files", mood: "look",
th: { t: "เลือกชนิดไฟล์", s: "JPG, PNG, WebP หรือ HEIC ต่างกันอย่างไร", b: `
<h2>ภาพนิ่ง</h2><div class="wide"><table><tr><th>ชนิด</th><th>เหมาะกับ</th><th>ควรรู้</th></tr><tr><td><b>JPG</b></td><td>ภาพถ่ายทั่วไป ส่งให้ใครก็เปิดได้</td><td>บันทึกซ้ำหลายรอบภาพจะค่อยๆ เสียรายละเอียด</td></tr><tr><td><b>PNG</b></td><td>ภาพหน้าจอ โลโก้ ภาพพื้นหลังโปร่งใส</td><td>ภาพถ่ายจะไฟล์ใหญ่กว่า JPG มาก</td></tr><tr><td><b>WebP</b></td><td>ภาพบนเว็บ ไฟล์เล็ก ทำพื้นหลังโปร่งใสได้</td><td>โปรแกรมเก่าบางตัวเปิดไม่ได้</td></tr><tr><td><b>HEIC</b></td><td>ภาพจากกล้องมือถือบางรุ่น ไฟล์เล็กและสวย</td><td>คอมพิวเตอร์บางเครื่องเปิดไม่ได้ ให้แปลงเป็น JPG ก่อนส่ง</td></tr></table></div>
<h2>วิดีโอ</h2><p>ถ้าไม่แน่ใจ ให้เลือก MP4 แบบ H.264 เพราะเปิดได้เกือบทุกเครื่อง ส่วน H.265 ได้ไฟล์เล็กกว่าที่คุณภาพใกล้กัน แต่เครื่องเก่าบางรุ่นเล่นไม่ได้</p>
<h2>ก่อนส่งรูปให้คนอื่น</h2><p>รูปจากมือถืออาจมีตำแหน่งที่ถ่ายติดไปกับไฟล์ ถ้าถ่ายที่บ้านและจะส่งให้คนที่ไม่รู้จัก ให้ลบข้อมูลตำแหน่งออกก่อน หรือปิดการบันทึกตำแหน่งในแอพกล้อง</p>` },
en: { t: "Choose a file type", s: "How JPG, PNG, WebP and HEIC differ", b: `
<h2>Pictures</h2><div class="wide"><table><tr><th>Type</th><th>Good for</th><th>Good to know</th></tr><tr><td><b>JPG</b></td><td>Everyday photos that anyone can open</td><td>Saving over and over slowly loses detail</td></tr><tr><td><b>PNG</b></td><td>Screenshots, logos, see-through backgrounds</td><td>Photos come out much larger than JPG</td></tr><tr><td><b>WebP</b></td><td>Pictures on the web. Small, and can be see-through</td><td>Some older programs cannot open it</td></tr><tr><td><b>HEIC</b></td><td>Photos from some phone cameras. Small and good-looking</td><td>Some computers cannot open it, so convert to JPG before sending</td></tr></table></div>
<h2>Video</h2><p>If you are not sure, choose MP4 with H.264, which plays almost everywhere. H.265 makes smaller files of similar quality, but some older devices cannot play them.</p>
<h2>Before you send a photo</h2><p>Photos from a phone can carry the place they were taken. If you took one at home and are sending it to someone you do not know, remove the location first, or turn off location in your camera app.</p>` } },

{ id: "opens", g: "files", mood: "wink",
th: { t: "ตั้งแอพเปิดรูปเริ่มต้น", s: "เปลี่ยนแอพที่เปิดขึ้นมาเมื่อแตะหรือดับเบิลคลิกรูป", b: `
<p>วิธีนี้ใช้ได้กับแอพดูรูปทุกตัวที่ติดตั้งไว้ในเครื่อง และจะใช้กับ IngUn Photos ได้เมื่อติดตั้งแล้ว ชื่อเมนูอาจต่างไปตามรุ่นและภาษาของเครื่อง</p>
<h2>เปลี่ยนแอพเริ่มต้น</h2>
<ol class="steps" data-p="windows"><li>เปิด {{Settings}} เลือก {{Apps}} แล้วเลือก {{Default apps}}</li><li>พิมพ์ <code>.jpg</code> ในช่องค้นหาชนิดไฟล์ด้านบน แล้วเลือกแอพที่แสดงอยู่</li><li>เลือกแอพที่ต้องการ แล้วกด {{Set default}}</li><li>ทำซ้ำกับชนิดอื่นที่ใช้ เช่น <code>.png</code> และ <code>.webp</code></li></ol>
<ol class="steps" data-p="mac"><li>คลิกเลือกรูปใน Finder แล้วเปิดเมนู {{File}} เลือก {{Get Info}}</li><li>คลิกลูกศรข้าง {{Open with}} แล้วเลือกแอพที่ต้องการ</li><li>กด {{Change All}} เพื่อใช้กับไฟล์ชนิดเดียวกันทั้งหมด</li><li>ทำซ้ำกับชนิดอื่น เช่น PNG และ HEIC</li></ol>
<div data-p="linux"><p>ขั้นตอนนี้สำหรับเดสก์ท็อป GNOME เช่น Ubuntu และ Fedora</p><ol class="steps"><li>คลิกขวาที่รูปในแอพ Files แล้วเลือก {{Open With…}}</li><li>เลือกแอพที่ต้องการ แล้วเปิด {{Always use for this file type}}</li><li>กด {{Open}}</li></ol><p>ถ้าไม่มีตัวเลือกนี้ ให้คลิกขวา เลือก {{Properties}} เปิดแท็บ {{Open With}} เลือกแอพ แล้วกด {{Set as default}}</p></div>
<ol class="steps" data-p="android"><li>แตะรูปจากแอพจัดการไฟล์ เมื่อเครื่องถามว่าจะเปิดด้วยแอพไหน ให้เลือกแอพที่ต้องการ</li><li>แตะ {{Always}} เพื่อใช้แอพนี้ทุกครั้ง หรือ {{Just once}} ถ้าใช้แค่ครั้งนี้</li></ol>
<h2>เปลี่ยนกลับ</h2><p data-p="windows mac linux">ทำขั้นตอนเดิมอีกครั้ง แล้วเลือกแอพเดิม</p><p data-p="android">เปิด {{Settings}} เลือก {{Apps}} แล้วแตะแอพที่ตั้งไว้ เลือก {{Open by default}} แล้วแตะ {{Clear default preferences}} ครั้งต่อไปเครื่องจะถามใหม่</p>` },
en: { t: "Choose what opens photos", s: "Change the app that appears when you open a picture", b: `
<p>This works for any photo app installed on your device, and will work for IngUn Photos once you have it. Menu names can differ with your system’s version and language.</p>
<h2>Change the default app</h2>
<ol class="steps" data-p="windows"><li>Open {{Settings}}, choose {{Apps}}, then {{Default apps}}.</li><li>Type <code>.jpg</code> in the file type box at the top, then select the app shown.</li><li>Choose the app you want and press {{Set default}}.</li><li>Do the same for other types you use, such as <code>.png</code> and <code>.webp</code>.</li></ol>
<ol class="steps" data-p="mac"><li>Select a picture in Finder, then choose {{File}} and {{Get Info}}.</li><li>Click the arrow next to {{Open with}} and choose the app you want.</li><li>Click {{Change All}} to use it for every file of that type.</li><li>Do the same for other types, such as PNG and HEIC.</li></ol>
<div data-p="linux"><p>These steps are for the GNOME desktop, as on Ubuntu and Fedora.</p><ol class="steps"><li>Right-click a picture in Files and choose {{Open With…}}.</li><li>Choose the app you want and turn on {{Always use for this file type}}.</li><li>Press {{Open}}.</li></ol><p>If you do not see that option, right-click, choose {{Properties}}, go to the {{Open With}} tab, choose the app and press {{Set as default}}.</p></div>
<ol class="steps" data-p="android"><li>Tap a picture in your files app. When the phone asks which app to use, choose the one you want.</li><li>Tap {{Always}} to use it every time, or {{Just once}} for now.</li></ol>
<h2>Change it back</h2><p data-p="windows mac linux">Follow the same steps and choose the earlier app.</p><p data-p="android">Open {{Settings}}, choose {{Apps}} and tap the app you set. Choose {{Open by default}}, then {{Clear default preferences}}. The phone will ask again next time.</p>` } },

{ id: "help", g: "help", mood: "open",
th: { t: "คำถามที่พบบ่อย", s: "เรื่องแอพ และปัญหาที่เจอบ่อยตอนแต่งรูป", b: `
<h2>เรื่องแอพ</h2>
<details><summary>ดาวน์โหลด IngUn Photos ได้หรือยัง</summary><div><p>ยัง กำลังพัฒนารุ่นแรกอยู่ เมื่อพร้อมจะมีปุ่มที่<a href="/#download">หน้าดาวน์โหลด</a></p></div></details>
<details><summary>จะใช้บนระบบไหนได้บ้าง</summary><div><p>วางแผนไว้สำหรับ Windows, Mac, Linux และ Android รุ่นต่ำสุดของแต่ละระบบจะแจ้งพร้อมไฟล์ติดตั้ง</p></div></details>
<details><summary>ตัวอย่างที่ลองเล่นในคู่มือคือแอพจริงไหม</summary><div><p>ไม่ใช่ เป็นตัวอย่างที่ทำงานในเบราว์เซอร์ เพื่อให้ลองหลักการแต่งรูป หน้าตาและเครื่องมือในแอพจริงอาจต่างไป</p></div></details>
<h2>เรื่องแต่งรูป</h2>
<details><summary>แต่งแล้วสีดูไม่เหมือนกันในแต่ละจอ</summary><div><p>แต่ละจอแสดงสีไม่เท่ากัน ลองปิดโหมดถนอมสายตาก่อนแต่งสี แล้วเปิดดูบนมือถืออีกเครื่องก่อนส่งหรืออัดรูป</p></div></details>
<details><summary>ภาพแตกหลังจากตัด</summary><div><p>ภาพเหลือพิกเซลน้อยเกินไป ให้กลับไปตัดจากไฟล์ต้นฉบับ และตัดออกให้น้อยลง ดูเพิ่มใน<a href="#crop">ตัดภาพและหมุนให้ตรง</a></p></div></details>
<details><summary>ส่งรูปทางแชทแล้วไม่ชัด</summary><div><p>แอพแชทส่วนใหญ่ย่อภาพก่อนส่ง ถ้าต้องการภาพเต็มให้ส่งเป็นไฟล์ หรือเลือกส่งแบบคุณภาพต้นฉบับถ้าแอพนั้นมีให้</p></div></details>` },
en: { t: "Questions and fixes", s: "About the app, and common snags when editing", b: `
<h2>About the app</h2>
<details><summary>Can I download IngUn Photos yet?</summary><div><p>Not yet. The first version is in development. When it is ready, there will be a button in the <a href="/#download">download section</a>.</p></div></details>
<details><summary>Which systems will it run on?</summary><div><p>It is planned for Windows, Mac, Linux and Android. The lowest version of each will be announced with the installers.</p></div></details>
<details><summary>Are the demos in this guide the real app?</summary><div><p>No. They run in your browser so you can try the ideas. The real app’s look and tools may differ.</p></div></details>
<h2>About editing</h2>
<details><summary>My photo’s colours differ from screen to screen</summary><div><p>Every screen shows colour a little differently. Turn off night or eye-comfort mode before editing colour, and check on another phone before you send or print.</p></div></details>
<details><summary>My photo looks blocky after cropping</summary><div><p>Too few pixels are left. Go back to the original file and cut away less. See <a href="#crop">Crop and straighten</a>.</p></div></details>
<details><summary>Photos I send in chat look blurry</summary><div><p>Most chat apps shrink pictures before sending. Send it as a file, or choose original quality if the app offers it.</p></div></details>` } }
]};
}
