import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configure } from './setup';

async function bootstrap(): Promise<void> {
  // Open chat streams would otherwise keep a stopped server alive (still polling Telegram).
  const app = await NestFactory.create(AppModule, { forceCloseConnections: true });
  configure(app);
  const port = Number(process.env.PORT ?? 3000);
  await app.listen(port);
  console.log(`Baton is on http://localhost:${port} (demo page) and http://localhost:${port}/api`);
}

void bootstrap();
