import { and, asc, desc, eq } from "drizzle-orm";
import { createDb } from "./client.js";
import { scheduleRequest, scheduleRequestDay, shiftReport, user } from "./schema.js";
import type {
  ShiftReportDraft,
  ShiftReportPhoto,
  ShiftReportRecord,
  ShiftReportShift,
  ShiftReportSlot,
  ShiftReportStore,
  ShiftReportUpdate,
} from "./shift-report-types.js";

type Database = ReturnType<typeof createDb>;

function isUniqueViolation(error: unknown): boolean {
  if (typeof error !== "object" || error === null) {
    return false;
  }

  if ("code" in error && error.code === "23505") {
    return true;
  }

  if ("cause" in error) {
    return isUniqueViolation(error.cause);
  }

  return false;
}

function isShift(value: string): value is ShiftReportShift {
  return value === "day" || value === "night";
}

function recordFromRow(row: {
  id: string;
  carId: string;
  workDate: string;
  shift: string;
  mileageStart: number;
  mileageEnd: number;
  cashless: number;
  cash: number;
  discount: number;
  tip: number;
  wash: number;
  lineTime: number;
  cashStart: number;
  cashEnd: number;
  fuel: number;
  cashTips: number | null;
  shiftTotal: number;
  createdByUserId: string | null;
  driverName: string | null;
  driverImage: string | null;
}): ShiftReportRecord {
  if (!isShift(row.shift)) {
    throw new Error("Stored shift report is invalid");
  }

  return {
    id: row.id,
    carId: row.carId,
    date: row.workDate,
    shift: row.shift,
    mileageStart: row.mileageStart,
    mileageEnd: row.mileageEnd,
    cashless: row.cashless,
    cash: row.cash,
    discount: row.discount,
    tip: row.tip,
    wash: row.wash,
    lineTime: row.lineTime,
    cashStart: row.cashStart,
    cashEnd: row.cashEnd,
    fuel: row.fuel,
    cashTips: row.cashTips,
    shiftTotal: row.shiftTotal,
    createdByUserId: row.createdByUserId,
    driver: {
      name: row.driverName ?? "",
      image: row.driverImage ?? null,
    },
  };
}

const reportColumns = {
  id: shiftReport.id,
  carId: shiftReport.carId,
  workDate: shiftReport.workDate,
  shift: shiftReport.shift,
  mileageStart: shiftReport.mileageStart,
  mileageEnd: shiftReport.mileageEnd,
  cashless: shiftReport.cashless,
  cash: shiftReport.cash,
  discount: shiftReport.discount,
  tip: shiftReport.tip,
  wash: shiftReport.wash,
  lineTime: shiftReport.lineTime,
  cashStart: shiftReport.cashStart,
  cashEnd: shiftReport.cashEnd,
  fuel: shiftReport.fuel,
  cashTips: shiftReport.cashTips,
  shiftTotal: shiftReport.shiftTotal,
  createdByUserId: shiftReport.createdByUserId,
  driverName: user.name,
  driverImage: user.image,
};

async function readReport(
  db: Database,
  taxiParkId: string,
  carId: string,
  date: string,
  shift: ShiftReportShift,
): Promise<ShiftReportRecord | null> {
  const rows = await db
    .select(reportColumns)
    .from(shiftReport)
    .leftJoin(user, eq(shiftReport.createdByUserId, user.id))
    .where(
      and(
        eq(shiftReport.taxiParkId, taxiParkId),
        eq(shiftReport.carId, carId),
        eq(shiftReport.workDate, date),
        eq(shiftReport.shift, shift),
      ),
    )
    .limit(1);

  const row = rows[0];
  return row ? recordFromRow(row) : null;
}

async function readReportById(
  db: Database,
  taxiParkId: string,
  reportId: string,
): Promise<ShiftReportRecord | null> {
  const rows = await db
    .select(reportColumns)
    .from(shiftReport)
    .leftJoin(user, eq(shiftReport.createdByUserId, user.id))
    .where(and(eq(shiftReport.taxiParkId, taxiParkId), eq(shiftReport.id, reportId)))
    .limit(1);

  const row = rows[0];
  return row ? recordFromRow(row) : null;
}

