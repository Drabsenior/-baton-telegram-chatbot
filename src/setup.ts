import { INestApplication, RequestMethod } from '@nestjs/common';

/** Shared by the server and the API tests. */
export function configure(app: INestApplication): void {
  app.setGlobalPrefix('api', {
    exclude: [
      { path: '/', method: RequestMethod.GET },
      { path: 'widget.js', method: RequestMethod.GET },
    ],
  });
  app.enableCors();
  app.enableShutdownHooks();
}
