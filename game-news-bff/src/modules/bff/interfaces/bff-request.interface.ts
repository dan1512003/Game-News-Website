import type { Request } from 'express';

import type { BffSessionEntity } from '../entities/bff-session.entity.js';

export interface BffRequest extends Request {
  bffSession?: BffSessionEntity | null;

  bffSessionId?: string | null;

  bffIsPublic?: boolean;
}