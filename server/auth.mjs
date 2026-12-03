import { betterAuth } from 'better-auth';
import { fromNodeHeaders, toNodeHandler } from 'better-auth/node';

export function createBetterAuth(db, { secret, baseURL, allowedOrigins = [] }) {
  const database = db.isPostgres ? db.pool : db.sqlite;
  const isProd = process.env.NODE_ENV === 'production';
  const hasSeparateFrontend = Boolean(process.env.FRONTEND_URL || process.env.ALLOWED_ORIGINS);
  const trustedOrigins = [
    ...new Set(
      [
        baseURL,
        ...allowedOrigins,
        process.env.RENDER_EXTERNAL_URL,
        process.env.FRONTEND_URL,
      ].filter(Boolean)
    ),
  ];

  const auth = betterAuth({
    database,
    basePath: '/api/auth/better',
    baseURL,
    secret,
    trustedOrigins,
    advanced: {
      useSecureCookies: isProd,
      defaultCookieAttributes: {
        httpOnly: true,
        sameSite: isProd && hasSeparateFrontend ? 'none' : 'lax',
        secure: isProd,
        path: '/',
      },
    },
    emailAndPassword: {
      enabled: true,
      autoSignIn: true,
      minPasswordLength: 6,
    },
    user: {
      additionalFields: {
        role: {
          type: 'string',
          required: false,
          defaultValue: 'customer',
          input: false,
        },
        mobile: {
          type: 'string',
          required: false,
          input: true,
        },
      },
    },
  });

  const handler = toNodeHandler(auth);

  async function getSessionFromReq(req) {
    try {
      const session = await auth.api.getSession({
        headers: fromNodeHeaders(req.headers),
      });
      return session || null;
    } catch {
      return null;
    }
  }

  return { auth, handler, getSessionFromReq, fromNodeHeaders };
}

