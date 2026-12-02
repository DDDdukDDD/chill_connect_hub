'use client';

import React, { useId, useState } from 'react';
import { AlertCircle, Download, Loader2, Trash2 } from 'lucide-react';
import { DialogShell, dialogButton } from './auth/DialogShell';
import { PhraseText } from './auth/PhraseText';
import { useMemberSession } from '@/lib/useMemberSession';

interface TermsPrivacyModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: 'terms' | 'privacy';
}

export type Tab = 'terms' | 'privacy';
const TABS: { id: Tab; label: string }[] = [
  { id: 'terms', label: 'ข้อตกลงการใช้งาน' },
  { id: 'privacy', label: 'นโยบายความเป็นส่วนตัว' },
];

/**
 * Terms of use and privacy policy (PDPA). The text describes what the product does today: keep it in
 * step with the member API (docs/API.md → Member accounts, Moments) whenever data handling changes.
 * A lawyer has not reviewed it yet (docs/LAUNCH_CHECKLIST.md). After a change, update LEGAL_VERSION_NOTE and TERMS_VERSION
 * (lib/members/preferences.ts) together.
 */
interface Section {
  title: string;
  items: string[];
}

const TERMS: Section[] = [
  {
    title: '1. บริการของเรา',
    items: [
      'Chillwaa เป็นพื้นที่กลางสำหรับค้นหากิจกรรม ที่เที่ยว อีเวนต์ และนัดพบกัน',
      'ตี้สร้างโดยสมาชิก เราไม่ใช่ผู้จัดตี้เหล่านั้น และไม่ใช่ผู้ขายบัตร',
      'ข้อมูลสถานที่และงานบางส่วนมาจากแหล่งข้อมูลทางการ และอาจเปลี่ยนแปลงได้ ควรตรวจสอบกับผู้จัดอีกครั้งก่อนเดินทาง',
    ],
  },
  {
    title: '2. บัญชีสมาชิก',
    items: [
      'สมาชิกต้องมีอายุ 18 ปีขึ้นไป',
      'หนึ่งคนใช้หนึ่งบัญชี ห้ามแอบอ้างเป็นผู้อื่น หรือใช้รูปของผู้อื่นเป็นรูปโปรไฟล์',
      'คุณเป็นผู้ดูแลรหัสผ่านและการใช้งานบัญชีของตัวเอง',
    ],
  },
  {
    title: '3. พื้นที่ปลอดภัยของทุกคน',
    items: [
      'ห้ามใช้แพลตฟอร์มเพื่อขายตรง ขายประกัน ชักชวนลงทุน หรือโฆษณาแอบแฝง',
      'ห้ามคุกคาม ดูหมิ่น หรือโพสต์เนื้อหาที่ผิดกฎหมายหรือไม่เหมาะสม',
      'สมาชิกรายงานโพสต์ ความทรงจำ ความคิดเห็น โปรไฟล์ และข้อความในแชตที่ไม่เหมาะสมได้ และบล็อกสมาชิกคนอื่นได้จากโปรไฟล์ของเขา',
      'โพสต์ที่ถูกรายงานจากสมาชิกหลายคนจะถูกซ่อนไว้ก่อน เพื่อให้ทีมงานตรวจสอบ',
      'ทีมงานอาจซ่อนเนื้อหา ระงับบัญชีชั่วคราว หรือปิดบัญชีที่ทำผิดข้อตกลง',
      'สมาชิกทุกคนรับคำมั่นของคอมมูนิตี้ และต้องยืนยันอีเมลหรือเข้าสู่ระบบด้วยบัญชีโซเชียลก่อนโพสต์หรือคอมเมนต์',
      'บัญชีใหม่มีข้อจำกัดในช่วง 7 วันแรก เช่น จำนวนโพสต์ต่อวัน และยังใส่ลิงก์ เบอร์โทร หรือไอดีไลน์ไม่ได้',
      'ผู้ที่สร้างตี้ ชาเลนจ์ ทริปชวนเพื่อน หรือกลุ่มในอีเวนต์ต้องยืนยันเบอร์โทร และผู้ที่ต้องการเปิดตี้สาธารณะต้องผ่านการตรวจจากทีมงานก่อน',
    ],
  },
  {
    title: '4. สิ่งที่คุณโพสต์',
    items: [
      'รูปและข้อความที่คุณโพสต์ยังเป็นของคุณ คุณอนุญาตให้เราแสดงสิ่งเหล่านั้นบนแพลตฟอร์ม',
      'โพสต์เฉพาะรูปที่คุณมีสิทธิ์ใช้ และเคารพความเป็นส่วนตัวของคนที่อยู่ในรูป',
      'คุณแก้ไขหรือลบโพสต์ของตัวเองได้ทุกเมื่อ',
    ],
  },
  {
    title: '5. ความปลอดภัยเมื่อไปร่วมกิจกรรม',
    items: [
      'ผู้จัดและผู้เข้าร่วมดูแลความปลอดภัยและทรัพย์สินของตัวเอง',
      'เราแนะนำให้นัดพบในที่สาธารณะ มีแสงสว่าง และเดินทางสะดวก',
      'ทริปชวนเพื่อนไปที่เที่ยวต้องมีอย่างน้อย 3 คน ไปช่วงกลางวัน และเจอกันที่สถานที่เลย ไม่นัดรับส่งกัน และเปิดได้เฉพาะที่ที่ทีมงานอนุญาต',
      'แพลตฟอร์มไม่รับผิดชอบต่ออุบัติเหตุ ความสูญเสีย หรือข้อพิพาทที่เกิดขึ้นนอกระบบ',
    ],
  },
  {
    title: '6. สำหรับคนจัดตี้',
    items: [
      'คนจัดดูแลรายละเอียดตี้ให้ตรงกับความจริง และแจ้งผู้เข้าร่วมเมื่อมีการเปลี่ยนแปลง',
      'คนจัดเช็กอินผู้ที่มาจริงที่จุดนัด การเช็กอินให้คนที่ไม่ได้มาถือเป็นการทำผิดข้อตกลง',
      'ถ้าคนจัดลบบัญชี ตี้ที่จัดอยู่จะถูกลบไปด้วย',
    ],
  },
  {
    title: '7. XP เหรียญ และของรางวัล',
    items: [
      'XP และเหรียญเป็นสิทธิประโยชน์ภายในแพลตฟอร์ม แลกเป็นเงินสดไม่ได้',
      'ของรางวัลจากพาร์ตเนอร์เป็นไปตามเงื่อนไขของแต่ละชาเลนจ์',
      'ของรางวัลในแคมเปญเป็นการแลกแน่นอนด้วย XP ตามจำนวนสิทธิ์ที่เปิดให้แลก (มาก่อนได้ก่อน) ไม่มีการสุ่มจับรางวัล แต่ละแคมเปญมีเงื่อนไขของตัวเองในหน้าแคมเปญนั้น ซึ่งใช้ร่วมกับข้อตกลงนี้',
      'Apple และ Google ไม่ได้เป็นผู้สนับสนุน และไม่มีส่วนเกี่ยวข้องกับชาเลนจ์ แคมเปญ หรือของรางวัลใดๆ บน Chillwaa (Apple and Google are not sponsors of, or involved in, any challenge, campaign or prize.)',
      'ถ้าพบการโกง เช่น ใช้รูปที่ไม่ได้ไปจริง หรือเช็กอินโดยไม่ได้มา ทีมงานอาจยกเลิก XP เหรียญ และของรางวัลที่ได้จากส่วนนั้น',
    ],
  },
  {
    // Google Play child safety standards declaration (social apps): the published standards and contact point
    title: '8. มาตรฐานความปลอดภัยของเด็ก (Child safety standards)',
    items: [
      'Chillwaa ห้ามการล่วงละเมิดและแสวงประโยชน์ทางเพศจากเด็ก (CSAE) ทุกรูปแบบ ทั้งสื่อการล่วงละเมิดทางเพศเด็ก (CSAM) การล่อลวงเด็ก (grooming) และการพูดคุยหรือนัดพบในเชิงเพศกับผู้ที่อายุต่ำกว่า 18 ปี',
      'Chillwaa สำหรับผู้ที่อายุ 18 ปีขึ้นไปเท่านั้น บัญชีที่พบว่าเป็นของผู้ที่อายุต่ำกว่า 18 ปีจะถูกปิด',
      'รายงานได้จากปุ่มรายงานบนโพสต์ ความทรงจำ คอมเมนต์ โปรไฟล์ และข้อความในแชต หรือส่งอีเมลมาที่ privacy@chillwaa.com ซึ่งเป็นช่องทางติดต่อเรื่องความปลอดภัยของเด็ก',
      'เมื่อพบเนื้อหาหรือพฤติกรรมเช่นนี้ ทีมงานจะลบเนื้อหา ปิดบัญชีที่เกี่ยวข้องอย่างถาวร และแจ้งหน่วยงานที่มีอำนาจตามกฎหมาย เช่น ศูนย์ TICAC ของสำนักงานตำรวจแห่งชาติ',
      'Chillwaa prohibits child sexual abuse and exploitation (CSAE), including child sexual abuse material (CSAM). Report it in the app or at privacy@chillwaa.com. We remove the content, permanently close the accounts involved and report to the relevant authorities.',
    ],
  },
];

