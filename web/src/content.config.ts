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
    hidden: z.boolean().default(false),
    sections: z.array(z.object({
      id: z.string().min(1),
      title: z.string().min(1),
      depth: z.union([z.literal(2), z.literal(3)]).default(2),
    })).optional(),
  }),
});

export const collections = { blog };
