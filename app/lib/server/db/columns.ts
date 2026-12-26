import { createId } from "@paralleldrive/cuid2";
import { customType, integer, text } from "drizzle-orm/sqlite-core";

// Prisma stored DateTime as ISO-8601 text with an explicit offset ("2026-10-06T13:15:12.870+00:00").
// Keep the same format so existing rows and new rows sort and compare the same way as text.
const isoDate = customType<{ data: Date; driverData: string }>({
  dataType: () => "DATETIME",
  toDriver: (value) => value.toISOString().replace("Z", "+00:00"),
  fromDriver: (value) => new Date(/[zZ]|[+-]\d\d:\d\d$/.test(value) ? value : `${value}Z`),
});

export const id = () =>
  text()
    .primaryKey()
    .$defaultFn(() => createId());

export const bool = () => integer({ mode: "boolean" });

export const json = <T>() => text({ mode: "json" }).$type<T>();

export const date = () => isoDate();

export const createdAt = () =>
  isoDate()
    .notNull()
    .$defaultFn(() => new Date());

export const updatedAt = () =>
  isoDate()
    .notNull()
    .$defaultFn(() => new Date())
    .$onUpdateFn(() => new Date());
