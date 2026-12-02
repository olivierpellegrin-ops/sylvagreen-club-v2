import { PrismaClient } from "@prisma/client";

// Client Prisma singleton : évite d'ouvrir un pool de connexions par requête
// en développement (rechargement à chaud de Next.js).
const globalForPrisma = globalThis as unknown as { prisma: PrismaClient | undefined };

export const prisma = globalForPrisma.prisma ?? new PrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
