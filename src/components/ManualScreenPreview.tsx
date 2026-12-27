import React from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  ChefHat,
  Download,
  Factory,
  FileSpreadsheet,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  ShoppingCart,
  Upload,
} from 'lucide-react';

import {DEFAULT_STORE_LOGO} from '../types/bakery.ts';

interface ManualScreenPreviewProps {
  topicId: string;
  storeName?: string;
  logoUrl?: string;
}

const Pin: React.FC<{n: number}> = ({n}) => (
  <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-[#EA580C] text-white text-[11px] font-extrabold font-mono-num shrink-0 shadow-sm">
    {n}
  </span>
);

export const ManualScreenPreview: React.FC<ManualScreenPreviewProps> = ({
  topicId,
  storeName,
  logoUrl,
}) => {
  const resolvedName = storeName?.trim() || 'ส้มซิ่ง เบเกอรี่';
  const resolvedLogo = logoUrl?.trim() || DEFAULT_STORE_LOGO;
  return (
    <div className="bg-[#FAF7F2] border border-[#E7DFD3] rounded-2xl overflow-hidden">
      {/* Simulated App Window Top Chrome */}
      <div className="bg-[#2C1E16] text-white px-4 py-2 flex items-center justify-between text-xs">
        <div className="flex items-center gap-2">
          <img
            src={resolvedLogo}
            alt={resolvedName}
            className="w-5 h-5 rounded object-contain bg-white"
            referrerPolicy="no-referrer"
          />
          <span className="font-semibold">หน้าจอระบบจริง: {resolvedName}</span>
        </div>
        <span className="text-[11px] text-[#FDBA74]">ตัวอย่างตำแหน่งปุ่มใช้งาน</span>
      </div>

      <div className="p-4 sm:p-5 space-y-4">
        {topicId === 'getting_started' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 bg-white border border-[#E7DFD3] rounded-xl p-3">
              <div className="flex items-center gap-2">
                <Pin n={1} />
                <span className="text-xs font-bold text-[#2C1E16]">
                  แถบเมนูหลัก 11 เมนู (แดชบอร์ด, POS, สินค้า, สูตร, ผลิต, คลัง, รายรับ–รายจ่าย, ปิดยอดประจำวัน, รายงาน, ตั้งค่า, คู่มือ)
                </span>
              </div>
              <span className="px-2.5 py-1 rounded-lg bg-[#EA580C] text-white text-[11px] font-semibold">
                + นำเข้าชุดสินค้าตั้งต้น
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="bg-white border border-[#E7DFD3] rounded-xl p-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-[#6E5849]">ยอดขายสุทธิวันนี้</span>
                  <Pin n={2} />
                </div>
                <p className="text-xl font-extrabold font-mono-num text-[#2C1E16] mt-1">฿2,600</p>
                <p className="text-[11px] text-[#6E5849]">เดือนนี้ ฿68,400</p>
              </div>
              <div className="bg-white border border-[#E7DFD3] rounded-xl p-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-[#6E5849]">กำไรสุทธิวันนี้</span>
                  <Pin n={3} />
                </div>
                <p className="text-xl font-extrabold font-mono-num text-[#15803D] mt-1">฿1,000</p>
                <p className="text-[11px] text-[#EA580C]">เงินสดคงเหลือ ฿3,550</p>
              </div>
            </div>
          </div>
        )}

        {topicId === 'add_product' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between bg-white border border-[#E7DFD3] rounded-xl p-3">
              <span className="text-xs font-bold text-[#2C1E16]">จัดการสินค้าและกำไรต่อชิ้น</span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#EA580C] text-white rounded-lg text-xs font-semibold">
                <Pin n={1} />
                <Plus className="w-3.5 h-3.5" />
                <span>เพิ่มสินค้าใหม่</span>
              </span>
            </div>
            <div className="bg-white border border-[#E7DFD3] rounded-xl p-4 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-2.5 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg">
                  <div className="flex items-center gap-1.5 text-[#6E5849] mb-1">
                    <Pin n={2} /> <span>ชื่อขนม *</span>
                  </div>
                  <p className="font-semibold text-[#2C1E16]">เค้กส้มซิ่งหน้านิ่ม (SX-001)</p>
                </div>
                <div className="p-2.5 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg">
                  <div className="flex items-center gap-1.5 text-[#6E5849] mb-1">
                    <Pin n={3} /> <span>ราคาขาย (บาท) * / ต้นทุนรวม</span>
                  </div>
                  <p className="font-mono-num font-bold text-[#2C1E16]">
                    ขาย ฿65 · ต้นทุน ฿26
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2 bg-[#FFF7ED] border border-[#FED7AA] rounded-lg p-2.5 text-center text-xs">
                <div>
                  <p className="text-[#6E5849]">ต้นทุนรวม/ชิ้น</p>
                  <p className="font-mono-num font-bold text-[#2C1E16]">฿26</p>
                </div>
                <div>
                  <p className="text-[#6E5849]">กำไรต่อชิ้น</p>
                  <p className="font-mono-num font-bold text-[#15803D]">฿39</p>
                </div>
                <div>
                  <p className="text-[#6E5849]">อัตรากำไร (%)</p>
                  <p className="font-mono-num font-bold text-[#15803D]">60%</p>
                </div>
              </div>
            </div>
          </div>
        )}

        {(topicId === 'create_recipe' || topicId === 'calculate_cost') && (
          <div className="space-y-3">
            <div className="bg-white border border-[#E7DFD3] rounded-xl p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#2C1E16] flex items-center gap-1.5">
                  <Pin n={1} />
                  <RefreshCw className="w-3.5 h-3.5 text-[#EA580C]" />
                  <span>ปรับราคาวัตถุดิบต่อหน่วย (อัปเดตต้นทุนทุกสูตรอัตโนมัติ)</span>
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5 text-[11px]">
                <span className="px-2.5 py-1 rounded-md bg-[#FAF7F2] border border-[#E0D5C5]">
                  แป้งเค้ก: <strong className="text-[#EA580C]">55฿/กก.</strong>
                </span>
                <span className="px-2.5 py-1 rounded-md bg-[#FAF7F2] border border-[#E0D5C5]">
                  เนยสดแท้: <strong className="text-[#EA580C]">340฿/กก.</strong>
                </span>
                <span className="px-2.5 py-1 rounded-md bg-[#FAF7F2] border border-[#E0D5C5]">
                  ไข่ไก่เบอร์ 2: <strong className="text-[#EA580C]">5฿/ฟอง</strong>
                </span>
              </div>
            </div>
            <div className="bg-white border border-[#E7DFD3] rounded-xl p-3.5 space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-[#2C1E16] flex items-center gap-1.5">
                  <Pin n={2} />
                  <ChefHat className="w-3.5 h-3.5 text-[#EA580C]" />
                  <span>สูตรเค้กส้มซิ่งหน้านิ่ม · ผลผลิตต่อรอบ: 10 ชิ้น</span>
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#EFE8DC] text-center">
                <div className="bg-[#FAF7F2] rounded-lg p-2">
                  <p className="text-[#6E5849]">วัตถุดิบทั้งรอบ</p>
                  <p className="font-mono-num font-bold">฿146</p>
                </div>
                <div className="bg-[#FAF7F2] rounded-lg p-2">
                  <p className="text-[#6E5849]">ค่าแรง+ค่าผลิต</p>
                  <p className="font-mono-num font-bold">฿70</p>
                </div>
                <div className="bg-[#FFF7ED] rounded-lg p-2">
                  <p className="text-[#9A3412] flex items-center justify-center gap-1">
                    <Pin n={3} /> <span>ต้นทุน/ชิ้น (รวมกล่อง)</span>
                  </p>
                  <p className="font-mono-num font-bold text-[#EA580C]">฿27</p>
                </div>
              </div>
            </div>
          </div>
        )}

        {topicId === 'record_production' && (
          <div className="bg-white border border-[#E7DFD3] rounded-xl p-4 space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-[#EFE8DC] pb-2">
              <span className="font-bold text-[#2C1E16] flex items-center gap-1.5">
                <Factory className="w-4 h-4 text-[#EA580C]" />
                <span>บันทึกรอบการผลิตใหม่</span>
              </span>
              <span className="font-mono-num text-[#6E5849]">LOT-20261227-01</span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="p-2.5 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg">
                <span className="flex items-center gap-1 text-[#6E5849]">
                  <Pin n={1} /> จำนวนที่ผลิต
                </span>
                <p className="font-mono-num font-bold text-base text-[#2C1E16] mt-0.5">24 ชิ้น</p>
              </div>
              <div className="p-2.5 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg">
                <span className="flex items-center gap-1 text-[#6E5849]">
                  <Pin n={2} /> เสีย/ชำรุด
                </span>
                <p className="font-mono-num font-bold text-base text-[#B91C1C] mt-0.5">2 ชิ้น</p>
              </div>
              <div className="p-2.5 bg-[#F0FDF4] border border-[#BBF7D0] rounded-lg">
                <span className="flex items-center gap-1 text-[#15803D]">
                  <Pin n={3} /> พร้อมขายสุทธิ
                </span>
                <p className="font-mono-num font-bold text-base text-[#15803D] mt-0.5">22 ชิ้น</p>
              </div>
            </div>
          </div>
        )}

        {(topicId === 'manage_ingredients' || topicId === 'check_stock') && (
          <div className="space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 bg-white border border-[#E7DFD3] rounded-xl p-3">
              <div className="flex items-center gap-1 bg-[#EFE8DC] p-1 rounded-lg">
                <span className="px-2.5 py-1 bg-white rounded-md font-semibold text-[#2C1E16]">
                  คลังวัตถุดิบ
                </span>
                <span className="px-2.5 py-1 text-[#6E5849]">สินค้าพร้อมขาย</span>
                <span className="px-2.5 py-1 text-[#6E5849]">ประวัติเคลื่อนไหว</span>
              </div>
              <span className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#EA580C] text-white rounded-lg font-semibold">
                <Pin n={1} /> + เพิ่มวัตถุดิบ / บรรจุภัณฑ์
              </span>
            </div>
            <div className="bg-white border border-[#E7DFD3] rounded-xl overflow-hidden">
              <div className="grid grid-cols-4 gap-2 p-3 bg-[#FAF7F2] font-semibold text-[#6E5849] border-b border-[#EFE8DC]">
                <span>รายการ</span>
                <span className="text-right">คงเหลือ</span>
                <span className="text-center">สถานะ</span>
                <span className="text-right">ปุ่มจัดการ</span>
              </div>
              <div className="grid grid-cols-4 gap-2 p-3 items-center">
                <span className="font-semibold text-[#2C1E16]">แป้งเค้ก</span>
                <span className="text-right font-mono-num">800 กรัม</span>
                <span className="text-center font-semibold text-[#B45309]">ใกล้หมด</span>
                <span className="text-right inline-flex items-center justify-end gap-1">
                  <Pin n={2} />
                  <span className="px-2 py-0.5 bg-[#F0FDF4] text-[#15803D] border border-[#BBF7D0] rounded">
                    รับเข้า
                  </span>
                </span>
              </div>
            </div>
          </div>
        )}

        {topicId === 'record_sale' && (
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 text-xs">
            <div className="sm:col-span-7 grid grid-cols-2 gap-2.5">
              <div className="bg-white border-2 border-[#EA580C] rounded-xl overflow-hidden">
                <div className="relative h-20 bg-[#FAF7F2]">
                  <img
                    src="/src/assets/images/product_orange_cake_1798371775281.jpg"
                    alt="เค้กส้มซิ่งหน้านิ่ม"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/65 to-transparent p-2 flex items-center justify-between text-white">
                    <span className="font-bold font-mono-num">฿65</span>
                    <span className="px-1.5 py-0.5 bg-[#EA580C] rounded text-[10px] font-bold">
                      ×2
                    </span>
                  </div>
                </div>
                <div className="p-2 flex items-center justify-between">
                  <span className="font-bold text-[#2C1E16] flex items-center gap-1">
                    <Pin n={1} /> เค้กส้มซิ่ง
                  </span>
                  <span className="text-[#15803D] font-semibold">คงเหลือ 18</span>
                </div>
              </div>
              <div className="bg-white border border-[#E7DFD3] rounded-xl overflow-hidden">
                <div className="relative h-20 bg-[#FAF7F2]">
                  <img
                    src="/src/assets/images/product_butter_croissant_1798371776606.jpg"
                    alt="ครัวซองต์เนยสด"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/65 to-transparent p-2 flex items-center justify-between text-white">
                    <span className="font-bold font-mono-num">฿75</span>
                  </div>
                </div>
                <div className="p-2 flex items-center justify-between">
                  <span className="font-bold text-[#2C1E16]">ครัวซองต์</span>
                  <span className="text-[#15803D] font-semibold">คงเหลือ 12</span>
                </div>
              </div>
            </div>
            <div className="sm:col-span-5 bg-white border border-[#E7DFD3] rounded-xl overflow-hidden">
              <div className="bg-[#2C1E16] text-white px-3 py-2 flex items-center justify-between font-bold">
                <span className="flex items-center gap-1">
                  <ShoppingCart className="w-3.5 h-3.5 text-[#FDBA74]" />
                  <span>ตะกร้าปัจจุบัน</span>
                </span>
                <span className="text-[#FDBA74] font-mono-num">2 ชิ้น</span>
              </div>
              <div className="p-3 space-y-2">
                <div className="bg-[#FFF7ED] border border-[#FED7AA] rounded-lg p-2 flex items-center justify-between">
                  <span className="font-bold text-[#9A3412] flex items-center gap-1">
                    <Pin n={2} /> ยอดสุทธิ
                  </span>
                  <span className="text-base font-extrabold font-mono-num text-[#EA580C]">
                    ฿130
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1 text-[10px]">
                  <span className="py-1.5 rounded bg-[#2C1E16] text-white flex flex-col items-center">
                    <Banknote className="w-3 h-3" /> เงินสด
                  </span>
                  <span className="py-1.5 rounded bg-[#FAF7F2] border border-[#E0D5C5] flex flex-col items-center">
                    <QrCode className="w-3 h-3" /> โอน/QR
                  </span>
                  <span className="py-1.5 rounded bg-[#FAF7F2] border border-[#E0D5C5] flex flex-col items-center">
                    อื่น ๆ
                  </span>
                </div>
                <div className="py-2 bg-[#EA580C] text-white font-bold rounded-lg text-center flex items-center justify-center gap-1.5">
                  <Pin n={3} /> <span>รับชำระเงิน ฿130</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {(topicId === 'record_income' || topicId === 'record_expense') && (
          <div className="bg-white border border-[#E7DFD3] rounded-xl p-4 space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-2 p-1 bg-[#F4EFE6] rounded-xl">
              <div
                className={`py-2 rounded-lg font-bold flex items-center justify-center gap-1 ${
                  topicId === 'record_expense'
                    ? 'bg-[#EA580C] text-white'
                    : 'text-[#6E5849]'
                }`}
              >
                <Pin n={1} />
                <ArrowUpRight className="w-3.5 h-3.5" /> รายจ่าย
              </div>
              <div
                className={`py-2 rounded-lg font-bold flex items-center justify-center gap-1 ${
                  topicId === 'record_income'
                    ? 'bg-[#15803D] text-white'
                    : 'text-[#6E5849]'
                }`}
              >
                <ArrowDownLeft className="w-3.5 h-3.5" /> รายรับ
              </div>
            </div>
            <div className="space-y-1.5">
              <span className="flex items-center gap-1.5 font-semibold text-[#6E5849]">
                <Pin n={2} />
                <span>เลือกหมวดหมู่ 1 คลิก</span>
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                {(topicId === 'record_income'
                  ? ['รายได้จากการขายขนม', 'รายได้จากออเดอร์พิเศษ', 'รายได้อื่น ๆ']
                  : ['ซื้อวัตถุดิบ', 'ค่าบรรจุภัณฑ์', 'ค่าแก๊ส', 'ค่าน้ำและค่าไฟ', 'ค่าแรง', 'ค่าเช่า']
                ).map((cat, idx) => (
                  <span
                    key={cat}
                    className={`px-2 py-1.5 rounded-lg border text-center ${
                      idx === (topicId === 'record_income' ? 1 : 2)
                        ? topicId === 'record_income'
                          ? 'bg-[#F0FDF4] border-[#15803D] text-[#15803D] font-bold'
                          : 'bg-[#FFF7ED] border-[#EA580C] text-[#9A3412] font-bold'
                        : 'bg-[#FAF7F2] border-[#E0D5C5]'
                    }`}
                  >
                    {cat}
                  </span>
                ))}
              </div>
            </div>
            <div className="flex items-center justify-between gap-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-xl p-2.5">
              <span className="flex items-center gap-1.5 text-[#6E5849]">
                <Pin n={3} /> <span>จำนวนเงิน (บาท)</span>
              </span>
              <span className="font-mono-num font-extrabold text-base text-[#2C1E16]">
                {topicId === 'record_income' ? '1,500' : '420'}
              </span>
            </div>
          </div>
        )}

        {(topicId === 'profit_reports' || topicId === 'export_excel_pdf') && (
          <div className="bg-white border border-[#E7DFD3] rounded-xl p-4 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                <span className="px-2.5 py-1 bg-[#EA580C] text-white rounded-md font-semibold flex items-center gap-1">
                  <Pin n={1} /> กำไรสุทธิ
                </span>
                <span className="px-2.5 py-1 bg-[#FAF7F2] border border-[#E0D5C5] rounded-md">
                  กำไรขั้นต้น
                </span>
                <span className="px-2.5 py-1 bg-[#FAF7F2] border border-[#E0D5C5] rounded-md">
                  สินค้าขายดี
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="px-2.5 py-1.5 bg-[#15803D] text-white rounded-lg font-semibold inline-flex items-center gap-1">
                  <Pin n={2} />
                  <FileSpreadsheet className="w-3.5 h-3.5" /> ส่งออก Excel (.xlsx)
                </span>
                <span className="px-2.5 py-1.5 bg-[#EA580C] text-white rounded-lg font-semibold inline-flex items-center gap-1">
                  <Pin n={3} />
                  <Printer className="w-3.5 h-3.5" /> พิมพ์ / ส่งออก PDF
                </span>
              </div>
            </div>
            <div className="space-y-1.5 pt-2 border-t border-[#EFE8DC]">
              <div className="flex justify-between">
                <span>กำไรขั้นต้น (ยอดขายสุทธิ − ต้นทุนขาย)</span>
                <span className="font-mono-num font-bold">฿72,000</span>
              </div>
              <div className="flex justify-between text-[#B91C1C]">
                <span>หัก ค่าใช้จ่ายดำเนินงาน (ค่าแก๊ส/ไฟ/แรง/เช่า)</span>
                <span className="font-mono-num">-฿29,000</span>
              </div>
              <div className="flex justify-between p-2 rounded-lg bg-[#F0FDF4] text-[#15803D] font-bold">
                <span>กำไรสุทธิ (Net Profit)</span>
                <span className="font-mono-num">฿43,000</span>
              </div>
            </div>
          </div>
        )}

        {(topicId === 'backup_restore' || topicId === 'system_settings') && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="bg-white border border-[#E7DFD3] rounded-xl p-3.5 space-y-2">
              <div className="flex items-center gap-1.5 font-bold text-[#2C1E16]">
                <Pin n={1} />
                <span>ข้อมูลร้านค้าและเงินสดต้นงวด</span>
              </div>
              <div className="p-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg">
                ชื่อร้าน: {resolvedName}
              </div>
              <div className="p-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg font-mono-num">
                เงินสดต้นงวด: 2,000 บาท
              </div>
            </div>
            <div className="bg-white border border-[#E7DFD3] rounded-xl p-3.5 space-y-2">
              <div className="flex items-center gap-1.5 font-bold text-[#2C1E16]">
                <Pin n={2} />
                <span>สำรองและกู้คืนข้อมูล (.json)</span>
              </div>
              <div className="py-2 px-3 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg font-semibold inline-flex items-center gap-1.5 w-full justify-center">
                <Download className="w-3.5 h-3.5" /> ดาวน์โหลดไฟล์สำรอง (.json)
              </div>
              <div className="py-2 px-3 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg font-semibold inline-flex items-center gap-1.5 w-full justify-center">
                <Upload className="w-3.5 h-3.5" /> กู้คืนจากไฟล์ (.json)
              </div>
            </div>
          </div>
        )}

        {topicId === 'categories_and_waffle_pricing' && (
          <div className="space-y-3 text-xs">
            <div className="bg-white border border-[#E7DFD3] rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-bold text-[#2C1E16]">
                <Pin n={1} />
                <span>แท็บหมวดหมู่: วาฟเฟิล · เค้ก · บราวนี่</span>
              </div>
              <span className="px-2.5 py-1 rounded-lg bg-[#FFF7ED] border border-[#FED7AA] text-[#9A3412] font-semibold">
                ราคาขายกลางวาฟเฟิล: ฿35
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="bg-white border border-[#E7DFD3] rounded-xl p-3 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[#2C1E16]">วาฟเฟิล · ไส้ช็อกโกแลต</span>
                  <Pin n={2} />
                </div>
                <p className="text-[#6E5849] font-mono-num">ขาย ฿35 · ทุน ฿14 · กำไร ฿21</p>
              </div>
              <div className="bg-white border border-[#E7DFD3] rounded-xl p-3 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[#2C1E16]">วาฟเฟิล · ไส้มัทฉะ</span>
                  <Pin n={3} />
                </div>
                <p className="text-[#6E5849] font-mono-num">ขาย ฿35 · ทุน ฿17 · กำไร ฿18</p>
              </div>
            </div>
            <div className="bg-white border border-[#E7DFD3] rounded-xl p-2.5 text-[#6E5849] flex items-center gap-2">
              <Pin n={4} />
              <span>ทุกครั้งที่เปลี่ยนต้นทุน ระบบบันทึกในประวัติต้นทุน (costHistory) อัตโนมัติ</span>
            </div>
          </div>
        )}

        {topicId === 'pos_piece_discounts_edit' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="bg-white border border-[#E7DFD3] rounded-xl p-3.5 space-y-2">
              <div className="flex items-center gap-1.5 font-bold text-[#2C1E16]">
                <Pin n={1} />
                <span>ตะกร้ารายชิ้น &amp; ส่วนลด</span>
              </div>
              <div className="p-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg flex items-center justify-between">
                <span>วาฟเฟิลช็อก ×2 [ลดราคา]</span>
                <span className="font-mono-num font-bold">-฿5</span>
              </div>
              <div className="flex items-center justify-between text-[#6E5849]">
                <span>ส่วนลดท้ายบิล</span>
                <span className="font-mono-num">-฿10</span>
              </div>
            </div>
            <div className="bg-white border border-[#E7DFD3] rounded-xl p-3.5 space-y-2">
              <div className="flex items-center gap-1.5 font-bold text-[#2C1E16]">
                <Pin n={2} />
                <span>QR พร้อมเพย์ &amp; แก้ไขบิล</span>
              </div>
              <div className="p-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg inline-flex items-center gap-1.5 w-full justify-center font-semibold text-[#003D6B]">
                <QrCode className="w-3.5 h-3.5" /> สแกน QR พร้อมเพย์ตรงยอดสุทธิ
              </div>
              <div className="p-2 bg-[#FFF7ED] border border-[#FED7AA] rounded-lg text-[#9A3412] font-semibold text-center">
                ประวัติใบเสร็จ → แก้ไขบิล / ยกเลิกบิล + Audit Log
              </div>
            </div>
          </div>
        )}

        {topicId === 'fifo_and_spoilage' && (
          <div className="space-y-2.5 text-xs">
            <div className="bg-white border border-[#E7DFD3] rounded-xl p-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Pin n={1} />
                <div>
                  <p className="font-bold text-[#2C1E16]">LOT เก่าสุด (ค้างวัน) · คงเหลือ 4 ชิ้น</p>
                  <p className="text-[#B45309]">ขายตัดล็อตนี้ก่อนอัตโนมัติ (FIFO)</p>
                </div>
              </div>
              <span className="px-2 py-1 rounded-lg bg-[#FEF3C7] text-[#92400E] font-semibold">
                แจ้งเตือนค้างวัน
              </span>
            </div>
            <div className="bg-white border border-[#E7DFD3] rounded-xl p-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Pin n={2} />
                <div>
                  <p className="font-bold text-[#2C1E16]">LOT วันนี้ · คงเหลือ 15 ชิ้น</p>
                  <p className="text-[#6E5849]">เลือกตัดของเสียเจาะจงล็อตได้ในหน้าคลัง</p>
                </div>
              </div>
              <span className="px-2 py-1 rounded-lg bg-[#FEF2F2] text-[#B91C1C] font-semibold">
                ตัดของเสียรายล็อต
              </span>
            </div>
          </div>
        )}

        {topicId === 'best_sellers_comparison' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="bg-[#FFF7ED] border border-[#FED7AA] rounded-xl p-3.5 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-bold text-[#9A3412]">อันดับ 1 ขายดีที่สุด</span>
                <Pin n={1} />
              </div>
              <p className="text-sm font-bold text-[#2C1E16]">วาฟเฟิล · ไส้ช็อกโกแลต</p>
              <p className="font-mono-num text-[#6E5849]">ขายได้ 120 ชิ้น · ยอด ฿4,200</p>
            </div>
            <div className="bg-white border border-[#E7DFD3] rounded-xl p-3.5 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-bold text-[#2C1E16]">ตารางเปรียบเทียบหมวดหมู่</span>
                <Pin n={2} />
              </div>
              <p className="text-[#6E5849]">1) เปรียบเทียบไส้วาฟเฟิล</p>
              <p className="text-[#6E5849]">2) เปรียบเทียบเค้กและบราวนี่ + ชีต Excel</p>
            </div>
          </div>
        )}

        {topicId === 'daily_closing' && (
          <div className="space-y-2.5 text-xs">
            <div className="grid grid-cols-3 gap-2">
              <div className="bg-white border border-[#E7DFD3] rounded-xl p-2.5 text-center">
                <p className="text-[#6E5849]">ผลิต / ขาย</p>
                <p className="font-bold font-mono-num text-[#2C1E16] mt-0.5">40 / 32 ชิ้น</p>
              </div>
              <div className="bg-white border border-[#E7DFD3] rounded-xl p-2.5 text-center">
                <p className="text-[#6E5849]">คงเหลือ / เสีย</p>
                <p className="font-bold font-mono-num text-[#2C1E16] mt-0.5">6 / 2 ชิ้น</p>
              </div>
              <div className="bg-[#F0FDF4] border border-[#BBF7D0] rounded-xl p-2.5 text-center">
                <p className="text-[#15803D]">กำไรสุทธิ</p>
                <p className="font-bold font-mono-num text-[#15803D] mt-0.5">฿890</p>
              </div>
            </div>
            <div className="bg-white border border-[#E7DFD3] rounded-xl p-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Pin n={1} />
                <span className="font-semibold text-[#2C1E16]">
                  กรอกเงินสดนับได้จริง + ยอดโอนจริง เพื่อคำนวณส่วนต่าง
                </span>
              </div>
              <span className="px-2.5 py-1 rounded-lg bg-[#EA580C] text-white font-semibold shrink-0">
                บันทึกปิดยอด
              </span>
            </div>
          </div>
        )}

        {topicId === 'branding_settings' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="bg-white border border-[#E7DFD3] rounded-xl p-3.5 flex items-center gap-3">
              <img
                src={resolvedLogo}
                alt={resolvedName}
                className="w-12 h-12 rounded-lg object-contain border border-[#E7DFD3] bg-white p-0.5 shrink-0"
                referrerPolicy="no-referrer"
              />
              <div className="space-y-1 min-w-0">
                <div className="flex items-center gap-1.5 font-bold text-[#2C1E16]">
                  <Pin n={1} />
                  <span>อัปโหลดรูปโลโก้ใหม่</span>
                </div>
                <p className="text-[#6E5849]">ย่อขนาดอัตโนมัติ หรือกลับใช้โลโก้เริ่มต้นได้</p>
              </div>
            </div>
            <div className="bg-white border border-[#E7DFD3] rounded-xl p-3.5 space-y-2">
              <div className="flex items-center gap-1.5 font-bold text-[#2C1E16]">
                <Pin n={2} />
                <span>แก้ไขชื่อร้าน</span>
              </div>
              <div className="p-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg truncate">
                {resolvedName}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
