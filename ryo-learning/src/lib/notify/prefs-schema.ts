import { z } from "zod";
const time = z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/);
export const NotifyPrefsSchema = z.object({
  enabled: z.boolean(),
  news: z.boolean(),
  newsTime: time,
  newCards: z.boolean(),
  newTime: time,
  newCount: z.number().int().min(1).max(50),
  review: z.boolean(),
  reviewTime: time,
});
export const PushSubscriptionSchema = z.object({
  endpoint: z.string().url().startsWith("https://").max(1000),
  keys: z.object({ p256dh: z.string().min(10).max(200), auth: z.string().min(8).max(100) }),
});
export const SubscribeBodySchema = z.object({ prefs: NotifyPrefsSchema, subscription: PushSubscriptionSchema.optional() });