const PRIVACY: Section[] = [
  {
    title: '1. ข้อมูลที่เราเก็บ',
    items: [
      'บัญชี: ชื่อที่แสดง อีเมล รูปโปรไฟล์ (ถ้าคุณใส่) และรหัสผ่านที่เข้ารหัสแล้ว ซึ่งเราอ่านไม่ได้',
      'ถ้าเข้าสู่ระบบด้วย LINE, Google, Apple หรือ Facebook: รหัสประจำตัวจากผู้ให้บริการนั้น พร้อมชื่อ อีเมล และรูปที่คุณอนุญาต',
      'เบอร์มือถือ: เฉพาะเมื่อคุณยืนยันเบอร์เพื่อสร้างตี้ ชาเลนจ์ ทริป หรือกลุ่มในอีเวนต์ เราใช้เพื่อยืนยันตัวตนและดูแลความปลอดภัยเท่านั้น และไม่แสดงให้สมาชิกคนอื่นเห็น',
      'สิ่งที่คุณทำ: โมเมนต์ คอมเมนต์ ไลก์ รายการที่บันทึก กิจกรรมที่เข้าร่วม และการรายงานโพสต์',
      'การไปตี้: บัตรเข้าร่วม เวลาที่คนจัดเช็กอินให้ รีวิวที่คุณเขียน และคนที่คุณเลือกว่า "อยากเจออีก"',
      'แชต: ข้อความ รูป และสติกเกอร์ที่คุณส่งในแชตกลุ่ม ห้องของแผนชวนไป และแชตสองคนกับเพื่อน คนในห้องนั้นเห็นได้ ส่วนทีมงานเปิดอ่านได้เฉพาะห้องที่มีคนรายงาน',
      'เพื่อนและการพูดคุยในตี้: คำถามในตี้ คนที่คุณติดตาม และที่ที่คุณกดว่าไปมาแล้ว',
      'ความทรงจำ: รูป คลิป คำบรรยาย วันเวลาที่ถ่าย เพื่อนที่คุณแท็ก และตำแหน่งโดยประมาณของรูป คุณเลือกได้ว่าใครเห็น',
      'ตำแหน่งตอนโพสต์และหาที่ใกล้ตัว (เฉพาะเมื่อคุณอนุญาต): เราใช้เพื่อดูว่าคุณอยู่ใกล้ที่เที่ยวหรืออีเวนต์นั้นไหม และแนะนำที่ใกล้คุณ เราเก็บไว้เฉพาะระยะห่าง ไม่เก็บพิกัดของคุณ',
      'ตำแหน่งของรูปในความทรงจำ: ถ้ารูปมีพิกัดติดมา หรือคุณอนุญาตตำแหน่งตอนโพสต์ระหว่างทริป เราปัดพิกัดให้เหลือระดับราว 1 กิโลเมตรก่อนเก็บ เพื่อเรียงเรื่องตามเมือง และไม่เก็บจุดที่ถ่ายจริง คนที่เห็นความทรงจำนั้นเห็นตำแหน่งโดยประมาณนี้ได้',
      'การแจ้งเตือน: ถ้าคุณเปิดไว้ เราเก็บรหัสของเครื่องสำหรับส่งแจ้งเตือน และหยุดใช้เมื่อคุณปิด',
      'ชาเลนจ์และรางวัล: ความคืบหน้า XP เหรียญ รหัสของรางวัล และลิงก์ชวนเพื่อนที่คุณใช้หรือแชร์',
      'คำตอบตอนเริ่มใช้งาน ถ้าคุณเลือกตอบ: สิ่งที่อยากทำ ความสนใจ จังหวัด ปีเกิด และเพศ',
      'บันทึกการยินยอม: วันที่คุณยอมรับข้อตกลง ฉบับที่ยอมรับ การยืนยันอายุ 18 ปีขึ้นไป และการรับคำมั่นของคอมมูนิตี้',
      'ข้อมูลโปรไฟล์ที่คุณเลือกกรอก เช่น แนะนำตัว อาชีพ และย่านที่อยู่ พร้อมการตั้งค่าว่าจะแสดงช่องไหน',
      'ถ้าคุณส่งคำขอเป็นโฮสต์: ข้อความและลิงก์ที่คุณส่งให้ทีมงาน',
      'ข้อมูลเพื่อความปลอดภัย: รหัสแทนหมายเลข IP ตอนสมัคร (เราไม่เก็บหมายเลข IP จริง) สัญญาณเสี่ยงที่ระบบตรวจพบอัตโนมัติ และรายงานที่สมาชิกคนอื่นส่งถึงคุณ ข้อมูลส่วนนี้ทีมงานเท่านั้นที่เห็น',
      'ข้อมูลทางเทคนิค: คุกกี้ที่ใช้จำการเข้าสู่ระบบ และหมายเลข IP เพื่อป้องกันการใช้งานผิดปกติ',
    ],
  },
  {
    title: '2. เราใช้ข้อมูลเพื่ออะไร',
    items: [
      'ให้คุณเข้าสู่ระบบและใช้บริการได้',
      'แสดงชื่อและรูปของคุณบนโพสต์และกิจกรรมที่คุณเข้าร่วม',
      'แนะนำกิจกรรมและสถานที่ที่ตรงกับความสนใจ',
      'ดูแลความปลอดภัย ตรวจสอบเนื้อหาที่ถูกรายงาน และตรวจหาบัญชีที่อาจหลอกลวงด้วยระบบอัตโนมัติ โดยให้ทีมงานเป็นผู้ตัดสินทุกครั้ง',
      'ปรับปรุงความเร็วและการใช้งานของเว็บ จากสถิติรวมที่ไม่ระบุตัวตน',
    ],
  },
  {
    title: '3. ใครเห็นข้อมูลของคุณ',
    items: [
      'สมาชิกคนอื่นเห็นชื่อ รูปโปรไฟล์ สิ่งที่คุณโพสต์ และเฉพาะข้อมูลโปรไฟล์ที่คุณเลือกให้แสดง อีเมลของคุณไม่แสดงเสมอ',
      'ที่ทำงาน สถานะความสัมพันธ์ และช่วงอายุ ถูกซ่อนไว้ก่อน จนกว่าคุณจะเลือกแสดงเอง',
      'คนจัดตี้เห็นรายชื่อผู้เข้าร่วมตี้ของตัวเอง เพื่อเช็กอินที่จุดนัด',
      'ทีมงานที่ได้รับอนุญาตเข้าถึงข้อมูลเพื่อดูแลระบบและความปลอดภัย',
      'ผู้ให้บริการที่ช่วยเราทำงาน เช่น ฐานข้อมูล ที่เก็บไฟล์รูปและคลิป และระบบส่งอีเมล ได้รับข้อมูลเท่าที่จำเป็น และอาจเก็บข้อมูลไว้บนเซิร์ฟเวอร์นอกประเทศไทย',
      'ชื่อเมืองของรูปในความทรงจำมาจากบริการแผนที่ OpenStreetMap เราส่งเฉพาะพิกัดที่ปัดแล้ว ไม่ส่งชื่อหรือบัญชีของคุณ',
      'การแจ้งเตือนส่งผ่านบริการของผู้ผลิตเครื่องหรือเบราว์เซอร์ที่คุณใช้ เช่น Apple และ Google',
      'เราไม่ขายข้อมูลส่วนบุคคลของคุณ',
    ],
  },
  {
    title: '4. คุกกี้',
    items: [
      'เราใช้เฉพาะคุกกี้ที่จำเป็นต่อการใช้งาน จึงไม่ต้องขอความยินยอมแยก',
      'คุกกี้เข้าสู่ระบบ: จำว่าคุณเข้าสู่ระบบอยู่ จะหมดอายุเองหรือหายไปเมื่อคุณออกจากระบบ',
      'คุกกี้ชั่วคราวตอนเข้าสู่ระบบด้วย LINE, Google, Apple หรือ Facebook: ใช้ป้องกันการปลอมคำขอ และลบทิ้งทันทีเมื่อเข้าสู่ระบบเสร็จ',
      'คุกกี้ลิงก์ชวนเพื่อน: ถ้าคุณเปิดลิงก์ชวนจากเพื่อน เราจำรหัสชวนไว้ 30 วัน เพื่อให้รางวัลชวนเพื่อนถึงคนที่ชวนคุณ',
      'สถิติการใช้งานแบบไม่ระบุตัวตน: เรานับจำนวนการเปิดแต่ละหน้าและวัดความเร็วของหน้าเว็บ ผ่าน Vercel ซึ่งเป็นผู้ให้บริการเว็บของเรา ไม่ใช้คุกกี้ ไม่เก็บชื่อหรือบัญชีของคุณ ไม่ส่งส่วนท้ายของลิงก์ (เช่น รหัสชวนหรือรหัสยืนยัน) และไม่ติดตามคุณไปยังเว็บอื่น',
      'เราไม่ใช้คุกกี้โฆษณา และไม่ใช้เครื่องมือติดตามเพื่อโฆษณาของบริษัทอื่น ถ้าวันหนึ่งจะใช้ เราจะขอความยินยอมจากคุณก่อน',
      'คุณลบหรือบล็อกคุกกี้ได้ในการตั้งค่าเบราว์เซอร์ แต่จะเข้าสู่ระบบไม่ได้จนกว่าจะเปิดคุกกี้อีกครั้ง',
    ],
  },
  {
    title: '5. สิทธิของคุณ',
    items: [
      'ขอดู ดาวน์โหลด และแก้ไขข้อมูลของคุณ',
      // Google Play Data safety: a way to delete some data without deleting the account
      'ลบข้อมูลบางส่วนโดยไม่ต้องลบบัญชี: ลบโมเมนต์ ความทรงจำ หรือคอมเมนต์ของคุณได้จากหน้านั้น แก้หรือลบข้อมูลโปรไฟล์ในหน้าแก้ไขโปรไฟล์ ยกเลิกการเข้าร่วมตี้หรือเลิกทำชาเลนจ์ได้จากหน้านั้น หรือส่งอีเมลมาที่ privacy@chillwaa.com ว่าต้องการให้ลบข้อมูลส่วนไหน',
      'ลบบัญชี ซึ่งจะลบโมเมนต์ ความทรงจำ คอมเมนต์ ไลก์ รีวิว ข้อความและรูปในแชต การเข้าร่วมตี้ ตี้ที่คุณจัด ความคืบหน้าชาเลนจ์ และของรางวัลของคุณทั้งหมด และกู้คืนไม่ได้',
      'ถอนความยินยอม โดยการลบบัญชีหรือติดต่อเรา',
    ],
  },
];

