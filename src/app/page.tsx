
"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  collection,
  onSnapshot,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  serverTimestamp,
} from "firebase/firestore";
import { onAuthStateChanged, signInAnonymously } from "firebase/auth";
import { db, auth } from "@/lib/firebase";
import type { Trip, Holiday, Shift, ShiftType } from "@/types/trip";

import {
  CalendarDays,
  MapPin,
  Plus,
  Plane,
  Heart,
  Clock,
  X,
  Pencil,
  Trash2,
  ArrowRight,
  ClipboardList,
  CheckCircle2,
} from "lucide-react";

import dynamic from "next/dynamic";

interface WorkOrder {
  id: string;
  date: string;
  title: string;
  description?: string;
  status: "pending" | "in_progress" | "done";
  color?: string;
}


const MonthlyCalendar = dynamic(
  () => import("@/components/calendar/MonthlyCalendar"),
  {
    ssr: false,
    loading: () => (
      <div className="rounded-3xl bg-white/80 p-10 text-center text-[#a18b7c]">
        กำลังโหลดปฏิทิน... 🌷
      </div>
    ),
  }
);

const holidayColors = [
  "#F5A5B8",
  "#A8C9A0",
  "#A9C5E8",
  "#D9C6EF",
  "#F4C995",
];

const shiftOptions: {
  type: ShiftType;
  label: string;
  name: string;
  startTime: string;
  endTime: string;
  endNextDay: boolean;
  color: string;
}[] = [
    {
      type: "morning",
      label: "🌈 เวรเช้า",
      name: "🌈 เวรเช้า",
      startTime: "07:00",
      endTime: "16:00",
      endNextDay: false,
      color: "#91B7A0",
    },
    {
      type: "afternoon",
      label: "☀️ เวรบ่าย",
      name: "☀️ เวรบ่าย",
      startTime: "15:00",
      endTime: "00:00",
      endNextDay: true,
      color: "#F4C995",
    },
    {
      type: "night",
      label: "🌝 เวรดึก",
      name: "🌝 เวรดึก",
      startTime: "23:00",
      endTime: "08:00",
      endNextDay: true,
      color: "#A9C5E8",
    },
    {
      type: "rh",
      label: "✨ RH",
      name: "✨ RH",
      startTime: "08:00",
      endTime: "12:00",
      endNextDay: false,
      color: "#D9C6EF",
    },
    {
      type: "substitute",
      label: "🤍 เวรแทน*",
      name: "🤍 เวรแทน*",
      startTime: "07:00",
      endTime: "16:00",
      endNextDay: false,
      color: "#F5A5B8",
    },
    {
      type: "yp",
      label: "✅ YP (อบรม)",
      name: "✅ YP (อบรม)",
      startTime: "08:00",
      endTime: "12:00",
      endNextDay: false,
      color: "#B5C7A8",
    },
  ];

const substituteOptions = [
  {
    value: "morning",
    label: "เวรเช้า",
    startTime: "07:00",
    endTime: "16:00",
  },
  {
    value: "afternoon",
    label: "เวรบ่าย",
    startTime: "15:00",
    endTime: "00:00",
  },
  {
    value: "night",
    label: "เวรดึก",
    startTime: "23:00",
    endTime: "08:00",
  },
] as const;

type SubstituteShift = "morning" | "afternoon" | "night";

function getLocalDate() {
  const today = new Date();

  return [
    today.getFullYear(),
    String(today.getMonth() + 1).padStart(2, "0"),
    String(today.getDate()).padStart(2, "0"),
  ].join("-");
}

