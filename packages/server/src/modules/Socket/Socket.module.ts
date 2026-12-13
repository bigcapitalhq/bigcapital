import { Module } from '@nestjs/common';
import { AuthModule } from '../Auth/Auth.module';
import { SocketGateway } from './Socket.gateway';

@Module({
  imports: [AuthModule],
  providers: [SocketGateway],
  exports: [SocketGateway],
})
export class SocketModule {}
