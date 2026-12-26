export class RecordNotFoundError extends Error {
  constructor() {
    super("Record not found");
  }
}

// Mirrors Prisma's findUniqueOrThrow / update / delete, which throw when no row matches.
export function single<T>(rows: T[]): T {
  const [row] = rows;
  if (row === undefined) throw new RecordNotFoundError();
  return row;
}

export function orThrow<T>(row: T | undefined): T {
  if (row === undefined) throw new RecordNotFoundError();
  return row;
}
