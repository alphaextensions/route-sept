/**
 * Facts about who runs the site that only its owner knows. The privacy policy and the terms show them, and both pages say that they are
 * a draft while one is missing or LEGAL_TEXT_REVIEWED is false. Replace each text in square brackets, brackets included. Don't guess.
 */
export const OPERATOR_NAME: string = "[legal name of the operator: not filled in yet]";
/** Where learners write about their personal information. */
export const PRIVACY_EMAIL: string = "[contact email for privacy requests: not filled in yet]";
/** The province whose law governs the terms, such as the one where the operator is established. */
export const GOVERNING_PROVINCE: string = "[governing province: not filled in yet]";
/** Set this to true only after someone qualified has read both pages with the facts above filled in. */
export const LEGAL_TEXT_REVIEWED: boolean = false;

export type Operator = { name: string; email: string; province: string; reviewed: boolean };
export const operator: Operator = { name: OPERATOR_NAME, email: PRIVACY_EMAIL, province: GOVERNING_PROVINCE, reviewed: LEGAL_TEXT_REVIEWED };

export const isFilled = (value: string) => value.trim() !== "" && !value.includes("[");
/** Whether a fact is still missing. */
export const isMissing = ({ name, email, province }: Operator) => ![name, email, province].every(isFilled);
/** Filled in isn't enough: someone must have reviewed the text too. */
export const isDraft = (facts: Operator) => isMissing(facts) || !facts.reviewed;
