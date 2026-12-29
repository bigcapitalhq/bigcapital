import { Module } from '@nestjs/common';
import { ImportAls } from './ImportALS';

/** Share the active import scope without loading the import controller and its dependencies. */
@Module({
  providers: [ImportAls],
  exports: [ImportAls],
})
export class ImportContextModule {}
