// Question text imported from a document often keeps the source's own numbering ("8.What do you...", "Question 31. What..."),
// and the test page adds its own running number, so the student sees "1. 8.What...". The stored question is sealed and cannot
// be edited, so the leading number is dropped when the text is shown. The pattern is deliberately narrow: a decimal ("3.14 is
// pi"), a time ("1:30 is...") or a number that begins the sentence ("10 apples...") is left alone, and so is a prompt that
// would be empty once the number is removed.
const LEADING_QUESTION_NUMBER =
  /^\s*(?:question\s*)?\d{1,3}\s*[.):](?!\d)\s*(?=\S)/i;

export function stripLeadingQuestionNumber(prompt: string): string {
  return prompt.replace(LEADING_QUESTION_NUMBER, "");
}
