export function pageWindow(page: number, pages: number) {
  const range = (start: number, end: number) =>
    Array.from({ length: end - start + 1 }, (_, index) => start + index);

  if (pages <= 7) return range(1, pages);

  const start = Math.max(3, Math.min(page - 1, pages - 4));
  const end = Math.min(pages - 2, Math.max(page + 1, 5));
  return [
    1,
    start === 3 ? 2 : 'start-gap',
    ...range(start, end),
    end === pages - 2 ? pages - 1 : 'end-gap',
    pages,
  ];
}
