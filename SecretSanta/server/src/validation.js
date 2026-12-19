import { z } from 'zod';
import { HttpError } from './utils.js';

const text = (max, label) =>
  z
    .string({ invalid_type_error: `${label}: ожидается текст` })
    .trim()
    .max(max, `${label}: не длиннее ${max} символов`);

const required = (max, label) => text(max, label).min(1, `${label}: обязательное поле`);

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Дата в формате ГГГГ-ММ-ДД')
  .refine((s) => !Number.isNaN(Date.parse(s)), 'Некорректная дата');

export const groupCreateSchema = z.object({
  name: required(80, 'Название'),
  description: text(500, 'Описание').default(''),
  budget: z.coerce
    .number()
    .int('Бюджет: целое число')
    .min(0, 'Бюджет не может быть отрицательным')
    .max(1_000_000, 'Слишком большой бюджет')
    .nullable()
    .default(null),
  exchangeDate: isoDate.nullable().default(null),
});

export const groupUpdateSchema = groupCreateSchema.partial();

export const joinSchema = z.object({
  name: required(40, 'Имя'),
  wishlist: text(1000, 'Вишлист').default(''),
  dislikes: text(500, '«Не дарить»').default(''),
});

export const mePatchSchema = z
  .object({
    wishlist: text(1000, 'Вишлист'),
    dislikes: text(500, '«Не дарить»'),
    giftStatus: z.enum(['none', 'bought', 'delivered']),
    revealed: z.literal(true),
  })
  .partial();

export const exclusionSchema = z.object({
  aId: z.coerce.number().int().positive(),
  bId: z.coerce.number().int().positive(),
});

export const messageSchema = z.object({
  thread: z.enum(['receiver', 'santa']),
  body: required(1000, 'Сообщение'),
});

export const threadSchema = z.enum(['receiver', 'santa']);

/** Валидирует данные; при ошибке бросает 400 с понятным текстом. */
export function parse(schema, data) {
  const result = schema.safeParse(data ?? {});
  if (!result.success) {
    throw new HttpError(400, result.error.issues[0]?.message ?? 'Некорректные данные');
  }
  return result.data;
}
