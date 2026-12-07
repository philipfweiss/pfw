import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "astro/zod";

const blog = defineCollection({
  loader: glob({ base: "./src/content/blog", pattern: "**/*.{md,mdx}" }),
  schema: z.object({
    title: z.string().min(1),
    date: z.coerce.date(),
    description: z.string().optional(),
    wide: z.boolean().default(false),
    draft: z.boolean().default(false),
  }),
});

export const collections = { blog };
