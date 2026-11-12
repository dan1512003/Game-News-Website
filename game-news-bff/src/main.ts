import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import cookieParser from 'cookie-parser';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // Parse HttpOnly cookies
  app.use(cookieParser());

  // CORS cho Angular
  app.enableCors({
    origin: ['http://localhost:4200'],
    credentials: true,

    methods: [
      'GET',
      'POST',
      'PUT',
      'PATCH',
      'DELETE',
      'OPTIONS',
    ],

    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-Internal-Service-Key',
      'X-Reset-Token',
      'X-Retry',
    ],

    optionsSuccessStatus: 204,
  });

  await app.listen(3001);

  console.log('BFF server running at http://localhost:3001');
}

bootstrap();