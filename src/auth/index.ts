import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { genericOAuth, yandex } from "better-auth/plugins/generic-oauth";
import type { Context } from "hono";
import { createDb } from "../db/client.js";
import * as schema from "../db/schema.js";

const yandexUserInfoUrl = "https://login.yandex.ru/info?format=json";

const yandexScopes = ["login:info", "login:email", "login:avatar", "login:default_phone"] as const;

type YandexProfile = {
  id?: string | number;
  login?: string;
  display_name?: string;
  real_name?: string;
  first_name?: string;
  last_name?: string;
  default_email?: string;
  emails?: string[];
  is_avatar_empty?: boolean;
  default_avatar_id?: string;
  default_phone?: { number?: string | null } | null;
};

export function readYandexPhone(profile: unknown): string | null {
  if (typeof profile !== "object" || profile === null || !("default_phone" in profile)) {
    return null;
  }

  const phone = profile.default_phone;
  if (typeof phone !== "object" || phone === null || !("number" in phone)) {
    return null;
  }

  const number = phone.number;
  if (typeof number !== "string") {
    return null;
  }

  const trimmed = number.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function readProfileText(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function mapYandexProfileToUser(profile: Record<string, unknown>): {
  phone?: string;
  firstName?: string;
  lastName?: string;
} {
  const phone = readProfileText(profile.phone);
  const firstName = readProfileText(profile.firstName);
  const lastName = readProfileText(profile.lastName);
  return {
    ...(phone ? { phone } : {}),
    ...(firstName ? { firstName } : {}),
    ...(lastName ? { lastName } : {}),
  };
}

async function getYandexUserInfo(tokens: { accessToken?: string }) {
  if (!tokens.accessToken) {
    return null;
  }

  const response = await fetch(yandexUserInfoUrl, {
    method: "GET",
    headers: { Authorization: `OAuth ${tokens.accessToken}` },
  });
  if (!response.ok) {
    return null;
  }

  const profile = (await response.json()) as YandexProfile;
  const email = profile.default_email ?? profile.emails?.[0];
  if (!email) {
    return null;
  }

  const phone = readYandexPhone(profile);
  const firstName = readProfileText(profile.first_name);
  const lastName = readProfileText(profile.last_name);
  return {
    id: profile.id,
    name: profile.display_name ?? profile.real_name ?? profile.first_name ?? profile.login,
    email,
    emailVerified: false,
    image:
      !profile.is_avatar_empty && profile.default_avatar_id
        ? `https://avatars.yandex.net/get-yapic/${profile.default_avatar_id}/islands-200`
        : undefined,
    ...(phone ? { phone } : {}),
    ...(firstName ? { firstName } : {}),
    ...(lastName ? { lastName } : {}),
  };
}

const authSchema = {
  user: schema.user,
  session: schema.session,
  account: schema.account,
  verification: schema.verification,
};

type AuthHandler = {
  handler: (request: Request) => Response | Promise<Response>;
};

type AuthApp = {
  on: (
    methods: string[],
    path: string,
    handler: (context: Context) => Response | Promise<Response>,
  ) => void;
};

function readYandexCredentials() {
  const clientId = process.env.YANDEX_CLIENT_ID;
  const clientSecret = process.env.YANDEX_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    throw new Error("YANDEX_CLIENT_ID and YANDEX_CLIENT_SECRET are not set");
  }

  return { clientId, clientSecret };
}

export function readAuthBaseURL() {
  const baseURL = process.env.BETTER_AUTH_URL?.trim();
  return baseURL && baseURL.length > 0 ? baseURL : "http://127.0.0.1:5173";
}

export function createAuth(secret: string) {
  const { clientId, clientSecret } = readYandexCredentials();

  return betterAuth({
    secret,
    baseURL: readAuthBaseURL(),
    basePath: "/api/auth",
    database: drizzleAdapter(createDb(), {
      provider: "pg",
      schema: authSchema,
    }),
    session: {
      expiresIn: 60 * 60 * 24 * 7,
      updateAge: 60 * 60 * 24,
    },
    user: {
      additionalFields: {
        phone: {
          type: "string",
          required: false,
        },
        firstName: {
          type: "string",
          required: false,
        },
        lastName: {
          type: "string",
          required: false,
        },
      },
    },
    plugins: [
      genericOAuth({
        config: [
          {
            ...yandex({
              clientId,
              clientSecret,
              overrideUserInfo: true,
              scopes: [...yandexScopes],
            }),
            getUserInfo: getYandexUserInfo,
            mapProfileToUser: mapYandexProfileToUser,
          },
        ],
      }),
    ],
  });
}

export function mountAuth(app: AuthApp, auth: AuthHandler) {
  app.on(["GET", "POST"], "/api/auth/*", (context) => auth.handler(context.req.raw));
}
