import { Controller, Get, Header } from '@nestjs/common';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const PUBLIC = join(__dirname, '..', '..', 'public');
/** Read on every request: the files are small, and edits show up without a restart. */
const read = (file: string) => readFileSync(join(PUBLIC, file), 'utf8');

/** The chat widget, and a demo page that embeds it. */
@Controller()
export class WebController {
  @Get()
  @Header('content-type', 'text/html; charset=utf-8')
  @Header('cache-control', 'no-cache')
  index(): string {
    return read('index.html');
  }

  // no-cache still lets browsers keep a copy; they just check it's current (ETag) before using it.
  @Get('widget.js')
  @Header('content-type', 'application/javascript; charset=utf-8')
  @Header('cache-control', 'no-cache')
  script(): string {
    return read('widget.js');
  }
}
