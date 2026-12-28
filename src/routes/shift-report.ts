import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import type {
  ShiftReportPhoto,
  ShiftReportRecord,
  ShiftReportShift,
  ShiftReportSlot,
  ShiftReportStore,
} from "../db/shift-report-types.js";
import { decodeCarPhoto } from "./cars.js";

export const shiftReportsPath = "/shift-reports";
export const shiftReportByIdPath = "/shift-reports/{id}";
export const shiftReportPhotoPath = "/shift-reports/{id}/photos/{slot}";

const shiftReportShiftSchema = z.enum(["day", "night"]);

const photoFileSchema = z.object({
  contentType: z.string(),
  data: z.string(),
});

export const shiftReportSchema = z.object({
  id: z.string(),
  carId: z.string(),
  date: z.string(),
  shift: shiftReportShiftSchema,
  mileageStart: z.number(),
  mileageEnd: z.number(),
  cashless: z.number(),
  cash: z.number(),
  discount: z.number(),
  tip: z.number(),
  wash: z.number(),
  lineTime: z.number(),
  cashStart: z.number(),
  cashEnd: z.number(),
  fuel: z.number(),
  cashTips: z.number().nullable(),
  shiftTotal: z.number(),
  canEdit: z.boolean(),
  canEditCashTips: z.boolean(),
  driver: z.object({
    name: z.string(),
    image: z.string().nullable(),
  }),
});

const shiftReportFieldCodeSchema = z.enum(["required", "number", "date", "image"]);

const shiftReportNumberKeys = [
  "mileageStart",
  "mileageEnd",
  "cashless",
  "cash",
  "discount",
  "tip",
  "wash",
  "lineTime",
  "cashStart",
  "cashEnd",
  "fuel",
  "cashTips",
  "shiftTotal",
] as const;

const shiftReportPhotoMax = 10;

const shiftReportPhotoKeys = [
  "photo1",
  "photo2",
  "photo3",
  "photo4",
  "photo5",
  "photo6",
  "photo7",
  "photo8",
  "photo9",
  "photo10",
] as const;

const shiftReportFieldsSchema = z.object({
  date: shiftReportFieldCodeSchema.optional(),
  mileageStart: shiftReportFieldCodeSchema.optional(),
  mileageEnd: shiftReportFieldCodeSchema.optional(),
  cashless: shiftReportFieldCodeSchema.optional(),
  cash: shiftReportFieldCodeSchema.optional(),
  discount: shiftReportFieldCodeSchema.optional(),
  tip: shiftReportFieldCodeSchema.optional(),
  wash: shiftReportFieldCodeSchema.optional(),
  lineTime: shiftReportFieldCodeSchema.optional(),
  cashStart: shiftReportFieldCodeSchema.optional(),
  cashEnd: shiftReportFieldCodeSchema.optional(),
  fuel: shiftReportFieldCodeSchema.optional(),
  cashTips: shiftReportFieldCodeSchema.optional(),
  shiftTotal: shiftReportFieldCodeSchema.optional(),
  photo1: shiftReportFieldCodeSchema.optional(),
  photo2: shiftReportFieldCodeSchema.optional(),
  photo3: shiftReportFieldCodeSchema.optional(),
  photo4: shiftReportFieldCodeSchema.optional(),
  photo5: shiftReportFieldCodeSchema.optional(),
  photo6: shiftReportFieldCodeSchema.optional(),
  photo7: shiftReportFieldCodeSchema.optional(),
  photo8: shiftReportFieldCodeSchema.optional(),
  photo9: shiftReportFieldCodeSchema.optional(),
  photo10: shiftReportFieldCodeSchema.optional(),
});

const shiftReportErrorSchema = z.object({
  error: z.enum(["unauthorized", "forbidden", "invalid", "conflict", "missing"]),
  fields: shiftReportFieldsSchema.optional(),
  form: z.enum(["shift", "duplicate"]).optional(),
});

type ShiftReportFieldErrors = z.infer<typeof shiftReportFieldsSchema>;

const shiftReportNumbersSchema = {
  mileageStart: z.number(),
  mileageEnd: z.number(),
  cashless: z.number(),
  cash: z.number(),
  discount: z.number(),
  tip: z.number(),
  wash: z.number(),
  lineTime: z.number(),
  cashStart: z.number(),
  cashEnd: z.number(),
  fuel: z.number(),
  cashTips: z.number().nullable(),
  shiftTotal: z.number(),
};

