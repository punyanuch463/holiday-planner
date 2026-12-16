
"use client";

import { useState } from "react";
import * as XLSX from "xlsx";
import {
    Upload,
    FileSpreadsheet,
    CheckCircle,
    AlertCircle,
} from "lucide-react";

import type { ImportedShift } from "@/types/trip";
import { getShiftMeaning } from "@/lib/shiftImport";

interface ImportShiftProps {
    onImport: (shifts: Omit<
        ImportedShift,
        "id" | "createdAt" | "updatedAt"
    >[]) => Promise<void>;
}

export default function ImportShift({
    onImport,
}: ImportShiftProps) {
    const [file, setFile] = useState<File | null>(null);
    const [preview, setPreview] = useState<
        Omit<ImportedShift, "id" | "createdAt" | "updatedAt">[]
    >([]);
    const [loading, setLoading] = useState(false);
    const [message, setMessage] = useState("");
    const [error, setError] = useState("");

    const handleFileChange = async (
        e: React.ChangeEvent<HTMLInputElement>
    ) => {
        const selectedFile = e.target.files?.[0];

        if (!selectedFile) return;

        setFile(selectedFile);
        setError("");
        setMessage("");
        setPreview([]);

        try {
            const buffer = await selectedFile.arrayBuffer();

            const workbook = XLSX.read(buffer, {
                type: "array",
                cellDates: true,
            });

            const sheet = workbook.Sheets[
                workbook.SheetNames[0]
            ];

            const rows: unknown[][] = XLSX.utils.sheet_to_json(
                sheet,
                {
                    header: 1,
                    raw: false,
                    defval: "",
                }
            );

            // ต้องปรับ index ของคอลัมน์ให้ตรง Excel จริง
            const imported: Omit<
                ImportedShift,
                "id" | "createdAt" | "updatedAt"
            >[] = [];

            rows.slice(1).forEach((row) => {
                const dateValue = row[0];
                const employeeName = String(row[1] ?? "").trim();
                const originalCode = String(row[2] ?? "").trim();

                if (!dateValue || !originalCode) return;

                let date = "";

                if (dateValue instanceof Date) {
                    const year = dateValue.getFullYear();
                    const month = String(
                        dateValue.getMonth() + 1
                    ).padStart(2, "0");
                    const day = String(
                        dateValue.getDate()
                    ).padStart(2, "0");

                    date = `${year}-${month}-${day}`;
                } else {
                    date = String(dateValue).trim();

                    // รองรับ DD/MM/YYYY
                    const match = date.match(
                        /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/
                    );

                    if (match) {
                        const [, d, m, y] = match;
                        date = `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
                    }
                }

                imported.push({
                    date,
                    originalCode,
                    meaning: getShiftMeaning(originalCode),
                    employeeName,
                    sourceFile: selectedFile.name,
                });
            });

            setPreview(imported);

            if (imported.length === 0) {
                setError(
                    "ไม่พบข้อมูลตารางเวร กรุณาตรวจสอบรูปแบบ Excel"
                );
            }
        } catch (err) {
            console.error("Excel import error:", err);
            setError("ไม่สามารถอ่านไฟล์ Excel ได้");
        }
    };

    const handleImport = async () => {
        if (preview.length === 0) return;

        setLoading(true);
        setError("");

        try {
            await onImport(preview);
            setMessage(
                `Import สำเร็จ ${preview.length} รายการ`
            );
            setPreview([]);
            setFile(null);
        } catch (err) {
            console.error("Save imported shifts error:", err);
            setError("บันทึกข้อมูลไม่สำเร็จ");
        } finally {
            setLoading(false);
        }
    };

    return (
        <section className="rounded-3xl border border-[#f3e8e0] bg-white p-5 shadow-sm sm:p-6">
            <div className="mb-4 flex items-center gap-3">
                <div className="rounded-xl bg-[#e8f0e5] p-3">
                    <FileSpreadsheet
                        size={24}
                        className="text-[#78977c]"
                    />
                </div>

                <div>
                    <h2 className="font-bold text-[#604b3e]">
                        Import ตารางเวร
                    </h2>
                    <p className="text-sm text-[#a18b7c]">
                        รองรับไฟล์ Excel (.xlsx, .xls)
                    </p>
                </div>
            </div>

            <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#e5d6ca] bg-[#fffaf6] p-6 transition hover:bg-[#fff3eb]">
                <Upload
                    size={28}
                    className="mb-2 text-[#d69a82]"
                />

                <span className="text-sm font-medium text-[#604b3e]">
                    คลิกเพื่อเลือกไฟล์ Excel
                </span>

                <span className="mt-1 text-xs text-[#a18b7c]">
                    {file ? file.name : "เลือกไฟล์ตารางเวร"}
                </span>

                <input
                    type="file"
                    accept=".xlsx,.xls"
                    onChange={handleFileChange}
                    className="hidden"
                />
            </label>

            {preview.length > 0 && (
                <div className="mt-5">
                    <p className="mb-3 text-sm font-semibold text-[#604b3e]">
                        Preview ({preview.length} รายการ)
                    </p>

                    <div className="max-h-64 overflow-auto rounded-xl border border-[#f3e8e0]">
                        <table className="w-full text-left text-xs sm:text-sm">
                            <thead className="sticky top-0 bg-[#fff7f2] text-[#8b7463]">
                                <tr>
                                    <th className="p-3">วันที่</th>
                                    <th className="p-3">ชื่อ</th>
                                    <th className="p-3">รหัส</th>
                                    <th className="p-3">ความหมาย</th>
                                </tr>
                            </thead>

                            <tbody>
                                {preview.map((item, index) => (
                                    <tr
                                        key={index}
                                        className="border-t border-[#f3e8e0]"
                                    >
                                        <td className="whitespace-nowrap p-3">
                                            {item.date}
                                        </td>

                                        <td className="p-3">
                                            {item.employeeName || "-"}
                                        </td>

                                        <td className="p-3 font-semibold">
                                            {item.originalCode}
                                        </td>

                                        <td className="whitespace-nowrap p-3">
                                            {item.meaning === "unknown"
                                                ? "❔ ยังไม่กำหนด"
                                                : item.meaning === "off"
                                                    ? "🏖️ วันหยุด"
                                                    : item.meaning === "day_evening"
                                                        ? "🌅 เช้า + เย็น"
                                                        : item.meaning === "day_night"
                                                            ? "🌅 เช้า + ดึก"
                                                            : "🌅 เช้า + RV"}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>

                    <button
                        type="button"
                        onClick={handleImport}
                        disabled={loading}
                        className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-[#d69a82] px-4 py-3 font-semibold text-white transition hover:bg-[#c78b73] disabled:opacity-50"
                    >
                        <Upload size={18} />
                        {loading ? "กำลัง Import..." : "ยืนยัน Import"}
                    </button>
                </div>
            )}

            {message && (
                <p className="mt-4 flex items-center gap-2 text-sm text-green-600">
                    <CheckCircle size={16} />
                    {message}
                </p>
            )}

            {error && (
                <p className="mt-4 flex items-center gap-2 text-sm text-red-500">
                    <AlertCircle size={16} />
                    {error}
                </p>
            )}
        </section>
    );
}
