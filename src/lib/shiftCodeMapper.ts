import type { ImportedShiftMeaning } from "@/types/trip";

/**
 * ตารางรหัสเวรที่ทราบความหมาย
 *
 * ใช้รหัสต้นฉบับเป็น key
 * หากพบรหัสที่ไม่มีในตาราง จะคืนค่า unknown
 */
const SHIFT_CODE_MAP: Record<string, ImportedShiftMeaning> = {
  "D/E": "day_evening",
  "D/N": "day_night",
  "D/R.V": "day_rv",
  "OFF": "off",
};

/**
 * แปลงรหัสเวรให้เป็นรูปแบบมาตรฐาน
 * ใช้สำหรับค้นหาความหมายเท่านั้น
 * ไม่เปลี่ยนรหัสต้นฉบับที่นำเข้า
 */
export function normalizeShiftCode(code: string): string {
  return code.trim().toUpperCase();
}

/**
 * แปลความหมายรหัสเวร
 */
export function mapShiftCode(
  originalCode: string
): ImportedShiftMeaning {
  const normalizedCode = normalizeShiftCode(originalCode);

  return SHIFT_CODE_MAP[normalizedCode] ?? "unknown";
}

/**
 * ตรวจสอบว่ารหัสนี้ระบบรู้จักหรือไม่
 */
export function isKnownShiftCode(code: string): boolean {
  return mapShiftCode(code) !== "unknown";
}

/**
 * แสดงชื่อความหมายภาษาไทย
 */
export function getShiftMeaningLabel(
  meaning: ImportedShiftMeaning
): string {
  const labels: Record<ImportedShiftMeaning, string> = {
    day_evening: "เวร Day + Evening",
    day_night: "เวร Day + Night",
    day_rv: "เวร Day + RV",
    off: "วันหยุด",
    unknown: "ยังไม่ทราบความหมาย",
  };

  return labels[meaning];
}