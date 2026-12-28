/** The repo at the commit these excerpts were read from, so every link shows the same lines. */
export const TRUSTGATE_REPO = "https://github.com/fattah247/trustgate-android/blob/8ab778f725e6813b359da5e6b156295f9a9fef1b";
export const trustgateCodeLink = (file: string, from: number, to = from) => `${TRUSTGATE_REPO}/${file}#L${from}${to > from ? `-L${to}` : ""}`;
