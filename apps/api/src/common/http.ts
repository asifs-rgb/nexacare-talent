import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { Request, Response } from 'express';
import { Prisma } from '@prisma/client';

/** Uniform error envelope: { error: { code, message, details? } } */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('HTTP');

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let code = 'INTERNAL_ERROR';
    let message = 'Something went wrong. The error was logged.';
    let details: unknown;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === 'string') {
        message = body;
      } else if (body && typeof body === 'object') {
        const b = body as { message?: string | string[]; error?: string; details?: unknown };
        message = Array.isArray(b.message) ? b.message.join('; ') : b.message || exception.message;
        code = b.error || exception.name;
        details = b.details;
      }
      code = code || exception.name;
    } else if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      if (exception.code === 'P2002') {
        status = HttpStatus.CONFLICT;
        code = 'DUPLICATE';
        message = 'A record with those unique values already exists.';
      } else if (exception.code === 'P2025') {
        status = HttpStatus.NOT_FOUND;
        code = 'NOT_FOUND';
        message = 'The record does not exist.';
      } else {
        code = `DB_${exception.code}`;
        message = 'The database rejected the operation.';
      }
    } else if (exception instanceof Error) {
      message = 'Something went wrong. The error was logged.';
      this.logger.error(exception.message, exception.stack);
    }

    if (status >= 500) this.logger.error(`${req.method} ${req.url} → ${status}`, String(exception));
    res.status(status).json({ error: { code, message, details }, path: req.url, at: new Date().toISOString() });
  }
}