type StoredPhotoRow = {
  photo1: Buffer | null;
  photo1ContentType: string | null;
  photo2: Buffer | null;
  photo2ContentType: string | null;
  photo3: Buffer | null;
  photo3ContentType: string | null;
  photo4: Buffer | null;
  photo4ContentType: string | null;
  photo5: Buffer | null;
  photo5ContentType: string | null;
  photo6: Buffer | null;
  photo6ContentType: string | null;
  photo7: Buffer | null;
  photo7ContentType: string | null;
  photo8: Buffer | null;
  photo8ContentType: string | null;
  photo9: Buffer | null;
  photo9ContentType: string | null;
  photo10: Buffer | null;
  photo10ContentType: string | null;
};

function photoFromRow(row: StoredPhotoRow, slot: ShiftReportSlot): ShiftReportPhoto | null {
  const bytes = row[`photo${slot}`];
  const contentType = row[`photo${slot}ContentType`];
  if (!bytes || !contentType) {
    return null;
  }

  return { contentType, bytes };
}

function optionalPhoto(photos: ShiftReportPhoto[], index: number) {
  const photo = photos[index];
  return {
    bytes: photo?.bytes ?? null,
    contentType: photo?.contentType ?? null,
  };
}

function photoColumns(photos: ShiftReportPhoto[]) {
  const first = optionalPhoto(photos, 0);
  const second = optionalPhoto(photos, 1);
  const third = optionalPhoto(photos, 2);
  const fourth = optionalPhoto(photos, 3);
  const fifth = optionalPhoto(photos, 4);
  const sixth = optionalPhoto(photos, 5);
  const seventh = optionalPhoto(photos, 6);
  const eighth = optionalPhoto(photos, 7);
  const ninth = optionalPhoto(photos, 8);
  const tenth = optionalPhoto(photos, 9);

  return {
    photo1: first.bytes,
    photo1ContentType: first.contentType,
    photo2: second.bytes,
    photo2ContentType: second.contentType,
    photo3: third.bytes,
    photo3ContentType: third.contentType,
    photo4: fourth.bytes,
    photo4ContentType: fourth.contentType,
    photo5: fifth.bytes,
    photo5ContentType: fifth.contentType,
    photo6: sixth.bytes,
    photo6ContentType: sixth.contentType,
    photo7: seventh.bytes,
    photo7ContentType: seventh.contentType,
    photo8: eighth.bytes,
    photo8ContentType: eighth.contentType,
    photo9: ninth.bytes,
    photo9ContentType: ninth.contentType,
    photo10: tenth.bytes,
    photo10ContentType: tenth.contentType,
  };
}

export async function hasApprovedShift(
  db: Database,
  taxiParkId: string,
  carId: string,
  date: string,
  shift: ShiftReportShift,
): Promise<boolean> {
  const rows = await db
    .select({ id: scheduleRequestDay.id })
    .from(scheduleRequestDay)
    .innerJoin(scheduleRequest, eq(scheduleRequest.id, scheduleRequestDay.requestId))
    .where(
      and(
        eq(scheduleRequest.taxiParkId, taxiParkId),
        eq(scheduleRequest.carId, carId),
        eq(scheduleRequest.status, "approved"),
        eq(scheduleRequestDay.workDate, date),
        eq(scheduleRequestDay.shift, shift),
      ),
    )
    .limit(1);

  return rows.length > 0;
}

