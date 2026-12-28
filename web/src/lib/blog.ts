import { getCollection, render } from "astro:content";

export async function getBlogPosts() {
  const posts = await getCollection("blog", ({ data }) =>
    !data.hidden && (import.meta.env.DEV || !data.draft)
  );
  posts.sort((a, b) => b.data.date.getTime() - a.data.date.getTime() || a.id.localeCompare(b.id));

  // Interactive MDX posts can supply anchors inside components that Markdown can't see.
  return Promise.all(posts.map(async post => {
    const sections = post.data.sections ?? (await render(post)).headings
      .filter(({ depth }) => depth === 2 || depth === 3)
      .map(({ slug, text, depth }) => ({ id: slug, title: text, depth }));
    return { ...post, sections };
  }));
}
