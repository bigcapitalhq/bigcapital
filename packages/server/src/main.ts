import './instrument'; // New Relic must load before Nest and every app module
import { NestFactory } from '@nestjs/core';
import { SwaggerModule } from '@nestjs/swagger';
import { ClsMiddleware } from 'nestjs-cls';
import * as path from 'path';
import './utils/moment-mysql';
import { buildOpenApiConfig } from './common/swagger/OpenApiConfig';
import { AppModule } from './modules/App/App.module';
import { useWooCommerceWebhookBody } from './modules/EE/SalesChannels/WooCommerce/utils/WooCommerceWebhookBody';
import { NestExpressApplication } from '@nestjs/platform-express';

global.__public_dirname = path.join(__dirname, '..', 'public');
global.__static_dirname = path.join(__dirname, '../static');
global.__views_dirname = path.join(global.__static_dirname, '/views');
global.__images_dirname = path.join(global.__static_dirname, '/images');

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    rawBody: true,
  });
  app.set('query parser', 'extended');
  app.setGlobalPrefix('/api');
  useWooCommerceWebhookBody(app, '/api');

  // create and mount the middleware manually here
  app.use(new ClsMiddleware({}).use);

  const config = buildOpenApiConfig(process.env.BASE_URL);

  const documentFactory = () => SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('swagger', app, documentFactory);

  await app.listen(process.env.PORT ?? 3000);
}
bootstrap();
