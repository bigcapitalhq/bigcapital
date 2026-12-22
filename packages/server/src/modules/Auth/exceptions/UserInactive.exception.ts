import { UnauthorizedException } from '@nestjs/common';
import { ERRORS } from '../Auth.constants';

export class UserInactiveException extends UnauthorizedException {
  constructor() {
    super({
      statusCode: 401,
      error: 'Unauthorized',
      message: 'The user account is inactive.',
      code: ERRORS.USER_INACTIVE,
      errors: [{ type: ERRORS.USER_INACTIVE }],
    });
  }
}
