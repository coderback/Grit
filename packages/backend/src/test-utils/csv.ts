/** Rows of a small CSV file, with "quoted, fields" and doubled quotes. */
export function csvRows(text: string): string[][] {
  return text
    .split('\n')
    .filter(Boolean)
    .map((line) =>
      [...line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)].map(
        (m) => m[1]?.replace(/""/g, '"') ?? m[2] ?? '',
      ),
    );
}
