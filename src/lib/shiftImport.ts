
import type {
    ImportedShiftMeaning,
} from "@/types/trip";

// Mapping รหัสเวร
export const shiftCodeMapping: Record<
    string,
    ImportedShiftMeaning
> = {
    "D/E": "day_evening",
    "D/N": "day_night",
    "D/R.V": "day_rv",
    "OFF": "off",
};

// แปลงรหัสเป็นความหมาย
export function getShiftMeaning(
    originalCode: string
): ImportedShiftMeaning {
    const normalizedCode = originalCode
        .trim()
        .toUpperCase();

    return shiftCodeMapping[normalizedCode] ?? "unknown";
}

// แสดงชื่อรหัสเวรในภาษาไทย
export function getImportedShiftLabel(
    code: string
): string {
    const meaning = getShiftMeaning(code);

    switch (meaning) {
        case "day_evening":
            return "🌅 เช้า + เย็น";

        case "day_night":
            return "🌅 เช้า + ดึก";

        case "day_rv":
            return "🌅 เช้า + RV";

        case "off":
            return "🏖️ วันหยุด";

        default:
            return `❔ ${code} (ยังไม่กำหนด)`;
    }
}

// สีของรหัสเวร
export function getImportedShiftColor(
    code: string
): string {
    const meaning = getShiftMeaning(code);

    switch (meaning) {
        case "day_evening":
            return "#F4C995";

        case "day_night":
            return "#A9C5E8";

        case "day_rv":
            return "#D9C6EF";

        case "off":
            return "#A8C9A0";

        default:
            return "#BDBDBD";
    }
}
