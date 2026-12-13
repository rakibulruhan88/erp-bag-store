import { z } from 'zod';

/** Schema of a `:id` route parameter: every primary key is a UUID. */
export const idParam = z.uuid();
