import dotenv from 'dotenv';
import path from 'path';
import { vi } from 'vitest';

// Explicitly configure test environment
if (!process.env.NODE_ENV) {
  (process.env as Record<string, string | undefined>).NODE_ENV = 'test';
}

// Load .env.test explicitly into process.env if present
const testEnvPath = path.resolve(process.cwd(), '.env.test');
dotenv.config({ path: testEnvPath });

// In-memory store for mock Prisma
const mockUsers = new Map<string, any>();

// Mock Prisma client so tests don't require a live database connection.
vi.mock('@/lib/prisma', async (importOriginal: () => Promise<typeof import('@/lib/prisma')>) => {
  const actual = await importOriginal();
  return {
    ...actual,
    prisma: {
      user: {
        create: vi.fn().mockImplementation(async ({ data }) => {
          if (mockUsers.has(data.email)) {
            throw new Error(`Unique constraint failed on the fields: (\`email\`)`);
          }
          const user = {
            id: 'user_' + Math.random().toString(36).slice(2, 9),
            name: data.name,
            email: data.email,
            passwordHash: data.passwordHash,
            role: data.role || 'USER',
            status: data.status || 'ACTIVE',
            createdAt: new Date(),
            updatedAt: new Date(),
          };
          mockUsers.set(data.email, user);
          return user;
        }),
        findMany: vi.fn().mockImplementation(async ({ where } = {}) => {
          let users = Array.from(mockUsers.values());
          if (where?.email?.endsWith) {
            users = users.filter(u => u.email.endsWith(where.email.endsWith));
          }
          if (where?.email?.startsWith) {
            users = users.filter(u => u.email.startsWith(where.email.startsWith));
          }
          return users;
        }),
        deleteMany: vi.fn().mockImplementation(async ({ where } = {}) => {
          let count = 0;
          for (const [email, user] of mockUsers.entries()) {
            if (where?.email?.endsWith && email.endsWith(where.email.endsWith)) {
              mockUsers.delete(email);
              count++;
            } else if (where?.email?.startsWith && email.startsWith(where.email.startsWith)) {
              mockUsers.delete(email);
              count++;
            } else if (!where) {
              mockUsers.clear();
              count++;
            }
          }
          return { count };
        }),
        count: vi.fn().mockImplementation(async () => mockUsers.size),
        update: vi.fn().mockImplementation(async ({ where, data }) => {
          const user = mockUsers.get(where.email) || Array.from(mockUsers.values()).find(u => u.id === where.id);
          if (user) {
            Object.assign(user, data);
            return user;
          }
          return null;
        }),
        findUnique: vi.fn().mockImplementation(async ({ where }) => {
          if (where.email) return mockUsers.get(where.email) || null;
          return Array.from(mockUsers.values()).find(u => u.id === where.id) || null;
        }),
      },
      scan: {
        create: vi.fn().mockImplementation(async ({ data }) => ({
          id: 'scan_' + Math.random().toString(36).slice(2, 9),
          ...data,
          createdAt: new Date(),
        })),
        count: vi.fn().mockResolvedValue(0),
      },
      threatIntelCache: {
        findUnique: vi.fn().mockResolvedValue(null),
        upsert: vi.fn().mockResolvedValue(undefined),
        delete: vi.fn().mockResolvedValue(undefined),
        deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
      },
      auditLog: {
        create: vi.fn().mockResolvedValue(undefined),
        findMany: vi.fn().mockResolvedValue([]),
      },
      $connect: vi.fn().mockResolvedValue(undefined),
      $disconnect: vi.fn().mockResolvedValue(undefined),
    },
  };
});

import { prisma } from './src/lib/prisma';

// Re-export prisma as testPrisma for backward compatibility
export const testPrisma = prisma;
