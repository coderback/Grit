import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import type { AuthenticatedRequest } from './current-user.decorator';

/** The Supabase user ids in ADMIN_USER_IDS (comma-separated). */
export function adminIds(env: NodeJS.ProcessEnv = process.env) {
  return new Set(
    (env.ADMIN_USER_IDS ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  );
}

/**
 * Lets through only the people in ADMIN_USER_IDS, for GRIT's own tools such
 * as the food review list. Goes after AuthGuard, which sets the user.
 */
@Injectable()
export class AdminGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const id = request.user?.supabaseId;
    if (!id || !adminIds().has(id)) {
      throw new ForbiddenException('Only GRIT admins can do this');
    }
    return true;
  }
}
