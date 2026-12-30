import { and, asc, eq, inArray } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { createDb } from "./client.js";
import {
  scheduleRequest,
  scheduleRequestDay,
  shiftReport,
  user,
} from "./schema.js";
import type {
  ScheduleActor,
  ScheduleDay,
  ScheduleRequestRecord,
  ScheduleRequestStatus,
  ScheduleShift,
  ScheduleStore,
} from "./schedule-types.js";

type Database = ReturnType<typeof createDb>;

const approver = alias(user, "approver");
const rejector = alias(user, "rejector");

function isScheduleStatus(value: string): value is ScheduleRequestStatus {
  return value === "requested" || value === "approved" || value === "rejected";
}

function isScheduleShift(value: string): value is ScheduleShift {
  return value === "day" || value === "night";
}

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

function groupRows(
  rows: Array<{
    id: string;
    taxiParkId: string;
    carId: string;
    status: string;
    createdById: string;
    createdByName: string;
    approvedById: string | null;
    approvedByName: string | null;
    rejectedById: string | null;
    rejectedByName: string | null;
    workDate: string;
    shift: string;
  }>,
): ScheduleRequestRecord[] {
  const grouped = new Map<string, ScheduleRequestRecord>();

  for (const row of rows) {
    if (!isScheduleStatus(row.status) || !isScheduleShift(row.shift)) {
      throw new Error("Stored schedule request is invalid");
    }

    let request = grouped.get(row.id);
    if (!request) {
      request = {
        id: row.id,
        taxiParkId: row.taxiParkId,
        carId: row.carId,
        status: row.status,
        createdBy: { id: row.createdById, name: row.createdByName },
        approvedBy:
          row.approvedById && row.approvedByName
            ? { id: row.approvedById, name: row.approvedByName }
            : null,
        rejectedBy:
          row.rejectedById && row.rejectedByName
            ? { id: row.rejectedById, name: row.rejectedByName }
            : null,
        days: [],
        hasReport: false,
      };
      grouped.set(row.id, request);
    }

    request.days.push({ date: row.workDate, shift: row.shift });
  }

  return [...grouped.values()];
}

async function attachReports(db: Database, requests: ScheduleRequestRecord[]): Promise<ScheduleRequestRecord[]> {
  if (requests.length === 0) {
    return requests;
  }

  const carIds = [...new Set(requests.map((request) => request.carId))];
  const rows = await db
    .select({
      carId: shiftReport.carId,
      workDate: shiftReport.workDate,
      shift: shiftReport.shift,
    })
    .from(shiftReport)
    .where(inArray(shiftReport.carId, carIds));
  const reported = new Set(rows.map((row) => `${row.carId}:${row.workDate}:${row.shift}`));

  return requests.map((request) => ({
    ...request,
    hasReport: request.days.some((day) => reported.has(`${request.carId}:${day.date}:${day.shift}`)),
  }));
}

async function requestHasReport(db: Database, request: ScheduleRequestRecord): Promise<boolean> {
  const [withReport] = await attachReports(db, [request]);
  return withReport?.hasReport === true;
}

async function readRequests(
  db: Database,
  taxiParkId: string,
  carId?: string,
): Promise<ScheduleRequestRecord[]> {
  const rows = await db
    .select({
      id: scheduleRequest.id,
      taxiParkId: scheduleRequest.taxiParkId,
      carId: scheduleRequest.carId,
      status: scheduleRequest.status,
      createdById: user.id,
      createdByName: user.name,
      approvedById: approver.id,
      approvedByName: approver.name,
      rejectedById: rejector.id,
      rejectedByName: rejector.name,
      workDate: scheduleRequestDay.workDate,
      shift: scheduleRequestDay.shift,
    })
    .from(scheduleRequest)
    .innerJoin(scheduleRequestDay, eq(scheduleRequestDay.requestId, scheduleRequest.id))
    .innerJoin(user, eq(user.id, scheduleRequest.createdByUserId))
    .leftJoin(approver, eq(approver.id, scheduleRequest.approvedByUserId))
    .leftJoin(rejector, eq(rejector.id, scheduleRequest.rejectedByUserId))
    .where(
      carId
        ? and(eq(scheduleRequest.taxiParkId, taxiParkId), eq(scheduleRequest.carId, carId))
        : eq(scheduleRequest.taxiParkId, taxiParkId),
    )
    .orderBy(asc(scheduleRequest.createdAt), asc(scheduleRequestDay.workDate));

  return attachReports(db, groupRows(rows));
}

