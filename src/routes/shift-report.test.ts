import { OpenAPIHono } from "@hono/zod-openapi";
import { describe, expect, it } from "vitest";
import type {
  ShiftReportDraft,
  ShiftReportPhoto,
  ShiftReportRecord,
  ShiftReportShift,
  ShiftReportSlot,
  ShiftReportStore,
  ShiftReportUpdate,
} from "../db/shift-report-types.js";
import {
  createShiftReportRoute,
  shiftReportByIdPath,
  shiftReportPhotoPath,
  shiftReportSchema,
  shiftReportsPath,
} from "./shift-report.js";

type ParkMembership = {
  taxiParkId: string;
  role: "owner" | "worker";
};

type KnownCar = {
  id: string;
  taxiParkId: string;
};

type ShiftInput = {
  taxiParkId: string;
  carId: string;
  date: string;
  shift: ShiftReportShift;
  status: "requested" | "approved" | "rejected";
};

type StoredReport = ShiftReportRecord & {
  taxiParkId: string;
  photos: ShiftReportPhoto[];
};

const pngBase64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const pngBytes = Buffer.from(pngBase64, "base64");

const parkId = "park-1";
const otherParkId = "park-2";
const carId = "car-1";
const secondCarId = "car-2";
const foreignCarId = "car-other";
const todayKey = "2026-11-25";
const yesterdayKey = "2026-11-24";
const tomorrowKey = "2026-11-26";

const owner = { id: "user-anna", name: "Анна" };
const worker = { id: "user-boris", name: "Борис" };

const knownCars: KnownCar[] = [
  { id: carId, taxiParkId: parkId },
  { id: secondCarId, taxiParkId: parkId },
  { id: foreignCarId, taxiParkId: otherParkId },
];

const enteredNumbers = {
  mileageStart: -1.5,
  mileageEnd: 180.25,
  cashless: 10,
  cash: 20,
  discount: 1,
  tip: 2,
  wash: 3,
  lineTime: 8.5,
  cashStart: 50,
  cashEnd: 70,
  fuel: 12,
  cashTips: 4,
  shiftTotal: 7,
};

function photoFile() {
  return { contentType: "image/png", data: pngBase64 };
}

function reportBody(
  overrides: {
    carId?: string;
    date?: string;
    shift?: ShiftReportShift;
    mileageStart?: number | null;
    photos?: Array<{ contentType: string; data: string }>;
  } = {},
) {
  const body: Record<string, unknown> = {
    carId,
    date: todayKey,
    shift: "day",
    ...enteredNumbers,
    photos: [photoFile(), photoFile(), photoFile(), photoFile()],
  };

  if ("mileageStart" in overrides) {
    body.mileageStart = overrides.mileageStart;
  }
  if (overrides.carId) {
    body.carId = overrides.carId;
  }
  if (overrides.date) {
    body.date = overrides.date;
  }
  if (overrides.shift) {
    body.shift = overrides.shift;
  }
  if ("photos" in overrides) {
    body.photos = overrides.photos;
  }

  return body;
}

function zeroNumbers() {
  return {
    mileageStart: 0,
    mileageEnd: 0,
    cashless: 0,
    cash: 0,
    discount: 0,
    tip: 0,
    wash: 0,
    lineTime: 0,
    cashStart: 0,
    cashEnd: 0,
    fuel: 0,
    cashTips: 0,
    shiftTotal: 0,
  };
}

function publicReport(report: StoredReport): ShiftReportRecord {
  return {
    id: report.id,
    carId: report.carId,
    date: report.date,
    shift: report.shift,
    mileageStart: report.mileageStart,
    mileageEnd: report.mileageEnd,
    cashless: report.cashless,
    cash: report.cash,
    discount: report.discount,
    tip: report.tip,
    wash: report.wash,
    lineTime: report.lineTime,
    cashStart: report.cashStart,
    cashEnd: report.cashEnd,
    fuel: report.fuel,
    cashTips: report.cashTips,
    shiftTotal: report.shiftTotal,
    createdByUserId: report.createdByUserId,
    driver: report.driver,
  };
}

