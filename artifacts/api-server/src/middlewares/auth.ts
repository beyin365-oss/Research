import { getAuth } from "@clerk/express";
import type { NextFunction, Request, Response } from "express";
import { db, usersTable } from "@workspace/db";
import { eq } from "drizzle-orm";

export type AuthenticatedRequest = Request & { userId: string; localUserId: number };

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const auth = getAuth(req);
  const userId = auth.userId;
  if (!userId) {
    res.status(401).json({ error: "Sign in required" });
    return;
  }

  try {
    const [user] = await db
      .insert(usersTable)
      .values({ clerkUserId: userId })
      .onConflictDoUpdate({ target: usersTable.clerkUserId, set: { clerkUserId: userId } })
      .returning();
    (req as AuthenticatedRequest).userId = userId;
    (req as AuthenticatedRequest).localUserId = user.id;
    next();
  } catch (error) {
    req.log.error({ err: error }, "Failed to provision local user");
    res.status(500).json({ error: "Unable to initialize account" });
  }
}

export function localUserId(req: Request): number {
  return (req as AuthenticatedRequest).localUserId;
}