import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';

/**
 * Marks a route (or a whole controller) as open: no token needed.
 * Only a label; JwtAuthGuard reads it and acts on it.
 */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
