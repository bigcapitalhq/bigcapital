import { applyDecorators } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader } from '@nestjs/swagger';
import { API_AUTH_SECURITY_SCHEME } from '@/common/swagger/OpenApiConfig';

export function ApiCommonHeaders() {
  return applyDecorators(
    // OpenAPI ignores a header parameter named Authorization, so the token is
    // declared as a security requirement instead.
    ApiBearerAuth(API_AUTH_SECURITY_SCHEME),
    ApiHeader({
      name: 'organization-id',
      description:
        'Required with a JWT: the organization ID to operate within. Omit it with an API key, which already belongs to one organization.',
      required: false,
    }),
  );
}
