/**
 * - `password-needed`, `password-wrong`
 * - `invalid-file`: it is not a PDF, it is cut or damaged, it has no pages, or it is locked with something that is not a password
 * - `server`: it did not give the file, and `status` says why
 * - `connection`: it could not be made, or it was lost
 * - `old-system`: this version of the system cannot open it, such as one with a password before Android 15
 * - `unknown`: anything else, such as a path that does not exist. See `cause`
 */
export type PdfErrorReason = 'password-needed' | 'password-wrong' | 'invalid-file' | 'server' | 'connection' | 'old-system' | 'unknown';

/** Why openPdf could not open a file, or a page of it could not be drawn. */
export class PdfError extends Error {
  readonly reason: PdfErrorReason;
  /** The HTTP status, when the reason is `server`. */
  readonly status?: number;
  /** What the phone said, to investigate. It changes with its versions. */
  readonly cause: unknown;
  constructor(reason: PdfErrorReason, cause: unknown, status?: number) {
    super(`foliflip: could not read the PDF, ${reason}: ${(cause as Error).message}`);
    this.name = 'PdfError';
    this.cause = cause;
    this.reason = reason;
    if (status) this.status = status;
  }
}
