import React, {useCallback, useEffect, useState} from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Database,
  Download,
  HardDrive,
  ImagePlus,
  LogOut,
  QrCode,
  RotateCcw,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  AuthUser,
  BakeryData,
  IntegrityReport,
  StorageBackupStatus,
} from '../types/bakery.ts';
import {DEFAULT_STORE_LOGO} from '../types/bakery.ts';
import {api} from '../utils/api.ts';
import {
  formatNumber,
  formatThaiDateTime,
  getTodayISO,
} from '../utils/format.ts';
import {
  formatPromptPayDisplay,
  isValidPromptPayId,
  sanitizePromptPayId,
} from '../utils/promptpay.ts';
import {OfflineIndicator, PWAInstallButton} from './PWAControls.tsx';

interface SettingsViewProps {
  user: AuthUser;
  data: BakeryData;
  onDataChange: (next: BakeryData) => void;
  onLogout: () => Promise<void>;
  onSeedStarter: () => Promise<void>;
}

function formatStorageSize(bytes: number | null): string {
  if (bytes === null || !Number.isFinite(bytes)) return 'ไม่ทราบขนาด';
  if (bytes < 1024) return `${formatNumber(bytes)} B`;
  if (bytes < 1024 * 1024) return `${formatNumber(bytes / 1024)} KB`;
  if (bytes < 1024 * 1024 * 1024) {
    return `${formatNumber(Math.max(1, Math.round(bytes / (1024 * 1024))))} MB`;
  }
  return `${formatNumber(Math.round(bytes / (1024 * 1024 * 1024)))} GB`;
}

function resizeLogoFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('กรุณาเลือกไฟล์รูปภาพ (.png, .jpg, .webp)'));
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      reject(new Error('ขนาดไฟล์รูปภาพต้องไม่เกิน 5 MB'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxSide = 320;
        let w = img.width;
        let h = img.height;
        if (w > h && w > maxSide) {
          h = Math.round((h * maxSide) / w);
          w = maxSide;
        } else if (h >= w && h > maxSide) {
          w = Math.round((w * maxSide) / h);
          h = maxSide;
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('ไม่สามารถประมวลผลรูปภาพได้'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const outputType = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
        resolve(canvas.toDataURL(outputType, 0.85));
      };
      img.onerror = () => reject(new Error('ไฟล์รูปภาพไม่ถูกต้อง'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์รูปภาพได้'));
    reader.readAsDataURL(file);
  });
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  user,
  data,
  onDataChange,
  onLogout,
  onSeedStarter,
}) => {
  const [storeName, setStoreName] = useState(data.settings.storeName);
  const [logoUrl, setLogoUrl] = useState(data.settings.logoUrl || '');
  const [phone, setPhone] = useState(data.settings.phone);
  const [address, setAddress] = useState(data.settings.address);
  const [taxId, setTaxId] = useState(data.settings.taxId || '');
  const [promptPayId, setPromptPayId] = useState(data.settings.promptPayId || '');
  const [promptPayName, setPromptPayName] = useState(data.settings.promptPayName || '');
  const [openingCashBalance, setOpeningCashBalance] = useState(
    String(data.settings.openingCashBalance)
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [storageStatus, setStorageStatus] = useState<StorageBackupStatus | null>(null);
  const [integrityReport, setIntegrityReport] = useState<IntegrityReport | null>(null);
  const [checkingIntegrity, setCheckingIntegrity] = useState(false);
  const [requestingPersist, setRequestingPersist] = useState(false);

  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [resetConfirmText, setResetConfirmText] = useState('');
  const [resetting, setResetting] = useState(false);

  const refreshStorageStatus = useCallback(async () => {
    try {
      const status = await api.getStorageAndBackupStatus();
      setStorageStatus(status);
      if (status.lastIntegrityReport) {
        setIntegrityReport(status.lastIntegrityReport);
      }
    } catch {
      // ignore if storage estimate unavailable
    }
  }, []);

  useEffect(() => {
    void refreshStorageStatus();
  }, [refreshStorageStatus, data]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const cleanedPromptPay = sanitizePromptPayId(promptPayId);
      if (promptPayId.trim() && !isValidPromptPayId(cleanedPromptPay)) {
        setError(
          'หมายเลขพร้อมเพย์ไม่ถูกต้อง กรุณาระบุเบอร์มือถือ 10 หลัก (ขึ้นต้น 0), เลขบัตรประชาชน/ผู้เสียภาษี 13 หลัก หรือ e-Wallet 15 หลัก'
        );
        setSaving(false);
        return;
      }
      const updated = await api.updateSettings({
        storeName,
        logoUrl,
        phone,
        address,
        taxId,
        promptPayId: cleanedPromptPay,
        promptPayName: promptPayName.trim(),
        openingCashBalance: Number(openingCashBalance) || 0,
        waffleSharedPrice: data.settings.waffleSharedPrice,
      });
      setPromptPayId(cleanedPromptPay);
      setPromptPayName(promptPayName.trim());
      onDataChange(updated);
      setSuccess('บันทึกโลโก้ ชื่อร้าน หมายเลขพร้อมเพย์ และเงินสดต้นงวดลง IndexedDB เรียบร้อยแล้ว');
      void refreshStorageStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถบันทึกการตั้งค่าได้');
    } finally {
      setSaving(false);
    }
  };

  const handleLogoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setSuccess(null);
    try {
      const resized = await resizeLogoFile(file);
      setLogoUrl(resized);
      setSuccess('อัปโหลดรูปโลโก้เรียบร้อยแล้ว กรุณากด "บันทึกการตั้งค่า" เพื่อยืนยัน');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถอัปโหลดรูปโลโก้ได้');
    } finally {
      e.target.value = '';
    }
  };

  const handleExportJson = async () => {
    setError(null);
    setSuccess(null);
    try {
      const backup = await api.exportBackup();
      const blob = new Blob([JSON.stringify(backup, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `somxing-bakery-backup-${getTodayISO()}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setSuccess('ดาวน์โหลดไฟล์สำรองข้อมูล (เวอร์ชัน 2 + Checksum) เรียบร้อยแล้ว');
      await refreshStorageStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถสำรองข้อมูลได้');
    }
  };

  const handleRestoreJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setSuccess(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as unknown;
      const result = await api.restoreBackup(parsed);
      onDataChange(result.data);
      setStoreName(result.data.settings.storeName);
      setLogoUrl(result.data.settings.logoUrl || '');
      setPhone(result.data.settings.phone);
      setAddress(result.data.settings.address);
      setTaxId(result.data.settings.taxId || '');
      setPromptPayId(result.data.settings.promptPayId || '');
      setPromptPayName(result.data.settings.promptPayName || '');
      setOpeningCashBalance(String(result.data.settings.openingCashBalance));
      setIntegrityReport(result.integrity);
      setSuccess(
        `กู้คืนข้อมูลจากไฟล์สำรอง (Schema v${result.schemaVersion}) และตรวจสอบความสมบูรณ์เรียบร้อยแล้ว`
      );
      await refreshStorageStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไฟล์สำรองข้อมูลไม่ถูกต้องหรือเสียหาย');
    } finally {
      e.target.value = '';
    }
  };

  const handleRunIntegrityCheck = async () => {
    setCheckingIntegrity(true);
    setError(null);
    try {
      const report = await api.runIntegrityCheck();
      setIntegrityReport(report);
      setSuccess(
        report.valid
          ? 'ตรวจสอบความสมบูรณ์ข้อมูลใน IndexedDB ผ่านครบทุกรายการ'
          : `พบข้อผิดพลาด ${report.errors.length} จุด กรุณาตรวจสอบรายละเอียดด้านล่าง`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถตรวจสอบความสมบูรณ์ได้');
    } finally {
      setCheckingIntegrity(false);
    }
  };

  const handleRequestPersist = async () => {
    setRequestingPersist(true);
    setError(null);
    try {
      const granted = await api.requestPersistentStorage();
      await refreshStorageStatus();
      setSuccess(
        granted
          ? 'เปิดสิทธิ์ Persistent Storage แล้ว เบราว์เซอร์จะช่วยป้องกันไม่ให้ลบข้อมูลอัตโนมัติ'
          : 'เบราว์เซอร์ยังไม่อนุญาต Persistent Storage อัตโนมัติ (แนะนำให้ติดตั้งเป็นแอป PWA และสำรองไฟล์ .json สม่ำเสมอ)'
      );
    } catch {
      setError('ไม่สามารถขอสิทธิ์ Persistent Storage ในสภาพแวดล้อมนี้ได้');
    } finally {
      setRequestingPersist(false);
    }
  };

  const handleConfirmReset = async () => {
    if (resetConfirmText.trim() !== 'ล้างข้อมูล') return;
    setResetting(true);
    setError(null);
    setSuccess(null);
    try {
      const wiped = await api.resetAllLocalData();
      onDataChange(wiped);
      setStoreName(wiped.settings.storeName);
      setLogoUrl(wiped.settings.logoUrl || '');
      setPhone(wiped.settings.phone);
      setAddress(wiped.settings.address);
      setTaxId(wiped.settings.taxId || '');
      setPromptPayId(wiped.settings.promptPayId || '');
      setPromptPayName(wiped.settings.promptPayName || '');
      setOpeningCashBalance(String(wiped.settings.openingCashBalance));
      setIntegrityReport(null);
      setResetModalOpen(false);
      setResetConfirmText('');
      setSuccess('รีเซ็ตฐานข้อมูลร้านใน IndexedDB เรียบร้อยแล้ว');
      await refreshStorageStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถล้างข้อมูลได้');
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#2C1E16]">ตั้งค่าร้านค้าและฐานข้อมูลในเครื่อง</h1>
          <p className="text-sm text-[#6E5849]">
            จัดการข้อมูลร้าน สิทธิ์พื้นที่จัดเก็บ IndexedDB การสำรองข้อมูล JSON และใช้งานแบบออฟไลน์
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <OfflineIndicator />
          <PWAInstallButton />
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-sm flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {success && (
        <div className="p-3.5 rounded-xl bg-[#F0FDF4] border border-[#BBF7D0] text-[#15803D] text-sm flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{success}</span>
        </div>
      )}

      {/* Local-First Storage & Backup Status */}
      <div className="bg-white border border-[#E7DFD3] rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3 border-b border-[#EFE8DC]">
          <div className="flex items-center gap-2">
            <HardDrive className="w-5 h-5 text-[#EA580C]" />
            <h2 className="text-base font-bold text-[#2C1E16]">
              สถานะพื้นที่จัดเก็บ (IndexedDB) และการสำรองข้อมูล
            </h2>
          </div>
          <span className="text-xs font-medium text-[#6E5849]">
            เขตเวลาแสดงผล: Asia/Bangkok (+07:00)
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-[#FAF7F2] border border-[#EFE8DC] rounded-xl p-4">
            <p className="text-xs text-[#6E5849] mb-1">พื้นที่จัดเก็บบนเบราว์เซอร์</p>
            <p className="text-lg font-bold font-mono-num text-[#2C1E16]">
              {storageStatus
                ? `${formatStorageSize(storageStatus.usageBytes)} / ${formatStorageSize(
                    storageStatus.quotaBytes
                  )}`
                : 'กำลังตรวจสอบ...'}
            </p>
            <p className="text-[11px] text-[#6E5849] mt-1">
              {storageStatus?.persisted === true
                ? 'เปิด Persistent Storage แล้ว'
                : storageStatus?.persisted === false
                  ? 'ยังไม่ได้ล็อก Persistent Storage'
                  : 'ตรวจสอบสิทธิ์เบราว์เซอร์'}
            </p>
          </div>

          <div className="bg-[#FAF7F2] border border-[#EFE8DC] rounded-xl p-4">
            <p className="text-xs text-[#6E5849] mb-1">สถานะการสำรองข้อมูล (.json)</p>
            <p
              className={`text-sm font-bold mt-1 ${
                storageStatus?.dirtySinceBackup ? 'text-[#B45309]' : 'text-[#15803D]'
              }`}
            >
              {storageStatus?.dirtySinceBackup
                ? 'มีข้อมูลใหม่ที่ยังไม่ได้สำรอง'
                : storageStatus?.lastBackupAt
                  ? 'สำรองข้อมูลล่าสุดครบแล้ว'
                  : 'ยังไม่มีการเปลี่ยนแปลงหลังเปิดใช้งาน'}
            </p>
            <p className="text-[11px] text-[#6E5849] mt-1">
              สำรองล่าสุด:{' '}
              {storageStatus?.lastBackupAt
                ? formatThaiDateTime(storageStatus.lastBackupAt)
                : 'ยังไม่เคยสำรอง'}
            </p>
          </div>

          <div className="bg-[#FAF7F2] border border-[#EFE8DC] rounded-xl p-4">
            <p className="text-xs text-[#6E5849] mb-1">จำนวนข้อมูลใน IndexedDB</p>
            <p className="text-sm font-bold font-mono-num text-[#2C1E16] mt-1">
              สินค้า {formatNumber(data.products.length)} · วัตถุดิบ{' '}
              {formatNumber(data.ingredients.length)}
            </p>
            <p className="text-[11px] text-[#6E5849] mt-1 font-mono-num">
              บิลขาย {formatNumber(data.sales.length)} · บัญชี{' '}
              {formatNumber(data.transactions.length)} · สต็อก{' '}
              {formatNumber(data.stockMovements.length)}
            </p>
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-[#FFF7ED] border border-[#FED7AA] text-xs text-[#9A3412] space-y-1">
          <p className="font-semibold">
            ระบบจัดเก็บข้อมูลแบบ Local-First ภายในเบราว์เซอร์ของเครื่องนี้เท่านั้น (ไม่เชื่อมฐานข้อมูลออนไลน์)
          </p>
          <p>
            ข้อมูลไม่ซิงค์อัตโนมัติข้ามเครื่องหรือข้ามเบราว์เซอร์ หากต้องการย้ายเครื่องหรือเก็บสำเนาปลอดภัย กรุณากด
            &ldquo;สำรองข้อมูลทั้งหมด (.json)&rdquo; ด้านล่าง
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {storageStatus?.persisted !== true && (
            <button
              type="button"
              onClick={handleRequestPersist}
              disabled={requestingPersist}
              className="px-4 py-2 bg-[#FAF7F2] hover:bg-[#EFE8DC] border border-[#E0D5C5] text-[#2C1E16] text-xs font-semibold rounded-lg inline-flex items-center gap-2 cursor-pointer"
            >
              <Database className="w-4 h-4 text-[#EA580C]" />
              <span>
                {requestingPersist
                  ? 'กำลังขอสิทธิ์...'
                  : 'ขอสิทธิ์ป้องกันข้อมูลถูกลบ (Persistent Storage)'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={handleRunIntegrityCheck}
            disabled={checkingIntegrity}
            className="px-4 py-2 bg-[#FAF7F2] hover:bg-[#EFE8DC] border border-[#E0D5C5] text-[#2C1E16] text-xs font-semibold rounded-lg inline-flex items-center gap-2 cursor-pointer"
          >
            <ShieldCheck className="w-4 h-4 text-[#15803D]" />
            <span>
              {checkingIntegrity
                ? 'กำลังตรวจสอบ...'
                : 'ตรวจสอบความสมบูรณ์ข้อมูลใน IndexedDB'}
            </span>
          </button>
        </div>
      </div>

      {/* Store Settings */}
      <form
        onSubmit={handleSaveSettings}
        className="bg-white border border-[#E7DFD3] rounded-xl p-6 space-y-4"
      >
        <h2 className="text-base font-bold text-[#2C1E16] pb-3 border-b border-[#EFE8DC]">
          ข้อมูลร้านค้า โลโก้ และยอดเงินสดต้นงวด
        </h2>

        {/* Store Logo Upload */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-4 p-4 rounded-xl bg-[#FAF7F2] border border-[#EFE8DC]">
          <div className="w-20 h-20 rounded-xl bg-white border border-[#E7DFD3] p-1 flex items-center justify-center shrink-0 overflow-hidden">
            <img
              src={logoUrl || DEFAULT_STORE_LOGO}
              alt={storeName || 'โลโก้ร้าน'}
              className="w-full h-full object-contain rounded-lg"
              referrerPolicy="no-referrer"
            />
          </div>
          <div className="flex-1 min-w-0 space-y-2">
            <div>
              <p className="text-sm font-bold text-[#2C1E16]">รูปโลโก้ร้าน</p>
              <p className="text-xs text-[#6E5849]">
                แสดงบนแถบเมนูข้าง หัวข้อหน้าเว็บ หน้าเข้าสู่ระบบ QR พร้อมเพย์ และใบเสร็จรับเงิน (รองรับ PNG, JPG, WebP ย่อขนาดอัตโนมัติ)
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="px-3 py-1.5 bg-white hover:bg-[#FFF7ED] border border-[#E0D5C5] text-[#2C1E16] text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer">
                <ImagePlus className="w-3.5 h-3.5 text-[#EA580C]" />
                <span>เลือกรูปโลโก้ใหม่</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleLogoFileChange}
                  className="hidden"
                />
              </label>
              {logoUrl && (
                <button
                  type="button"
                  onClick={() => setLogoUrl('')}
                  className="px-3 py-1.5 bg-white hover:bg-[#EFE8DC] border border-[#E0D5C5] text-[#6E5849] text-xs font-medium rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>กลับใช้โลโก้เริ่มต้น</span>
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-[#2C1E16] mb-1">
              ชื่อร้าน (แสดงบนเมนู ใบเสร็จ และรายงาน) *
            </label>
            <input
              type="text"
              required
              value={storeName}
              onChange={(e) => setStoreName(e.target.value)}
              className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#2C1E16] mb-1">
              เบอร์โทรศัพท์ร้าน
            </label>
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="เช่น 081-234-5678"
              className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-[#2C1E16] mb-1">ที่อยู่ร้าน</label>
          <input
            type="text"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="เช่น 123 ถ.สุขุมวิท กรุงเทพฯ"
            className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-[#2C1E16] mb-1">
              เงินสดต้นงวด (บาท)
            </label>
            <input
              type="number"
              min={0}
              step="1"
              value={openingCashBalance}
              onChange={(e) => setOpeningCashBalance(e.target.value)}
              className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm font-mono-num"
            />
            <p className="text-[11px] text-[#6E5849] mt-1">
              ใช้คำนวณ: เงินสดคงเหลือ = เงินสดต้นงวด + เงินสดรับ − เงินสดจ่าย
            </p>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#2C1E16] mb-1">
              เลขประจำตัวผู้เสียภาษี (ถ้ามี)
            </label>
            <input
              type="text"
              value={taxId}
              onChange={(e) => setTaxId(e.target.value)}
              className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm font-mono-num"
            />
          </div>
        </div>

        {/* PromptPay Settings */}
        <div className="pt-3 border-t border-[#EFE8DC] space-y-3">
          <div className="flex items-center gap-2">
            <QrCode className="w-4 h-4 text-[#003D6B]" />
            <h3 className="text-sm font-bold text-[#2C1E16]">
              ตั้งค่าพร้อมเพย์ (แสดง QR สแกนรับเงินในหน้า POS)
            </h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#2C1E16] mb-1">
                หมายเลขพร้อมเพย์ (เบอร์มือถือ 10 หลัก / บัตร ปชช. 13 หลัก)
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={promptPayId}
                onChange={(e) => setPromptPayId(e.target.value)}
                placeholder="เช่น 081-234-5678 หรือ 1-2345-67890-12-3"
                className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm font-mono-num"
              />
              {promptPayId.trim() && (
                <p
                  className={`text-[11px] mt-1 font-medium ${
                    isValidPromptPayId(promptPayId) ? 'text-[#15803D]' : 'text-[#B91C1C]'
                  }`}
                >
                  {isValidPromptPayId(promptPayId)
                    ? `รูปแบบถูกต้อง: ${formatPromptPayDisplay(promptPayId)}`
                    : 'กรุณากรอกเบอร์มือถือ 10 หลัก (ขึ้นต้น 0) หรือเลขบัตร 13 หลัก'}
                </p>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-[#2C1E16] mb-1">
                ชื่อบัญชีรับเงินพร้อมเพย์ (แสดงใต้ QR ให้ลูกค้าตรวจสอบ)
              </label>
              <input
                type="text"
                value={promptPayName}
                onChange={(e) => setPromptPayName(e.target.value)}
                placeholder="เช่น ร้านส้มซิ่ง เบเกอรี่ หรือ ชื่อ-สกุล เจ้าของบัญชี"
                className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm"
              />
            </div>
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 bg-[#EA580C] hover:bg-[#C2410C] text-white text-sm font-medium rounded-lg inline-flex items-center gap-2 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'กำลังบันทึก...' : 'บันทึกการตั้งค่า'}</span>
          </button>
        </div>
      </form>

      {/* Backup & Restore */}
      <div className="bg-white border border-[#E7DFD3] rounded-xl p-6 space-y-4">
        <h2 className="text-base font-bold text-[#2C1E16] pb-3 border-b border-[#EFE8DC]">
          สำรองข้อมูลและกู้คืนข้อมูล (JSON Backup + Checksum + ตรวจสอบหลังนำเข้า)
        </h2>
        <p className="text-sm text-[#6E5849]">
          ส่งออกข้อมูลทั้งหมดเป็นไฟล์ JSON พร้อมรหัสตรวจสอบความถูกต้อง (Checksum) และตรวจสอบโครงสร้างและเวอร์ชันอัตโนมัติทุกครั้งก่อนและหลังกู้คืน
        </p>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleExportJson}
            className="px-4 py-2 bg-[#2C1E16] hover:bg-[#1E140E] text-white text-sm font-medium rounded-lg inline-flex items-center gap-2 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>สำรองข้อมูลทั้งหมด (.json)</span>
          </button>

          <label className="px-4 py-2 bg-[#FAF7F2] hover:bg-[#EFE8DC] border border-[#E0D5C5] text-[#2C1E16] text-sm font-medium rounded-lg inline-flex items-center gap-2 cursor-pointer">
            <Upload className="w-4 h-4" />
            <span>กู้คืนข้อมูลจากไฟล์สำรอง</span>
            <input
              type="file"
              accept="application/json"
              onChange={handleRestoreJson}
              className="hidden"
            />
          </label>

          {data.products.length === 0 && data.ingredients.length === 0 && (
            <button
              type="button"
              onClick={onSeedStarter}
              className="px-4 py-2 bg-[#FFF7ED] hover:bg-[#FFEDD5] border border-[#FDBA74] text-[#9A3412] text-sm font-medium rounded-lg inline-flex items-center gap-2 cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              <span>นำเข้าชุดสินค้าตั้งต้น (5 เมนู)</span>
            </button>
          )}
        </div>

        {/* Post-restore / Manual Integrity Verification Report */}
        {integrityReport && (
          <div
            className={`p-4 rounded-xl border text-xs space-y-2 ${
              integrityReport.valid
                ? 'bg-[#F0FDF4] border-[#BBF7D0] text-[#14532D]'
                : 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold flex items-center gap-1.5">
                {integrityReport.valid ? (
                  <ShieldCheck className="w-4 h-4 text-[#15803D]" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-[#B91C1C]" />
                )}
                <span>
                  ผลตรวจสอบความสมบูรณ์ข้อมูล (
                  {integrityReport.valid ? 'ผ่านสมบูรณ์' : 'พบข้อผิดพลาด'})
                </span>
              </span>
              <span className="opacity-80">
                ตรวจเมื่อ {formatThaiDateTime(integrityReport.checkedAt)}
              </span>
            </div>

            <p className="font-mono-num">
              วัตถุดิบ {formatNumber(integrityReport.stats.ingredients)} · สูตร{' '}
              {formatNumber(integrityReport.stats.recipes)} · สินค้า{' '}
              {formatNumber(integrityReport.stats.products)} · รอบผลิต{' '}
              {formatNumber(integrityReport.stats.productions)} · บิลขาย{' '}
              {formatNumber(integrityReport.stats.sales)} · บัญชี{' '}
              {formatNumber(integrityReport.stats.transactions)} · สต็อก{' '}
              {formatNumber(integrityReport.stats.stockMovements)}
            </p>

            {integrityReport.errors.length > 0 && (
              <ul className="list-disc pl-5 space-y-1 text-[#B91C1C]">
                {integrityReport.errors.map((errMsg, idx) => (
                  <li key={idx}>{errMsg}</li>
                ))}
              </ul>
            )}
            {integrityReport.warnings.length > 0 && (
              <ul className="list-disc pl-5 space-y-1 text-[#B45309]">
                {integrityReport.warnings.map((wMsg, idx) => (
                  <li key={idx}>{wMsg}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      {/* Warning before clearing browser site data or resetting IndexedDB */}
      <div className="bg-[#FEF2F2] border border-[#FECACA] rounded-xl p-6 space-y-4">
        <div className="flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-[#B91C1C] shrink-0 mt-0.5" />
          <div className="space-y-1.5 text-sm text-[#7F1D1D]">
            <h2 className="font-bold text-base text-[#991B1B]">
              คำเตือนสำคัญ: การล้างข้อมูลเว็บไซต์หรือรีเซ็ตฐานข้อมูล
            </h2>
            <p>
              หากคุณล้างข้อมูลเว็บไซต์ (Clear Site Data / Clear Cache &amp; Storage) ในการตั้งค่าของ Chrome Android หรือคอมพิวเตอร์ ข้อมูลยอดขาย สต็อก สูตรขนม และบัญชีทั้งหมดในเบราว์เซอร์นี้จะถูกลบถาวรและไม่สามารถกู้คืนได้ หากไม่ได้สำรองไฟล์ <code className="font-mono-num">.json</code> เก็บไว้ก่อน
            </p>
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => {
              setResetConfirmText('');
              setResetModalOpen(true);
            }}
            className="px-4 py-2 bg-white hover:bg-[#FEE2E2] border border-[#FCA5A5] text-[#B91C1C] text-sm font-medium rounded-lg inline-flex items-center gap-2 cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
            <span>ล้างข้อมูลร้านทั้งหมดและเริ่มใหม่</span>
          </button>
        </div>
      </div>

      {/* Account Session */}
      <div className="bg-white border border-[#E7DFD3] rounded-xl p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <p className="text-sm font-bold text-[#2C1E16]">
            บัญชีที่เข้าใช้งาน: {user.displayName} ({user.username})
          </p>
          <p className="text-xs text-[#6E5849]">
            สิทธิ์การใช้งาน: {user.role === 'owner' ? 'เจ้าของร้าน' : 'พนักงานร้าน'} · บันทึกในเบราว์เซอร์นี้
          </p>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="px-4 py-2 border border-[#FECACA] text-[#B91C1C] hover:bg-[#FEF2F2] text-sm font-medium rounded-lg inline-flex items-center gap-2 cursor-pointer self-start"
        >
          <LogOut className="w-4 h-4" />
          <span>ออกจากระบบ</span>
        </button>
      </div>

      {/* Guarded Reset Modal */}
      {resetModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white border border-[#E7DFD3] rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2 text-[#B91C1C]">
                <AlertTriangle className="w-5 h-5" />
                <h3 className="text-base font-bold">ยืนยันการล้างข้อมูลร้านทั้งหมด</h3>
              </div>
              <button
                type="button"
                onClick={() => setResetModalOpen(false)}
                className="p-1 text-[#6E5849] hover:text-[#2C1E16] cursor-pointer"
                aria-label="ปิด"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="text-sm text-[#2C1E16] space-y-2">
              <p>
                การดำเนินการนี้จะลบรายการสินค้า วัตถุดิบ สูตรขนม รอบผลิต ยอดขาย รายรับ–รายจ่าย และประวัติสต็อกทั้งหมดใน IndexedDB ถาวร (บัญชีผู้ใช้ยังคงอยู่)
              </p>
              <p className="text-xs text-[#B91C1C] font-semibold">
                แนะนำให้กดสำรองข้อมูล (.json) เก็บไว้ก่อนดำเนินการ หากแน่ใจให้พิมพ์คำว่า &ldquo;ล้างข้อมูล&rdquo; ด้านล่าง
              </p>
            </div>

            <input
              type="text"
              value={resetConfirmText}
              onChange={(e) => setResetConfirmText(e.target.value)}
              placeholder='พิมพ์คำว่า "ล้างข้อมูล"'
              className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm"
            />

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setResetModalOpen(false)}
                className="px-4 py-2 bg-[#FAF7F2] border border-[#E0D5C5] text-[#2C1E16] text-sm rounded-lg cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={resetting || resetConfirmText.trim() !== 'ล้างข้อมูล'}
                onClick={handleConfirmReset}
                className="px-4 py-2 bg-[#B91C1C] hover:bg-[#991B1B] disabled:opacity-40 text-white text-sm font-medium rounded-lg cursor-pointer"
              >
                {resetting ? 'กำลังล้างข้อมูล...' : 'ยืนยันล้างข้อมูลถาวร'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
