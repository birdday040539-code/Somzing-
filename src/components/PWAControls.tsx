import React, {useState} from 'react';
import {CheckCircle2, Download, Share, Smartphone, Wifi, WifiOff, X} from 'lucide-react';
import {useOnlineStatus, usePWAInstall} from '../hooks/usePWAInstall.ts';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({compact = false}) => {
  const {canInstall, isIOS, isInstalled, promptInstall} = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return compact ? null : (
      <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F0FDF4] border border-[#BBF7D0] text-[#15803D] text-xs font-semibold">
        <CheckCircle2 className="w-3.5 h-3.5" />
        <span>ติดตั้งเป็นแอปแล้ว</span>
      </span>
    );
  }

  if (!canInstall && !isIOS) {
    return null;
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          if (canInstall) {
            void promptInstall();
          } else {
            setShowIOSGuide(true);
          }
        }}
        className={
          compact
            ? 'px-2.5 py-1.5 rounded-lg bg-[#2C1E16] hover:bg-[#1E140E] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap'
            : 'px-4 py-2 rounded-lg bg-[#2C1E16] hover:bg-[#1E140E] text-white text-sm font-medium inline-flex items-center gap-2 cursor-pointer whitespace-nowrap'
        }
      >
        {canInstall ? (
          <Download className="w-3.5 h-3.5" />
        ) : (
          <Smartphone className="w-3.5 h-3.5" />
        )}
        <span>{compact ? 'ติดตั้งแอป' : 'ติดตั้งแอปลงเครื่อง (PWA)'}</span>
      </button>

      {showIOSGuide && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white border border-[#E7DFD3] rounded-2xl max-w-sm w-full p-5 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-base font-bold text-[#2C1E16]">
                วิธีติดตั้งบน iPhone / iPad
              </h3>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="p-1 text-[#6E5849] hover:text-[#2C1E16] cursor-pointer"
                aria-label="ปิด"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <ol className="text-sm text-[#2C1E16] space-y-2.5 list-decimal pl-5">
              <li>
                แตะปุ่มแชร์{' '}
                <Share className="w-4 h-4 inline text-[#EA580C] mx-0.5" />{' '}
                ที่แถบด้านล่างของ Safari
              </li>
              <li>เลื่อนลงและเลือก &ldquo;เพิ่มไปยังหน้าจอโฮม&rdquo; (Add to Home Screen)</li>
              <li>กด &ldquo;เพิ่ม&rdquo; เพื่อใช้งานแบบเต็มจอและออฟไลน์ได้ทันที</li>
            </ol>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="w-full py-2 bg-[#EA580C] text-white text-sm font-medium rounded-lg cursor-pointer"
            >
              เข้าใจแล้ว
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC<{compact?: boolean}> = ({compact = false}) => {
  const {isOnline, swReady} = useOnlineStatus();

  if (!isOnline) {
    return (
      <span
        title="กำลังทำงานแบบออฟไลน์ ข้อมูลทั้งหมดบันทึกลง IndexedDB บนอุปกรณ์นี้"
        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#FEF3C7] border border-[#FDE68A] text-[#92400E] text-xs font-semibold whitespace-nowrap"
      >
        <WifiOff className="w-3.5 h-3.5 shrink-0" />
        <span>{compact ? 'ออฟไลน์' : 'โหมดออฟไลน์ · บันทึกลงเครื่อง'}</span>
      </span>
    );
  }

  if (compact) {
    return (
      <span
        title={
          swReady
            ? 'พร้อมใช้งานแบบออฟไลน์แล้ว (IndexedDB + Service Worker)'
            : 'จัดเก็บข้อมูลใน IndexedDB บนเครื่อง'
        }
        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#F0FDF4] border border-[#BBF7D0] text-[#15803D] text-[11px] font-semibold whitespace-nowrap"
      >
        <Wifi className="w-3 h-3 shrink-0" />
        <span>{swReady ? 'พร้อมออฟไลน์' : 'Local-First'}</span>
      </span>
    );
  }

  return (
    <span
      title="ฐานข้อมูล IndexedDB ในเบราว์เซอร์ + แคชออฟไลน์"
      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#F0FDF4] border border-[#BBF7D0] text-[#15803D] text-xs font-medium whitespace-nowrap"
    >
      <Wifi className="w-3.5 h-3.5 shrink-0" />
      <span>{swReady ? 'พร้อมใช้งานออฟไลน์ (Local DB)' : 'ฐานข้อมูลในเบราว์เซอร์'}</span>
    </span>
  );
};
