import { BadRequestException } from '@nestjs/common';
import { parseReference } from './reference.js';

/**
 * Building blocks for FHIR search, shared by every resource.
 * https://hl7.org/fhir/R4/search.html
 *
 * The idea is "parse, don't validate": raw query strings go in, typed values
 * come out, and the database code never sees a raw string. Client mistakes
 * (a bad date, an unknown modifier) throw BadRequestException → 400
 * OperationOutcome via the global filter.
 *
 * AND / OR, the FHIR way:
 *   ?gender=male,female                     comma    = OR
 *   ?birthdate=ge1990&birthdate=lt2000      repeated = AND
 * So one parameter's values are an array of OR-groups, AND-ed together:
 *   AndOr<T> = T[][]   e.g. [[ge1990], [lt2000]] or [[male, female]]
 */
export type AndOr<T> = T[][];

/** Express's `req.query`: a key appears once (string) or repeated (array). */
export type SearchQuery = Record<string, unknown>;

/** One query key, split into its name and modifier: `family:exact` → family + exact. */
export interface SearchParam {
  /** The key as sent, e.g. `family:exact`. Kept for the Bundle's self link. */
  key: string;
  name: string;
  modifier?: string;
  /** One entry per time the key appears (repeats = AND). Never empty strings. */
  values: string[];
}

/**
 * Splits the query into parameters. Empty values (`?family=`, `?gender=,`) are dropped,
 * and a parameter with no values left is left out: FHIR says to ignore them.
 */
export function readSearchParams(query: SearchQuery): SearchParam[] {
  const params: SearchParam[] = [];

  for (const [key, raw] of Object.entries(query)) {
    const occurrences = Array.isArray(raw) ? (raw as unknown[]) : [raw];
    if (!occurrences.every((value) => typeof value === 'string')) {
      // e.g. `?a[b]=1` with an "extended" query parser: not FHIR.
      throw new BadRequestException(`Invalid search parameter "${key}"`);
    }
    // Drop "" and comma-only values (`?gender=,`): they'd become an empty OR,
    // and in Prisma `OR: []` matches nothing.
    const values = (occurrences as string[]).filter(
      (value) => splitOr(value).length > 0,
    );
    if (values.length === 0) continue;

    const [name, modifier] = key.split(':', 2);
    params.push({ key, name, modifier, values });
  }

  return params;
}

/** `"male,female"` → `["male", "female"]`, dropping empty pieces (`"a,,b"`). */
export function splitOr(value: string): string[] {
  // FHIR lets clients escape a literal comma as `\,`. We don't support that
  // (no Patient field we search needs commas), so it's documented, not handled.
  return value.split(',').filter((part) => part !== '');
}

/** Rejects a modifier the parameter doesn't support (e.g. `gender:not`). */
export function assertNoModifier(param: SearchParam): void {
  if (param.modifier !== undefined) {
    throw unsupportedModifier(param);
  }
}

// ── string parameters ───────────────────────────────────────────────────────

/**
 * How a string parameter matches (https://hl7.org/fhir/R4/search.html#string):
 * - `start`: default. Case-insensitive, at the start of the value. Our columns
 *   hold several names ("Hossain Khan"), so we match the start of *any word*.
 * - `contains`: `:contains`, case-insensitive, anywhere.
 * - `exact`: `:exact`, case-sensitive, the whole value.
 */
export type StringMatchMode = 'start' | 'contains' | 'exact';

export interface StringMatch {
  mode: StringMatchMode;
  value: string;
}

export function parseStringParam(param: SearchParam): AndOr<StringMatch> {
  const mode = stringMode(param);
  return param.values.map((value) =>
    splitOr(value).map((part) => ({ mode, value: part })),
  );
}

function stringMode(param: SearchParam): StringMatchMode {
  switch (param.modifier) {
    case undefined:
      return 'start';
    case 'contains':
      return 'contains';
    case 'exact':
      return 'exact';
    default:
      throw unsupportedModifier(param);
  }
}

// ── token parameters ────────────────────────────────────────────────────────