const createShiftReportBodySchema = z.object({
  carId: z.string(),
  date: z.string(),
  shift: shiftReportShiftSchema,
  ...shiftReportNumbersSchema,
  photos: z.array(photoFileSchema).max(shiftReportPhotoMax),
});

const keptPhotoSchema = z.object({
  slot: z.number().int().min(1).max(shiftReportPhotoMax),
});

const updatePhotoSchema = z.union([keptPhotoSchema, photoFileSchema]);

const updateShiftReportBodySchema = z.object({
  ...shiftReportNumbersSchema,
  photos: z.array(updatePhotoSchema).max(shiftReportPhotoMax),
});

const removedSchema = z.object({
  ok: z.literal(true),
});

const errorResponse = {
  description: "Отчёт нельзя сохранить",
  content: {
    "application/json": {
      schema: shiftReportErrorSchema,
    },
  },
} as const;

const shiftReportListSchema = z.object({
  reports: z.array(shiftReportSchema),
});

const shiftReportReadResponseSchema = z.union([shiftReportSchema, shiftReportListSchema]);

const readShiftReportRoute = createRoute({
  method: "get",
  path: shiftReportsPath,
  responses: {
    200: {
      description: "Отчёт смены или список отчётов машины",
      content: {
        "application/json": {
          schema: shiftReportReadResponseSchema,
        },
      },
    },
    400: errorResponse,
    401: errorResponse,
    403: errorResponse,
    404: errorResponse,
  },
});

const readShiftReportByIdRoute = createRoute({
  method: "get",
  path: shiftReportByIdPath,
  responses: {
    200: {
      description: "Отчёт по идентификатору",
      content: {
        "application/json": {
          schema: shiftReportSchema,
        },
      },
    },
    401: errorResponse,
    403: errorResponse,
    404: errorResponse,
  },
});

const createShiftReportRouteDef = createRoute({
  method: "post",
  path: shiftReportsPath,
  responses: {
    201: {
      description: "Отчёт создан",
      content: {
        "application/json": {
          schema: shiftReportSchema,
        },
      },
    },
    400: errorResponse,
    401: errorResponse,
    403: errorResponse,
    404: errorResponse,
    409: errorResponse,
  },
});

const updateShiftReportRouteDef = createRoute({
  method: "put",
  path: shiftReportByIdPath,
  responses: {
    200: {
      description: "Отчёт изменён",
      content: {
        "application/json": {
          schema: shiftReportSchema,
        },
      },
    },
    400: errorResponse,
    401: errorResponse,
    403: errorResponse,
    404: errorResponse,
  },
});

const deleteShiftReportRouteDef = createRoute({
  method: "delete",
  path: shiftReportByIdPath,
  responses: {
    200: {
      description: "Отчёт удалён",
      content: {
        "application/json": {
          schema: removedSchema,
        },
      },
    },
    401: errorResponse,
    403: errorResponse,
    404: errorResponse,
  },
});

function isCalendarDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) {
    return false;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}


function rawRecord(body: unknown): Record<string, unknown> {
  if (typeof body === "object" && body !== null) {
    return body as Record<string, unknown>;
  }

  return {};
}

function photoField(index: number): (typeof shiftReportPhotoKeys)[number] | null {
  return shiftReportPhotoKeys[index] ?? null;
}

function isNumberKey(value: PropertyKey): value is (typeof shiftReportNumberKeys)[number] {
  return typeof value === "string" && shiftReportNumberKeys.some((key) => key === value);
}

function assignIssue(fields: ShiftReportFieldErrors, path: PropertyKey[], raw: Record<string, unknown>) {
  const head = path[0];
  if (head === "date") {
    const value = raw.date;
    fields.date = value == null || value === "" ? "required" : "date";
    return;
  }

  if (head === "cashTips" || head === "fuel") {
    const value = raw[head];
    if (value == null || value === "") {
      return;
    }
    fields[head] = "number";
    return;
  }

  if (isNumberKey(head)) {
    const value = raw[head];
    fields[head] = value == null || value === "" ? "required" : "number";
    return;
  }

  if (head !== "photos") {
    return;
  }

  const photos = Array.isArray(raw.photos) ? raw.photos : [];
  const index = path[1];
  if (typeof index === "number") {
    const key = photoField(index);
    if (!key) {
      return;
    }
    fields[key] = "image";
    return;
  }

  if (photos.length > shiftReportPhotoMax) {
    return;
  }
}

