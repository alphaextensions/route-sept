import type { MetadataRoute } from "next";

/** Nothing is for search engines until launch. The layout also marks every page noindex. */
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", disallow: "/" } };
}