export function createDrizzleShiftReportStore(db: Database): ShiftReportStore {
  return {
    async create(taxiParkId, draft: ShiftReportDraft) {
      const id = crypto.randomUUID();

      try {
        await db.insert(shiftReport).values({
          id,
          taxiParkId,
          carId: draft.carId,
          workDate: draft.date,
          shift: draft.shift,
          createdByUserId: draft.driver.id,
          mileageStart: draft.mileageStart,
          mileageEnd: draft.mileageEnd,
          cashless: draft.cashless,
          cash: draft.cash,
          discount: draft.discount,
          tip: draft.tip,
          wash: draft.wash,
          lineTime: draft.lineTime,
          cashStart: draft.cashStart,
          cashEnd: draft.cashEnd,
          fuel: draft.fuel,
          cashTips: draft.cashTips,
          shiftTotal: draft.shiftTotal,
          ...photoColumns(draft.photos),
        });
      } catch (error) {
        if (isUniqueViolation(error)) {
          return "conflict";
        }
        throw error;
      }

      const created = await readReport(db, taxiParkId, draft.carId, draft.date, draft.shift);
      if (!created) {
        throw new Error("Shift report was not stored");
      }

      return created;
    },

    async update(taxiParkId, reportId, patch: ShiftReportUpdate) {
      const existing = await readReportById(db, taxiParkId, reportId);
      if (!existing) {
        return null;
      }

      await db
        .update(shiftReport)
        .set({
          mileageStart: patch.mileageStart,
          mileageEnd: patch.mileageEnd,
          cashless: patch.cashless,
          cash: patch.cash,
          discount: patch.discount,
          tip: patch.tip,
          wash: patch.wash,
          lineTime: patch.lineTime,
          cashStart: patch.cashStart,
          cashEnd: patch.cashEnd,
          fuel: patch.fuel,
          cashTips: patch.cashTips,
          shiftTotal: patch.shiftTotal,
          ...photoColumns(patch.photos),
        })
        .where(and(eq(shiftReport.taxiParkId, taxiParkId), eq(shiftReport.id, reportId)));

      return readReportById(db, taxiParkId, reportId);
    },

    async remove(taxiParkId, reportId) {
      const existing = await readReportById(db, taxiParkId, reportId);
      if (!existing) {
        return false;
      }

      await db
        .delete(shiftReport)
        .where(and(eq(shiftReport.taxiParkId, taxiParkId), eq(shiftReport.id, reportId)));

      return true;
    },

    async list(taxiParkId, carId) {
      const rows = await db
        .select(reportColumns)
        .from(shiftReport)
        .leftJoin(user, eq(shiftReport.createdByUserId, user.id))
        .where(and(eq(shiftReport.taxiParkId, taxiParkId), eq(shiftReport.carId, carId)))
        .orderBy(desc(shiftReport.workDate), asc(shiftReport.shift));

      return rows.map((row) => recordFromRow(row));
    },

    readById(taxiParkId, reportId) {
      return readReportById(db, taxiParkId, reportId);
    },

    read(taxiParkId, carId, date, shift) {
      return readReport(db, taxiParkId, carId, date, shift);
    },

    async readPhoto(taxiParkId, reportId, slot) {
      const rows = await db
        .select({
          photo1: shiftReport.photo1,
          photo1ContentType: shiftReport.photo1ContentType,
          photo2: shiftReport.photo2,
          photo2ContentType: shiftReport.photo2ContentType,
          photo3: shiftReport.photo3,
          photo3ContentType: shiftReport.photo3ContentType,
          photo4: shiftReport.photo4,
          photo4ContentType: shiftReport.photo4ContentType,
          photo5: shiftReport.photo5,
          photo5ContentType: shiftReport.photo5ContentType,
          photo6: shiftReport.photo6,
          photo6ContentType: shiftReport.photo6ContentType,
          photo7: shiftReport.photo7,
          photo7ContentType: shiftReport.photo7ContentType,
          photo8: shiftReport.photo8,
          photo8ContentType: shiftReport.photo8ContentType,
          photo9: shiftReport.photo9,
          photo9ContentType: shiftReport.photo9ContentType,
          photo10: shiftReport.photo10,
          photo10ContentType: shiftReport.photo10ContentType,
        })
        .from(shiftReport)
        .where(and(eq(shiftReport.id, reportId), eq(shiftReport.taxiParkId, taxiParkId)))
        .limit(1);

      const row = rows[0];
      if (!row) {
        return "missing";
      }

      return photoFromRow(row, slot) ?? "missing";
    },
  };
}
