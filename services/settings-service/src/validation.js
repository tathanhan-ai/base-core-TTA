const { z } = require("zod");

const projectIdSchema = z
  .string()
  .trim()
  .min(1)
  .max(63)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Project id must be a lowercase slug");

const optionalUrl = z.union([z.literal(""), z.string().url().max(1000)]);
const settingsUpdateSchema = z
  .object({
    siteName: z.string().trim().min(1).max(120).optional(),
    logoUrl: optionalUrl.optional(),
    faviconUrl: optionalUrl.optional(),
    locales: z.array(z.string().trim().min(2).max(20)).min(1).max(20).optional(),
    defaultLocale: z.string().trim().min(2).max(20).optional(),
    seo: z
      .object({
        title: z.string().trim().max(160).optional(),
        description: z.string().trim().max(500).optional(),
        keywords: z.array(z.string().trim().min(1).max(80)).max(50).optional(),
      })
      .strict()
      .optional(),
    contact: z
      .object({
        email: z.union([z.literal(""), z.string().email()]).optional(),
        phone: z.string().trim().max(40).optional(),
        address: z.string().trim().max(500).optional(),
      })
      .strict()
      .optional(),
    socialLinks: z.record(z.string(), z.string().url().max(1000)).optional(),
    features: z.record(z.string(), z.boolean()).optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, "At least one setting is required");

module.exports = { projectIdSchema, settingsUpdateSchema };
