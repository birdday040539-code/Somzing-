// Official EMVCo Thai PromptPay QR Payload Generator (100% Offline)

function tlv(id: string, value: string): string {
  const len = String(value.length).padStart(2, '0');
  return `${id}${len}${value}`;
}

export function crc16Ccitt(payload: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export function sanitizePromptPayId(input: string): string {
  return String(input || '').replace(/\D/g, '');
}

export function isValidPromptPayId(input: string): boolean {
  const digits = sanitizePromptPayId(input);
  if (digits.length === 10 && digits.startsWith('0')) return true;
  if (digits.length === 13) return true;
  if (digits.length === 15) return true;
  return false;
}

export function formatPromptPayDisplay(input: string): string {
  const digits = sanitizePromptPayId(input);
  if (digits.length === 10) {
    return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
  }
  if (digits.length === 13) {
    return `${digits.slice(0, 1)}-${digits.slice(1, 5)}-${digits.slice(5, 10)}-${digits.slice(
      10,
      12
    )}-${digits.slice(12)}`;
  }
  return digits;
}

export function getPromptPayTargetTag(input: string): {
  subtag: '01' | '02' | '03';
  formattedValue: string;
  label: string;
} {
  const digits = sanitizePromptPayId(input);
  if (digits.length === 10 && digits.startsWith('0')) {
    return {
      subtag: '01',
      formattedValue: `0066${digits.slice(1)}`,
      label: 'เบอร์โทรศัพท์',
    };
  }
  if (digits.length === 13) {
    return {
      subtag: '02',
      formattedValue: digits,
      label: 'บัตรประชาชน / เลขผู้เสียภาษี',
    };
  }
  if (digits.length === 15) {
    return {
      subtag: '03',
      formattedValue: digits,
      label: 'รหัส e-Wallet',
    };
  }
  throw new Error(
    'หมายเลขพร้อมเพย์ไม่ถูกต้อง (กรุณาระบุเบอร์มือถือ 10 หลัก, เลขบัตรประชาชน/ผู้เสียภาษี 13 หลัก หรือ e-Wallet 15 หลัก)'
  );
}

export function generatePromptPayPayload(promptPayId: string, amount?: number): string {
  const target = getPromptPayTargetTag(promptPayId);
  const cleanAmount = typeof amount === 'number' && Number.isFinite(amount) && amount > 0
    ? Math.round(amount * 100) / 100
    : 0;

  const merchantAccountInfo =
    tlv('00', 'A000000677010111') + tlv(target.subtag, target.formattedValue);

  const parts = [
    tlv('00', '01'), // Payload Format Indicator
    tlv('01', cleanAmount > 0 ? '12' : '11'), // 12 = Dynamic (exact amount), 11 = Static
    tlv('29', merchantAccountInfo), // PromptPay Merchant Account Info
    tlv('58', 'TH'), // Country Code
    tlv('53', '764'), // Currency THB (ISO 4217)
  ];

  if (cleanAmount > 0) {
    parts.push(tlv('54', cleanAmount.toFixed(2)));
  }

  const body = `${parts.join('')}6304`;
  return `${body}${crc16Ccitt(body)}`;
}