export function createDrizzleScheduleStore(db: Database): ScheduleStore {
  return {
    async list(taxiParkId, carId) {
      return readRequests(db, taxiParkId, carId);
    },

    async create(taxiParkId, carId, actor: ScheduleActor, days: ScheduleDay[]) {
      const dates = days.map((day) => day.date);
      const taken = await db
        .select({ workDate: scheduleRequestDay.workDate, shift: scheduleRequestDay.shift })
        .from(scheduleRequestDay)
        .where(
          and(
            eq(scheduleRequestDay.carId, carId),
            eq(scheduleRequestDay.reserved, true),
            inArray(scheduleRequestDay.workDate, dates),
          ),
        );
      const takenSlots = new Set(taken.map((row) => `${row.workDate}:${row.shift}`));

      if (days.some((day) => takenSlots.has(`${day.date}:${day.shift}`))) {
        return "conflict";
      }

      const requestId = crypto.randomUUID();

      try {
        await db.transaction(async (tx) => {
          await tx.insert(scheduleRequest).values({
            id: requestId,
            taxiParkId,
            carId,
            createdByUserId: actor.id,
            status: "requested",
          });
          await tx.insert(scheduleRequestDay).values(
            days.map((day) => ({
              id: crypto.randomUUID(),
              requestId,
              taxiParkId,
              carId,
              workDate: day.date,
              shift: day.shift,
            })),
          );
        });
      } catch (error) {
        if (isUniqueViolation(error)) {
          return "conflict";
        }
        throw error;
      }

      const created = (await readRequests(db, taxiParkId, carId)).find((request) => request.id === requestId);
      if (!created) {
        throw new Error("Schedule request was not stored");
      }

      return created;
    },

    async update(taxiParkId, actor: ScheduleActor, role, requestId: string, days: ScheduleDay[]) {
      const existing = (await readRequests(db, taxiParkId)).find((request) => request.id === requestId);
      if (!existing) {
        return "missing";
      }
      if (role !== "owner" && existing.createdBy.id !== actor.id) {
        return "forbidden";
      }
      if (existing.status !== "requested" && existing.status !== "approved") {
        return "none";
      }
      if (existing.hasReport) {
        return "conflict";
      }

      const nextHasReport = await requestHasReport(db, { ...existing, days });
      if (nextHasReport) {
        return "conflict";
      }

      const dates = days.map((day) => day.date);
      const taken = await db
        .select({
          requestId: scheduleRequestDay.requestId,
          workDate: scheduleRequestDay.workDate,
          shift: scheduleRequestDay.shift,
        })
        .from(scheduleRequestDay)
        .where(
          and(
            eq(scheduleRequestDay.carId, existing.carId),
            eq(scheduleRequestDay.reserved, true),
            inArray(scheduleRequestDay.workDate, dates),
          ),
        );
      const takenSlots = new Set(
        taken
          .filter((row) => row.requestId !== requestId)
          .map((row) => `${row.workDate}:${row.shift}`),
      );

      if (days.some((day) => takenSlots.has(`${day.date}:${day.shift}`))) {
        return "conflict";
      }

      try {
        await db.transaction(async (tx) => {
          await tx
            .update(scheduleRequest)
            .set({
              status: "requested",
              approvedByUserId: null,
              approvedAt: null,
            })
            .where(eq(scheduleRequest.id, requestId));
          await tx.delete(scheduleRequestDay).where(eq(scheduleRequestDay.requestId, requestId));
          await tx.insert(scheduleRequestDay).values(
            days.map((day) => ({
              id: crypto.randomUUID(),
              requestId,
              taxiParkId,
              carId: existing.carId,
              workDate: day.date,
              shift: day.shift,
            })),
          );
        });
      } catch (error) {
        if (isUniqueViolation(error)) {
          return "conflict";
        }
        throw error;
      }

      const updated = (await readRequests(db, taxiParkId, existing.carId)).find((request) => request.id === requestId);
      if (!updated) {
        throw new Error("Schedule request was not stored");
      }

      return updated;
    },

    async approve(taxiParkId, actor: ScheduleActor, requestId: string) {
      const existing = await db
        .select({ id: scheduleRequest.id, status: scheduleRequest.status })
        .from(scheduleRequest)
        .where(
          and(eq(scheduleRequest.id, requestId), eq(scheduleRequest.taxiParkId, taxiParkId)),
        );

      const current = existing[0];
      if (!current) {
        return "missing";
      }
      if (current.status !== "requested") {
        return "none";
      }

      await db
        .update(scheduleRequest)
        .set({
          status: "approved",
          approvedByUserId: actor.id,
          approvedAt: new Date(),
        })
        .where(eq(scheduleRequest.id, requestId));

      const updated = (await readRequests(db, taxiParkId)).find((request) => request.id === requestId);
      if (!updated) {
        return "missing";
      }

      return updated;
    },

    async reject(taxiParkId, actor: ScheduleActor, requestId: string) {
      const existing = await db
        .select({ id: scheduleRequest.id, status: scheduleRequest.status })
        .from(scheduleRequest)
        .where(
          and(eq(scheduleRequest.id, requestId), eq(scheduleRequest.taxiParkId, taxiParkId)),
        );

      const current = existing[0];
      if (!current) {
        return "missing";
      }
      if (current.status === "rejected") {
        return "none";
      }

      await db.transaction(async (tx) => {
        await tx
          .update(scheduleRequest)
          .set({
            status: "rejected",
            rejectedByUserId: actor.id,
            rejectedAt: new Date(),
          })
          .where(eq(scheduleRequest.id, requestId));
        await tx
          .update(scheduleRequestDay)
          .set({ reserved: false })
          .where(eq(scheduleRequestDay.requestId, requestId));
      });

      const updated = (await readRequests(db, taxiParkId)).find((request) => request.id === requestId);
      if (!updated) {
        return "missing";
      }

      return updated;
    },

    async remove(taxiParkId, requestId: string) {
      const existing = (await readRequests(db, taxiParkId)).find((request) => request.id === requestId);
      if (!existing) {
        return "missing";
      }
      if (await requestHasReport(db, existing)) {
        return "conflict";
      }

      await db.delete(scheduleRequest).where(eq(scheduleRequest.id, requestId));
      return "deleted";
    },
  };
}
