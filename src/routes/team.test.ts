import { OpenAPIHono } from "@hono/zod-openapi";
import { describe, expect, it } from "vitest";
import {
  classifyDriverQuery,
  emailsMatch,
  phonesMatch,
  type Driver,
  type TeamStore,
} from "../db/team-store.js";
import {
  createTeamRoute,
  driverSchema,
  driversResponseSchema,
  teamDriverExcludePath,
  teamDriverReturnPath,
  teamDriversPath,
  teamJoinRequestConfirmPath,
} from "./team.js";

type Membership = {
  userId: string;
  taxiParkId: string;
  role: "owner" | "worker";
};

type FormerRow = {
  taxiParkId: string;
  userId: string;
};

type RequestRow = {
  taxiParkId: string;
  userId: string;
};

function createMemoryStore(options: {
  people: Driver[];
  members?: Membership[];
  former?: FormerRow[];
  requests?: RequestRow[];
  parkNames?: Record<string, string>;
}) {
  const people = options.people.map((person) => ({ ...person }));
  const members = (options.members ?? []).map((member) => ({ ...member }));
  const former = (options.former ?? []).map((row) => ({ ...row }));
  const requests = (options.requests ?? []).map((row) => ({ ...row }));
  const parkNames = options.parkNames ?? { "park-north": "Север", "park-south": "Юг" };
  const calls = { list: 0, add: 0, exclude: 0, return: 0, confirm: 0 };

  function place(taxiParkId: string, person: Driver): Driver | "conflict" | "pending" {
    if (members.some((member) => member.userId === person.userId)) {
      return "conflict";
    }
    if (requests.some((row) => row.userId === person.userId)) {
      return "pending";
    }
    requests.push({ taxiParkId, userId: person.userId });
    return { ...person };
  }

  function actor(userId: string) {
    const membership = members.find((member) => member.userId === userId);
    if (!membership || membership.role !== "owner") {
      return null;
    }
    return membership;
  }

  function driverOf(userId: string): Driver | null {
    const person = people.find((item) => item.userId === userId);
    return person ? { ...person } : null;
  }

  const store: TeamStore = {
    async listDrivers(actorUserId) {
      calls.list += 1;
      const owner = actor(actorUserId);
      if (!owner) {
        return "forbidden";
      }

      const current = members
        .filter((member) => member.taxiParkId === owner.taxiParkId)
        .map((member) => driverOf(member.userId))
        .filter((driver): driver is Driver => driver != null);
      const formerDrivers = former
        .filter((row) => row.taxiParkId === owner.taxiParkId)
        .map((row) => driverOf(row.userId))
        .filter((driver): driver is Driver => driver != null);
      const requested = requests
        .filter((row) => row.taxiParkId === owner.taxiParkId)
        .map((row) => driverOf(row.userId))
        .filter((driver): driver is Driver => driver != null);

      return { current, former: formerDrivers, requested };
    },

    async addDriver(actorUserId, query) {
      calls.add += 1;
      const owner = actor(actorUserId);
      if (!owner) {
        return "forbidden";
      }

      const classified = classifyDriverQuery(query);
      if (classified.kind === "invalid") {
        return "invalid";
      }

      const matches = people.filter((person) => {
        if (classified.kind === "email") {
          return emailsMatch(person.email, classified.email);
        }
        return person.phone != null && phonesMatch(person.phone, query);
      });
      if (matches.length !== 1) {
        return "missing";
      }

      const person = matches[0];
      if (!person) {
        return "missing";
      }
      return place(owner.taxiParkId, person);
    },

    async excludeDriver(actorUserId, userId) {
      calls.exclude += 1;
      const owner = actor(actorUserId);
      if (!owner) {
        return "forbidden";
      }

      const target = members.find((member) => member.userId === userId);
      if (!target || target.taxiParkId !== owner.taxiParkId || target.role !== "worker") {
        if (target && target.taxiParkId === owner.taxiParkId && target.role === "owner") {
          return "forbidden";
        }
        return "missing";
      }

      const driver = driverOf(userId);
      if (!driver) {
        return "missing";
      }

      const index = members.findIndex((member) => member.userId === userId);
      members.splice(index, 1);
      if (!former.some((row) => row.taxiParkId === owner.taxiParkId && row.userId === userId)) {
        former.push({ taxiParkId: owner.taxiParkId, userId });
      }
      return driver;
    },

    async returnDriver(actorUserId, userId) {
      calls.return += 1;
      const owner = actor(actorUserId);
      if (!owner) {
        return "forbidden";
      }

      const driver = driverOf(userId);
      if (!driver) {
        return "missing";
      }
      if (!former.some((row) => row.taxiParkId === owner.taxiParkId && row.userId === userId)) {
        return "missing";
      }

      return place(owner.taxiParkId, driver);
    },

    async readJoinRequest(userId) {
      const request = requests.find((row) => row.userId === userId);
      if (!request) {
        return null;
      }
      return { taxiParkName: parkNames[request.taxiParkId] ?? request.taxiParkId };
    },

    async confirmJoinRequest(userId) {
      calls.confirm += 1;
      const driver = driverOf(userId);
      const index = requests.findIndex((row) => row.userId === userId);
      const request = index >= 0 ? requests[index] : undefined;
      if (!driver || !request) {
        return "missing";
      }
      if (members.some((member) => member.userId === userId)) {
        requests.splice(index, 1);
        return "conflict";
      }

      members.push({ userId, taxiParkId: request.taxiParkId, role: "worker" });
      requests.splice(index, 1);
      const formerIndex = former.findIndex(
        (row) => row.taxiParkId === request.taxiParkId && row.userId === userId,
      );
      if (formerIndex >= 0) {
        former.splice(formerIndex, 1);
      }
      return driver;
    },
  };

  return { store, members, former, requests, calls, people };
}

