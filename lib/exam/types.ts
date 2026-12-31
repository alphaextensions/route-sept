export type Paper = "L" | "R";
export type Skill = Paper | "W" | "S";
export type Level = "A1" | "A2" | "B1" | "B2" | "C1" | "C2";
export type SetKind = "full" | "short" | "level";
export type Marked = { level: Level; correct: boolean };
