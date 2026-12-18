import { DocumentBuilder, OpenAPIObject } from '@nestjs/swagger';

/** Name of the bearer security scheme every authenticated operation requires. */
export const API_AUTH_SECURITY_SCHEME = 'bearer';

/**
 * The OpenAPI document settings shared by the served `/swagger` document and
 * the `openapi:export` command, so the two never drift apart.
 *
 * @param serverUrl Public base URL of this deployment. API clients that build
 *   requests from the document (SDK generators, AI agent tool builders) need an
 *   absolute `servers[0].url`; omitted, the document has no servers entry.
 */
export function buildOpenApiConfig(
  serverUrl?: string,
): Omit<OpenAPIObject, 'paths'> {
  const builder = new DocumentBuilder()
    .setTitle('Bigcapital')
    .setDescription('Financial accounting software')
    .setVersion('1.0')
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        description:
          "An API key prefixed with 'bc_' (Preferences > API Keys), or a JWT. A JWT also needs the organization-id header.",
      },
      API_AUTH_SECURITY_SCHEME,
    );
  if (serverUrl) {
    builder.addServer(serverUrl);
  }
  return builder.build();
}