function createApp(store: TeamStore) {
  const app = new OpenAPIHono();
  app.route(
    "/api",
    createTeamRoute({
      store,
      getSession: async (headers) => {
        const id = headers.get("x-user-id");
        if (!id) {
          return null;
        }
        return { id };
      },
    }),
  );
  return app;
}

function asUser(userId: string | null, json = false): HeadersInit {
  const headers: Record<string, string> = {};
  if (userId) {
    headers["x-user-id"] = userId;
  }
  if (json) {
    headers["content-type"] = "application/json";
  }
  return headers;
}

function person(driver: Pick<Driver, "userId" | "name" | "phone" | "email">): Driver {
  return {
    ...driver,
    firstName: driver.name,
    lastName: null,
    image: null,
  };
}

const owner = person({
  userId: "user-owner",
  name: "Ольга",
  phone: "+7 900 000-00-01",
  email: "olga@example.com",
});
const worker = person({
  userId: "user-worker",
  name: "Мария",
  phone: "+7 (999) 123-45-67",
  email: "Maria@Example.com",
});
const noPhone = person({
  userId: "user-nophone",
  name: "Илья",
  phone: null,
  email: "ilya@example.com",
});
const twin = person({
  userId: "user-twin",
  name: "Пётр",
  phone: "7 999 123 45 67",
  email: "petr@example.com",
});
const otherOwner = person({
  userId: "user-other",
  name: "Сергей",
  phone: "79990000002",
  email: "sergey@example.com",
});
const otherWorker = person({
  userId: "user-south",
  name: "Анна",
  phone: "79001112233",
  email: "anna@example.com",
});
const guest = person({
  userId: "user-guest",
  name: "Кирилл",
  phone: "+7 (900) 555-66-77",
  email: "guest@example.com",
});

function park() {
  return createMemoryStore({
    people: [owner, worker, noPhone, twin, otherOwner, otherWorker, guest],
    members: [
      { userId: owner.userId, taxiParkId: "park-north", role: "owner" },
      { userId: worker.userId, taxiParkId: "park-north", role: "worker" },
      { userId: noPhone.userId, taxiParkId: "park-north", role: "worker" },
      { userId: otherOwner.userId, taxiParkId: "park-south", role: "owner" },
      { userId: otherWorker.userId, taxiParkId: "park-south", role: "worker" },
    ],
    former: [{ taxiParkId: "park-north", userId: otherWorker.userId }],
  });
}

