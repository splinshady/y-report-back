import { and, eq, isNotNull, sql } from "drizzle-orm";
import { createDb } from "./client.js";
import { taxiPark, taxiParkFormerMember, taxiParkJoinRequest, taxiParkMember, user } from "./schema.js";

type Database = ReturnType<typeof createDb>;

export type Driver = {
  userId: string;
  name: string;
  firstName: string;
  lastName: string | null;
  phone: string | null;
  email: string;
  image: string | null;
};

export type DriverLists = {
  current: Driver[];
  former: Driver[];
  requested: Driver[];
};

export type JoinRequest = {
  taxiParkName: string;
};

export type TeamStore = {
  listDrivers: (actorUserId: string) => Promise<DriverLists | "forbidden">;
  addDriver: (
    actorUserId: string,
    query: string,
  ) => Promise<Driver | "forbidden" | "invalid" | "missing" | "conflict" | "pending">;
  excludeDriver: (actorUserId: string, userId: string) => Promise<Driver | "forbidden" | "missing">;
  returnDriver: (
    actorUserId: string,
    userId: string,
  ) => Promise<Driver | "forbidden" | "missing" | "conflict" | "pending">;
  readJoinRequest: (userId: string) => Promise<JoinRequest | null>;
  confirmJoinRequest: (userId: string) => Promise<Driver | "missing" | "conflict">;
};

export type DriverQuery =
  | { kind: "invalid" }
  | { kind: "email"; email: string }
  | { kind: "phone" };

type Actor = {
  taxiParkId: string;
  role: "owner" | "worker";
};

export function phoneDigits(value: string): string {
  return value.replace(/\D/g, "");
}

export function classifyDriverQuery(query: string): DriverQuery {
  const trimmed = query.trim();
  if (trimmed.length === 0) {
    return { kind: "invalid" };
  }
  if (trimmed.includes("@")) {
    return { kind: "email", email: trimmed.toLowerCase() };
  }
  if (phoneDigits(trimmed).length === 0) {
    return { kind: "invalid" };
  }
  return { kind: "phone" };
}

export function emailsMatch(storedEmail: string, query: string): boolean {
  return storedEmail.trim().toLowerCase() === query.trim().toLowerCase();
}

