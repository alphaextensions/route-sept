/** Whether the database can keep this text: it takes no NUL and no half of an emoji. */
export const isStorable = (text: string) => !/\0|\p{Surrogate}/u.test(text);
/** The text without what the database can't keep. */
export const storable = (text: string) => text.replace(/\0|\p{Surrogate}/gu, "");