function createMemoryStore() {
  const reports: StoredReport[] = [];
  const calls = { create: 0, update: 0, remove: 0, read: 0, readPhoto: 0, list: 0, readById: 0 };

  const store: ShiftReportStore = {
    async create(taxiParkId, draft: ShiftReportDraft) {
      calls.create += 1;
      const existing = reports.find(
        (report) =>
          report.taxiParkId === taxiParkId &&
          report.carId === draft.carId &&
          report.date === draft.date &&
          report.shift === draft.shift,
      );
      if (existing) {
        return "conflict";
      }

      const report: StoredReport = {
        id: `report-${reports.length + 1}`,
        taxiParkId,
        carId: draft.carId,
        date: draft.date,
        shift: draft.shift,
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
        createdByUserId: draft.driver.id,
        driver: { name: draft.driver.name, image: draft.driver.image },
        photos: draft.photos.map((item) => ({
          contentType: item.contentType,
          bytes: Buffer.from(item.bytes),
        })),
      };
      reports.push(report);
      return publicReport(report);
    },
    async update(taxiParkId, reportId, patch: ShiftReportUpdate) {
      calls.update += 1;
      const report = reports.find((item) => item.taxiParkId === taxiParkId && item.id === reportId);
      if (!report) {
        return null;
      }

      report.mileageStart = patch.mileageStart;
      report.mileageEnd = patch.mileageEnd;
      report.cashless = patch.cashless;
      report.cash = patch.cash;
      report.discount = patch.discount;
      report.tip = patch.tip;
      report.wash = patch.wash;
      report.lineTime = patch.lineTime;
      report.cashStart = patch.cashStart;
      report.cashEnd = patch.cashEnd;
      report.fuel = patch.fuel;
      report.cashTips = patch.cashTips;
      report.shiftTotal = patch.shiftTotal;
      report.photos = patch.photos.map((item) => ({
        contentType: item.contentType,
        bytes: Buffer.from(item.bytes),
      }));
      return publicReport(report);
    },
    async remove(taxiParkId, reportId) {
      calls.remove += 1;
      const index = reports.findIndex((item) => item.taxiParkId === taxiParkId && item.id === reportId);
      if (index < 0) {
        return false;
      }

      reports.splice(index, 1);
      return true;
    },
    async list(taxiParkId, requestCarId) {
      calls.list += 1;
      return reports
        .filter((item) => item.taxiParkId === taxiParkId && item.carId === requestCarId)
        .sort((left, right) => {
          if (left.date !== right.date) {
            return right.date.localeCompare(left.date);
          }
          return left.shift.localeCompare(right.shift);
        })
        .map(publicReport);
    },
    async readById(taxiParkId, reportId) {
      calls.readById += 1;
      const report = reports.find((item) => item.taxiParkId === taxiParkId && item.id === reportId);
      return report ? publicReport(report) : null;
    },
    async read(taxiParkId, requestCarId, date, shift) {
      calls.read += 1;
      const report = reports.find(
        (item) =>
          item.taxiParkId === taxiParkId &&
          item.carId === requestCarId &&
          item.date === date &&
          item.shift === shift,
      );
      return report ? publicReport(report) : null;
    },
    async readPhoto(taxiParkId, reportId, slot: ShiftReportSlot) {
      calls.readPhoto += 1;
      const report = reports.find((item) => item.id === reportId && item.taxiParkId === taxiParkId);
      if (!report) {
        return "missing";
      }

      const photo = report.photos[slot - 1];
      if (!photo) {
        return "missing";
      }

      return { contentType: photo.contentType, bytes: Buffer.from(photo.bytes) };
    },
  };

  return { store, calls, reports };
}

function createApp(store: ShiftReportStore, shifts: ShiftInput[]) {
  const app = new OpenAPIHono();
  app.route(
    "/api",
    createShiftReportRoute({
      store,
      findCar: async (taxiParkId, id) => {
        const car = knownCars.find((item) => item.id === id && item.taxiParkId === taxiParkId);
        return car ? { id: car.id } : null;
      },
      hasApprovedShift: async (taxiParkId, id, date, shift) =>
        shifts.some(
          (item) =>
            item.taxiParkId === taxiParkId &&
            item.carId === id &&
            item.date === date &&
            item.shift === shift &&
            item.status === "approved",
        ),
      getSession: async (headers) => {
        const id = headers.get("x-user-id");
        const name = headers.get("x-user-name");
        if (!id || !name) {
          return null;
        }

        return { id, name: decodeURIComponent(name), image: null };
      },
      getMembership: async (headers) => {
        const taxiParkId = headers.get("x-park-id");
        const role = headers.get("x-park-role");
        if (!taxiParkId || (role !== "owner" && role !== "worker")) {
          return null;
        }

        return { taxiParkId, role };
      },
    }),
  );
  return app;
}

function apiPath(path: string, params: Record<string, string> = {}) {
  let resolved = path;
  for (const [key, value] of Object.entries(params)) {
    resolved = resolved.replaceAll(`{${key}}`, encodeURIComponent(value));
  }
  return `/api${resolved}`;
}

function reportUrl(id: string, date: string, shift: ShiftReportShift) {
  return `${apiPath(shiftReportsPath)}?carId=${encodeURIComponent(id)}&date=${encodeURIComponent(date)}&shift=${encodeURIComponent(shift)}`;
}

