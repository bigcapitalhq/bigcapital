import { Controller, Get } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { SwaggerModule } from '@nestjs/swagger';
import { ApiCommonHeaders } from '@/common/decorators/ApiCommonHeaders';
import { API_AUTH_SECURITY_SCHEME, buildOpenApiConfig } from './OpenApiConfig';

@Controller('accounts')
@ApiCommonHeaders()
class AuthenticatedController {
  @Get()
  list() {
    return [];
  }
}

@Controller('auth')
class PublicController {
  @Get('meta')
  meta() {
    return {};
  }
}

async function buildDocument(serverUrl?: string) {
  const moduleRef = await Test.createTestingModule({
    controllers: [AuthenticatedController, PublicController],
  }).compile();
  const app = moduleRef.createNestApplication();
  await app.init();
  const document = SwaggerModule.createDocument(
    app,
    buildOpenApiConfig(serverUrl),
  );
  await app.close();
  return document;
}

describe('OpenAPI document for API clients', () => {
  it('declares the bearer token as a security scheme', async () => {
    const document = await buildDocument();

    expect(
      document.components?.securitySchemes?.[API_AUTH_SECURITY_SCHEME],
    ).toMatchObject({ type: 'http', scheme: 'bearer' });
  });

  it('requires the bearer scheme on authenticated operations only', async () => {
    const document = await buildDocument();

    expect(document.paths['/accounts'].get?.security).toEqual([
      { [API_AUTH_SECURITY_SCHEME]: [] },
    ]);
    expect(document.paths['/auth/meta'].get?.security).toBeUndefined();
  });

  it('does not declare Authorization as a header parameter', async () => {
    const document = await buildDocument();
    const headers = (document.paths['/accounts'].get?.parameters ?? []).map(
      (parameter) => ('name' in parameter ? parameter.name : undefined),
    );

    expect(headers).not.toContain('Authorization');
  });

  it('makes organization-id optional, since an API key implies it', async () => {
    const document = await buildDocument();
    const organizationHeader = document.paths[
      '/accounts'
    ].get?.parameters?.find(
      (parameter) =>
        'name' in parameter && parameter.name === 'organization-id',
    );

    expect(organizationHeader).toMatchObject({ in: 'header', required: false });
  });

  it('adds an absolute server URL only when one is configured', async () => {
    expect((await buildDocument()).servers).toEqual([]);
    expect((await buildDocument('https://books.example.com')).servers).toEqual([
      { url: 'https://books.example.com' },
    ]);
  });
});
