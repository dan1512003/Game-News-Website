
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule } from '@nestjs/config';

// Entities
import { BffSessionEntity } from './entities/bff-session.entity.js';
import { BffPasswordResetEntity } from './entities/bff-password-reset.entity.js';

// Services
import { BffSessionService } from './services/bff-session.service.js';
import { BffProxyService } from './services/bff-proxy.service.js';

// Guards
import { BffSessionGuard } from './guards/bff-session.guard.js';
import { BffOriginGuard } from './guards/bff-origin.guard.js';

// Controllers
import { BffAuthController } from './controllers/bff-auth.controller.js';
import { BffAccountController } from './controllers/bff-account.controller.js';
import { BffApiController } from './controllers/bff-api.controller.js';

@Module({
  imports: [
    // ConfigService
    ConfigModule,

    // BFF database entities
    TypeOrmModule.forFeature([
      BffSessionEntity,
      BffPasswordResetEntity,
    ]),
  ],

  controllers: [
    BffAuthController,
    BffAccountController,
    BffApiController,
  ],

  providers: [
    BffSessionService,
    BffProxyService,
    BffSessionGuard,
    BffOriginGuard,
  ],

  exports: [
    BffSessionService,
    BffProxyService,
  ],
})
export class BffModule {}