function asUser(
  actor: { id: string; name: string } | null,
  membership: ParkMembership | null = { taxiParkId: parkId, role: "owner" },
): HeadersInit {
  if (!actor) {
    return {};
  }

  const headers: Record<string, string> = {
    "x-user-id": actor.id,
    "x-user-name": encodeURIComponent(actor.name),
  };
  if (membership) {
    headers["x-park-id"] = membership.taxiParkId;
    headers["x-park-role"] = membership.role;
  }
  return headers;
}

function jsonRequest(
  actor: { id: string; name: string } | null,
  membership: ParkMembership | null,
  body: unknown,
  method: "POST" | "PUT" = "POST",
) {
  return {
    method,
    headers: { ...asUser(actor, membership), "content-type": "application/json" },
    body: JSON.stringify(body),
  };
}

function updateBody(
  overrides: {
    mileageStart?: number | null;
    cashTips?: number | null;
    shiftTotal?: number;
    photos?: Array<{ slot: number } | { contentType: string; data: string }>;
  } = {},
) {
  const body: Record<string, unknown> = {
    ...enteredNumbers,
    photos: [{ slot: 1 }, { slot: 2 }, { slot: 3 }, { slot: 4 }],
  };

  if ("mileageStart" in overrides) {
    body.mileageStart = overrides.mileageStart;
  }
  if ("cashTips" in overrides) {
    body.cashTips = overrides.cashTips;
  }
  if (overrides.shiftTotal != null) {
    body.shiftTotal = overrides.shiftTotal;
  }
  if ("photos" in overrides) {
    body.photos = overrides.photos;
  }

  return body;
}

function approved(id: string, date: string, shift: ShiftReportShift, taxiParkId = parkId): ShiftInput {
  return { taxiParkId, carId: id, date, shift, status: "approved" };
}