describe("team drivers", () => {
  it("без сессии ничего не меняет", async () => {
    const memory = park();
    const app = createApp(memory.store);
    const before = structuredClone(memory.members);

    const listed = await app.request(`/api${teamDriversPath}`);
    const added = await app.request(`/api${teamDriversPath}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ query: worker.email }),
    });
    const excluded = await app.request(`/api${teamDriverExcludePath.replace("{userId}", worker.userId)}`, {
      method: "POST",
    });
    const returned = await app.request(`/api${teamDriverReturnPath.replace("{userId}", worker.userId)}`, {
      method: "POST",
    });

    expect(listed.status).toBe(401);
    expect(added.status).toBe(401);
    expect(excluded.status).toBe(401);
    expect(returned.status).toBe(401);
    expect(await added.json()).toEqual({ error: "unauthorized" });
    expect(memory.calls).toEqual({ list: 0, add: 0, exclude: 0, return: 0, confirm: 0 });
    expect(memory.members).toEqual(before);
  });

  it("владелец видит себя, работников и бывших, пустой номер остаётся null", async () => {
    const memory = park();
    const app = createApp(memory.store);

    const listed = await app.request(`/api${teamDriversPath}`, { headers: asUser(owner.userId) });
    expect(listed.status).toBe(200);
    const body = driversResponseSchema.parse(await listed.json());

    expect(body.current.map((driver) => driver.userId).sort()).toEqual(
      [owner.userId, noPhone.userId, worker.userId].sort(),
    );
    expect(body.current.find((driver) => driver.userId === owner.userId)).toMatchObject({
      name: owner.name,
      email: owner.email,
      phone: owner.phone,
    });
    expect(body.former.map((driver) => driver.userId)).toEqual([otherWorker.userId]);
    expect(body.current.find((driver) => driver.userId === noPhone.userId)).toMatchObject({
      phone: null,
      email: noPhone.email,
      name: noPhone.name,
    });
    expect(body.former[0]).toMatchObject({
      userId: otherWorker.userId,
      email: otherWorker.email,
      phone: otherWorker.phone,
    });
  });

  it("пустой запрос и строка без почты и цифр не ищут человека", async () => {
    const memory = park();
    const app = createApp(memory.store);
    const headers = asUser(owner.userId, true);
    const before = memory.members.length;

    const empty = await app.request(`/api${teamDriversPath}`, {
      method: "POST",
      headers,
      body: JSON.stringify({ query: "   " }),
    });
    const text = await app.request(`/api${teamDriversPath}`, {
      method: "POST",
      headers,
      body: JSON.stringify({ query: "abc" }),
    });

    expect(empty.status).toBe(400);
    expect(text.status).toBe(400);
    expect(await empty.json()).toEqual({ error: "invalid" });
    expect(memory.calls.add).toBe(0);
    expect(memory.members).toHaveLength(before);
    expect(memory.people).toHaveLength(7);
  });

  it("почта без регистра и номер по цифрам добавляют работника, 8 не находит 7", async () => {
    const memory = park();
    const app = createApp(memory.store);
    const headers = asUser(owner.userId, true);

    const eight = await app.request(`/api${teamDriversPath}`, {
      method: "POST",
      headers,
      body: JSON.stringify({ query: "8 999 123-45-67" }),
    });
    expect(eight.status).toBe(404);
    expect(await eight.json()).toEqual({ error: "missing" });
    expect(memory.members.some((member) => member.userId === worker.userId && member.role === "worker")).toBe(true);

    const sameEmail = await app.request(`/api${teamDriversPath}`, {
      method: "POST",
      headers,
      body: JSON.stringify({ query: " maria@example.com " }),
    });
    expect(sameEmail.status).toBe(409);
    expect(await sameEmail.json()).toEqual({ error: "conflict" });

    const byPhone = await app.request(`/api${teamDriversPath}`, {
      method: "POST",
      headers,
      body: JSON.stringify({ query: "7 900 555-66-77" }),
    });
    expect(byPhone.status).toBe(201);
    expect(driverSchema.parse(await byPhone.json())).toMatchObject({
      userId: guest.userId,
      phone: guest.phone,
    });
    const missedEight = await app.request(`/api${teamDriversPath}`, {
      method: "POST",
      headers,
      body: JSON.stringify({ query: "8 900 555-66-77" }),
    });
    expect(missedEight.status).toBe(404);

    const fresh = createMemoryStore({
      people: [owner, worker],
      members: [{ userId: owner.userId, taxiParkId: "park-north", role: "owner" }],
    });
    const freshApp = createApp(fresh.store);
    const added = await freshApp.request(`/api${teamDriversPath}`, {
      method: "POST",
      headers,
      body: JSON.stringify({ query: "  maria@example.com " }),
    });
    expect(added.status).toBe(201);
    expect(driverSchema.parse(await added.json())).toMatchObject({
      userId: worker.userId,
      email: worker.email,
      phone: worker.phone,
    });
    expect(fresh.members).toEqual([{ userId: owner.userId, taxiParkId: "park-north", role: "owner" }]);
    expect(fresh.requests).toEqual([{ userId: worker.userId, taxiParkId: "park-north" }]);
    expect(fresh.people).toHaveLength(2);
  });

  it("несколько совпадений и неизвестный человек не создают пользователя", async () => {
    const memory = park();
    const app = createApp(memory.store);
    const headers = asUser(owner.userId, true);
    const before = memory.members.map((member) => ({ ...member }));

    const many = await app.request(`/api${teamDriversPath}`, {
      method: "POST",
      headers,
      body: JSON.stringify({ query: "+7 (999) 123-45-67" }),
    });
    const unknown = await app.request(`/api${teamDriversPath}`, {
      method: "POST",
      headers,
      body: JSON.stringify({ query: "missing@example.com" }),
    });

    expect(many.status).toBe(404);
    expect(unknown.status).toBe(404);
    expect(await unknown.json()).toEqual({ error: "missing" });
    expect(memory.members).toEqual(before);
    expect(memory.people).toHaveLength(7);
  });

  it("уже в этом парке и уже в другом парке не меняют членство", async () => {
    const memory = park();
    const app = createApp(memory.store);
    const headers = asUser(owner.userId, true);
    const before = structuredClone({ members: memory.members, former: memory.former });

    const same = await app.request(`/api${teamDriversPath}`, {
      method: "POST",
      headers,
      body: JSON.stringify({ query: noPhone.email }),
    });
    const other = await app.request(`/api${teamDriversPath}`, {
      method: "POST",
      headers,
      body: JSON.stringify({ query: otherWorker.email }),
    });
    const returned = await app.request(`/api${teamDriverReturnPath.replace("{userId}", otherWorker.userId)}`, {
      method: "POST",
      headers: asUser(owner.userId),
    });

    expect(same.status).toBe(409);
    expect(other.status).toBe(409);
    expect(returned.status).toBe(409);
    expect(await other.json()).toEqual({ error: "conflict" });
    expect(memory.members).toEqual(before.members);
    expect(memory.former).toEqual(before.former);
  });

  it("исключение и возврат двигают только членство этого парка", async () => {
    const memory = park();
    const app = createApp(memory.store);

    const excluded = await app.request(`/api${teamDriverExcludePath.replace("{userId}", worker.userId)}`, {
      method: "POST",
      headers: asUser(owner.userId),
    });
    expect(excluded.status).toBe(200);
    expect(driverSchema.parse(await excluded.json()).userId).toBe(worker.userId);
    expect(memory.members.some((member) => member.userId === worker.userId)).toBe(false);
    expect(memory.former).toContainEqual({ taxiParkId: "park-north", userId: worker.userId });
    expect(memory.former).toContainEqual({ taxiParkId: "park-north", userId: otherWorker.userId });

    const listed = driversResponseSchema.parse(
      await (await app.request(`/api${teamDriversPath}`, { headers: asUser(owner.userId) })).json(),
    );
    expect(listed.current.map((driver) => driver.userId).sort()).toEqual([owner.userId, noPhone.userId].sort());
    expect(listed.former.map((driver) => driver.userId).sort()).toEqual([otherWorker.userId, worker.userId].sort());

    const returned = await app.request(`/api${teamDriverReturnPath.replace("{userId}", worker.userId)}`, {
      method: "POST",
      headers: asUser(owner.userId),
    });
    expect(returned.status).toBe(200);
    expect(memory.members.some((member) => member.userId === worker.userId)).toBe(false);
    expect(memory.requests).toContainEqual({ taxiParkId: "park-north", userId: worker.userId });
    expect(memory.former).toContainEqual({ taxiParkId: "park-north", userId: worker.userId });

    const confirmed = await app.request(`/api${teamJoinRequestConfirmPath}`, {
      method: "POST",
      headers: asUser(worker.userId),
    });
    expect(confirmed.status).toBe(200);
    expect(memory.members).toContainEqual({ userId: worker.userId, taxiParkId: "park-north", role: "worker" });
    expect(memory.requests).toEqual([]);
    expect(memory.former.some((row) => row.userId === worker.userId)).toBe(false);
    expect(memory.former).toContainEqual({ taxiParkId: "park-north", userId: otherWorker.userId });
  });

  it("добавить снова снимает историю этого парка и оставляет чужую", async () => {
    const memory = createMemoryStore({
      people: [owner, worker, otherWorker],
      members: [{ userId: owner.userId, taxiParkId: "park-north", role: "owner" }],
      former: [
        { taxiParkId: "park-north", userId: worker.userId },
        { taxiParkId: "park-south", userId: worker.userId },
      ],
    });
    const app = createApp(memory.store);

    const added = await app.request(`/api${teamDriversPath}`, {
      method: "POST",
      headers: asUser(owner.userId, true),
      body: JSON.stringify({ query: "79991234567" }),
    });

    expect(added.status).toBe(201);
    expect(memory.requests).toEqual([{ taxiParkId: "park-north", userId: worker.userId }]);
    expect(memory.members).toEqual([{ userId: owner.userId, taxiParkId: "park-north", role: "owner" }]);
    expect(memory.former).toEqual([
      { taxiParkId: "park-north", userId: worker.userId },
      { taxiParkId: "park-south", userId: worker.userId },
    ]);

    const confirmed = await app.request(`/api${teamJoinRequestConfirmPath}`, {
      method: "POST",
      headers: asUser(worker.userId),
    });
    expect(confirmed.status).toBe(200);
    expect(memory.members).toContainEqual({ userId: worker.userId, taxiParkId: "park-north", role: "worker" });
    expect(memory.former).toEqual([{ taxiParkId: "park-south", userId: worker.userId }]);
  });

  it("работник не меняет водителей", async () => {
    const memory = park();
    const app = createApp(memory.store);
    const before = structuredClone({ members: memory.members, former: memory.former });

    const listed = await app.request(`/api${teamDriversPath}`, { headers: asUser(worker.userId) });
    const added = await app.request(`/api${teamDriversPath}`, {
      method: "POST",
      headers: asUser(worker.userId, true),
      body: JSON.stringify({ query: otherOwner.email }),
    });
    const excluded = await app.request(`/api${teamDriverExcludePath.replace("{userId}", noPhone.userId)}`, {
      method: "POST",
      headers: asUser(worker.userId),
    });
    const returned = await app.request(`/api${teamDriverReturnPath.replace("{userId}", otherWorker.userId)}`, {
      method: "POST",
      headers: asUser(worker.userId),
    });

    expect(listed.status).toBe(403);
    expect(added.status).toBe(403);
    expect(excluded.status).toBe(403);
    expect(returned.status).toBe(403);
    expect(await added.json()).toEqual({ error: "forbidden" });
    expect(memory.members).toEqual(before.members);
    expect(memory.former).toEqual(before.former);
  });

  it("чужой парк не видит и не меняет чужих водителей, владельца исключить нельзя", async () => {
    const memory = park();
    const app = createApp(memory.store);
    const before = structuredClone(memory.members);

    const listed = driversResponseSchema.parse(
      await (await app.request(`/api${teamDriversPath}`, { headers: asUser(otherOwner.userId) })).json(),
    );
    expect(listed.current.map((driver) => driver.userId).sort()).toEqual(
      [otherOwner.userId, otherWorker.userId].sort(),
    );
    expect(listed.former).toEqual([]);
    expect(listed.current.some((driver) => driver.userId === worker.userId || driver.userId === owner.userId)).toBe(
      false,
    );

    const excluded = await app.request(`/api${teamDriverExcludePath.replace("{userId}", worker.userId)}`, {
      method: "POST",
      headers: asUser(otherOwner.userId),
    });
    const ownerExcluded = await app.request(`/api${teamDriverExcludePath.replace("{userId}", owner.userId)}`, {
      method: "POST",
      headers: asUser(owner.userId),
    });
    const missing = await app.request(`/api${teamDriverExcludePath.replace("{userId}", "missing-user")}`, {
      method: "POST",
      headers: asUser(owner.userId),
    });

    expect(excluded.status).toBe(404);
    expect(ownerExcluded.status).toBe(403);
    expect(missing.status).toBe(404);
    expect(memory.members).toEqual(before);
    expect(memory.members.find((member) => member.userId === owner.userId)?.role).toBe("owner");
  });
});