function formatThaiDate(date: string) {
  if (!date) return "";

  return new Date(`${date}T00:00:00`).toLocaleDateString("th-TH", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

function getShiftConfig(type: ShiftType) {
  return shiftOptions.find((item) => item.type === type) ?? shiftOptions[0];
}

function getMinutes(time: string) {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

function getShiftDuration(
  startTime: string,
  endTime: string,
  endNextDay: boolean
) {
  const start = getMinutes(startTime);
  const end = getMinutes(endTime);

  return endNextDay ? end + 1440 - start : end - start;
}

function getSubstituteLabel(note = "") {
  const match = note.match(/แทนเวร: (เช้า|บ่าย|ดึก)/);
  return match?.[1] ?? "เช้า";
}

export default function Home() {
  const router = useRouter();

  // ----------------------------------------
  // ข้อมูลหลัก
  // ----------------------------------------

  const [trips, setTrips] = useState<Trip[]>([]);
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [loading, setLoading] = useState(true);
  const [orders, setOrders] = useState<WorkOrder[]>([]);
  const [showOrderForm, setShowOrderForm] = useState(false);
  const [orderId, setOrderId] = useState<string | null>(null);
  const [orderDate, setOrderDate] = useState("");
  const [orderTitle, setOrderTitle] = useState("");
  const [orderDescription, setOrderDescription] = useState("");
  const [orderStatus, setOrderStatus] = useState<WorkOrder["status"]>("pending");
  const [orderError, setOrderError] = useState("");
  const [savingOrder, setSavingOrder] = useState(false);

  // ----------------------------------------
  // Modal รายละเอียดวันที่
  // ----------------------------------------

  const [selectedDate, setSelectedDate] = useState("");
  const [showDayModal, setShowDayModal] = useState(false);

  // ----------------------------------------
  // Holiday form
  // ----------------------------------------

  const [showHolidayForm, setShowHolidayForm] = useState(false);
  const [holidayId, setHolidayId] = useState<string | null>(null);
  const [holidayName, setHolidayName] = useState("");
  const [holidayColor, setHolidayColor] = useState("#F5A5B8");
  const [savingHoliday, setSavingHoliday] = useState(false);
  const [holidayError, setHolidayError] = useState("");

  // ----------------------------------------
  // Shift form
  // ----------------------------------------

  const [showShiftForm, setShowShiftForm] = useState(false);
  const [shiftId, setShiftId] = useState<string | null>(null);
  const [shiftDate, setShiftDate] = useState("");
  const [shiftType, setShiftType] = useState<ShiftType>("morning");
  const [shiftName, setShiftName] = useState("🌈 เวรเช้า");
  const [shiftStartTime, setShiftStartTime] = useState("07:00");
  const [shiftEndTime, setShiftEndTime] = useState("16:00");
  const [shiftEndNextDay, setShiftEndNextDay] = useState(false);
  const [shiftNote, setShiftNote] = useState("");
  const [coveredShift, setCoveredShift] =
    useState<SubstituteShift>("morning");
  const [shiftColor, setShiftColor] = useState("#91B7A0");
  const [savingShift, setSavingShift] = useState(false);
  const [shiftError, setShiftError] = useState("");
  const [selectedTrip, setSelectedTrip] = useState<Trip | null>(null);
  const [showTripDetailModal, setShowTripDetailModal] = useState(false);
  // ----------------------------------------
  // Delete modal
  // ----------------------------------------

  const [showDeleteModal, setShowDeleteModal] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<{
    id: string;
    name: string;
    type: "holiday" | "trip" | "shift" | "order";
  } | null>(null);

  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  // ----------------------------------------
  // Firebase Authentication + Real-time data
  // ----------------------------------------

  useEffect(() => {
    let unsubscribeTrips: (() => void) | undefined;
    let unsubscribeHolidays: (() => void) | undefined;
    let unsubscribeShifts: (() => void) | undefined;
    let unsubscribeOrders: (() => void) | undefined;

    const unsubscribeAuth = onAuthStateChanged(auth, (user) => {
      if (!user) {
        signInAnonymously(auth).catch((error) => {
          console.error("Authentication error:", error);
          setLoading(false);
        });

        return;
      }

      unsubscribeTrips?.();
      unsubscribeHolidays?.();
      unsubscribeShifts?.();
      unsubscribeOrders?.();

      unsubscribeTrips = onSnapshot(
        collection(db, "trips"),
        (snapshot) => {
          const data = snapshot.docs.map((item) => ({
            id: item.id,
            ...item.data(),
          })) as Trip[];

          setTrips(data);
          setLoading(false);
        },
        (error) => {
          console.error("Load trips error:", error);
          setLoading(false);
        }
      );

      unsubscribeHolidays = onSnapshot(
        collection(db, "holidays"),
        (snapshot) => {
          const data = snapshot.docs.map((item) => ({
            id: item.id,
            ...item.data(),
          })) as Holiday[];

          setHolidays(data);
        },
        (error) => {
          console.error("Load holidays error:", error);
        }
      );

      unsubscribeShifts = onSnapshot(
        collection(db, "shifts"),
        (snapshot) => {
          const data = snapshot.docs.map((item) => ({
            id: item.id,
            ...item.data(),
          })) as Shift[];

          setShifts(data);
        },
        (error) => {
          console.error("Load shifts error:", error);
        }
      );

      unsubscribeOrders = onSnapshot(
        collection(db, "orders"),
        (snapshot) => {
          const data = snapshot.docs.map((item) => ({
            id: item.id,
            ...item.data(),
          })) as WorkOrder[];
          setOrders(data);
        },
        (error) => console.error("Load orders error:", error)
      );
    });

    return () => {
      unsubscribeAuth();
      unsubscribeTrips?.();
      unsubscribeHolidays?.();
      unsubscribeShifts?.();
      unsubscribeOrders?.();
    };
  }, []);

  // ----------------------------------------
  // ข้อมูลของวันที่เลือก
  // ----------------------------------------

  const handleSelectDate = (date: string) => {
    setSelectedDate(date);
    setShowDayModal(true);
  };

  const selectedDayHolidays = holidays.filter(
    (holiday) => holiday.date === selectedDate
  );

  const selectedDayOrders = orders.filter((order) => order.date === selectedDate);

  const selectedDayTrips = trips.filter(
    (trip) =>
      selectedDate >= trip.startDate &&
      selectedDate <= trip.endDate
  );

  const upcomingTrips = [...trips].sort((a, b) =>
    a.startDate.localeCompare(b.startDate)
  );

  // ----------------------------------------
  // Holiday form
  // ----------------------------------------

  const resetHolidayForm = () => {
    setHolidayId(null);
    setHolidayName("");
    setHolidayColor("#F5A5B8");
    setHolidayError("");
  };

  const closeHolidayForm = () => {
    if (savingHoliday) return;

    setShowHolidayForm(false);
    resetHolidayForm();
  };

  const openAddHoliday = (date = getLocalDate()) => {
    setSelectedDate(date);
    resetHolidayForm();
    setShowDayModal(false);
    setShowHolidayForm(true);
  };

  const openEditHoliday = (holiday: Holiday) => {
    setHolidayId(holiday.id);
    setSelectedDate(holiday.date);
    setHolidayName(holiday.name);
    setHolidayColor(holiday.color || "#F5A5B8");
    setHolidayError("");
    setShowDayModal(false);
    setShowHolidayForm(true);
  };

  const handleSaveHoliday = async () => {
    if (!holidayName.trim() || !selectedDate || savingHoliday) return;

    setSavingHoliday(true);
    setHolidayError("");

    try {
      const holidayData = {
        date: selectedDate,
        name: holidayName.trim(),
        color: holidayColor,
        updatedAt: serverTimestamp(),
      };

      if (holidayId) {
        await updateDoc(doc(db, "holidays", holidayId), holidayData);
      } else {
        await addDoc(collection(db, "holidays"), {
          ...holidayData,
          createdAt: serverTimestamp(),
        });
      }

      setShowHolidayForm(false);
      resetHolidayForm();
    } catch (error) {
      console.error("Save holiday error:", error);
      setHolidayError("ไม่สามารถบันทึกวันหยุดได้ กรุณาลองใหม่");
    } finally {
      setSavingHoliday(false);
    }
  };

  // ----------------------------------------
  // Shift form
  // ----------------------------------------

  const resetShiftForm = () => {
    setShiftId(null);
    setShiftDate("");
    setShiftType("morning");
    setShiftName("🌈 เวรเช้า");
    setShiftStartTime("07:00");
    setShiftEndTime("16:00");
    setShiftEndNextDay(false);
    setShiftNote("");
    setCoveredShift("morning");
    setShiftColor("#91B7A0");
    setShiftError("");
  };

  const closeShiftForm = () => {
    if (savingShift) return;

    setShowShiftForm(false);
    resetShiftForm();
  };

  const openAddShift = (date = selectedDate || getLocalDate()) => {
    resetShiftForm();
    setShiftDate(date);
    setShowDayModal(false);
    setShowShiftForm(true);
  };

  const handleShiftTypeChange = (type: ShiftType) => {
    const config = getShiftConfig(type);

    setShiftType(type);
    setShiftName(config.name);
    setShiftStartTime(config.startTime);
    setShiftEndTime(config.endTime);
    setShiftEndNextDay(config.endNextDay);
    setShiftColor(config.color);
    setShiftError("");

    if (type === "substitute") {
      setCoveredShift("morning");
    }
  };

  const handleCoveredShiftChange = (value: SubstituteShift) => {
    setCoveredShift(value);

    const config = substituteOptions.find(
      (item) => item.value === value
    );

    if (config) {
      setShiftStartTime(config.startTime);
      setShiftEndTime(config.endTime);
      setShiftEndNextDay(value !== "morning");
    }
  };

  const openEditShift = (shift: Shift) => {
    setShiftId(shift.id);
    setShiftDate(shift.date);
    setShiftType(shift.type);
    setShiftName(shift.name);
    setShiftStartTime(shift.startTime);
    setShiftEndTime(shift.endTime);
    setShiftEndNextDay(shift.endNextDay);
    setShiftColor(shift.color || getShiftConfig(shift.type).color);

    if (shift.type === "substitute") {
      const label = getSubstituteLabel(shift.note);
      const selected =
        label === "บ่าย"
          ? "afternoon"
          : label === "ดึก"
            ? "night"
            : "morning";

      setCoveredShift(selected);
      setShiftNote(
        (shift.note || "").replace(/^แทนเวร: (เช้า|บ่าย|ดึก)\s*\|?\s*/, "")
      );
    } else {
      setCoveredShift("morning");
      setShiftNote(shift.note || "");
    }

    setShiftError("");
    setShowDayModal(false);
    setShowShiftForm(true);
  };

  const handleSaveShift = async (addAnother = false) => {
    if (!shiftDate) {
      setShiftError("กรุณาเลือกวันที่");
      return;
    }

    if (!shiftName.trim()) {
      setShiftError("กรุณาระบุชื่อเวร");
      return;
    }

    if (!shiftStartTime || !shiftEndTime) {
      setShiftError("กรุณากำหนดเวลาเริ่มต้นและสิ้นสุด");
      return;
    }

    const duration = getShiftDuration(
      shiftStartTime,
      shiftEndTime,
      shiftEndNextDay
    );

    if (duration <= 0) {
      setShiftError("เวลาเลิกงานต้องอยู่หลังเวลาเริ่มงาน");
      return;
    }

    if (shiftType === "rh" && duration !== 240) {
      setShiftError("เวร RH ต้องมีระยะเวลา 4 ชั่วโมงพอดี");
      return;
    }

    if (savingShift) return;

    setSavingShift(true);
    setShiftError("");

    try {
      let finalNote = shiftNote.trim();

      if (shiftType === "substitute") {
        const coveredLabel =
          substituteOptions.find(
            (item) => item.value === coveredShift
          )?.label ?? "เวรเช้า";

        const shortLabel = coveredLabel.replace("เวร", "");

        finalNote = `แทนเวร: ${shortLabel}${finalNote ? ` | ${finalNote}` : ""
          }`;
      }

      const shiftData = {
        date: shiftDate,
        type: shiftType,
        name: shiftName.trim(),
        startTime: shiftStartTime,
        endTime: shiftEndTime,
        endNextDay: shiftEndNextDay,
        note: finalNote,
        color: shiftColor,
        updatedAt: serverTimestamp(),
      };

      if (shiftId) {
        await updateDoc(doc(db, "shifts", shiftId), shiftData);
      } else {
        await addDoc(collection(db, "shifts"), {
          ...shiftData,
          createdAt: serverTimestamp(),
        });
      }

      const savedDate = shiftDate;

      if (addAnother) {
        // ล้างข้อมูลเวรเดิม แต่คงวันที่ไว้
        resetShiftForm();
        setShiftDate(savedDate);
        setShowShiftForm(true);
      } else {
        setShowShiftForm(false);
        resetShiftForm();
      }
    } catch (error) {
      console.error("Save shift error:", error);
      setShiftError("ไม่สามารถบันทึกเวรได้ กรุณาลองใหม่");
    } finally {
      setSavingShift(false);
    }
  };

  // ----------------------------------------
  // Delete modal
  // ----------------------------------------

  const openDeleteModal = (
    id: string,
    name: string,
    type: "holiday" | "trip" | "shift" | "order"
  ) => {
    setDeleteTarget({ id, name, type });
    setDeleteError("");
    setShowDeleteModal(true);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return;

    setDeleting(true);
    setDeleteError("");

    try {
      const collectionName =
        deleteTarget.type === "holiday"
          ? "holidays"
          : deleteTarget.type === "shift"
            ? "shifts"
            : deleteTarget.type === "order"
              ? "orders"
              : "trips";

      await deleteDoc(doc(db, collectionName, deleteTarget.id));

      setShowDeleteModal(false);
      setDeleteTarget(null);
      setDeleteError("");
    } catch (error) {
      console.error("Delete error:", error);
      setDeleteError("ไม่สามารถลบข้อมูลได้ กรุณาลองใหม่อีกครั้ง");
    } finally {
      setDeleting(false);
    }
  };

  const closeDeleteModal = () => {
    if (deleting) return;

    setShowDeleteModal(false);
    setDeleteTarget(null);
    setDeleteError("");
  };


  // ----------------------------------------
  // Work Orders
  // ----------------------------------------
  const openAddOrder = (date = selectedDate || getLocalDate()) => {
    setOrderId(null);
    setOrderDate(date);
    setOrderTitle("");
    setOrderDescription("");
    setOrderStatus("pending");
    setOrderError("");
    setShowDayModal(false);
    setShowOrderForm(true);
  };

  const openEditOrder = (order: WorkOrder) => {
    setOrderId(order.id);
    setOrderDate(order.date);
    setOrderTitle(order.title);
    setOrderDescription(order.description || "");
    setOrderStatus(order.status || "pending");
    setOrderError("");
    setShowDayModal(false);
    setShowOrderForm(true);
  };

  const handleSaveOrder = async () => {
    if (!orderDate || !orderTitle.trim() || savingOrder) {
      setOrderError("กรุณากรอกวันที่และชื่องาน");
      return;
    }
    setSavingOrder(true);
    setOrderError("");
    try {
      const data = {
        date: orderDate,
        title: orderTitle.trim(),
        description: orderDescription.trim(),
        status: orderStatus,
        color: "#9b83bd",
        updatedAt: serverTimestamp(),
      };
      if (orderId) await updateDoc(doc(db, "orders", orderId), data);
      else await addDoc(collection(db, "orders"), { ...data, createdAt: serverTimestamp() });
      setShowOrderForm(false);
    } catch (error) {
      console.error("Save order error:", error);
      setOrderError("บันทึก Order ไม่สำเร็จ กรุณาลองใหม่");
    } finally {
      setSavingOrder(false);
    }
  };

  // ----------------------------------------
  // Trip
  // ----------------------------------------

  const openAddTrip = (date = "") => {
    setShowDayModal(false);

    router.push(
      date
        ? `/trips/new?date=${encodeURIComponent(date)}`
        : "/trips/new"
    );
  };

  const openTripDetail = (tripId: string) => {
    const trip = trips.find((item) => item.id === tripId);

    if (!trip) return;

    setSelectedTrip(trip);
    setShowDayModal(false);
    setShowTripDetailModal(true);
  };
  const closeTripDetail = () => {
    setShowTripDetailModal(false);
    setSelectedTrip(null);
  };
  // ----------------------------------------
  // Render
  // ----------------------------------------

  return (
    <main className="min-h-screen bg-[#fff7f2] px-3 py-5 text-[#604b3e] sm:px-5 sm:py-8 md:px-8">
      <div className="mx-auto max-w-6xl">

        {/* Header */}
        <header className="mb-7 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <Plane className="text-[#d69a82]" size={28} />
              <h1 className="text-2xl font-bold md:text-3xl">
                Holiday Planner (เค้าหยุดวันเสาร์ - อาทิตย์) 
              </h1>
            </div>

            <p className="mt-2 text-sm text-[#a18b7c]">
              วางแผนวันหยุดและออกไปเที่ยวกัน 🌷 
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:flex">
            <button
              type="button"
              onClick={() => openAddHoliday()}
              className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#d69a82] px-3 py-3 text-sm font-semibold text-white shadow-sm hover:bg-[#c4876c] sm:px-5"
            >
              <Plus size={18} />
              วันหยุด
            </button>

            <button
              type="button"
              onClick={() => openAddOrder()}
              className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#9b83bd] px-3 py-3 text-sm font-semibold text-white shadow-sm hover:bg-[#8870aa] sm:px-5"
            >
              <ClipboardList size={18} />
              เพิ่ม Order งาน
            </button>

            <button
              type="button"
              onClick={() => openAddTrip()}
              className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#a99acb] px-3 py-3 text-sm font-semibold text-white shadow-sm hover:bg-[#9584bb] sm:px-5"
            >
              <Plane size={18} />
              เพิ่ม Trip
            </button>
          </div>
        </header>

        {/* Work Orders */}
        <section className="mb-7 rounded-2xl border border-[#eee5f5] bg-white/80 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 font-semibold text-[#6b4e8a]">
                <ClipboardList size={20} /> Order งาน
              </h2>
              <p className="mt-1 text-xs text-[#a18b7c]">บันทึกงานที่ต้องทำ กำหนดวันที่ รายละเอียด และสถานะงานได้เอง</p>
            </div>
            <button type="button" onClick={() => openAddOrder()} className="flex min-h-11 items-center gap-2 rounded-xl bg-[#9b83bd] px-4 py-2 text-sm font-semibold text-white">
              <Plus size={17} /> เพิ่ม Order
            </button>
          </div>
          <p className="mt-3 text-sm text-[#8e7b9d]">มี Order ทั้งหมด {orders.length} รายการ</p>
        </section>

        {/* Summary */}
        <div className="mb-7 grid grid-cols-2 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-4">
          <div className="rounded-2xl border border-white bg-white/80 p-5 shadow-sm">
            <div className="mb-3 flex items-center gap-2 text-sm text-[#a18b7c]">
              <CalendarDays size={18} />
              วันหยุดทั้งหมด
            </div>
            <p className="text-3xl font-bold text-[#d69a82]">
              {holidays.length}
            </p>
            <p className="mt-1 text-xs text-[#b9a394]">
              วันที่วางแผนหยุด
            </p>
          </div>

          <div className="rounded-2xl border border-white bg-white/80 p-5 shadow-sm">
            <div className="mb-3 flex items-center gap-2 text-sm text-[#a18b7c]">
              <ClipboardList size={18} /> Order งาน
            </div>
            <p className="text-3xl font-bold text-[#9b83bd]">{orders.length}</p>
            <p className="mt-1 text-xs text-[#b9a394]">รายการงานที่บันทึกไว้</p>
          </div>

          <div className="rounded-2xl border border-white bg-white/80 p-5 shadow-sm">
            <div className="mb-3 flex items-center gap-2 text-sm text-[#a18b7c]">
              <Plane size={18} />
              ทริปทั้งหมด
            </div>
            <p className="text-3xl font-bold text-[#a99acb]">
              {trips.length}
            </p>
            <p className="mt-1 text-xs text-[#b9a394]">
              ทริปที่วางแผนไว้
            </p>
          </div>

          <div className="rounded-2xl border border-white bg-white/80 p-5 shadow-sm">
            <div className="mb-3 flex items-center gap-2 text-sm text-[#a18b7c]">
              <Heart size={18} />
              สถานที่เที่ยว
            </div>
            <p className="text-3xl font-bold text-[#91b7a0]">
              {trips.reduce(
                (total, trip) => total + (trip.places?.length ?? 0),
                0
              )}
            </p>
            <p className="mt-1 text-xs text-[#b9a394]">
              สถานที่ในแผนเที่ยว
            </p>
          </div>
        </div>

        {/* Calendar */}
        <MonthlyCalendar
          trips={trips}
          holidays={holidays}
          shifts={shifts}
          orders={orders}
          onSelectDate={handleSelectDate}
        />

        {/* Upcoming Trips */}
        <section className="mt-8">
          <div className="mb-5 flex items-center justify-between">
            <h2 className="text-lg font-bold sm:text-xl">
              <Clock
                className="mr-2 inline text-[#d69a82]"
                size={20}
              />
              ทริปที่วางแผนไว้
            </h2>

            <span className="text-sm text-[#b9a394]">
              {trips.length} ทริป
            </span>
          </div>

          {loading ? (
            <p className="rounded-2xl bg-white/80 p-6 text-center text-sm text-[#a18b7c]">
              กำลังโหลดข้อมูล...
            </p>
          ) : upcomingTrips.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#e8d9ce] bg-white/60 p-8 text-center">
              <Plane className="mx-auto mb-3 text-[#c5b2d9]" size={32} />
              <p className="font-medium">
                ยังไม่มีทริปที่วางแผนไว้
              </p>
              <p className="mt-1 text-sm text-[#a18b7c]">
                เริ่มสร้างทริปแรกของคุณได้เลย
              </p>
              <button
                type="button"
                onClick={() => openAddTrip()}
                className="mt-4 rounded-xl bg-[#a99acb] px-5 py-3 text-sm font-semibold text-white"
              >
                <Plus className="mr-1 inline" size={16} />
                สร้างทริป
              </button>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {upcomingTrips.map((trip) => (
                <div
                  key={trip.id}
                  className="rounded-2xl border border-white bg-white/80 p-5 shadow-sm transition hover:shadow-md"
                >
                  <div className="flex items-start justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => openTripDetail(trip.id)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <h3 className="break-words font-semibold">
                        {trip.title}
                      </h3>
                      <p className="mt-2 text-xs text-[#a18b7c]">
                        📅 {trip.startDate} — {trip.endDate}
                      </p>
                    </button>

                    <div className="flex shrink-0 items-center gap-2">
                      <span className="rounded-full bg-[#f8e5dc] p-2 text-[#d69a82]">
                        <Plane size={18} />
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          openDeleteModal(trip.id, trip.title, "trip")
                        }
                        className="flex h-10 w-10 items-center justify-center rounded-xl bg-red-50 text-red-400 transition hover:bg-red-100"
                        aria-label={`ลบทริป ${trip.title}`}
                      >
                        <Trash2 size={17} />
                      </button>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => openTripDetail(trip.id)}
                    className="mt-3 block w-full text-left"
                  >
                    {trip.description && (
                      <p className="line-clamp-2 text-sm text-[#8e7b6d]">
                        {trip.description}
                      </p>
                    )}

                    <div className="mt-3 flex flex-wrap gap-2">
                      {(trip.places ?? []).map((place, index) => (
                        <span
                          key={`${trip.id}-${place}-${index}`}
                          className="flex items-center gap-1 rounded-full bg-[#f5eee8] px-3 py-1 text-xs text-[#a18b7c]"
                        >
                          <MapPin size={12} />
                          {place}
                        </span>
                      ))}
                    </div>

                    <div className="mt-4 flex items-center justify-end gap-1 text-xs text-[#a99acb]">
                      ดูรายละเอียด
                      <ArrowRight size={14} />
                    </div>
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* ================================== */}
        {/* Day Detail Modal */}
        {/* ================================== */}

        {showDayModal && (
          <div
            className="fixed inset-0 z-50 flex items-end justify-center bg-black/30 px-0 backdrop-blur-sm sm:items-center sm:px-4"
            onClick={() => setShowDayModal(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="day-modal-title"
              className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-xl sm:rounded-3xl sm:p-6"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="mb-5 flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm text-[#a18b7c]">
                    รายละเอียดวันที่เลือก
                  </p>
                  <h2
                    id="day-modal-title"
                    className="mt-1 text-lg font-bold sm:text-xl"
                  >
                    {formatThaiDate(selectedDate)}
                  </h2>
                </div>

                <button
                  type="button"
                  onClick={() => setShowDayModal(false)}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#fff7f2] text-[#a18b7c]"
                  aria-label="ปิด"
                >
                  <X size={20} />
                </button>
              </div>



              {/* Work orders */}
              <section className="mb-6">
                <h3 className="mb-3 flex items-center gap-2 font-semibold text-[#80699f]">
                  <ClipboardList size={18} /> Order งาน ({selectedDayOrders.length})
                </h3>
                {selectedDayOrders.length === 0 ? (
                  <p className="rounded-xl bg-[#fffcfa] p-4 text-center text-sm text-[#b9a394]">ยังไม่มี Order ในวันนี้</p>
                ) : (
                  <div className="space-y-2">
                    {selectedDayOrders.map((order) => (
                      <div key={order.id} className="rounded-xl border border-[#eee5f5] bg-[#faf7fd] p-3">
                        <div className="flex items-start gap-2">
                          <div className="min-w-0 flex-1">
                            <p className="font-semibold text-[#604b3e]">{order.title}</p>
                            {order.description && <p className="mt-1 whitespace-pre-wrap text-sm text-[#8e7b9d]">{order.description}</p>}
                            <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-white px-2 py-1 text-xs text-[#80699f]">
                              {order.status === "done" ? "เสร็จแล้ว" : order.status === "in_progress" ? "กำลังทำ" : "รอดำเนินการ"}
                            </span>
                          </div>
                          <button type="button" onClick={() => openEditOrder(order)} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white text-[#8e7b6d]" aria-label="แก้ไข Order"><Pencil size={15} /></button>
                          <button type="button" onClick={() => openDeleteModal(order.id, order.title, "order")} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white text-red-400" aria-label="ลบ Order"><Trash2 size={15} /></button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Holiday list */}
              <section className="mb-6">
                <h3 className="mb-3 flex items-center gap-2 font-semibold text-[#d69a82]">
                  <CalendarDays size={18} />
                  วันหยุด ({selectedDayHolidays.length})
                </h3>

                {selectedDayHolidays.length === 0 ? (
                  <p className="rounded-xl bg-[#fffcfa] p-4 text-center text-sm text-[#b9a394]">
                    ยังไม่มีวันหยุดในวันนี้
                  </p>
                ) : (
                  <div className="space-y-2">
                    {selectedDayHolidays.map((holiday) => (
                      <div
                        key={holiday.id}
                        className="flex items-center gap-3 rounded-xl p-3"
                        style={{
                          backgroundColor: `${holiday.color || "#F5A5B8"}25`,
                        }}
                      >
                        <span
                          className="h-3 w-3 shrink-0 rounded-full"
                          style={{
                            backgroundColor: holiday.color || "#F5A5B8",
                          }}
                        />
                        <span className="min-w-0 flex-1 break-words text-sm font-medium">
                          {holiday.name}
                        </span>
                        <button
                          type="button"
                          onClick={() => openEditHoliday(holiday)}
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white/70 text-[#a18b7c]"
                          aria-label="แก้ไขวันหยุด"
                        >
                          <Pencil size={16} />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            openDeleteModal(
                              holiday.id,
                              holiday.name,
                              "holiday"
                            )
                          }
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white/70 text-red-400 hover:bg-red-50"
                          aria-label="ลบวันหยุด"
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Trip list */}
              <section className="mb-6">
                <h3 className="mb-3 flex items-center gap-2 font-semibold text-[#9b83bd]">
                  <Plane size={18} />
                  ทริปที่เกี่ยวข้อง ({selectedDayTrips.length})
                </h3>

                {selectedDayTrips.length === 0 ? (
                  <p className="rounded-xl bg-[#fffcfa] p-4 text-center text-sm text-[#b9a394]">
                    ยังไม่มีทริปในวันนี้
                  </p>
                ) : (
                  <div className="space-y-2">
                    {selectedDayTrips.map((trip) => (
                      <div
                        key={trip.id}
                        className="rounded-xl bg-[#f5effb] p-4"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <button
                            type="button"
                            onClick={() => openTripDetail(trip.id)}
                            className="min-w-0 flex-1 text-left"
                          >
                            <p className="break-words font-semibold text-[#6b4e8a]">
                              ✈ {trip.title}
                            </p>
                            <p className="mt-2 text-xs text-[#9b83bd]">
                              {trip.startDate} — {trip.endDate}
                            </p>
                          </button>

                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openTripDetail(trip.id)}
                              className="flex h-10 w-10 items-center justify-center rounded-lg bg-white/70 text-[#9b83bd]"
                              aria-label="ดูรายละเอียดทริป"
                            >
                              <ArrowRight size={16} />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                openDeleteModal(
                                  trip.id,
                                  trip.title,
                                  "trip"
                                )
                              }
                              className="flex h-10 w-10 items-center justify-center rounded-lg bg-white/70 text-red-400 hover:bg-red-50"
                              aria-label="ลบทริป"
                            >
                              <Trash2 size={16} />
                            </button>
                          </div>
                        </div>

                        {trip.description && (
                          <p className="mt-2 break-words text-sm text-[#8e7b9d]">
                            {trip.description}
                          </p>
                        )}

                        {(trip.places ?? []).length > 0 && (
                          <div className="mt-3 flex flex-wrap gap-2">
                            {trip.places.map((place, index) => (
                              <span
                                key={`${trip.id}-${place}-${index}`}
                                className="rounded-full bg-white px-3 py-1 text-xs text-[#9b83bd]"
                              >
                                📍 {place}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Add buttons */}
              <div className="grid grid-cols-1 gap-3">
                <button
                  type="button"
                  onClick={() => openAddOrder(selectedDate)}
                  className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#9b83bd] px-4 py-3 text-sm font-semibold text-white"
                >
                  <ClipboardList size={18} /> เพิ่ม Order งาน
                </button>

                <button
                  type="button"
                  onClick={() => openAddHoliday(selectedDate)}
                  className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#d69a82] px-4 py-3 text-sm font-semibold text-white"
                >
                  <Plus size={18} />
                  เพิ่มวันหยุด
                </button>

                <button
                  type="button"
                  onClick={() => openAddTrip(selectedDate)}
                  className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#a99acb] px-4 py-3 text-sm font-semibold text-white"
                >
                  <Plane size={18} />
                  เพิ่มทริป
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Add / Edit Work Order Modal */}
        {showOrderForm && (
          <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/30 px-0 backdrop-blur-sm sm:items-center sm:px-4" onClick={() => !savingOrder && setShowOrderForm(false)}>
            <div role="dialog" aria-modal="true" aria-labelledby="order-form-title" className="w-full max-w-md rounded-t-3xl bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-xl sm:rounded-3xl sm:p-6" onClick={(e) => e.stopPropagation()}>
              <div className="mb-5 flex items-center justify-between">
                <h2 id="order-form-title" className="text-xl font-bold text-[#6b4e8a]">{orderId ? "แก้ไข Order งาน" : "เพิ่ม Order งาน"}</h2>
                <button type="button" onClick={() => setShowOrderForm(false)} className="flex h-10 w-10 items-center justify-center rounded-full bg-[#fff7f2]"><X size={20} /></button>
              </div>
              <label className="mb-2 block text-sm font-medium">วันที่</label>
              <input type="date" value={orderDate} onChange={(e) => setOrderDate(e.target.value)} className="mb-4 min-h-12 w-full rounded-xl border border-[#f0e3d9] bg-[#fffcfa] px-4" />
              <label className="mb-2 block text-sm font-medium">ชื่องาน / Order</label>
              <input type="text" value={orderTitle} onChange={(e) => setOrderTitle(e.target.value)} placeholder="เช่น ตรวจสอบเอกสาร, ส่งรายงาน" className="mb-4 min-h-12 w-full rounded-xl border border-[#f0e3d9] bg-[#fffcfa] px-4" />
              <label className="mb-2 block text-sm font-medium">รายละเอียด</label>
              <textarea rows={3} value={orderDescription} onChange={(e) => setOrderDescription(e.target.value)} placeholder="รายละเอียดเพิ่มเติม (ถ้ามี)" className="mb-4 w-full rounded-xl border border-[#f0e3d9] bg-[#fffcfa] px-4 py-3" />
              <label className="mb-2 block text-sm font-medium">สถานะงาน</label>
              <select value={orderStatus} onChange={(e) => setOrderStatus(e.target.value as WorkOrder["status"])} className="mb-4 min-h-12 w-full rounded-xl border border-[#f0e3d9] bg-[#fffcfa] px-4">
                <option value="pending">รอดำเนินการ</option><option value="in_progress">กำลังทำ</option><option value="done">เสร็จแล้ว</option>
              </select>
              {orderError && <p className="mb-3 rounded-xl bg-red-50 p-3 text-sm text-red-600">{orderError}</p>}
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => setShowOrderForm(false)} disabled={savingOrder} className="min-h-12 rounded-xl border border-[#f0e3d9] px-4">ยกเลิก</button>
                <button type="button" onClick={handleSaveOrder} disabled={savingOrder} className="min-h-12 rounded-xl bg-[#9b83bd] px-4 font-semibold text-white disabled:opacity-50">{savingOrder ? "กำลังบันทึก..." : "บันทึก Order"}</button>
              </div>
            </div>
          </div>
        )}

        {/* ================================== */}
        {/* Add / Edit Shift Modal */}
        {/* ================================== */}

        {showShiftForm && (
          <div
            className="fixed inset-0 z-[65] flex items-end justify-center bg-black/30 px-0 backdrop-blur-sm sm:items-center sm:px-4"
            onClick={closeShiftForm}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="shift-form-title"
              className="max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-xl sm:rounded-3xl sm:p-6"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="mb-5 flex items-center justify-between">
                <h2 id="shift-form-title" className="text-xl font-bold">
                  ✏️ แก้ไขเวร
                </h2>
                <button
                  type="button"
                  onClick={closeShiftForm}
                  disabled={savingShift}
                  className="flex h-10 w-10 items-center justify-center rounded-full bg-[#fff7f2] disabled:opacity-40"
                  aria-label="ปิด"
                >
                  <X size={20} />
                </button>
              </div>

              <label className="mb-2 block text-sm font-medium">
                วันที่
              </label>
              <input
                type="date"
                value={shiftDate}
                onChange={(e) => setShiftDate(e.target.value)}
                className="mb-5 min-h-12 w-full rounded-xl border border-[#f0e3d9] bg-[#fffcfa] px-4 py-3 outline-none focus:border-[#91B7A0]"
              />

              <label className="mb-2 block text-sm font-medium">
                ประเภทเวร
              </label>
              <div className="mb-5 grid grid-cols-2 gap-2">
                {shiftOptions.map((option) => (
                  <button
                    key={option.type}
                    type="button"
                    onClick={() => handleShiftTypeChange(option.type)}
                    className={`min-h-11 rounded-xl border px-3 py-2 text-sm font-medium transition ${shiftType === option.type
                      ? "border-[#91B7A0] bg-[#edf5ef] text-[#547d62]"
                      : "border-[#f0e3d9] bg-[#fffcfa] text-[#8e7b6d]"
                      }`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>

              {shiftType === "substitute" && (
                <>
                  <label className="mb-2 block text-sm font-medium">
                    ไปแทนเวรประเภทใด
                  </label>
                  <select
                    value={coveredShift}
                    onChange={(e) =>
                      handleCoveredShiftChange(
                        e.target.value as SubstituteShift
                      )
                    }
                    className="mb-5 min-h-12 w-full rounded-xl border border-[#f0e3d9] bg-[#fffcfa] px-4 py-3 outline-none focus:border-[#91B7A0]"
                  >
                    {substituteOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                  <p className="mb-4 rounded-xl bg-[#fff7f2] p-3 text-xs leading-5 text-[#a18b7c]">
                    ระบบจะกำหนดเวลาให้ตรงกับเวรที่ไปแทน
                    เช่น แทนเวรบ่ายจะเป็น 15:00–00:00
                  </p>
                </>
              )}

              <label className="mb-2 block text-sm font-medium">
                ชื่อเวร
              </label>
              <input
                type="text"
                value={shiftName}
                onChange={(e) => setShiftName(e.target.value)}
                placeholder="ระบุชื่อเวร"
                className="mb-5 min-h-12 w-full rounded-xl border border-[#f0e3d9] bg-[#fffcfa] px-4 py-3 outline-none focus:border-[#91B7A0]"
              />

              <div className="mb-4 grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-2 block text-sm font-medium">
                    เวลาเริ่ม
                  </label>
                  <input
                    type="time"
                    value={shiftStartTime}
                    onChange={(e) => setShiftStartTime(e.target.value)}
                    className="min-h-12 w-full rounded-xl border border-[#f0e3d9] bg-[#fffcfa] px-3 py-3 outline-none focus:border-[#91B7A0]"
                  />
                </div>
                <div>
                  <label className="mb-2 block text-sm font-medium">
                    เวลาเลิก
                  </label>
                  <input
                    type="time"
                    value={shiftEndTime}
                    onChange={(e) => setShiftEndTime(e.target.value)}
                    className="min-h-12 w-full rounded-xl border border-[#f0e3d9] bg-[#fffcfa] px-3 py-3 outline-none focus:border-[#91B7A0]"
                  />
                </div>
              </div>

              <label className="mb-2 flex items-center gap-2 rounded-xl bg-[#fffcfa] p-3 text-sm">
                <input
                  type="checkbox"
                  checked={shiftEndNextDay}
                  onChange={(e) => setShiftEndNextDay(e.target.checked)}
                  className="h-4 w-4 accent-[#91B7A0]"
                />
                เวลาเลิกงานเป็นวันถัดไป
              </label>

              {shiftType === "rh" && (
                <p className="mb-4 rounded-xl bg-[#f5effb] p-3 text-xs leading-5 text-[#8e7b9d]">
                  RH สามารถกำหนดเวลาเองได้ แต่ต้องมีระยะเวลารวม 4 ชั่วโมงพอดี
                </p>
              )}

              {shiftType === "yp" && (
                <p className="mb-4 rounded-xl bg-[#edf5ef] p-3 text-xs leading-5 text-[#6f9479]">
                  YP คือเวลาอบรม 08:00–12:00 สามารถเลือกวันที่เข้าร่วมได้
                </p>
              )}

              <label className="mb-2 mt-5 block text-sm font-medium">
                หมายเหตุ (ถ้ามี)
              </label>
              <textarea
                value={shiftNote}
                onChange={(e) => setShiftNote(e.target.value)}
                rows={3}
                placeholder={
                  shiftType === "substitute"
                    ? "ระบุชื่อคนที่ไปแทน หรือรายละเอียดเพิ่มเติม"
                    : "รายละเอียดเพิ่มเติม"
                }
                className="mb-5 w-full rounded-xl border border-[#f0e3d9] bg-[#fffcfa] px-4 py-3 outline-none focus:border-[#91B7A0]"
              />

              {shiftError && (
                <p className="mb-4 rounded-xl bg-red-50 p-3 text-sm text-red-500">
                  {shiftError}
                </p>
              )}

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <button
                  type="button"
                  onClick={closeShiftForm}
                  disabled={savingShift}
                  className="min-h-12 rounded-xl border border-[#f0e3d9] px-3 py-3 text-sm font-medium text-[#a18b7c] disabled:opacity-40"
                >
                  ยกเลิก
                </button>

                <button
                  type="button"
                  onClick={() => handleSaveShift(false)}
                  disabled={savingShift}
                  className="min-h-12 rounded-xl bg-[#91B7A0] px-3 py-3 text-sm font-semibold text-white disabled:opacity-40"
                >
                  {savingShift
                    ? "กำลังบันทึก..."
                    : "บันทึกการแก้ไข"}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ================================== */}
        {/* Add / Edit Holiday Modal */}
        {/* ================================== */}

        {showHolidayForm && (
          <div
            className="fixed inset-0 z-[60] flex items-end justify-center bg-black/30 px-0 backdrop-blur-sm sm:items-center sm:px-4"
            onClick={closeHolidayForm}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="holiday-form-title"
              className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-xl sm:rounded-3xl sm:p-6"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="mb-5 flex items-center justify-between">
                <h2 id="holiday-form-title" className="text-xl font-bold">
                  {holidayId ? "✏️ แก้ไขวันหยุด" : " เพิ่มวันหยุด"}
                </h2>
                <button
                  type="button"
                  onClick={closeHolidayForm}
                  disabled={savingHoliday}
                  className="flex h-10 w-10 items-center justify-center rounded-full bg-[#fff7f2] disabled:opacity-40"
                  aria-label="ปิด"
                >
                  <X size={20} />
                </button>
              </div>

              <label className="mb-2 block text-sm font-medium">
                วันที่
              </label>
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="mb-5 min-h-12 w-full rounded-xl border border-[#f0e3d9] bg-[#fffcfa] px-4 py-3 outline-none focus:border-[#d69a82]"
              />

              <label className="mb-2 block text-sm font-medium">
                ชื่อวันหยุด
              </label>
              <input
                type="text"
                placeholder="เช่น ลาพักร้อน / วันหยุดส่วนตัว"
                value={holidayName}
                onChange={(e) => setHolidayName(e.target.value)}
                className="mb-5 min-h-12 w-full rounded-xl border border-[#f0e3d9] bg-[#fffcfa] px-4 py-3 outline-none focus:border-[#d69a82]"
              />

              <label className="mb-3 block text-sm font-medium">
                สีของวันหยุด
              </label>
              <div className="mb-7 flex flex-wrap gap-4">
                {holidayColors.map((color) => (
                  <button
                    key={color}
                    type="button"
                    onClick={() => setHolidayColor(color)}
                    aria-label={`เลือกสี ${color}`}
                    aria-pressed={holidayColor === color}
                    className={`h-10 w-10 rounded-full ${holidayColor === color
                      ? "ring-2 ring-[#8e7b6d] ring-offset-2"
                      : ""
                      }`}
                    style={{ backgroundColor: color }}
                  />
                ))}
              </div>

              {holidayError && (
                <p className="mb-4 rounded-xl bg-red-50 p-3 text-sm text-red-500">
                  {holidayError}
                </p>
              )}

              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={closeHolidayForm}
                  disabled={savingHoliday}
                  className="min-h-12 flex-1 rounded-xl border border-[#f0e3d9] py-3 text-sm font-medium text-[#a18b7c] disabled:opacity-40"
                >
                  ยกเลิก
                </button>
                <button
                  type="button"
                  onClick={handleSaveHoliday}
                  disabled={
                    !holidayName.trim() || !selectedDate || savingHoliday
                  }
                  className="min-h-12 flex-1 rounded-xl bg-[#d69a82] py-3 text-sm font-semibold text-white disabled:opacity-40"
                >
                  {savingHoliday
                    ? "กำลังบันทึก..."
                    : holidayId
                      ? "บันทึกการแก้ไข"
                      : "บันทึกวันหยุด"}
                </button>
              </div>
            </div>
          </div>
        )}
        {/* ================================== */}
        {/* Trip Detail Modal */}
        {/* ================================== */}

        {showTripDetailModal && selectedTrip && (
          <div
            className="fixed inset-0 z-[75] flex items-end justify-center bg-black/30 px-0 backdrop-blur-sm sm:items-center sm:px-4"
            onClick={closeTripDetail}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="trip-detail-title"
              className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-xl sm:rounded-3xl sm:p-6"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header */}
              <div className="mb-6 flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm text-[#a18b7c]">
                    ✈️ TRIP DETAILS
                  </p>

                  <h2
                    id="trip-detail-title"
                    className="mt-2 break-words text-xl font-bold text-[#604b3e]"
                  >
                    {selectedTrip.title}
                  </h2>
                </div>

                <button
                  type="button"
                  onClick={closeTripDetail}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#fff7f2] text-[#a18b7c]"
                  aria-label="ปิด"
                >
                  <X size={20} />
                </button>
              </div>

              {/* วันที่ */}
              <div className="mb-4 rounded-2xl bg-[#f5effb] p-4">
                <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-[#9b83bd]">
                  <CalendarDays size={18} />
                  วันที่เดินทาง
                </div>

                <p className="text-sm text-[#604b3e]">
                  {selectedTrip.startDate}
                  {" — "}
                  {selectedTrip.endDate}
                </p>
              </div>

              {/* รายละเอียด */}
              <div className="mb-4">
                <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-[#604b3e]">
                  <Heart size={17} className="text-[#d69a82]" />
                  รายละเอียดทริป
                </h3>

                <div className="min-h-20 whitespace-pre-wrap break-words rounded-2xl bg-[#fffcfa] p-4 text-sm leading-6 text-[#8e7b6d]">
                  {selectedTrip.description || "ไม่มีรายละเอียดเพิ่มเติม"}
                </div>
              </div>

              {/* สถานที่ */}
              <div className="mb-6">
                <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-[#604b3e]">
                  <MapPin size={17} className="text-[#d69a82]" />
                  สถานที่เที่ยว ({selectedTrip.places?.length ?? 0})
                </h3>

                {(selectedTrip.places ?? []).length === 0 ? (
                  <p className="rounded-xl bg-[#fffcfa] p-4 text-center text-sm text-[#b9a394]">
                    ยังไม่มีสถานที่เที่ยว
                  </p>
                ) : (
                  <div className="space-y-2">
                    {selectedTrip.places.map((place, index) => (
                      <div
                        key={`${selectedTrip.id}-${place}-${index}`}
                        className="flex items-center gap-3 rounded-xl bg-[#f5effb] p-3"
                      >
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-sm font-semibold text-[#9b83bd]">
                          {index + 1}
                        </span>

                        <span className="break-words text-sm text-[#604b3e]">
                          {place}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* ปุ่ม */}
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={closeTripDetail}
                  className="flex min-h-12 items-center justify-center rounded-xl border border-[#f0e3d9] px-3 py-3 text-sm font-medium text-[#a18b7c]"
                >
                  ปิด
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const tripId = selectedTrip.id;
                    closeTripDetail();
                    router.push(`/trips/${tripId}/edit`);
                  }}
                  className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#a99acb] px-3 py-3 text-sm font-semibold text-white"
                >
                  <Pencil size={16} />
                  แก้ไข Trip
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  const trip = selectedTrip;
                  closeTripDetail();
                  openDeleteModal(trip.id, trip.title, "trip");
                }}
                className="mt-3 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-red-50 py-3 text-sm font-medium text-red-400 hover:bg-red-100"
              >
                <Trash2 size={16} />
                ลบทริปนี้
              </button>
            </div>
          </div>
        )}
        {/* ================================== */}
        {/* Delete Confirmation Modal */}
        {/* ================================== */}

        {showDeleteModal && deleteTarget && (
          <div
            className="fixed inset-0 z-[70] flex items-end justify-center bg-black/40 px-0 backdrop-blur-sm sm:items-center sm:px-4"
            onClick={closeDeleteModal}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="delete-modal-title"
              className="w-full max-w-md rounded-t-3xl bg-white p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] shadow-2xl sm:rounded-3xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="mb-5 flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-red-50 text-red-400">
                    <Trash2 size={22} />
                  </div>
                  <div>
                    <h2 id="delete-modal-title" className="text-lg font-bold">
                      ยืนยันการลบ
                    </h2>
                    <p className="mt-1 text-sm text-[#a18b7c]">
                      {deleteTarget.type === "holiday"
                        ? "ลบวันหยุดนี้ออกจากปฏิทิน"
                        : deleteTarget.type === "shift"
                          ? "ลบเวรนี้ออกจากปฏิทิน"
                          : deleteTarget.type === "order"
                          ? "ลบ Order งานนี้ออกจากรายการ"
                          : "ลบทริปนี้ออกจากรายการ"}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={closeDeleteModal}
                  disabled={deleting}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#fff7f2] text-[#a18b7c] disabled:opacity-40"
                  aria-label="ปิด"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="mb-5 rounded-xl bg-[#fff7f2] p-4">
                <p className="text-xs text-[#a18b7c]">
                  รายการที่ต้องการลบ
                </p>
                <p className="mt-1 break-words font-semibold text-[#604b3e]">
                  {deleteTarget.name}
                </p>
              </div>

              <p className="mb-5 text-sm leading-6 text-[#8e7b6d]">
                คุณต้องการลบรายการนี้ใช่หรือไม่?
                <br />
                <span className="text-red-400">
                  การลบข้อมูลนี้ไม่สามารถย้อนกลับได้
                </span>
              </p>

              {deleteError && (
                <p className="mb-4 rounded-xl bg-red-50 p-3 text-sm text-red-500">
                  {deleteError}
                </p>
              )}

              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={closeDeleteModal}
                  disabled={deleting}
                  className="min-h-12 rounded-xl border border-[#f0e3d9] px-4 py-3 text-sm font-semibold text-[#a18b7c] disabled:opacity-40"
                >
                  ยกเลิก
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDelete}
                  disabled={deleting}
                  className="min-h-12 rounded-xl bg-red-400 px-4 py-3 text-sm font-semibold text-white transition hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {deleting ? "กำลังลบ..." : "ยืนยันการลบ"}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </main>
  );



}
