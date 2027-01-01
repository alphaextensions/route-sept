/**
 * Facts about who runs the site that only its owner knows. The privacy policy and the terms show them, and both pages say that they are
 * a draft while one is missing. Replace each text in square brackets, brackets included. Don't guess.
 */
export const OPERATOR_NAME: string = "[legal name of the operator: not filled in yet]";
/** Where learners write about their personal information. */
export const PRIVACY_EMAIL: string = "[contact email for privacy requests: not filled in yet]";
/** The province whose law governs the terms, such as the one where the operator is established. */
export const GOVERNING_PROVINCE: string = "[governing province: not filled in yet]";

export type Operator = { name: string; email: string; province: string };
export const operator: Operator = { name: OPERATOR_NAME, email: PRIVACY_EMAIL, province: GOVERNING_PROVINCE };

export const isFilled = (value: string) => value.trim() !== "" && !value.includes("[");
/** Whether a fact is still missing. */
export const isDraft = (facts: Operator) => !Object.values(facts).every(isFilled);
