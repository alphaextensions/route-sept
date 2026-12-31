/** `stuck`: something keeps it from the server for now. */
export const saveText = (unsent: boolean, stuck: boolean) => (!unsent ? "Saved" : stuck ? "Not saved yet" : "Saving…");