function invalidBody(fields: ShiftReportFieldErrors, form?: "shift") {
  return shiftReportErrorSchema.parse({
    error: "invalid",
    ...(Object.keys(fields).length > 0 ? { fields } : {}),
    ...(form ? { form } : {}),
  });
}

function withDefaultFuel(body: unknown): unknown {
  if (typeof body !== "object" || body === null) {
    return body;
  }
  const record = { ...(body as Record<string, unknown>) };
  if (record.fuel == null || record.fuel === "") {
    record.fuel = 0;
  }
  return record;
}

function shiftReportInputErrors(body: unknown): ShiftReportFieldErrors | null {
  const normalized = withDefaultFuel(body);
  const raw = rawRecord(normalized);
  const parsed = createShiftReportBodySchema.safeParse(normalized);
  if (!parsed.success) {
    const fields: ShiftReportFieldErrors = {};
    for (const issue of parsed.error.issues) {
      assignIssue(fields, issue.path, raw);
    }
    if (typeof raw.date === "string" && raw.date.trim().length > 0 && !isCalendarDate(raw.date)) {
      fields.date = "date";
    }
    return fields;
  }

  if (parsed.data.carId.trim().length === 0) {
    return {};
  }

  if (!isCalendarDate(parsed.data.date)) {
    return { date: "date" };
  }

  return null;
}

function shiftReportUpdateErrors(body: unknown): ShiftReportFieldErrors | null {
  const normalized = withDefaultFuel(body);
  const raw = rawRecord(normalized);
  const parsed = updateShiftReportBodySchema.safeParse(normalized);
  if (!parsed.success) {
    const fields: ShiftReportFieldErrors = {};
    for (const issue of parsed.error.issues) {
      assignIssue(fields, issue.path, raw);
    }
    return fields;
  }

  return null;
}

function isKeptPhoto(photo: z.infer<typeof updatePhotoSchema>): photo is z.infer<typeof keptPhotoSchema> {
  return "slot" in photo;
}

function canEditReport(report: ShiftReportRecord, viewerId: string, role: ParkMembership["role"]) {
  return report.createdByUserId === viewerId || role === "owner";
}

function readShift(value: string | undefined): ShiftReportShift | null {
  if (value === "day" || value === "night") {
    return value;
  }

  return null;
}

function forViewer(report: ShiftReportRecord, viewerId: string, role: ParkMembership["role"]) {
  const { createdByUserId: _createdByUserId, ...visible } = report;
  return {
    ...visible,
    cashTips: report.createdByUserId === viewerId ? report.cashTips : null,
    canEdit: canEditReport(report, viewerId, role),
    canEditCashTips: report.createdByUserId === viewerId,
  };
}

function readSlot(value: string | undefined): ShiftReportSlot | null {
  const slot = Number(value);
  if (!Number.isInteger(slot) || slot < 1 || slot > shiftReportPhotoMax) {
    return null;
  }

  return slot as ShiftReportSlot;
}

type ParkMembership = {
  taxiParkId: string;
  role: "owner" | "worker";
};

