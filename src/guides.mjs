// What the pages say of the guides of content/guides.json, apart from how a page draws them.

/**
 * The titles the search box of the frame finds (public/_frame/v1/search.js): every guide of the page, with a recording
 * or only with its steps in writing. The ID is the anchor of its card in Guías (`#v-<id>`).
 * @returns {Record<string, { title: string, video: boolean }>}
 */
export const guideTitles = (guides) => Object.fromEntries(guides.guides.map((guide) => [guide.id, { title: guide.title, video: Boolean(guide.video) }]));
