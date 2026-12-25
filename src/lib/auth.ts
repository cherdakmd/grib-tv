import { SignJWT, jwtVerify } from "jose";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";

// ===========================================================================
// auth.ts — credential auth with signed JWT sessions in an httpOnly cookie.
// ===========================================================================

export const SESSION_COOKIE = "grib_session";

const SECRET = new TextEncoder().encode(
  process.env.AUTH_SECRET ?? "grib-lab-dev-secret--change-me-in-production-7f3a91",
);

export type SessionUser = {
  id: string;
  username: string;
  email: string;
  displayName: string;
  role: string;
};

type TokenClaims = {
  sub: string;
  username: string;
  email: string;
  displayName: string;
  role: string;
};

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  try {
    return await bcrypt.compare(password, hash);
  } catch {
    return false;
  }
}

export async function createSessionToken(user: SessionUser): Promise<string> {
  return new SignJWT({
    username: user.username,
    email: user.email,
    displayName: user.displayName,
    role: user.role,
  } satisfies Omit<TokenClaims, "sub">)
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.id)
    .setIssuedAt()
    .setExpirationTime("30d")
    .sign(SECRET);
}

export async function setSessionCookie(user: SessionUser): Promise<void> {
  const token = await createSessionToken(user);
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
}

export async function getSession(): Promise<SessionUser | null> {
  try {
    const jar = await cookies();
    const token = jar.get(SESSION_COOKIE)?.value;
    if (!token) return null;
    const { payload } = await jwtVerify(token, SECRET);
    if (!payload.sub || !payload.username) return null;
    return {
      id: payload.sub,
      username: String(payload.username),
      email: String(payload.email ?? ""),
      displayName: String(payload.displayName ?? payload.username),
      role: String(payload.role ?? "viewer"),
    };
  } catch {
    return null;
  }
}

export function publicUser(u: {
  id: string;
  username: string;
  email: string;
  displayName: string;
  role: string;
}): SessionUser {
  return {
    id: u.id,
    username: u.username,
    email: u.email,
    displayName: u.displayName || u.username,
    role: u.role,
  };
}