export function phonesMatch(storedPhone: string, query: string): boolean {
  const stored = phoneDigits(storedPhone);
  const input = phoneDigits(query);
  return stored.length > 0 && stored === input;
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

function toDriver(row: {
  id: string;
  name: string;
  firstName: string | null;
  lastName: string | null;
  phone: string | null;
  email: string;
  image: string | null;
}): Driver {
  const firstName = row.firstName?.trim() ?? "";
  return {
    userId: row.id,
    name: row.name,
    firstName: firstName.length > 0 ? firstName : row.name,
    lastName: row.lastName,
    phone: row.phone,
    email: row.email,
    image: row.image,
  };
}

function sortDrivers(drivers: Driver[]): Driver[] {
  return [...drivers].sort((left, right) => {
    const byName = left.name.localeCompare(right.name);
    if (byName !== 0) {
      return byName;
    }
    return left.userId.localeCompare(right.userId);
  });
}

const driverColumns = {
  id: user.id,
  name: user.name,
  firstName: user.firstName,
  lastName: user.lastName,
  phone: user.phone,
  email: user.email,
  image: user.image,
};

async function readActor(db: Database, userId: string): Promise<Actor | null> {
  const rows = await db
    .select({
      taxiParkId: taxiParkMember.taxiParkId,
      role: taxiParkMember.role,
    })
    .from(taxiParkMember)
    .where(eq(taxiParkMember.userId, userId))
    .limit(1);

  const row = rows[0];
  if (!row) {
    return null;
  }
  if (row.role !== "owner" && row.role !== "worker") {
    throw new Error("Stored taxi park membership is invalid");
  }

  return { taxiParkId: row.taxiParkId, role: row.role };
}

async function readDriver(db: Database, userId: string): Promise<Driver | null> {
  const rows = await db.select(driverColumns).from(user).where(eq(user.id, userId)).limit(1);
  const row = rows[0];
  return row ? toDriver(row) : null;
}

async function findDrivers(db: Database, query: string): Promise<Driver[] | "invalid"> {
  const classified = classifyDriverQuery(query);
  if (classified.kind === "invalid") {
    return "invalid";
  }

  if (classified.kind === "email") {
    const rows = await db
      .select(driverColumns)
      .from(user)
      .where(sql`lower(btrim(${user.email})) = ${classified.email}`);
    return rows.filter((row) => emailsMatch(row.email, classified.email)).map(toDriver);
  }

  const rows = await db.select(driverColumns).from(user).where(isNotNull(user.phone));
  return rows.filter((row) => row.phone != null && phonesMatch(row.phone, query)).map(toDriver);
}

async function placeRequest(
  db: Database,
  taxiParkId: string,
  driver: Driver,
): Promise<Driver | "conflict" | "pending"> {
  try {
    const placed = await db.transaction(async (tx) => {
      const existing = await tx
        .select({ id: taxiParkMember.id })
        .from(taxiParkMember)
        .where(eq(taxiParkMember.userId, driver.userId))
        .limit(1);
      if (existing[0]) {
        return "conflict" as const;
      }

      const pending = await tx
        .select({ id: taxiParkJoinRequest.id })
        .from(taxiParkJoinRequest)
        .where(eq(taxiParkJoinRequest.userId, driver.userId))
        .limit(1);
      if (pending[0]) {
        return "pending" as const;
      }

      await tx.insert(taxiParkJoinRequest).values({
        id: crypto.randomUUID(),
        taxiParkId,
        userId: driver.userId,
      });
      return "ok" as const;
    });

    return placed === "ok" ? driver : placed;
  } catch (error) {
    if (isUniqueViolation(error)) {
      return "pending";
    }
    throw error;
  }
}

async function confirmJoin(db: Database, userId: string): Promise<Driver | "missing" | "conflict"> {
  const driver = await readDriver(db, userId);
  if (!driver) {
    return "missing";
  }

  try {
    const confirmed = await db.transaction(async (tx) => {
      const requests = await tx
        .select({
          id: taxiParkJoinRequest.id,
          taxiParkId: taxiParkJoinRequest.taxiParkId,
        })
        .from(taxiParkJoinRequest)
        .where(eq(taxiParkJoinRequest.userId, userId))
        .limit(1);
      const request = requests[0];
      if (!request) {
        return "missing" as const;
      }

      const members = await tx
        .select({ id: taxiParkMember.id })
        .from(taxiParkMember)
        .where(eq(taxiParkMember.userId, userId))
        .limit(1);
      if (members[0]) {
        await tx.delete(taxiParkJoinRequest).where(eq(taxiParkJoinRequest.id, request.id));
        return "conflict" as const;
      }

      await tx.insert(taxiParkMember).values({
        id: crypto.randomUUID(),
        taxiParkId: request.taxiParkId,
        userId,
        role: "worker",
      });
      await tx.delete(taxiParkJoinRequest).where(eq(taxiParkJoinRequest.id, request.id));
      await tx
        .delete(taxiParkFormerMember)
        .where(and(eq(taxiParkFormerMember.taxiParkId, request.taxiParkId), eq(taxiParkFormerMember.userId, userId)));
      return "ok" as const;
    });

    return confirmed === "ok" ? driver : confirmed;
  } catch (error) {
    if (isUniqueViolation(error)) {
      return "conflict";
    }
    throw error;
  }
}

export function createDrizzleTeamStore(db: Database): TeamStore {
  return {
    async listDrivers(actorUserId) {
      const actor = await readActor(db, actorUserId);
      if (!actor || actor.role !== "owner") {
        return "forbidden";
      }

      const currentRows = await db
        .select(driverColumns)
        .from(taxiParkMember)
        .innerJoin(user, eq(user.id, taxiParkMember.userId))
        .where(eq(taxiParkMember.taxiParkId, actor.taxiParkId));

      const formerRows = await db
        .select(driverColumns)
        .from(taxiParkFormerMember)
        .innerJoin(user, eq(user.id, taxiParkFormerMember.userId))
        .where(eq(taxiParkFormerMember.taxiParkId, actor.taxiParkId));

      const requestedRows = await db
        .select(driverColumns)
        .from(taxiParkJoinRequest)
        .innerJoin(user, eq(user.id, taxiParkJoinRequest.userId))
        .where(eq(taxiParkJoinRequest.taxiParkId, actor.taxiParkId));

      return {
        current: sortDrivers(currentRows.map(toDriver)),
        former: sortDrivers(formerRows.map(toDriver)),
        requested: sortDrivers(requestedRows.map(toDriver)),
      };
    },

    async addDriver(actorUserId, query) {
      const actor = await readActor(db, actorUserId);
      if (!actor || actor.role !== "owner") {
        return "forbidden";
      }

      const found = await findDrivers(db, query);
      if (found === "invalid") {
        return "invalid";
      }
      if (found.length !== 1) {
        return "missing";
      }

      const driver = found[0];
      if (!driver) {
        return "missing";
      }

      return placeRequest(db, actor.taxiParkId, driver);
    },

    async excludeDriver(actorUserId, userId) {
      const actor = await readActor(db, actorUserId);
      if (!actor || actor.role !== "owner") {
        return "forbidden";
      }

      const driver = await readDriver(db, userId);
      if (!driver) {
        return "missing";
      }

      try {
        const excluded = await db.transaction(async (tx) => {
          const rows = await tx
            .select({
              id: taxiParkMember.id,
              taxiParkId: taxiParkMember.taxiParkId,
              role: taxiParkMember.role,
            })
            .from(taxiParkMember)
            .where(eq(taxiParkMember.userId, userId))
            .limit(1);
          const target = rows[0];
          if (!target || target.taxiParkId !== actor.taxiParkId || target.role !== "worker") {
            if (target && target.taxiParkId === actor.taxiParkId && target.role === "owner") {
              return "forbidden" as const;
            }
            return "missing" as const;
          }

          await tx.delete(taxiParkMember).where(eq(taxiParkMember.id, target.id));
          await tx
            .insert(taxiParkFormerMember)
            .values({
              id: crypto.randomUUID(),
              taxiParkId: actor.taxiParkId,
              userId,
              excludedAt: new Date(),
            })
            .onConflictDoUpdate({
              target: [taxiParkFormerMember.taxiParkId, taxiParkFormerMember.userId],
              set: { excludedAt: new Date() },
            });
          return "ok" as const;
        });

        if (excluded !== "ok") {
          return excluded;
        }
        return driver;
      } catch (error) {
        if (isUniqueViolation(error)) {
          return "missing";
        }
        throw error;
      }
    },

    async returnDriver(actorUserId, userId) {
      const actor = await readActor(db, actorUserId);
      if (!actor || actor.role !== "owner") {
        return "forbidden";
      }

      const driver = await readDriver(db, userId);
      if (!driver) {
        return "missing";
      }

      const former = await db
        .select({ id: taxiParkFormerMember.id })
        .from(taxiParkFormerMember)
        .where(and(eq(taxiParkFormerMember.taxiParkId, actor.taxiParkId), eq(taxiParkFormerMember.userId, userId)))
        .limit(1);
      if (!former[0]) {
        return "missing";
      }

      return placeRequest(db, actor.taxiParkId, driver);
    },

    async readJoinRequest(userId) {
      const rows = await db
        .select({ taxiParkName: taxiPark.name })
        .from(taxiParkJoinRequest)
        .innerJoin(taxiPark, eq(taxiPark.id, taxiParkJoinRequest.taxiParkId))
        .where(eq(taxiParkJoinRequest.userId, userId))
        .limit(1);
      const row = rows[0];
      return row ? { taxiParkName: row.taxiParkName } : null;
    },

    async confirmJoinRequest(userId) {
      return confirmJoin(db, userId);
    },
  };
}
