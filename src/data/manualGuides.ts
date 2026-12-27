import type {NavTab} from '../components/DashboardView.tsx';

export interface QuizQuestion {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface ManualTopic {
  id: string;
  number: number;
  title: string;
  summary: string;
  targetTab: NavTab;
  tourId?: string;
  steps: string[];
  exampleTitle: string;
  exampleRows: Array<{label: string; value: string}>;
  cautions: string[];
  troubleshooting: Array<{problem: string; solution: string}>;
  quiz: QuizQuestion[];
}

export interface TourStep {
  id: string;
  title: string;
  instruction: string;
  selector: string;
  targetTab: NavTab;
  mobileHint?: string;
  actionEvent?: string;
}

export interface InteractiveTour {
  id: string;
  title: string;
  subtitle: string;
  estimatedMinutes: number;
  steps: TourStep[];
}

export const MANUAL_TOPICS: ManualTopic[] = [
  {
    id: 'getting_started',
    number: 1,
    title: 'เริ่มต้นใช้งานส้มซิ่ง เบเกอรี่',
    summary: 'ตั้งค่าร้านและทำความเข้าใจเมนูหลักก่อนเริ่มบันทึกข้อมูลจริง',
    targetTab: 'dashboard',
    steps: [
      'เข้าสู่ระบบด้วยบัญชีเจ้าของร้านที่สร้างไว้ในเบราว์เซอร์เครื่องนี้',
      'เปิดเมนูตั้งค่าเพื่อกรอกชื่อร้าน เบอร์โทร และข้อมูลรับชำระเงิน',
      'ตรวจสอบสินค้า วัตถุดิบ และยอดตั้งต้นก่อนเริ่มขาย',
      'ทดลองสำรองข้อมูล JSON เก็บไว้ในที่ปลอดภัย',
    ],
    exampleTitle: 'รายการตรวจสอบก่อนเริ่มขาย',
    exampleRows: [
      {label: 'ข้อมูลร้าน', value: 'กรอกครบและตรวจสอบแล้ว'},
      {label: 'สินค้าและราคาขาย', value: 'ตรวจสอบทุกเมนู'},
      {label: 'สต็อกและต้นทุน', value: 'บันทึกยอดจริง'},
      {label: 'ไฟล์สำรอง', value: 'ส่งออก JSON แล้ว'},
    ],
    cautions: [
      'ข้อมูลจะถูกเก็บใน IndexedDB ของเบราว์เซอร์และอุปกรณ์นี้เท่านั้น',
      'อย่าล้างข้อมูลเว็บไซต์หรือถอนข้อมูล Browser ก่อนสำรองไฟล์ JSON',
    ],
    troubleshooting: [
      {problem: 'เปิดเว็บแล้วไม่พบข้อมูลเดิม', solution: 'ตรวจว่าใช้ Browser และโปรไฟล์เดิมของเครื่องเดิม'},
      {problem: 'เปลี่ยนโทรศัพท์แล้วข้อมูลไม่ตามมา', solution: 'นำไฟล์ JSON ที่สำรองไว้ไปกู้คืนใน Browser เครื่องใหม่'},
    ],
    quiz: [
      {
        id: 'local-storage',
        question: 'ข้อมูลร้านถูกจัดเก็บไว้ที่ใด?',
        options: ['ใน IndexedDB ของ Browser เครื่องนี้', 'ใน GitHub Repository', 'ซิงก์ขึ้น Cloud อัตโนมัติ'],
        correctIndex: 0,
        explanation: 'ระบบแบบ Local-First เก็บข้อมูลร้านใน IndexedDB บน Browser ของเครื่องที่ใช้งาน',
      },
    ],
  },
  {
    id: 'add_product',
    number: 2,
    title: 'เพิ่มสินค้าและกำหนดราคาขาย',
    summary: 'จัดทำรายการวาฟเฟิล เค้ก และบราวนี่ พร้อมต้นทุนและราคาขายต่อชิ้น',
    targetTab: 'products',
    steps: [
      'เปิดเมนูสินค้าและกำไร แล้วเลือกเพิ่มสินค้าใหม่',
      'กรอกชื่อสินค้า หมวดหมู่ และรหัสสินค้า',
      'กำหนดราคาขายและต้นทุนต่อชิ้นให้ตรงกับข้อมูลจริง',
      'ตรวจสอบกำไรต่อชิ้นและบันทึกสินค้า',
    ],
    exampleTitle: 'ตัวอย่างการตั้งราคาสินค้า',
    exampleRows: [
      {label: 'ราคาขายต่อชิ้น', value: '65.00 บาท'},
      {label: 'ต้นทุนต่อชิ้น', value: '26.00 บาท'},
      {label: 'กำไรขั้นต้นต่อชิ้น', value: '39.00 บาท'},
    ],
    cautions: ['ตรวจสอบหน่วยและต้นทุนวัตถุดิบให้ถูกต้องก่อนบันทึก', 'ตัวเลขตัวอย่างไม่ใช่ข้อมูลจริงของร้าน'],
    troubleshooting: [{problem: 'ไม่เห็นสินค้าในหน้า POS', solution: 'ตรวจว่าสินค้าถูกเปิดใช้งานและมีราคาขายแล้ว'}],
    quiz: [],
  },
  {
    id: 'record_sale',
    number: 3,
    title: 'บันทึกการขายหน้าร้าน (POS)',
    summary: 'เลือกสินค้า ระบุจำนวน ตรวจยอดรับชำระ และบันทึกใบเสร็จ',
    targetTab: 'pos',
    steps: [
      'เปิดเมนูขายสินค้า (POS)',
      'เลือกสินค้าที่ลูกค้าซื้อและระบุจำนวน',
      'ตรวจสอบยอดสุทธิ ส่วนลด และช่องทางชำระเงิน',
      'กดยืนยันการขายเพียงครั้งเดียว แล้วตรวจใบเสร็จในประวัติการขาย',
    ],
    exampleTitle: 'ตัวอย่างบิลขาย',
    exampleRows: [
      {label: 'สินค้า', value: 'วาฟเฟิล 2 ชิ้น'},
      {label: 'ยอดขาย', value: '100.00 บาท'},
      {label: 'ชำระเงิน', value: 'เงินสด'},
    ],
    cautions: ['ตรวจรายการและจำนวนก่อนยืนยัน', 'หากกดบันทึกแล้วให้ตรวจประวัติขายก่อนทำรายการซ้ำ'],
    troubleshooting: [{problem: 'สต็อกไม่พอขาย', solution: 'ตรวจยอดคงเหลือและบันทึกการผลิตหรือรับสินค้าเข้าก่อน'}],
    quiz: [],
  },
  {
    id: 'backup_restore',
    number: 4,
    title: 'สำรองและกู้คืนข้อมูลร้าน',
    summary: 'ป้องกันข้อมูลสูญหายด้วยไฟล์สำรอง JSON และตรวจสอบข้อมูลก่อนกู้คืน',
    targetTab: 'settings',
    steps: [
      'เปิดเมนูตั้งค่าและสำรองข้อมูล',
      'เลือกสำรองข้อมูลทั้งหมดเป็นไฟล์ JSON',
      'เก็บไฟล์ไว้ในตำแหน่งที่ปลอดภัย เช่น Google Drive หรือคอมพิวเตอร์ส่วนตัว',
      'เมื่อต้องย้ายเครื่อง ให้เปิดเว็บบนเครื่องใหม่แล้วเลือกกู้คืนจากไฟล์สำรอง',
    ],
    exampleTitle: 'แนวทางสำรองข้อมูล',
    exampleRows: [
      {label: 'ความถี่ที่แนะนำ', value: 'ทุกวันหลังปิดยอด'},
      {label: 'รูปแบบไฟล์', value: '.json'},
      {label: 'ก่อนกู้คืน', value: 'ตรวจสอบไฟล์และวันที่สำรอง'},
    ],
    cautions: ['การกู้คืนจะแทนที่ข้อมูลร้านปัจจุบัน', 'ควรสำรองข้อมูลปัจจุบันก่อนกู้คืนทุกครั้ง'],
    troubleshooting: [{problem: 'ไฟล์สำรองไม่ผ่านการตรวจสอบ', solution: 'ใช้ไฟล์ต้นฉบับที่ส่งออกจากระบบและอย่าแก้ไขเนื้อหาไฟล์'}],
    quiz: [],
  },
];

export const INTERACTIVE_TOURS: InteractiveTour[] = [];