const CONTACT_EMAIL = 'privacy@chillwaa.com';

function SectionList({ sections }: { sections: Section[] }) {
  return (
    <>
      {sections.map((section) => (
        <section key={section.title} className="space-y-2">
          <h3 className="text-sm sm:text-base font-bold text-slate-900">{section.title}</h3>
          <ul className="list-disc pl-5 space-y-1.5 text-sm text-slate-600 leading-relaxed">
            {section.items.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

/** Lets a signed-in member use their PDPA rights right here: download their data or delete the account */
function MyDataActions() {
  const session = useMemberSession();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!session.isLoaded) return null;
  if (!session.member) {
    return (
      <div className="text-sm font-semibold text-slate-600 bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2">
        <p><PhraseText text="เข้าสู่ระบบก่อน แล้วกลับมาที่หน้านี้ เพื่อดาวน์โหลดข้อมูล หรือลบบัญชีของคุณ" /></p>
        {/* Google Play asks for a way to request deletion without the app (BE-445) */}
        <p className="font-medium">
          <PhraseText text="เข้าสู่ระบบไม่ได้ ส่งอีเมลจากอีเมลที่ใช้สมัครมาที่" />{' '}
          <a href={`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent('ขอลบบัญชี Chillwaa')}`} className="font-bold text-[#2563EB] hover:text-[#1D4ED8] hover:underline break-all">{CONTACT_EMAIL}</a>{' '}
          <PhraseText text="แล้วเราจะลบให้" />
        </p>
      </div>
    );
  }

  const remove = async () => {
    setBusy(true);
    setError('');
    try {
      await session.deleteAccount();
      // Full reload on purpose: every page must forget the deleted account
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.href = '/';
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ลบบัญชีไม่สำเร็จ ลองอีกครั้ง');
      setBusy(false);
    }
  };

  return (
    <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
      <p className="text-sm font-bold text-slate-800">
        <PhraseText text={`ข้อมูลของคุณ (${session.member.displayName})`} />
      </p>
      {!confirming ? (
        <div className="flex flex-wrap gap-2">
          <a href="/api/auth/member/account" download className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-white border border-slate-300 hover:border-slate-400 text-slate-800 text-sm font-bold whitespace-nowrap">
            <Download className="w-4 h-4" aria-hidden="true" />
            ดาวน์โหลดข้อมูลของฉัน
          </a>
          <button type="button" onClick={() => setConfirming(true)} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-white border border-slate-300 hover:border-rose-300 text-rose-700 text-sm font-bold cursor-pointer whitespace-nowrap">
            <Trash2 className="w-4 h-4" aria-hidden="true" />
            ลบบัญชีของฉัน
          </button>
        </div>
      ) : (
        <div role="alert" className="bg-rose-50 border border-rose-200 rounded-2xl p-4 space-y-3">
          <p className="flex items-start gap-2 text-sm font-bold text-rose-700">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span><PhraseText text="ลบบัญชีแล้ว กู้คืนไม่ได้ โมเมนต์ ความทรงจำ แชต คอมเมนต์ และไลก์ของคุณ จะถูกลบทั้งหมด" /></span>
          </p>
          {error && <p className="text-xs font-bold text-rose-700">{error}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setConfirming(false)} disabled={busy} className={dialogButton.quiet}>
              ยกเลิก
            </button>
            <button type="button" onClick={remove} disabled={busy} className={dialogButton.danger}>
              {busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
              {busy ? 'กำลังลบ…' : 'ลบบัญชีถาวร'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function LegalTabs({ tab, onChange }: { tab: Tab; onChange: (tab: Tab) => void }) {
  return (
    <div className="inline-flex p-1 rounded-full bg-slate-100 max-w-full" role="tablist" aria-label="เอกสาร">
      {TABS.map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={tab === t.id}
          onClick={() => onChange(t.id)}
          className={`px-3 sm:px-4 py-2 rounded-full text-xs sm:text-sm font-bold transition-colors cursor-pointer whitespace-nowrap ${
            tab === t.id ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500 hover:text-slate-800'
          }`}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

export const LEGAL_VERSION_NOTE = 'ปรับปรุงล่าสุด 2 ธันวาคม 2569';

export function LegalBody({ tab }: { tab: Tab }) {
  return tab === 'terms' ? (
    <>
      <p className="text-sm font-medium text-slate-600 leading-relaxed">
        ข้อตกลงนี้มีไว้เพื่อให้ทุกคนใช้ Chillwaa ได้อย่างสบายใจและปลอดภัย การสมัครสมาชิกถือว่าคุณยอมรับข้อตกลงนี้
      </p>
      <SectionList sections={TERMS} />
    </>
  ) : (
    <>
      <p className="text-sm font-medium text-slate-600 leading-relaxed">
        เราเก็บข้อมูลเท่าที่จำเป็นต่อการให้บริการ ตามพระราชบัญญัติคุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562 (PDPA) และไม่ขายข้อมูลส่วนบุคคลของคุณ
      </p>
      <SectionList sections={PRIVACY} />
      <div id="my-data" className="scroll-mt-24">
        <MyDataActions />
      </div>
      <section className="space-y-2">
        <h3 className="text-sm sm:text-base font-bold text-slate-900">6. ติดต่อเรา</h3>
        <p className="text-sm text-slate-600 leading-relaxed">
          มีคำถามหรือต้องการใช้สิทธิเกี่ยวกับข้อมูลส่วนบุคคล ติดต่อได้ที่{' '}
          <a href={`mailto:${CONTACT_EMAIL}`} className="font-bold text-[#2563EB] hover:text-[#1D4ED8] hover:underline break-all">{CONTACT_EMAIL}</a>
        </p>
      </section>
    </>
  );
}

function TermsPrivacyDialog({ onClose, initialTab }: { onClose: () => void; initialTab: Tab }) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const titleId = useId();

  return (
    <DialogShell onClose={onClose} size="lg" layer="top" bare labelledBy={titleId}>
      <header className="px-5 sm:px-8 pt-6 sm:pt-8 pb-4 border-b border-slate-100 shrink-0">
        <h2 id={titleId} className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 pr-12">
          ข้อตกลงและนโยบาย
        </h2>
        <div className="mt-4">
          <LegalTabs tab={tab} onChange={setTab} />
        </div>
      </header>

      <div className="px-5 sm:px-8 py-5 overflow-y-auto flex-1 space-y-5" role="tabpanel" tabIndex={0}>
        <LegalBody tab={tab} />
      </div>

      <footer className="px-5 sm:px-8 py-4 border-t border-slate-100 flex items-center justify-between gap-3 shrink-0">
        <span className="text-xs font-medium text-slate-500">
          <PhraseText text={LEGAL_VERSION_NOTE} />
        </span>
        <button type="button" data-autofocus onClick={onClose} className={dialogButton.primary}>
          เข้าใจแล้ว
        </button>
      </footer>
    </DialogShell>
  );
}

export const TermsPrivacyModal: React.FC<TermsPrivacyModalProps> = ({ isOpen, onClose, initialTab = 'terms' }) => {
  if (!isOpen) return null;
  return <TermsPrivacyDialog onClose={onClose} initialTab={initialTab} />;
};