describe("shift report", () => {
  it("без сессии не создаёт и не читает отчёт", async () => {
    const memory = createMemoryStore();
    const app = createApp(memory.store, [approved(carId, todayKey, "day")]);

    const created = await app.request(apiPath(shiftReportsPath), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(reportBody()),
    });
    const read = await app.request(reportUrl(carId, todayKey, "day"));
    const photo = await app.request(apiPath(shiftReportPhotoPath, { id: "report-1", slot: "1" }));

    expect(created.status).toBe(401);
    expect(read.status).toBe(401);
    expect(photo.status).toBe(401);
    expect(await created.json()).toEqual({ error: "unauthorized" });
    expect(memory.calls).toEqual({ create: 0, update: 0, remove: 0, read: 0, readPhoto: 0, list: 0, readById: 0 });
  });

  it("без таксопарка не создаёт и не читает отчёт", async () => {
    const memory = createMemoryStore();
    const app = createApp(memory.store, [approved(carId, todayKey, "day")]);

    const created = await app.request(apiPath(shiftReportsPath), jsonRequest(owner, null, reportBody()));
    const read = await app.request(reportUrl(carId, todayKey, "day"), { headers: asUser(owner, null) });

    expect(created.status).toBe(403);
    expect(read.status).toBe(403);
    expect(await created.json()).toEqual({ error: "forbidden" });
    expect(memory.calls.create).toBe(0);
  });

  it("пустое число не создаёт отчёт", async () => {
    const memory = createMemoryStore();
    const app = createApp(memory.store, [approved(carId, todayKey, "day")]);
    const body = reportBody();
    delete body.mileageEnd;

    const created = await app.request(
      apiPath(shiftReportsPath),
      jsonRequest(owner, { taxiParkId: parkId, role: "owner" }, body),
    );

    expect(created.status).toBe(400);
    expect(await created.json()).toEqual({ error: "invalid", fields: { mileageEnd: "required" } });
    expect(memory.calls.create).toBe(0);
    expect(memory.reports).toHaveLength(0);
  });

  it("ноль сохраняется и читается", async () => {
    const memory = createMemoryStore();
    const app = createApp(memory.store, [approved(carId, todayKey, "day")]);
    const body = { ...reportBody(), ...zeroNumbers(), cashTips: null };

    const created = await app.request(
      apiPath(shiftReportsPath),
      jsonRequest(owner, { taxiParkId: parkId, role: "owner" }, body),
    );
    const read = await app.request(reportUrl(carId, todayKey, "day"), {
      headers: asUser(owner),
    });

    expect(created.status).toBe(201);
    expect(shiftReportSchema.parse(await created.json())).toMatchObject({
      carId,
      date: todayKey,
      shift: "day",
      ...zeroNumbers(),
      cashTips: null,
      canEdit: true,
      canEditCashTips: true,
      driver: { name: owner.name, image: null },
    });
    expect(await read.json()).toMatchObject({ ...zeroNumbers(), cashTips: null, canEdit: true, canEditCashTips: true });
  });

  it("пустой массив фото создаёт отчёт, не-изображение и 11 фото отклоняются", async () => {
    const memory = createMemoryStore();
    const app = createApp(memory.store, [
      approved(carId, todayKey, "day"),
      approved(carId, yesterdayKey, "day"),
    ]);
    const empty = reportBody({ photos: [] });
    const broken = reportBody({
      photos: [photoFile(), photoFile(), photoFile(), { contentType: "image/png", data: "aaaa" }],
    });

    const createdEmpty = await app.request(
      apiPath(shiftReportsPath),
      jsonRequest(owner, { taxiParkId: parkId, role: "owner" }, empty),
    );
    expect(createdEmpty.status).toBe(201);
    expect(memory.reports[0]?.photos).toHaveLength(0);
    const missingPhoto = await app.request(apiPath(shiftReportPhotoPath, { id: memory.reports[0]?.id ?? "", slot: "1" }), {
      headers: asUser(owner),
    });
    expect(missingPhoto.status).toBe(404);

    const invalid = await app.request(
      apiPath(shiftReportsPath),
      jsonRequest(owner, { taxiParkId: parkId, role: "owner" }, broken),
    );
    expect(invalid.status).toBe(400);
    expect(await invalid.json()).toEqual({ error: "invalid", fields: { photo4: "image" } });
    expect(memory.calls.create).toBe(1);

    const tooMany = reportBody({
      photos: Array.from({ length: 11 }, () => photoFile()),
    });
    const rejected = await app.request(
      apiPath(shiftReportsPath),
      jsonRequest(owner, { taxiParkId: parkId, role: "owner" }, tooMany),
    );
    expect(rejected.status).toBe(400);
    expect(memory.calls.create).toBe(1);

    const extra = reportBody({
      date: yesterdayKey,
      photos: [photoFile(), photoFile(), photoFile(), photoFile(), photoFile()],
    });
    const created = await app.request(
      apiPath(shiftReportsPath),
      jsonRequest(owner, { taxiParkId: parkId, role: "owner" }, extra),
    );
    expect(created.status).toBe(201);
    const stored = memory.reports[1];
    expect(stored?.photos).toHaveLength(5);
    const fifth = await app.request(apiPath(shiftReportPhotoPath, { id: stored?.id ?? "", slot: "5" }), {
      headers: asUser(owner),
    });
    expect(fifth.status).toBe(200);
  });

  it("неутверждённая смена не создаёт отчёт", async () => {
    const shifts: ShiftInput[] = [
      { taxiParkId: parkId, carId, date: todayKey, shift: "day", status: "requested" },
      { taxiParkId: parkId, carId, date: yesterdayKey, shift: "night", status: "rejected" },
    ];
    const memory = createMemoryStore();
    const app = createApp(memory.store, shifts);

    const requested = await app.request(
      apiPath(shiftReportsPath),
      jsonRequest(owner, { taxiParkId: parkId, role: "owner" }, reportBody()),
    );
    const rejected = await app.request(
      apiPath(shiftReportsPath),
      jsonRequest(owner, { taxiParkId: parkId, role: "owner" }, reportBody({ date: yesterdayKey, shift: "night" })),
    );
    const missing = await app.request(
      apiPath(shiftReportsPath),
      jsonRequest(worker, { taxiParkId: parkId, role: "worker" }, reportBody({ shift: "night" })),
    );

    expect(requested.status).toBe(400);
    expect(await requested.json()).toEqual({ error: "invalid", form: "shift" });
    expect(rejected.status).toBe(400);
    expect(missing.status).toBe(400);
    expect(memory.calls.create).toBe(0);
  });

  it("отчёт создаётся на завтра, сегодня и вчера", async () => {
    const memory = createMemoryStore();
    const shifts = [
      approved(carId, todayKey, "day"),
      approved(carId, yesterdayKey, "day"),
      approved(carId, tomorrowKey, "day"),
    ];
    const app = createApp(memory.store, shifts);

    const future = await app.request(
      apiPath(shiftReportsPath),
      jsonRequest(owner, { taxiParkId: parkId, role: "owner" }, reportBody({ date: tomorrowKey })),
    );
    const current = await app.request(
      apiPath(shiftReportsPath),
      jsonRequest(owner, { taxiParkId: parkId, role: "owner" }, reportBody({ date: todayKey })),
    );
    const past = await app.request(
      apiPath(shiftReportsPath),
      jsonRequest(worker, { taxiParkId: parkId, role: "worker" }, reportBody({ date: yesterdayKey })),
    );

    expect(future.status).toBe(201);
    expect(current.status).toBe(201);
    expect(past.status).toBe(201);
    expect(memory.reports.map((report) => report.date)).toEqual([tomorrowKey, todayKey, yesterdayKey]);
  });

  it("дневной и ночной отчёты проходят, повтор смены нет, другая машина свободна", async () => {
    const memory = createMemoryStore();
    const shifts = [
      approved(carId, todayKey, "day"),
      approved(carId, todayKey, "night"),
      approved(secondCarId, todayKey, "day"),
    ];
    const app = createApp(memory.store, shifts);
    const membership = { taxiParkId: parkId, role: "owner" as const };

    const day = await app.request(
      apiPath(shiftReportsPath),
      jsonRequest(owner, membership, reportBody({ shift: "day" })),
    );
    const night = await app.request(
      apiPath(shiftReportsPath),
      jsonRequest(worker, { taxiParkId: parkId, role: "worker" }, reportBody({ shift: "night" })),
    );
    const duplicate = await app.request(
      apiPath(shiftReportsPath),
      jsonRequest(owner, membership, reportBody({ shift: "day" })),
    );
    const otherCar = await app.request(
      apiPath(shiftReportsPath),
      jsonRequest(owner, membership, reportBody({ carId: secondCarId, shift: "day" })),
    );

    expect(day.status).toBe(201);
    expect(night.status).toBe(201);
    expect(duplicate.status).toBe(409);
    expect(await duplicate.json()).toEqual({ error: "conflict", form: "duplicate" });
    expect(otherCar.status).toBe(201);

    const savedDay = await app.request(reportUrl(carId, todayKey, "day"), { headers: asUser(owner) });
    const savedNight = await app.request(reportUrl(carId, todayKey, "night"), { headers: asUser(worker) });
    const ownerReadsNight = await app.request(reportUrl(carId, todayKey, "night"), { headers: asUser(owner) });
    expect(await savedDay.json()).toMatchObject({
      shift: "day",
      shiftTotal: enteredNumbers.shiftTotal,
      cashTips: enteredNumbers.cashTips,
    });
    expect(await savedNight.json()).toMatchObject({
      shift: "night",
      shiftTotal: enteredNumbers.shiftTotal,
      cashTips: enteredNumbers.cashTips,
    });
    expect(await ownerReadsNight.json()).toMatchObject({ cashTips: null, fuel: enteredNumbers.fuel });
    expect(memory.reports.filter((report) => report.carId === carId && report.shift === "day")).toHaveLength(1);
  });

  it("после создания отдаёт введённые числа и фото без подписи", async () => {
    const memory = createMemoryStore();
    const app = createApp(memory.store, [approved(carId, todayKey, "day")]);
    const created = await app.request(
      apiPath(shiftReportsPath),
      jsonRequest(owner, { taxiParkId: parkId, role: "owner" }, reportBody()),
    );
    const body = shiftReportSchema.parse(await created.json());

    expect(body).toEqual({
      id: "report-1",
      carId,
      date: todayKey,
      shift: "day",
      ...enteredNumbers,
      canEdit: true,
      canEditCashTips: true,
      driver: { name: owner.name, image: null },
    });
    expect(JSON.stringify(body)).not.toContain("createdByUserId");

    const photo = await app.request(apiPath(shiftReportPhotoPath, { id: body.id, slot: "2" }), {
      headers: asUser(owner),
    });
    expect(photo.status).toBe(200);
    expect(photo.headers.get("content-type")).toBe("image/png");
    expect(Buffer.from(await photo.arrayBuffer())).toEqual(pngBytes);
    expect(JSON.stringify(body)).not.toContain("caption");
  });

  it("чужой таксопарк не создаёт и не читает отчёт", async () => {
    const memory = createMemoryStore();
    const app = createApp(memory.store, [
      approved(carId, todayKey, "day", parkId),
      approved(foreignCarId, todayKey, "day", otherParkId),
    ]);
    const created = await app.request(
      apiPath(shiftReportsPath),
      jsonRequest(owner, { taxiParkId: parkId, role: "owner" }, reportBody()),
    );
    const saved = shiftReportSchema.parse(await created.json());
    const foreignMembership = { taxiParkId: otherParkId, role: "worker" as const };

    const foreignCreate = await app.request(
      apiPath(shiftReportsPath),
      jsonRequest(worker, foreignMembership, reportBody({ carId })),
    );
    const foreignRead = await app.request(reportUrl(carId, todayKey, "day"), {
      headers: asUser(worker, foreignMembership),
    });
    const foreignPhoto = await app.request(apiPath(shiftReportPhotoPath, { id: saved.id, slot: "1" }), {
      headers: asUser(worker, foreignMembership),
    });
    const ownRead = await app.request(reportUrl(carId, todayKey, "day"), { headers: asUser(owner) });

    expect(foreignCreate.status).toBe(404);
    expect(foreignRead.status).toBe(404);
    expect(foreignPhoto.status).toBe(404);
    expect(await ownRead.json()).toMatchObject({ shiftTotal: enteredNumbers.shiftTotal });
  });

  it("владелец и работник своего парка создают отчёт", async () => {
    const ownerMemory = createMemoryStore();
    const workerMemory = createMemoryStore();
    const shifts = [approved(carId, todayKey, "day")];
    const ownerApp = createApp(ownerMemory.store, shifts);
    const workerApp = createApp(workerMemory.store, shifts);

    const ownerCreated = await ownerApp.request(
      apiPath(shiftReportsPath),
      jsonRequest(owner, { taxiParkId: parkId, role: "owner" }, reportBody()),
    );
    const workerCreated = await workerApp.request(
      apiPath(shiftReportsPath),
      jsonRequest(worker, { taxiParkId: parkId, role: "worker" }, reportBody()),
    );

    expect(ownerCreated.status).toBe(201);
    expect(workerCreated.status).toBe(201);
    expect(ownerMemory.reports).toHaveLength(1);
    expect(workerMemory.reports).toHaveLength(1);
  });

  it("список машины отдаёт её отчёты, чужой парк по идентификатору не читает", async () => {
    const memory = createMemoryStore();
    const shifts = [approved(carId, todayKey, "day"), approved(carId, todayKey, "night")];
    const app = createApp(memory.store, shifts);
    const headers = asUser(owner);

    const day = await app.request(
      apiPath(shiftReportsPath),
      jsonRequest(owner, { taxiParkId: parkId, role: "owner" }, reportBody({ shift: "day" })),
    );
    const night = await app.request(
      apiPath(shiftReportsPath),
      jsonRequest(owner, { taxiParkId: parkId, role: "owner" }, reportBody({ shift: "night" })),
    );
    const dayReport = shiftReportSchema.parse(await day.json());
    const listed = await app.request(
      `${apiPath(shiftReportsPath)}?carId=${encodeURIComponent(carId)}`,
      { headers },
    );
    const byId = await app.request(apiPath(shiftReportByIdPath, { id: dayReport.id }), { headers });
    const foreign = await app.request(apiPath(shiftReportByIdPath, { id: dayReport.id }), {
      headers: asUser(owner, { taxiParkId: otherParkId, role: "owner" }),
    });

    expect(day.status).toBe(201);
    expect(night.status).toBe(201);
    expect(await listed.json()).toMatchObject({
      reports: [
        { id: dayReport.id, shift: "day" },
        { shift: "night" },
      ],
    });
    expect(await byId.json()).toMatchObject({
      id: dayReport.id,
      shiftTotal: enteredNumbers.shiftTotal,
      canEdit: true,
      canEditCashTips: true,
    });
    expect(foreign.status).toBe(404);
  });

  it("чтение отдаёт canEdit автору и владельцу, чужому работнику нет", async () => {
    const memory = createMemoryStore();
    const app = createApp(memory.store, [approved(carId, todayKey, "day")]);
    const created = await app.request(
      apiPath(shiftReportsPath),
      jsonRequest(worker, { taxiParkId: parkId, role: "worker" }, reportBody()),
    );
    const saved = shiftReportSchema.parse(await created.json());
    const otherWorker = { id: "user-clara", name: "Клара" };

    const authorRead = await app.request(apiPath(shiftReportByIdPath, { id: saved.id }), {
      headers: asUser(worker, { taxiParkId: parkId, role: "worker" }),
    });
    const ownerRead = await app.request(apiPath(shiftReportByIdPath, { id: saved.id }), {
      headers: asUser(owner),
    });
    const otherRead = await app.request(apiPath(shiftReportByIdPath, { id: saved.id }), {
      headers: asUser(otherWorker, { taxiParkId: parkId, role: "worker" }),
    });

    const authorBody = await authorRead.json();
    const ownerBody = await ownerRead.json();
    const otherBody = await otherRead.json();
    expect(authorBody).toMatchObject({ canEdit: true, canEditCashTips: true, cashTips: enteredNumbers.cashTips });
    expect(ownerBody).toMatchObject({ canEdit: true, canEditCashTips: false, cashTips: null });
    expect(otherBody).toMatchObject({ canEdit: false, canEditCashTips: false, cashTips: null });
    expect(JSON.stringify(otherBody)).not.toContain("createdByUserId");
  });

  it("автор меняет числа, фото и чаевые, машина дата и смена остаются", async () => {
    const memory = createMemoryStore();
    const app = createApp(memory.store, [approved(carId, todayKey, "day")]);
    const created = await app.request(
      apiPath(shiftReportsPath),
      jsonRequest(worker, { taxiParkId: parkId, role: "worker" }, reportBody()),
    );
    const saved = shiftReportSchema.parse(await created.json());

    const updated = await app.request(
      apiPath(shiftReportByIdPath, { id: saved.id }),
      jsonRequest(
        worker,
        { taxiParkId: parkId, role: "worker" },
        updateBody({
          cashTips: 9,
          shiftTotal: 21,
          photos: [{ slot: 2 }, photoFile(), { slot: 1 }],
        }),
        "PUT",
      ),
    );
    const body = shiftReportSchema.parse(await updated.json());
    const firstPhoto = await app.request(apiPath(shiftReportPhotoPath, { id: saved.id, slot: "1" }), {
      headers: asUser(worker, { taxiParkId: parkId, role: "worker" }),
    });
    const thirdPhoto = await app.request(apiPath(shiftReportPhotoPath, { id: saved.id, slot: "3" }), {
      headers: asUser(worker, { taxiParkId: parkId, role: "worker" }),
    });
    const fourthPhoto = await app.request(apiPath(shiftReportPhotoPath, { id: saved.id, slot: "4" }), {
      headers: asUser(worker, { taxiParkId: parkId, role: "worker" }),
    });

    expect(updated.status).toBe(200);
    expect(body).toMatchObject({
      id: saved.id,
      carId,
      date: todayKey,
      shift: "day",
      cashTips: 9,
      shiftTotal: 21,
      canEdit: true,
      canEditCashTips: true,
    });
    expect(memory.reports[0]?.createdByUserId).toBe(worker.id);
    expect(memory.reports[0]?.photos).toHaveLength(3);
    expect(firstPhoto.status).toBe(200);
    expect(thirdPhoto.status).toBe(200);
    expect(fourthPhoto.status).toBe(404);
  });

  it("пустое число и битое фото не меняют отчёт", async () => {
    const memory = createMemoryStore();
    const app = createApp(memory.store, [approved(carId, todayKey, "day")]);
    const created = await app.request(
      apiPath(shiftReportsPath),
      jsonRequest(owner, { taxiParkId: parkId, role: "owner" }, reportBody()),
    );
    const saved = shiftReportSchema.parse(await created.json());
    const empty = updateBody();
    delete empty.mileageEnd;

    const missingNumber = await app.request(
      apiPath(shiftReportByIdPath, { id: saved.id }),
      jsonRequest(owner, { taxiParkId: parkId, role: "owner" }, empty, "PUT"),
    );
    const brokenPhoto = await app.request(
      apiPath(shiftReportByIdPath, { id: saved.id }),
      jsonRequest(
        owner,
        { taxiParkId: parkId, role: "owner" },
        updateBody({ photos: [{ contentType: "image/png", data: "aaaa" }] }),
        "PUT",
      ),
    );

    expect(missingNumber.status).toBe(400);
    expect(await missingNumber.json()).toEqual({ error: "invalid", fields: { mileageEnd: "required" } });
    expect(brokenPhoto.status).toBe(400);
    expect(await brokenPhoto.json()).toEqual({ error: "invalid", fields: { photo1: "image" } });
    expect(memory.reports[0]?.shiftTotal).toBe(enteredNumbers.shiftTotal);
  });

  it("чужой работник не меняет и не удаляет отчёт", async () => {
    const memory = createMemoryStore();
    const app = createApp(memory.store, [approved(carId, todayKey, "day")]);
    const created = await app.request(
      apiPath(shiftReportsPath),
      jsonRequest(worker, { taxiParkId: parkId, role: "worker" }, reportBody()),
    );
    const saved = shiftReportSchema.parse(await created.json());
    const otherWorker = { id: "user-clara", name: "Клара" };
    const membership = { taxiParkId: parkId, role: "worker" as const };

    const updated = await app.request(
      apiPath(shiftReportByIdPath, { id: saved.id }),
      jsonRequest(otherWorker, membership, updateBody({ shiftTotal: 99 }), "PUT"),
    );
    const removed = await app.request(apiPath(shiftReportByIdPath, { id: saved.id }), {
      method: "DELETE",
      headers: asUser(otherWorker, membership),
    });
    const stillThere = await app.request(apiPath(shiftReportByIdPath, { id: saved.id }), {
      headers: asUser(worker, membership),
    });

    expect(updated.status).toBe(403);
    expect(await updated.json()).toEqual({ error: "forbidden" });
    expect(removed.status).toBe(403);
    expect(memory.calls.update).toBe(0);
    expect(memory.calls.remove).toBe(0);
    expect(await stillThere.json()).toMatchObject({ shiftTotal: enteredNumbers.shiftTotal });
  });

  it("владелец правит чужой отчёт и не затирает чаевые наличные", async () => {
    const memory = createMemoryStore();
    const app = createApp(memory.store, [approved(carId, todayKey, "day")]);
    const created = await app.request(
      apiPath(shiftReportsPath),
      jsonRequest(worker, { taxiParkId: parkId, role: "worker" }, reportBody()),
    );
    const saved = shiftReportSchema.parse(await created.json());

    const updated = await app.request(
      apiPath(shiftReportByIdPath, { id: saved.id }),
      jsonRequest(owner, { taxiParkId: parkId, role: "owner" }, updateBody({ cashTips: 99, shiftTotal: 18 }), "PUT"),
    );
    const ownerRead = await app.request(apiPath(shiftReportByIdPath, { id: saved.id }), {
      headers: asUser(owner),
    });
    const authorRead = await app.request(apiPath(shiftReportByIdPath, { id: saved.id }), {
      headers: asUser(worker, { taxiParkId: parkId, role: "worker" }),
    });

    expect(updated.status).toBe(200);
    expect(await ownerRead.json()).toMatchObject({ shiftTotal: 18, cashTips: null, canEdit: true, canEditCashTips: false });
    expect(await authorRead.json()).toMatchObject({ shiftTotal: 18, cashTips: enteredNumbers.cashTips });
    expect(memory.reports[0]?.cashTips).toBe(enteredNumbers.cashTips);
  });

  it("правка проходит без утверждённой смены", async () => {
    const shifts: ShiftInput[] = [approved(carId, todayKey, "day")];
    const memory = createMemoryStore();
    const app = createApp(memory.store, shifts);
    const created = await app.request(
      apiPath(shiftReportsPath),
      jsonRequest(owner, { taxiParkId: parkId, role: "owner" }, reportBody()),
    );
    const saved = shiftReportSchema.parse(await created.json());
    shifts[0] = { taxiParkId: parkId, carId, date: todayKey, shift: "day", status: "rejected" };

    const updated = await app.request(
      apiPath(shiftReportByIdPath, { id: saved.id }),
      jsonRequest(owner, { taxiParkId: parkId, role: "owner" }, updateBody({ shiftTotal: 12 }), "PUT"),
    );

    expect(updated.status).toBe(200);
    expect(await updated.json()).toMatchObject({ shiftTotal: 12, date: todayKey, shift: "day" });
  });

  it("автор и владелец удаляют отчёт, после удаления смену можно создать снова", async () => {
    const memory = createMemoryStore();
    const app = createApp(memory.store, [approved(carId, todayKey, "day")]);
    const membership = { taxiParkId: parkId, role: "owner" as const };
    const created = await app.request(
      apiPath(shiftReportsPath),
      jsonRequest(worker, { taxiParkId: parkId, role: "worker" }, reportBody()),
    );
    const saved = shiftReportSchema.parse(await created.json());

    const removed = await app.request(apiPath(shiftReportByIdPath, { id: saved.id }), {
      method: "DELETE",
      headers: asUser(worker, { taxiParkId: parkId, role: "worker" }),
    });
    const missing = await app.request(apiPath(shiftReportByIdPath, { id: saved.id }), {
      headers: asUser(owner),
    });
    const listed = await app.request(`${apiPath(shiftReportsPath)}?carId=${encodeURIComponent(carId)}`, {
      headers: asUser(owner),
    });
    const createdAgain = await app.request(
      apiPath(shiftReportsPath),
      jsonRequest(owner, membership, reportBody()),
    );

    expect(removed.status).toBe(200);
    expect(await removed.json()).toEqual({ ok: true });
    expect(missing.status).toBe(404);
    expect(await listed.json()).toEqual({ reports: [] });
    expect(createdAgain.status).toBe(201);
  });

  it("чужой таксопарк не меняет и не удаляет отчёт", async () => {
    const memory = createMemoryStore();
    const app = createApp(memory.store, [approved(carId, todayKey, "day")]);
    const created = await app.request(
      apiPath(shiftReportsPath),
      jsonRequest(owner, { taxiParkId: parkId, role: "owner" }, reportBody()),
    );
    const saved = shiftReportSchema.parse(await created.json());
    const foreignMembership = { taxiParkId: otherParkId, role: "owner" as const };

    const updated = await app.request(
      apiPath(shiftReportByIdPath, { id: saved.id }),
      jsonRequest(owner, foreignMembership, updateBody({ shiftTotal: 3 }), "PUT"),
    );
    const removed = await app.request(apiPath(shiftReportByIdPath, { id: saved.id }), {
      method: "DELETE",
      headers: asUser(owner, foreignMembership),
    });
    const ownRead = await app.request(apiPath(shiftReportByIdPath, { id: saved.id }), {
      headers: asUser(owner),
    });

    expect(updated.status).toBe(404);
    expect(removed.status).toBe(404);
    expect(await ownRead.json()).toMatchObject({ shiftTotal: enteredNumbers.shiftTotal });
  });

  it("нет отчёта в парке — 404 на правку и удаление", async () => {
    const memory = createMemoryStore();
    const app = createApp(memory.store, [approved(carId, todayKey, "day")]);

    const updated = await app.request(
      apiPath(shiftReportByIdPath, { id: "missing-report" }),
      jsonRequest(owner, { taxiParkId: parkId, role: "owner" }, updateBody(), "PUT"),
    );
    const removed = await app.request(apiPath(shiftReportByIdPath, { id: "missing-report" }), {
      method: "DELETE",
      headers: asUser(owner),
    });

    expect(updated.status).toBe(404);
    expect(removed.status).toBe(404);
  });
});