/**
 * A token is an exact code, such as `gender=female`.
 * `allowed`: if given, any other value is a 400 instead of silently matching
 * nothing (more helpful for a typo like `gender=femal`).
 */
export function parseTokenParam(
  param: SearchParam,
  allowed?: readonly string[],
): AndOr<string> {
  assertNoModifier(param);
  return param.values.map((value) =>
    splitOr(value).map((code) => {
      if (allowed && !allowed.includes(code)) {
        throw new BadRequestException(
          `Invalid value "${code}" for ${param.name}: expected one of ${allowed.join(', ')}`,
        );
      }
      return code;
    }),
  );
}

/** A yes/no token: `active=true`. Anything but true/false → 400. */
export function parseBooleanParam(param: SearchParam): AndOr<boolean> {
  return parseTokenParam(param, ['true', 'false']).map((group) =>
    group.map((code) => code === 'true'),
  );
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** All our resource ids are UUIDs. Anything else is a Postgres error (P2007). */
export function isUuid(value: string): boolean {
  return UUID.test(value);
}

/**
 * `_id`. Our ids are UUIDs. A non-UUID would reach Postgres as an error
 * (P2007, Lesson 13), so it's a 400 here, the same as `GET /fhir/Patient/xyz`.
 */
export function parseIdParam(param: SearchParam): AndOr<string> {
  const ids = parseTokenParam(param);
  for (const id of ids.flat()) {
    if (!isUuid(id)) {
      throw new BadRequestException(`Invalid _id "${id}": expected a UUID`);
    }
  }
  return ids;
}

/**
 * A reference parameter: `patient=<id>` or `patient=Patient/<id>`, both mean
 * the same. Returns plain ids. https://hl7.org/fhir/R4/search.html#reference
 */
export function parseReferenceParam(
  param: SearchParam,
  type: string,
): AndOr<string> {
  return parseTokenParam(param).map((group) =>
    group.map((value) => {
      const id = value.includes('/') ? parseReference(value, type)?.id : value;
      if (!id || !isUuid(id)) {
        throw new BadRequestException(
          `Invalid value "${value}" for ${param.name}: expected a UUID or ${type}/<UUID>`,
        );
      }
      return id;
    }),
  );
}

// ── date parameters ─────────────────────────────────────────────────────────

/**
 * A date search turned into bounds on the column: `gte <= column < lt`.
 * Either bound can be missing (open range).
 */
export interface DateBound {
  gte?: Date;
  lt?: Date;
}

const DATE_PREFIXES = ['eq', 'gt', 'lt', 'ge', 'le'];
// Real FHIR prefixes we chose not to support (a clearer 400 than "invalid").
const UNSUPPORTED_DATE_PREFIXES = ['ne', 'sa', 'eb', 'ap'];
// YYYY, YYYY-MM or YYYY-MM-DD. Times are not supported: birthDate has none.
const PARTIAL_DATE = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/;

export function parseDateParam(param: SearchParam): AndOr<DateBound> {
  assertNoModifier(param);
  return param.values.map((value) =>
    splitOr(value).map((part) => parseDateSearch(part, param.name)),
  );
}

/**
 * `ge1990-05` → bounds. https://hl7.org/fhir/R4/search.html#prefix
 *
 * A partial date is a *range*: `1990` = [1990-01-01, 1991-01-01).
 * Each prefix compares the column with that range:
 *
 *   eq1990  →  1990-01-01 <= col < 1991-01-01   (default when no prefix)
 *   ge1990  →  1990-01-01 <= col
 *   gt1990  →  1991-01-01 <= col                 (after the whole year)
 *   le1990  →                col < 1991-01-01
 *   lt1990  →                col < 1990-01-01   (before the whole year)
 *
 * Not supported: `ne` (would need NOT), `sa`/`eb`/`ap` (for periods and
 * "approximately"). They are a 400, not silently ignored.
 */
export function parseDateSearch(value: string, paramName: string): DateBound {
  const prefixed = /^[a-z]{2}/.test(value);
  const prefix = prefixed ? value.slice(0, 2) : 'eq';
  const date = prefixed ? value.slice(2) : value;

  if (UNSUPPORTED_DATE_PREFIXES.includes(prefix)) {
    throw new BadRequestException(
      `Unsupported prefix "${prefix}" for ${paramName}: use eq, gt, lt, ge or le`,
    );
  }

  const range = DATE_PREFIXES.includes(prefix)
    ? parsePartialDate(date)
    : undefined;
  if (!range) {
    throw new BadRequestException(
      `Invalid value "${value}" for ${paramName}: expected an optional prefix ` +
        `(eq, gt, lt, ge, le) and a date YYYY, YYYY-MM or YYYY-MM-DD`,
    );
  }

  switch (prefix) {
    case 'ge':
      return { gte: range.start };
    case 'gt':
      return { gte: range.end };
    case 'le':
      return { lt: range.end };
    case 'lt':
      return { lt: range.start };
    default: // eq
      return { gte: range.start, lt: range.end };
  }
}

/**
 * `"1990-05"` → [1990-05-01, 1990-06-01) in UTC. `undefined` if not a real date.
 * Also used by the Patient body schema to check `birthDate`.
 */
export function parsePartialDate(
  text: string,
): { start: Date; end: Date } | undefined {
  const match = PARTIAL_DATE.exec(text);
  if (!match) return undefined;

  const year = Number(match[1]);
  const month = match[2] === undefined ? undefined : Number(match[2]) - 1; // JS months are 0-based
  const day = match[3] === undefined ? undefined : Number(match[3]);

  const start = utcDate(year, month ?? 0, day ?? 1);
  // utcDate "fixes" impossible dates (Feb 30 → Mar 2). If the parts changed,
  // the date didn't exist.
  if (
    (month !== undefined && start.getUTCMonth() !== month) ||
    (day !== undefined && start.getUTCDate() !== day)
  ) {
    return undefined;
  }

  // End = start of the next day / month / year. utcDate rolls over for us:
  // day 32 → next month, month 12 → next year.
  let end: Date;
  if (day !== undefined) {
    end = utcDate(year, month ?? 0, day + 1);
  } else if (month !== undefined) {
    end = utcDate(year, month + 1, 1);
  } else {
    end = utcDate(year + 1, 0, 1);
  }

  return { start, end };
}

/**
 * Midnight UTC on the given day. Not `Date.UTC(...)`: that treats years 0–99
 * as 1900–1999, so "0050" would become 1950. Out-of-range months/days roll
 * over (month 12 → January of the next year).
 */
function utcDate(year: number, month: number, day: number): Date {
  const date = new Date(0);
  date.setUTCFullYear(year, month, day);
  return date;
}

// ── paging ──────────────────────────────────────────────────────────────────

export const DEFAULT_COUNT = 20;
export const MAX_COUNT = 100;

export interface Paging {
  /** Page size. 0 = "only tell me the total". */
  count: number;
  offset: number;
}

/**
 * `_count` (default 20, values above 100 become 100) and `_offset` (default 0).
 * https://hl7.org/fhir/R4/search.html#count
 * The server may return fewer than asked, so a too-big `_count` is reduced,
 * not rejected. A negative or non-integer value is a 400.
 */
export function parsePaging(params: SearchParam[]): Paging {
  const count = readNonNegativeInteger(params, '_count') ?? DEFAULT_COUNT;
  const offset = readNonNegativeInteger(params, '_offset') ?? 0;
  return { count: Math.min(count, MAX_COUNT), offset };
}

function readNonNegativeInteger(
  params: SearchParam[],
  name: string,
): number | undefined {
  const matching = params.filter((param) => param.name === name);
  if (matching.length === 0) return undefined;

  const [param] = matching;
  assertNoModifier(param);
  if (matching.length > 1 || param.values.length > 1) {
    throw new BadRequestException(`${name} may only appear once`);
  }
  if (!/^\d+$/.test(param.values[0])) {
    throw new BadRequestException(
      `Invalid ${name} "${param.values[0]}": expected a whole number >= 0`,
    );
  }
  return Number(param.values[0]);
}

function unsupportedModifier(param: SearchParam): BadRequestException {
  return new BadRequestException(
    `Unsupported modifier ":${param.modifier}" on ${param.name}`,
  );
}
