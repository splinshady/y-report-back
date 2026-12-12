import { and, eq, isNotNull, sql } from "drizzle-orm";
import { createDb } from "./client.js";
import { taxiParkFormerMember, taxiParkMember, user } from "./schema.js";

type Database = ReturnType<typeof createDb>;

export type Driver = {
  userId: string;
  name: string;
  phone: string | null;
  email: string;
};

export type DriverLists = {
  current: Driver[];
  former: Driver[];
};

export type TeamStore = {
  listDrivers: (actorUserId: string) => Promise<DriverLists | "forbidden">;
  addDriver: (
    actorUserId: string,
    query: string,
  ) => Promise<Driver | "forbidden" | "invalid" | "missing" | "conflict">;
  excludeDriver: (actorUserId: string, userId: string) => Promise<Driver | "forbidden" | "missing">;
  returnDriver: (
    actorUserId: string,
    userId: string,
  ) => Promise<Driver | "forbidden" | "missing" | "conflict">;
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

function toDriver(row: { id: string; name: string; phone: string | null; email: string }): Driver {
  return {
    userId: row.id,
    name: row.name,
    phone: row.phone,
    email: row.email,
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
  phone: user.phone,
  email: user.email,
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

async function attachWorker(db: Database, taxiParkId: string, driver: Driver): Promise<Driver | "conflict"> {
  try {
    const attached = await db.transaction(async (tx) => {
      const existing = await tx
        .select({ id: taxiParkMember.id })
        .from(taxiParkMember)
        .where(eq(taxiParkMember.userId, driver.userId))
        .limit(1);
      if (existing[0]) {
        return false;
      }

      await tx.insert(taxiParkMember).values({
        id: crypto.randomUUID(),
        taxiParkId,
        userId: driver.userId,
        role: "worker",
      });
      await tx
        .delete(taxiParkFormerMember)
        .where(and(eq(taxiParkFormerMember.taxiParkId, taxiParkId), eq(taxiParkFormerMember.userId, driver.userId)));
      return true;
    });

    return attached ? driver : "conflict";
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
        .where(and(eq(taxiParkMember.taxiParkId, actor.taxiParkId), eq(taxiParkMember.role, "worker")));

      const formerRows = await db
        .select(driverColumns)
        .from(taxiParkFormerMember)
        .innerJoin(user, eq(user.id, taxiParkFormerMember.userId))
        .where(eq(taxiParkFormerMember.taxiParkId, actor.taxiParkId));

      return {
        current: sortDrivers(currentRows.map(toDriver)),
        former: sortDrivers(formerRows.map(toDriver)),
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

      return attachWorker(db, actor.taxiParkId, driver);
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

      return attachWorker(db, actor.taxiParkId, driver);
    },
  };
}
