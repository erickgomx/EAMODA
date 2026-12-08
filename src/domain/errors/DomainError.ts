export type DomainErrorCode =
  | 'OUT_OF_STOCK'
  | 'RACE_CONFLICT'
  | 'INVALID_TRANSITION'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'VALIDATION_ERROR'
  | 'STORE_NOT_APPROVED'
  | 'COURIER_OFFLINE'
  | 'COURIER_NOT_APPROVED'
  | 'CROSS_STORE_CART';

export class DomainError extends Error {
  public readonly code: DomainErrorCode;
  public readonly details?: Record<string, unknown>;

  constructor(
    code: DomainErrorCode,
    message: string,
    details?: Record<string, unknown>
  ) {
    super(message);
    this.name = 'DomainError';
    this.code = code;
    this.details = details;
  }
}
