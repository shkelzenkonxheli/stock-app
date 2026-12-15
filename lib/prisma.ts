import { PrismaClient } from "@/app/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error("DATABASE_URL is not set.");
}

const globalForPrisma = globalThis as unknown as {
  prismaCache?: { client: PrismaClient; constructor: typeof PrismaClient };
};

const cached = globalForPrisma.prismaCache;
export const prisma = cached?.constructor === PrismaClient
  ? cached.client
  : new PrismaClient({ adapter: new PrismaPg(new Pool({ connectionString })) });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prismaCache = { client: prisma, constructor: PrismaClient };
}
