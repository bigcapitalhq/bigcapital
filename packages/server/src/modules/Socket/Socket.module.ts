import { Module } from '@nestjs/common';
import { AuthModule } from '../Auth/Auth.module';
import { TenancyModule } from '../Tenancy/Tenancy.module';
import { SocketGateway } from './Socket.gateway';

@Module({
  imports: [AuthModule, TenancyModule],
  providers: [SocketGateway],
  exports: [SocketGateway],
})
export class SocketModule {}
