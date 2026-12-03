import { z } from 'zod';

// Contract of GET /api/config.
export const ConfigSchema = z.strictObject({ liveAt: z.iso.datetime(), bugs: z.array(z.string()) });
