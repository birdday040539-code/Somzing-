import type {QuizQuestion} from './manualGuides.ts';

export interface AccountingLesson {
  id: string;
  number: number;
  title: string;
  subtitle: string;
  plainExplanation: string[];
  exampleTitle: string;
  calculationSteps: Array<{label: string; formula: string; result: string}>;
  finalTakeaway: string;
  quiz: QuizQuestion;
}

export const ACCOUNTING_LESSONS: AccountingLesson[] = [
  {
    id: 'revenue_vs_profit',
    number: 1,
    title: 'ยอดขาย ต้นทุน และกำไร ต่างกันอย่างไร',
    subtitle: 'แยกยอดขายออกจากต้นทุนขายและค่าใช้จ่าย เพื่อให้เห็นกำไรที่แท้จริง',
    plainExplanation: [
      'ยอดขายสุทธิคือเงินจากการขายหลังหักส่วนลด ไม่ใช่กำไรทั้งหมดของร้าน',
      'ต้นทุนขายคำนวณจากจำนวนสินค้าที่ขายคูณต้นทุนต่อชิ้น ส่วนสินค้าที่เหลือยังเป็นสต็อก และสินค้าที่เสียควรบันทึกแยก',
      'กำไรสุทธิคือกำไรขั้นต้นหลังหักค่าใช้จ่ายดำเนินงานอื่น ๆ',
    ],
    exampleTitle: 'ตัวอย่างคำนวณกำไรจากการขาย',
    calculationSteps: [
      {label: 'ยอดขายสุทธิ', formula: 'ขาย 10 ชิ้น × 50 บาท', result: '500.00 บาท'},
      {label: 'ต้นทุนขาย', formula: 'ขาย 10 ชิ้น × ต้นทุน 20 บาท', result: '200.00 บาท'},
      {label: 'กำไรขั้นต้น', formula: 'ยอดขายสุทธิ − ต้นทุนขาย', result: '300.00 บาท'},
      {label: 'ค่าใช้จ่ายอื่น', formula: 'ค่าใช้จ่ายตัวอย่าง', result: '50.00 บาท'},
      {label: 'กำไรสุทธิ', formula: 'กำไรขั้นต้น − ค่าใช้จ่ายอื่น', result: '250.00 บาท'},
    ],
    finalTakeaway: 'อย่านำยอดขายมาเรียกว่ากำไร ต้องหักต้นทุนสินค้าที่ขายและค่าใช้จ่ายอื่นก่อน',
    quiz: {
      id: 'profit-check',
      question: 'กำไรขั้นต้นคำนวณอย่างไร?',
      options: ['ยอดขายสุทธิ − ต้นทุนขาย', 'ยอดขาย + สต็อกคงเหลือ', 'เงินสดรับทั้งหมด'],
      correctIndex: 0,
      explanation: 'กำไรขั้นต้นคือยอดขายสุทธิหลังหักต้นทุนขายของสินค้าที่ขายแล้ว',
    },
  },
  {
    id: 'inventory_cost',
    number: 2,
    title: 'ต้นทุนขายและสต็อกคงเหลือ',
    subtitle: 'ตัดต้นทุนเฉพาะสินค้าที่ขาย และติดตามของเหลือแยกจากของเสีย',
    plainExplanation: [
      'ต้นทุนขายคำนวณจากจำนวนที่ขายจริงคูณต้นทุนต่อหน่วย ณ เวลาขาย',
      'สินค้าคงเหลือยกไปวันถัดไป ไม่ควรบันทึกเป็นการผลิตใหม่ซ้ำ',
      'สินค้าที่เสียหรือหมดอายุควรบันทึกเป็นรายการของเสียแยกจากยอดขาย',
    ],
    exampleTitle: 'ตัวอย่างต้นทุนขาย',
    calculationSteps: [
      {label: 'จำนวนขาย', formula: 'ขายจริง', result: '8 ชิ้น'},
      {label: 'ต้นทุนต่อชิ้น', formula: 'ต้นทุนเฉลี่ยตามข้อมูลสินค้า', result: '20.00 บาท'},
      {label: 'ต้นทุนขาย', formula: '8 × 20 บาท', result: '160.00 บาท'},
    ],
    finalTakeaway: 'ตัดต้นทุนเมื่อขายจริง ส่วนของเหลือและของเสียต้องติดตามแยกกัน',
    quiz: {
      id: 'cogs-check',
      question: 'สินค้าที่ยังเหลือขายวันถัดไปควรทำอย่างไร?',
      options: ['ยกยอดสต็อกไปวันถัดไป', 'นับเป็นยอดขาย', 'บันทึกผลิตใหม่อีกครั้ง'],
      correctIndex: 0,
      explanation: 'สินค้าที่ยังไม่ขายเป็นสต็อกคงเหลือและยกไปวันถัดไปได้',
    },
  },
];
