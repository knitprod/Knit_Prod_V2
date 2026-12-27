import { z } from 'zod';
import { ERP_TABLES } from './constants.ts';

export const TableNameSchema = z.enum(ERP_TABLES);

export const LoginSchema = z.object({
  uid: z.string().trim().min(1, 'User ID is required').max(120),
  password: z.string().min(1, 'Password is required').max(256),
});

export const TableListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(10).max(200).default(50),
  search: z.string().trim().max(160).optional(),
  floor: z.string().trim().max(80).optional(),
  buyer: z.string().trim().max(120).optional(),
  dateFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  dateTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  sortBy: z.string().regex(/^[a-zA-Z0-9_]+$/).max(64).optional(),
  sortDir: z.enum(['asc', 'desc']).default('desc'),
  cursor: z.string().max(64).optional(),
});

export const RecordPayloadSchema = z
  .record(
    z.string().regex(/^[a-zA-Z0-9_]+$/).max(64),
    z.union([
      z.string().max(2000),
      z.number().finite(),
      z.boolean(),
      z.null(),
    ])
  )
  .refine((obj) => Object.keys(obj).length > 0 && Object.keys(obj).length <= 40, {
    message: 'Record must include between 1 and 40 fields',
  });

export const UserUpsertSchema = z.object({
  uid: z.string().trim().min(2).max(80).regex(/^[a-zA-Z0-9._-]+$/),
  fullName: z.string().trim().min(2).max(120),
  role: z.enum(['admin', 'manager', 'operator', 'viewer']),
  isActive: z.boolean().default(true),
  assignedUnits: z.array(z.string().trim().max(60)).max(50).default([]),
  assignedBuyers: z.array(z.string().trim().max(100)).max(100).default([]),
  tabPermissions: z.array(z.string().trim().max(60)).max(40).default([]),
  password: z.string().min(8).max(256).optional(),
});

export const SettingPatchSchema = z.object({
  key: z.string().trim().min(1).max(100).regex(/^[a-zA-Z0-9._-]+$/),
  value: z.string().max(4000),
  description: z.string().max(300).optional(),
});

export const RaihanAskSchema = z.object({
  question: z.string().trim().min(2).max(500),
  dateFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  dateTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  floor: z.string().trim().max(80).optional(),
});

export const ServerSwitchSchema = z.object({
  target: z.enum(['server1', 'server2']),
  mode: z.enum(['activate', 'pause']),
});

export const ServerMigrateSchema = z.object({
  source: z.enum(['server1', 'server2']),
  target: z.enum(['server1', 'server2']),
  confirmReplace: z.literal(true),
});

export const QuickSearchSchema = z.object({
  q: z.string().trim().min(1).max(100),
});
