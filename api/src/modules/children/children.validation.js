import { z } from 'zod';
import { VOICE_CODES } from '../stories/lib/voices.js';
import { birthDateError } from './lib/childFormat.js';

// Ngay sinh: dung dinh dang va be trong do tuoi CHILD_AGE_MIN..CHILD_AGE_MAX (5-12, theo hom nay gio VN).
const birthDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Birth date must be formatted as YYYY-MM-DD')
  .superRefine((value, ctx) => {
    const message = birthDateError(value);
    if (message) ctx.addIssue({ code: 'custom', message });
  });

// Giong goi y khi tao truyen cho be (ma trong stories/lib/voices.js).
const preferredVoice = z.enum(VOICE_CODES, { error: 'Giọng đọc không hợp lệ' });

const createChild = z.object({
  body: z.object({
    name: z
      .string({ required_error: 'Child name is required' })
      .trim()
      .min(1, 'Child name cannot be empty')
      .max(100, 'Child name must not exceed 100 characters'),
    birthDate: birthDate.optional(),
    preferredVoice: preferredVoice.optional(),
    appearance: z
      .string()
      .trim()
      .max(500, 'Appearance description must not exceed 500 characters')
      .optional(),
    portraitImageKey: z
      .string()
      .trim()
      .max(300, 'Portrait image key must not exceed 300 characters')
      .optional(),
  }),
});

const updateChild = z.object({
  params: z.object({
    id: z.string().uuid('Invalid child ID format'),
  }),
  body: z.object({
    name: z
      .string()
      .trim()
      .min(1, 'Child name cannot be empty')
      .max(100, 'Child name must not exceed 100 characters')
      .optional(),
    birthDate: birthDate.optional(),
    preferredVoice: preferredVoice.nullable().optional(),
    appearance: z
      .string()
      .trim()
      .max(500)
      .nullable()
      .optional(),
    portraitImageKey: z
      .string()
      .trim()
      .max(300)
      .nullable()
      .optional(),
  }),
});

const getChild = z.object({
  params: z.object({
    id: z.string().uuid('Invalid child ID format'),
  }),
});

const deleteChild = z.object({
  params: z.object({
    id: z.string().uuid('Invalid child ID format'),
  }),
});

const getUsage = z.object({
  params: z.object({
    id: z.string().uuid('Invalid child ID format'),
  }),
  query: z.object({
    date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Lookup date must be formatted as YYYY-MM-DD')
      .optional(),
  }),
});

// Phien dung may: duration_seconds va usage_date la cot DB tu sinh tu started_at / ended_at (rev8).
const updateAvatar = z.object({
  params: z.object({
    id: z.string().uuid('Invalid child ID format'),
  }),
  body: z.object({
    appearance: z.string().trim().max(500).optional(),
    portraitImageKey: z.string().trim().max(300).optional(),
  }),
});

// Bao cao EQ theo muc do ky nang con (spec su pham CASEL §7): `weeks` chi cho bieu do xu huong theo tuan.
const getEqJourney = z.object({
  params: z.object({ id: z.string().uuid('Invalid child ID format') }),
  query: z.object({ weeks: z.coerce.number().int().min(4).max(26).default(8) }),
});

const getEqReport = z.object({
  params: z.object({
    id: z.string().uuid('Invalid child ID format'),
  }),
});

const getChildBookshelf = z.object({
  params: z.object({
    id: z.string().uuid('Invalid child ID format'),
  }),
  query: z.object({
    page: z.string().regex(/^\d+$/).transform(Number).default('1'),
    limit: z.string().regex(/^\d+$/).transform(Number).default('10'),
    search: z.string().trim().optional(),
    status: z.enum(['all', 'reading', 'completed', 'not_started']).default('all'),
    competency: z
      .enum(['all', 'self_awareness', 'self_management', 'social_awareness', 'relationship_skills', 'responsible_decision_making'])
      .default('all'),
  }),
});

export default {
  createChild,
  updateChild,
  getChild,
  deleteChild,
  getUsage,
  updateAvatar,
  getEqReport,
  getEqJourney,
  getChildBookshelf,
};
