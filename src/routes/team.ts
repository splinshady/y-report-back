import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import { classifyDriverQuery, type TeamStore } from "../db/team-store.js";

export const teamDriversPath = "/team/drivers";
export const teamDriverExcludePath = "/team/drivers/{userId}/exclude";
export const teamDriverReturnPath = "/team/drivers/{userId}/return";
export const teamJoinRequestPath = "/team/join-request";
export const teamJoinRequestConfirmPath = "/team/join-request/confirm";

export const driverSchema = z.object({
  userId: z.string(),
  name: z.string(),
  firstName: z.string(),
  lastName: z.string().nullable(),
  phone: z.string().nullable(),
  email: z.string(),
  image: z.string().nullable(),
});

export const driversResponseSchema = z.object({
  current: z.array(driverSchema),
  former: z.array(driverSchema),
  requested: z.array(driverSchema),
});

export const joinRequestResponseSchema = z.object({
  request: z
    .object({
      taxiParkName: z.string(),
    })
    .nullable(),
});

const teamErrorSchema = z.object({
  error: z.enum(["unauthorized", "forbidden", "invalid", "conflict", "pending", "missing"]),
});

const addDriverBodySchema = z.object({
  query: z.string(),
});

const errorResponse = {
  description: "Водителя нельзя изменить",
  content: {
    "application/json": {
      schema: teamErrorSchema,
    },
  },
} as const;

const driverResponse = {
  description: "Водитель",
  content: {
    "application/json": {
      schema: driverSchema,
    },
  },
} as const;

const listRoute = createRoute({
  method: "get",
  path: teamDriversPath,
  responses: {
    200: {
      description: "Водители таксопарка",
      content: {
        "application/json": {
          schema: driversResponseSchema,
        },
      },
    },
    401: errorResponse,
    403: errorResponse,
  },
});

const addRoute = createRoute({
  method: "post",
  path: teamDriversPath,
  responses: {
    201: {
      description: "Запрос на вход отправлен",
      content: {
        "application/json": {
          schema: driverSchema,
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

const excludeRoute = createRoute({
  method: "post",
  path: teamDriverExcludePath,
  responses: {
    200: driverResponse,
    401: errorResponse,
    403: errorResponse,
    404: errorResponse,
  },
});

const joinRequestRoute = createRoute({
  method: "get",
  path: teamJoinRequestPath,
  responses: {
    200: {
      description: "Запрос на вход в таксопарк",
      content: {
        "application/json": {
          schema: joinRequestResponseSchema,
        },
      },
    },
    401: errorResponse,
  },
});

const confirmJoinRequestRoute = createRoute({
  method: "post",
  path: teamJoinRequestConfirmPath,
  responses: {
    200: driverResponse,
    401: errorResponse,
    404: errorResponse,
    409: errorResponse,
  },
});

const returnRoute = createRoute({
  method: "post",
  path: teamDriverReturnPath,
  responses: {
    200: driverResponse,
    401: errorResponse,
    403: errorResponse,
    404: errorResponse,
    409: errorResponse,
  },
});

export function createTeamRoute(options: {
  store: TeamStore;
  getSession: (headers: Headers) => Promise<{ id: string } | null>;
}) {
  const route = new OpenAPIHono();

  route.openapi(listRoute, async (c) => {
    const actor = await options.getSession(c.req.raw.headers);
    if (!actor) {
      return c.json({ error: "unauthorized" as const }, 401);
    }

    const lists = await options.store.listDrivers(actor.id);
    if (lists === "forbidden") {
      return c.json({ error: "forbidden" as const }, 403);
    }

    return c.json(driversResponseSchema.parse(lists), 200);
  });

  route.openapi(addRoute, async (c) => {
    const actor = await options.getSession(c.req.raw.headers);
    if (!actor) {
      return c.json({ error: "unauthorized" as const }, 401);
    }

    const json: unknown = await c.req.json().catch(() => null);
    const parsed = addDriverBodySchema.safeParse(json);
    if (!parsed.success || classifyDriverQuery(parsed.data.query).kind === "invalid") {
      return c.json({ error: "invalid" as const }, 400);
    }

    const added = await options.store.addDriver(actor.id, parsed.data.query);
    if (added === "forbidden") {
      return c.json({ error: "forbidden" as const }, 403);
    }
    if (added === "invalid") {
      return c.json({ error: "invalid" as const }, 400);
    }
    if (added === "missing") {
      return c.json({ error: "missing" as const }, 404);
    }
    if (added === "conflict") {
      return c.json({ error: "conflict" as const }, 409);
    }
    if (added === "pending") {
      return c.json({ error: "pending" as const }, 409);
    }

    return c.json(driverSchema.parse(added), 201);
  });

  route.openapi(excludeRoute, async (c) => {
    const actor = await options.getSession(c.req.raw.headers);
    if (!actor) {
      return c.json({ error: "unauthorized" as const }, 401);
    }

    const excluded = await options.store.excludeDriver(actor.id, c.req.param("userId"));
    if (excluded === "forbidden") {
      return c.json({ error: "forbidden" as const }, 403);
    }
    if (excluded === "missing") {
      return c.json({ error: "missing" as const }, 404);
    }

    return c.json(driverSchema.parse(excluded), 200);
  });

  route.openapi(returnRoute, async (c) => {
    const actor = await options.getSession(c.req.raw.headers);
    if (!actor) {
      return c.json({ error: "unauthorized" as const }, 401);
    }

    const returned = await options.store.returnDriver(actor.id, c.req.param("userId"));
    if (returned === "forbidden") {
      return c.json({ error: "forbidden" as const }, 403);
    }
    if (returned === "missing") {
      return c.json({ error: "missing" as const }, 404);
    }
    if (returned === "conflict") {
      return c.json({ error: "conflict" as const }, 409);
    }
    if (returned === "pending") {
      return c.json({ error: "pending" as const }, 409);
    }

    return c.json(driverSchema.parse(returned), 200);
  });

  route.openapi(joinRequestRoute, async (c) => {
    const actor = await options.getSession(c.req.raw.headers);
    if (!actor) {
      return c.json({ error: "unauthorized" as const }, 401);
    }

    const request = await options.store.readJoinRequest(actor.id);
    return c.json(joinRequestResponseSchema.parse({ request }), 200);
  });

  route.openapi(confirmJoinRequestRoute, async (c) => {
    const actor = await options.getSession(c.req.raw.headers);
    if (!actor) {
      return c.json({ error: "unauthorized" as const }, 401);
    }

    const confirmed = await options.store.confirmJoinRequest(actor.id);
    if (confirmed === "missing") {
      return c.json({ error: "missing" as const }, 404);
    }
    if (confirmed === "conflict") {
      return c.json({ error: "conflict" as const }, 409);
    }

    return c.json(driverSchema.parse(confirmed), 200);
  });

  return route;
}
