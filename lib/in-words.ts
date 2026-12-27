const words = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

/** A small count as a word: "six". Above ten it stays a number. */
export const inWords = (count: number) => words[count] ?? String(count);
