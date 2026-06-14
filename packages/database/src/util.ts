import { sql } from 'drizzle-orm';
import { z } from 'zod';

export const sqlGetMonth = <T>(date: T) => sql<string>`TO_CHAR(${date}, 'YYYY-MM')`;
export const sqlGetDate = <T>(date: T) => sql<string>`TO_CHAR(${date}, 'YYYY-MM-DD')`;
export const sqlGetHour = <T>(date: T) => sql<string>`TO_CHAR(${date}, 'HH24')`;

export const queryBooleanSchema = z.enum(['true', 'false']).transform((value) => value === 'true');
