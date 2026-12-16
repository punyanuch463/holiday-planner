"use client";

import { Suspense, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { doc, onSnapshot } from "firebase/firestore";
import { ArrowLeft } from "lucide-react";
import { db } from "@/lib/firebase";
import type { Trip } from "@/types/trip";
import TripForm from "@/components/trips/TripForm";

export default function EditTripPage() {
    return (
        <Suspense
            fallback={
                <main className="min-h-screen bg-[#fff7f2] p-10 text-center text-[#a18b7c]">
                    กำลังโหลดข้อมูลทริป... 🌷
                </main>
            }
        >
            <EditTripContent />
        </Suspense>
    );
}

function EditTripContent() {
    const params = useParams<{ id: string }>();
    const router = useRouter();
    const tripId = params.id;

    const [trip, setTrip] = useState<Trip | null>(null);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState("");

    useEffect(() => {
        if (!tripId) return;

        const unsubscribe = onSnapshot(
            doc(db, "trips", tripId),
            (snapshot) => {
                if (snapshot.exists()) {
                    setTrip({
                        id: snapshot.id,
                        ...snapshot.data(),
                    } as Trip);
                    setLoadError("");
                } else {
                    setTrip(null);
                    setLoadError("ไม่พบข้อมูลทริปนี้");
                }
                setLoading(false);
            },
            (error) => {
                console.error("Load trip for edit error:", error);
                setLoadError("ไม่สามารถโหลดข้อมูลทริปได้ กรุณาตรวจสอบการเชื่อมต่อ");
                setLoading(false);
            }
        );

        return unsubscribe;
    }, [tripId]);

    if (loading) {
        return (
            <main className="min-h-screen bg-[#fff7f2] p-10 text-center text-[#a18b7c]">
                กำลังโหลดข้อมูลทริป... 🌷
            </main>
        );
    }

    if (!trip) {
        return (
            <main className="min-h-screen bg-[#fff7f2] px-4 py-10 text-center text-[#604b3e]">
                <p className="mb-5 text-sm text-[#a18b7c]">
                    {loadError || "ไม่พบข้อมูลทริปนี้"}
                </p>
                <button
                    type="button"
                    onClick={() => router.push("/")}
                    className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-white px-4 text-sm"
                >
                    <ArrowLeft size={18} />
                    กลับหน้าหลัก
                </button>
            </main>
        );
    }

    return <TripForm trip={trip} />;
}