export function createShiftReportRoute(options: {
  store: ShiftReportStore;
  findCar: (taxiParkId: string, carId: string) => Promise<{ id: string } | null>;
  hasApprovedShift: (
    taxiParkId: string,
    carId: string,
    date: string,
    shift: ShiftReportShift,
  ) => Promise<boolean>;
  getSession: (headers: Headers) => Promise<{ id: string; name: string; image: string | null } | null>;
  getMembership: (headers: Headers) => Promise<ParkMembership | null>;
}) {
  const route = new OpenAPIHono();

  async function readMember(headers: Headers) {
    const actor = await options.getSession(headers);
    if (!actor) {
      return { error: "unauthorized" as const };
    }

    const membership = await options.getMembership(headers);
    if (!membership) {
      return { error: "forbidden" as const };
    }

    return { actor, membership };
  }

  route.openapi(readShiftReportRoute, async (c) => {
    const access = await readMember(c.req.raw.headers);
    if ("error" in access) {
      return access.error === "unauthorized"
        ? c.json({ error: "unauthorized" as const }, 401)
        : c.json({ error: "forbidden" as const }, 403);
    }

    const carId = c.req.query("carId")?.trim() ?? "";
    const dateQuery = c.req.query("date");
    const shiftQuery = c.req.query("shift");
    if (carId.length === 0) {
      return c.json({ error: "invalid" as const }, 400);
    }

    const car = await options.findCar(access.membership.taxiParkId, carId);
    if (!car) {
      return c.json({ error: "missing" as const }, 404);
    }

    if (dateQuery == null && shiftQuery == null) {
      const reports = await options.store.list(access.membership.taxiParkId, car.id);
      return c.json(
        shiftReportListSchema.parse({
          reports: reports.map((report) => forViewer(report, access.actor.id, access.membership.role)),
        }),
        200,
      );
    }

    const date = dateQuery?.trim() ?? "";
    const shift = readShift(shiftQuery);
    if (!shift || !isCalendarDate(date)) {
      return c.json({ error: "invalid" as const }, 400);
    }

    const report = await options.store.read(access.membership.taxiParkId, car.id, date, shift);
    if (!report) {
      return c.json({ error: "missing" as const }, 404);
    }

    return c.json(shiftReportSchema.parse(forViewer(report, access.actor.id, access.membership.role)), 200);
  });

  route.openapi(readShiftReportByIdRoute, async (c) => {
    const access = await readMember(c.req.raw.headers);
    if ("error" in access) {
      return access.error === "unauthorized"
        ? c.json({ error: "unauthorized" as const }, 401)
        : c.json({ error: "forbidden" as const }, 403);
    }

    const reportId = c.req.param("id");
    if (!reportId) {
      return c.json({ error: "missing" as const }, 404);
    }

    const report = await options.store.readById(access.membership.taxiParkId, reportId);
    if (!report) {
      return c.json({ error: "missing" as const }, 404);
    }

    return c.json(shiftReportSchema.parse(forViewer(report, access.actor.id, access.membership.role)), 200);
  });

  route.openapi(createShiftReportRouteDef, async (c) => {
    const access = await readMember(c.req.raw.headers);
    if ("error" in access) {
      return access.error === "unauthorized"
        ? c.json({ error: "unauthorized" as const }, 401)
        : c.json({ error: "forbidden" as const }, 403);
    }

    const json: unknown = withDefaultFuel(await c.req.json().catch(() => null));
    const inputErrors = shiftReportInputErrors(json);
    if (inputErrors) {
      return c.json(invalidBody(inputErrors), 400);
    }

    const parsed = createShiftReportBodySchema.parse(json);
    const photos = parsed.photos.map((photo) => decodeCarPhoto(photo.contentType, photo.data));
    const photoErrors: ShiftReportFieldErrors = {};
    photos.forEach((photo, index) => {
      const key = photoField(index);
      if (!photo && key) {
        photoErrors[key] = "image";
      }
    });
    if (Object.keys(photoErrors).length > 0) {
      return c.json(invalidBody(photoErrors), 400);
    }

    const decoded = photos as ShiftReportPhoto[];
    const car = await options.findCar(access.membership.taxiParkId, parsed.carId.trim());
    if (!car) {
      return c.json({ error: "missing" as const }, 404);
    }

    const approved = await options.hasApprovedShift(
      access.membership.taxiParkId,
      car.id,
      parsed.date,
      parsed.shift,
    );
    if (!approved) {
      return c.json(invalidBody({}, "shift"), 400);
    }

    const created = await options.store.create(access.membership.taxiParkId, {
      carId: car.id,
      date: parsed.date,
      shift: parsed.shift,
      mileageStart: parsed.mileageStart,
      mileageEnd: parsed.mileageEnd,
      cashless: parsed.cashless,
      cash: parsed.cash,
      discount: parsed.discount,
      tip: parsed.tip,
      wash: parsed.wash,
      lineTime: parsed.lineTime,
      cashStart: parsed.cashStart,
      cashEnd: parsed.cashEnd,
      fuel: parsed.fuel,
      cashTips: parsed.cashTips,
      shiftTotal: parsed.shiftTotal,
      photos: decoded,
      driver: {
        id: access.actor.id,
        name: access.actor.name,
        image: access.actor.image,
      },
    });
    if (created === "conflict") {
      return c.json(shiftReportErrorSchema.parse({ error: "conflict", form: "duplicate" }), 409);
    }

    return c.json(shiftReportSchema.parse(forViewer(created, access.actor.id, access.membership.role)), 201);
  });

  route.openapi(updateShiftReportRouteDef, async (c) => {
    const access = await readMember(c.req.raw.headers);
    if ("error" in access) {
      return access.error === "unauthorized"
        ? c.json({ error: "unauthorized" as const }, 401)
        : c.json({ error: "forbidden" as const }, 403);
    }

    const reportId = c.req.param("id");
    if (!reportId) {
      return c.json({ error: "missing" as const }, 404);
    }

    const report = await options.store.readById(access.membership.taxiParkId, reportId);
    if (!report) {
      return c.json({ error: "missing" as const }, 404);
    }

    if (!canEditReport(report, access.actor.id, access.membership.role)) {
      return c.json({ error: "forbidden" as const }, 403);
    }

    const json: unknown = withDefaultFuel(await c.req.json().catch(() => null));
    const inputErrors = shiftReportUpdateErrors(json);
    if (inputErrors) {
      return c.json(invalidBody(inputErrors), 400);
    }

    const parsed = updateShiftReportBodySchema.parse(json);
    const photos: ShiftReportPhoto[] = [];
    const photoErrors: ShiftReportFieldErrors = {};
    for (const [index, photo] of parsed.photos.entries()) {
      const key = photoField(index);
      if (isKeptPhoto(photo)) {
        const stored = await options.store.readPhoto(
          access.membership.taxiParkId,
          report.id,
          photo.slot as ShiftReportSlot,
        );
        if (stored === "missing") {
          if (key) {
            photoErrors[key] = "image";
          }
          continue;
        }
        photos.push(stored);
        continue;
      }

      const decoded = decodeCarPhoto(photo.contentType, photo.data);
      if (!decoded) {
        if (key) {
          photoErrors[key] = "image";
        }
        continue;
      }
      photos.push(decoded);
    }
    if (Object.keys(photoErrors).length > 0) {
      return c.json(invalidBody(photoErrors), 400);
    }

    const cashTips = report.createdByUserId === access.actor.id ? parsed.cashTips : report.cashTips;
    const updated = await options.store.update(access.membership.taxiParkId, report.id, {
      mileageStart: parsed.mileageStart,
      mileageEnd: parsed.mileageEnd,
      cashless: parsed.cashless,
      cash: parsed.cash,
      discount: parsed.discount,
      tip: parsed.tip,
      wash: parsed.wash,
      lineTime: parsed.lineTime,
      cashStart: parsed.cashStart,
      cashEnd: parsed.cashEnd,
      fuel: parsed.fuel,
      cashTips,
      shiftTotal: parsed.shiftTotal,
      photos,
    });
    if (!updated) {
      return c.json({ error: "missing" as const }, 404);
    }

    return c.json(shiftReportSchema.parse(forViewer(updated, access.actor.id, access.membership.role)), 200);
  });

  route.openapi(deleteShiftReportRouteDef, async (c) => {
    const access = await readMember(c.req.raw.headers);
    if ("error" in access) {
      return access.error === "unauthorized"
        ? c.json({ error: "unauthorized" as const }, 401)
        : c.json({ error: "forbidden" as const }, 403);
    }

    const reportId = c.req.param("id");
    if (!reportId) {
      return c.json({ error: "missing" as const }, 404);
    }

    const report = await options.store.readById(access.membership.taxiParkId, reportId);
    if (!report) {
      return c.json({ error: "missing" as const }, 404);
    }

    if (!canEditReport(report, access.actor.id, access.membership.role)) {
      return c.json({ error: "forbidden" as const }, 403);
    }

    const removed = await options.store.remove(access.membership.taxiParkId, report.id);
    if (!removed) {
      return c.json({ error: "missing" as const }, 404);
    }

    return c.json({ ok: true as const }, 200);
  });

  route.get(shiftReportPhotoPath.replaceAll("{id}", ":id").replaceAll("{slot}", ":slot"), async (c) => {
    const access = await readMember(c.req.raw.headers);
    if ("error" in access) {
      return access.error === "unauthorized"
        ? c.json({ error: "unauthorized" as const }, 401)
        : c.json({ error: "forbidden" as const }, 403);
    }

    const reportId = c.req.param("id");
    const slot = readSlot(c.req.param("slot"));
    if (!reportId || !slot) {
      return c.json({ error: "missing" as const }, 404);
    }

    const photo = await options.store.readPhoto(access.membership.taxiParkId, reportId, slot);
    if (photo === "missing") {
      return c.json({ error: "missing" as const }, 404);
    }

    return new Response(new Uint8Array(photo.bytes), {
      status: 200,
      headers: { "content-type": photo.contentType },
    });
  });

  return route;
}
