import {
    collection,
    writeBatch,
    doc,
    serverTimestamp,
    query,
    where,
    getDocs,
    orderBy,
    limit,
    type Query,
} from "firebase/firestore";

import { db } from "@/lib/firebase";
import type { ImportedShift } from "@/types/trip";

const COLLECTION_NAME = "importedShifts";
const BATCH_COLLECTION_NAME = "importedShiftBatches";
const BATCH_LIMIT = 450;

type NewImportedShift = Omit<ImportedShift, "id" | "createdAt" | "updatedAt">;

/** บันทึกการ Import เป็นชุด เพื่อให้ย้อนกลับเฉพาะรอบล่าสุดได้ */
export async function saveImportedShifts(shifts: NewImportedShift[]) {
    if (shifts.length === 0) return null;

    const batchRef = doc(collection(db, BATCH_COLLECTION_NAME));
    const shiftsRef = collection(db, COLLECTION_NAME);

    // เก็บประวัติรอบ Import พร้อมข้อมูลชุดแรกใน transaction แบบ batch
    const firstBatch = writeBatch(db);
    firstBatch.set(batchRef, {
        createdAt: serverTimestamp(),
        count: shifts.length,
        sourceFile: shifts[0]?.sourceFile ?? "ไม่ทราบชื่อไฟล์",
    });

    const firstChunk = shifts.slice(0, BATCH_LIMIT - 1);
    for (const shift of firstChunk) {
        const newDoc = doc(shiftsRef);
        firstBatch.set(newDoc, {
            ...shift,
            originalCode: shift.originalCode.trim(),
            importBatchId: batchRef.id,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
        });
    }
    await firstBatch.commit();

    for (let offset = BATCH_LIMIT - 1; offset < shifts.length; offset += BATCH_LIMIT) {
        const batch = writeBatch(db);
        const chunk = shifts.slice(offset, offset + BATCH_LIMIT);
        for (const shift of chunk) {
            const newDoc = doc(shiftsRef);
            batch.set(newDoc, {
                ...shift,
                originalCode: shift.originalCode.trim(),
                importBatchId: batchRef.id,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
            });
        }
        await batch.commit();
    }

    return batchRef.id;
}

async function deleteQueryInBatches(targetQuery: Query) {
    const snapshot = await getDocs(targetQuery);
    for (let offset = 0; offset < snapshot.docs.length; offset += BATCH_LIMIT) {
        const batch = writeBatch(db);
        snapshot.docs.slice(offset, offset + BATCH_LIMIT).forEach((item) => {
            batch.delete(item.ref);
        });
        await batch.commit();
    }
    return snapshot.size;
}

/** ลบเวร Import เฉพาะวันที่เลือก */
export async function deleteImportedShiftsByDate(date: string) {
    return deleteQueryInBatches(
        query(collection(db, COLLECTION_NAME), where("date", "==", date))
    );
}

/** ยกเลิกการ Import รอบล่าสุด โดยไม่กระทบเวรจากรอบอื่น */
export async function undoLatestImportedShiftBatch() {
    const latestBatchQuery = query(
        collection(db, BATCH_COLLECTION_NAME),
        orderBy("createdAt", "desc"),
        limit(1)
    );
    const latestSnapshot = await getDocs(latestBatchQuery);
    if (latestSnapshot.empty) return 0;

    const latestBatchDoc = latestSnapshot.docs[0];
    const batchId = latestBatchDoc.id;
    const importedQuery = query(
        collection(db, COLLECTION_NAME),
        where("importBatchId", "==", batchId)
    );
    const deletedCount = await deleteQueryInBatches(importedQuery);
    const cleanup = writeBatch(db);
    cleanup.delete(latestBatchDoc.ref);
    await cleanup.commit();
    return deletedCount;
}

/** ลบเวร Import ทั้งหมด รวมประวัติชุด Import */
export async function deleteAllImportedShifts() {
    const deletedShifts = await deleteQueryInBatches(collection(db, COLLECTION_NAME));
    await deleteQueryInBatches(collection(db, BATCH_COLLECTION_NAME));
    return deletedShifts;
}

