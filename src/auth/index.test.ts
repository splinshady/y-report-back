import { Hono } from "hono";
import { afterEach, describe, expect, it, vi } from "vitest";

const betterAuth = vi.hoisted(() => vi.fn());

vi.mock("pg", () => {
  class Pool {
    constructor() {
      throw new Error("Database connection should not be opened");
    }
  }

  return { Pool, default: { Pool } };
});

vi.mock("../db/client.js", () => ({
  createDb: () => ({ mocked: true }),
}));

vi.mock("better-auth/adapters/drizzle", () => ({
  drizzleAdapter: () => ({ kind: "drizzle" }),
}));

vi.mock("better-auth", () => ({
  betterAuth: (...args: unknown[]) => betterAuth(...args),
}));

const { createAuth, mapYandexProfileToUser, mountAuth, readYandexPhone } = await import("./index.js");

describe("createAuth", () => {
  const previousClientId = process.env.YANDEX_CLIENT_ID;
  const previousClientSecret = process.env.YANDEX_CLIENT_SECRET;
  const previousAuthUrl = process.env.BETTER_AUTH_URL;

  afterEach(() => {
    if (previousClientId === undefined) {
      delete process.env.YANDEX_CLIENT_ID;
    } else {
      process.env.YANDEX_CLIENT_ID = previousClientId;
    }

    if (previousClientSecret === undefined) {
      delete process.env.YANDEX_CLIENT_SECRET;
    } else {
      process.env.YANDEX_CLIENT_SECRET = previousClientSecret;
    }

    if (previousAuthUrl === undefined) {
      delete process.env.BETTER_AUTH_URL;
    } else {
      process.env.BETTER_AUTH_URL = previousAuthUrl;
    }

    betterAuth.mockReset();
  });

  it("передаёт только yandex из окружения и отдаёт обработчик на /api/auth", async () => {
    process.env.YANDEX_CLIENT_ID = "env-client-id";
    process.env.YANDEX_CLIENT_SECRET = "env-client-secret";
    delete process.env.BETTER_AUTH_URL;

    const handler = vi.fn(async (request: Request) => {
      expect(new URL(request.url).pathname.startsWith("/api/auth")).toBe(true);
      return new Response(null, { status: 204 });
    });
    betterAuth.mockReturnValue({ handler });

    const auth = createAuth("test-secret");

    expect(betterAuth).toHaveBeenCalledTimes(1);

    const options = betterAuth.mock.calls[0]?.[0] as {
      secret: string;
      baseURL?: string;
      emailAndPassword?: unknown;
      socialProviders?: unknown;
      user?: {
        additionalFields?: {
          phone?: { type?: string; required?: boolean };
        };
      };
      plugins: Array<{
        id: string;
        options: {
          config: Array<{
            providerId: string;
            clientId: string;
            clientSecret?: string;
            overrideUserInfo?: boolean;
            scopes?: string[];
            mapProfileToUser?: typeof mapYandexProfileToUser;
          }>;
        };
      }>;
    };

    expect(options.secret).toBe("test-secret");
    expect(options.baseURL).toBe("http://127.0.0.1:5173");
    expect(options.emailAndPassword).toBeUndefined();
    expect(options.socialProviders).toBeUndefined();
    expect(options.plugins).toHaveLength(1);
    expect(options.plugins[0]?.id).toBe("generic-oauth");

    const providers = options.plugins[0]?.options.config ?? [];
    expect(providers.map((provider) => provider.providerId)).toEqual(["yandex"]);
    expect(providers[0]).toMatchObject({
      providerId: "yandex",
      clientId: "env-client-id",
      clientSecret: "env-client-secret",
      overrideUserInfo: true,
      scopes: ["login:info", "login:email", "login:avatar", "login:default_phone"],
    });
    expect(providers[0]?.mapProfileToUser).toBe(mapYandexProfileToUser);
    expect(options.user?.additionalFields?.phone).toEqual({ type: "string", required: false });
    expect(options.user?.additionalFields?.firstName).toEqual({ type: "string", required: false });
    expect(options.user?.additionalFields?.lastName).toEqual({ type: "string", required: false });

    const app = new Hono();
    mountAuth(app, auth);

    const response = await app.request("http://127.0.0.1/api/auth/get-session");
    expect(response.status).toBe(204);
    expect(handler).toHaveBeenCalledTimes(1);

    const outside = await app.request("http://127.0.0.1/api/health");
    expect(outside.status).toBe(404);
  });

  it("берёт origin из BETTER_AUTH_URL", () => {
    process.env.YANDEX_CLIENT_ID = "env-client-id";
    process.env.YANDEX_CLIENT_SECRET = "env-client-secret";
    process.env.BETTER_AUTH_URL = "https://y-report.example.duckdns.org";
    betterAuth.mockReturnValue({ handler: vi.fn() });

    createAuth("test-secret");

    const options = betterAuth.mock.calls[0]?.[0] as { baseURL?: string };
    expect(options.baseURL).toBe("https://y-report.example.duckdns.org");
  });
});

describe("номер Яндекса", () => {
  it("читает непустой номер и не приводит 8 к 7", () => {
    expect(readYandexPhone({ default_phone: { number: "+7 999 123-45-67" } })).toBe("+7 999 123-45-67");
    expect(readYandexPhone({ default_phone: { number: "  8 999 123-45-67  " } })).toBe("8 999 123-45-67");
  });

  it("без поля, null и пустая строка дают null", () => {
    expect(readYandexPhone({})).toBeNull();
    expect(readYandexPhone({ default_phone: null })).toBeNull();
    expect(readYandexPhone({ default_phone: { number: null } })).toBeNull();
    expect(readYandexPhone({ default_phone: { number: "" } })).toBeNull();
    expect(readYandexPhone({ default_phone: { number: "   " } })).toBeNull();
  });

  it("mapProfileToUser без номера не кладёт phone", () => {
    expect(mapYandexProfileToUser({})).toEqual({});
    expect(mapYandexProfileToUser({ phone: "" })).toEqual({});
    expect(mapYandexProfileToUser({ phone: "   " })).toEqual({});
    expect("phone" in mapYandexProfileToUser({})).toBe(false);
    expect(mapYandexProfileToUser({ phone: "+7 (999) 123-45-67" })).toEqual({
      phone: "+7 (999) 123-45-67",
    });
    expect(mapYandexProfileToUser({ phone: "8 999 123-45-67" })).toEqual({
      phone: "8 999 123-45-67",
    });
    expect(mapYandexProfileToUser({ firstName: "Мария", lastName: " " })).toEqual({ firstName: "Мария" });
    expect(mapYandexProfileToUser({ firstName: "Мария", lastName: "Соколова", phone: "+7" })).toEqual({
      firstName: "Мария",
      lastName: "Соколова",
      phone: "+7",
    });
  });
});
