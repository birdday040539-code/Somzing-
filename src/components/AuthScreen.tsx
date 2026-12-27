import React, {useState} from 'react';
import {Lock, UserPlus, LogIn, AlertCircle} from 'lucide-react';
import type {AuthUser} from '../types/bakery.ts';
import {DEFAULT_STORE_LOGO} from '../types/bakery.ts';
import {api} from '../utils/api.ts';

interface AuthScreenProps {
  hasUsers: boolean;
  storeName?: string;
  logoUrl?: string;
  onAuthenticated: (user: AuthUser) => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  hasUsers,
  storeName,
  logoUrl,
  onAuthenticated,
}) => {
  const [mode, setMode] = useState<'login' | 'register'>(hasUsers ? 'login' : 'register');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const resolvedStoreName = storeName?.trim() || 'ส้มซิ่ง เบเกอรี่';
  const resolvedLogo = logoUrl?.trim() || DEFAULT_STORE_LOGO;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (mode === 'register') {
        const user = await api.register({username, password, displayName});
        onAuthenticated(user);
      } else {
        const user = await api.login({username, password});
        onAuthenticated(user);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถดำเนินการได้');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF7F2] flex items-center justify-center p-4 md:p-8">
      <div className="w-full max-w-4xl bg-white border border-[#E7DFD3] rounded-2xl overflow-hidden grid grid-cols-1 md:grid-cols-2">
        {/* Brand Panel */}
        <div className="bg-[#2C1E16] text-[#FAF7F2] p-8 md:p-10 flex flex-col justify-between">
          <div>
            <div className="w-28 h-28 rounded-2xl overflow-hidden bg-white p-1 border border-[#E7DFD3]/40 mb-6">
              <img
                src={resolvedLogo}
                alt={`โลโก้ ${resolvedStoreName}`}
                className="w-full h-full object-contain"
                referrerPolicy="no-referrer"
              />
            </div>
            <p className="text-sm text-[#FDBA74] font-medium mb-2">
              ระบบบริหารจัดการร้านเบเกอรี่และบัญชีครบวงจร
            </p>
            <h1 className="text-3xl font-bold tracking-tight text-white leading-snug mb-4">
              {resolvedStoreName}
            </h1>
            <p className="text-sm text-[#D6C7B8] leading-relaxed">
              จัดการสูตรขนม คำนวณต้นทุนวัตถุดิบต่อชิ้น บันทึกการผลิต ตัดสต็อกอัตโนมัติ
              ระบบขายหน้าร้าน POS พร้อมสรุปกำไรขั้นต้น กำไรสุทธิ และเงินสดคงเหลือแบบเรียลไทม์
            </p>
          </div>

          <div className="mt-8 pt-6 border-t border-white/10 text-xs text-[#C4B2A0] space-y-1.5">
            <p>{resolvedStoreName} · Local-First Browser App</p>
            <p>
              บันทึกข้อมูลถาวรใน IndexedDB บนเบราว์เซอร์ของเครื่องนี้ ใช้งานแบบออฟไลน์ได้ รองรับส่งออก Excel / PDF และสำรองไฟล์ JSON
            </p>
          </div>
        </div>

        {/* Form Panel */}
        <div className="p-8 md:p-10 flex flex-col justify-center">
          <div className="flex items-center gap-1 p-1 bg-[#F4EFE6] rounded-lg mb-6">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`flex-1 py-2 px-3 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                mode === 'login'
                  ? 'bg-white text-[#2C1E16] shadow-sm'
                  : 'text-[#6E5849] hover:text-[#2C1E16]'
              }`}
            >
              เข้าสู่ระบบ
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className={`flex-1 py-2 px-3 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                mode === 'register'
                  ? 'bg-white text-[#2C1E16] shadow-sm'
                  : 'text-[#6E5849] hover:text-[#2C1E16]'
              }`}
            >
              ลงทะเบียนผู้ใช้ใหม่
            </button>
          </div>

          <h2 className="text-xl font-bold text-[#2C1E16] mb-1">
            {mode === 'login'
              ? 'ลงชื่อเข้าใช้งานระบบร้าน'
              : hasUsers
                ? 'สร้างบัญชีพนักงาน / ผู้ดูแลในเครื่องนี้'
                : 'ตั้งค่าบัญชีเจ้าของร้านครั้งแรก'}
          </h2>
          <p className="text-sm text-[#6E5849] mb-6">
            {mode === 'login'
              ? 'กรอกชื่อผู้ใช้และรหัสผ่านเพื่อเข้าถึงข้อมูลร้านในเบราว์เซอร์นี้'
              : 'บัญชีและข้อมูลร้านจะถูกบันทึกไว้ในเบราว์เซอร์นี้ (IndexedDB) ไม่ต้องพึ่งฐานข้อมูลออนไลน์'}
          </p>

          {error && (
            <div className="mb-4 p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-sm flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <div>
                <label className="block text-sm font-medium text-[#2C1E16] mb-1.5">
                  ชื่อที่แสดง (ชื่อ-นามสกุล หรือชื่อเล่น)
                </label>
                <input
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="เช่น คุณส้ม (เจ้าของร้าน)"
                  className="w-full px-3.5 py-2.5 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm text-[#2C1E16] focus:outline-none focus:border-[#EA580C] focus:ring-2 focus:ring-[#EA580C]/20"
                />
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-[#2C1E16] mb-1.5">
                ชื่อผู้ใช้ (ภาษาอังกฤษหรือตัวเลข)
              </label>
              <input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="เช่น somxing หรือ owner"
                autoComplete="username"
                className="w-full px-3.5 py-2.5 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm text-[#2C1E16] focus:outline-none focus:border-[#EA580C] focus:ring-2 focus:ring-[#EA580C]/20"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-[#2C1E16] mb-1.5">
                รหัสผ่าน (อย่างน้อย 4 ตัวอักษร)
              </label>
              <div className="relative">
                <input
                  type="password"
                  required
                  minLength={4}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  className="w-full px-3.5 py-2.5 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm text-[#2C1E16] focus:outline-none focus:border-[#EA580C] focus:ring-2 focus:ring-[#EA580C]/20"
                />
                <Lock className="w-4 h-4 text-[#9A8473] absolute right-3.5 top-3" />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 bg-[#EA580C] hover:bg-[#C2410C] disabled:opacity-60 text-white font-medium text-sm rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              {mode === 'login' ? <LogIn className="w-4 h-4" /> : <UserPlus className="w-4 h-4" />}
              <span>
                {submitting
                  ? 'กำลังดำเนินการ...'
                  : mode === 'login'
                    ? 'เข้าสู่ระบบ'
                    : 'สร้างบัญชีและเข้าใช้งาน'}
              </span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
