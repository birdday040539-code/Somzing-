import React from 'react';
import {
  AlertTriangle,
  BookOpen,
  Compass,
  FlaskConical,
  HelpCircle,
  Sparkles,
  X,
} from 'lucide-react';
import type {NavTab} from './DashboardView.tsx';
import {PAGE_HELP_MAP} from '../data/manualGuides.ts';

interface ContextHelpDrawerProps {
  open: boolean;
  activeTab: NavTab;
  onClose: () => void;
  onStartTour: (tourId: string) => void;
  onOpenManualTopic: (topicId: string) => void;
  onOpenPractice: () => void;
}

export const ContextHelpDrawer: React.FC<ContextHelpDrawerProps> = ({
  open,
  activeTab,
  onClose,
  onStartTour,
  onOpenManualTopic,
  onOpenPractice,
}) => {
  if (!open) return null;

  const info = PAGE_HELP_MAP[activeTab] || PAGE_HELP_MAP.dashboard;

  return (
    <div className="fixed inset-0 z-[65] bg-black/45 flex justify-end no-print">
      <div className="w-full max-w-md bg-white h-full border-l border-[#E7DFD3] shadow-2xl flex flex-col">
        {/* Header */}
        <div className="bg-[#2C1E16] text-white px-5 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <HelpCircle className="w-5 h-5 text-[#FDBA74] shrink-0" />
            <div className="min-w-0">
              <p className="text-[11px] text-[#FDBA74] font-semibold">
                ศูนย์ช่วยเหลือประจำหน้านี้
              </p>
              <h2 className="text-sm font-bold truncate">{info.title}</h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-[#C4B2A0] hover:text-white rounded-lg cursor-pointer"
            aria-label="ปิดหน้าต่างช่วยเหลือ"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5 text-sm">
          <div className="bg-[#FAF7F2] border border-[#E7DFD3] rounded-xl p-4 space-y-1.5">
            <p className="text-xs font-bold text-[#9A3412]">หน้านี้ใช้ทำอะไร?</p>
            <p className="text-sm text-[#2C1E16] leading-relaxed">{info.overview}</p>
          </div>

          {/* Interactive Actions */}
          <div className="space-y-2">
            {info.tourId && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onStartTour(info.tourId!);
                }}
                className="w-full py-2.5 px-4 bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs font-bold rounded-xl inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Compass className="w-4 h-4" />
                <span>เริ่มสอนใช้งานหน้านี้ทีละขั้นตอน (ไฮไลต์หน้าจอจริง)</span>
              </button>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenManualTopic(info.manualTopicId);
                }}
                className="py-2.5 px-3 bg-[#FFF7ED] hover:bg-[#FFEDD5] border border-[#FED7AA] text-[#9A3412] text-xs font-semibold rounded-xl inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>อ่านคู่มือเต็ม</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenPractice();
                }}
                className="py-2.5 px-3 bg-[#FAF7F2] hover:bg-[#F4EFE6] border border-[#E0D5C5] text-[#2C1E16] text-xs font-semibold rounded-xl inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <FlaskConical className="w-3.5 h-3.5 text-[#EA580C]" />
                <span>เข้าโหมดทดลอง</span>
              </button>
            </div>
          </div>

          {/* Quick Steps */}
          <div className="space-y-2">
            <h3 className="text-xs font-bold text-[#6E5849] uppercase">วิธีใช้งานเบื้องต้น</h3>
            <ol className="space-y-2">
              {info.quickSteps.map((st, idx) => (
                <li
                  key={idx}
                  className="flex items-start gap-2.5 bg-white border border-[#EFE8DC] rounded-xl p-3 text-xs text-[#2C1E16]"
                >
                  <span className="w-5 h-5 rounded-full bg-[#EA580C] text-white font-bold font-mono-num flex items-center justify-center shrink-0">
                    {idx + 1}
                  </span>
                  <span className="leading-relaxed">{st}</span>
                </li>
              ))}
            </ol>
          </div>

          {/* Example */}
          <div className="bg-[#F0FDF4] border border-[#BBF7D0] rounded-xl p-4 space-y-1">
            <p className="text-xs font-bold text-[#15803D] flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" />
              <span>ตัวอย่างการใช้งานจริง</span>
            </p>
            <p className="text-xs text-[#166534] leading-relaxed">{info.example}</p>
          </div>

          {/* Troubleshooting */}
          <div className="space-y-2">
            <h3 className="text-xs font-bold text-[#6E5849] flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 text-[#B45309]" />
              <span>ปัญหาที่พบบ่อย & วิธีแก้ไข</span>
            </h3>
            <div className="space-y-2">
              {info.troubleshooting.map((tr, i) => (
                <div
                  key={i}
                  className="bg-[#FAF7F2] border border-[#E7DFD3] rounded-xl p-3 space-y-1 text-xs"
                >
                  <p className="font-bold text-[#2C1E16]">ปัญหา: {tr.problem}</p>
                  <p className="text-[#4B382C]">วิธีแก้: {tr.solution}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
