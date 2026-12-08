import { Module } from '@nestjs/common';
import { DefaultSectionRelations, SECTION_RELATIONS } from './section-relations';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

@Module({
  controllers: [UsersController],
  providers: [UsersService, { provide: SECTION_RELATIONS, useClass: DefaultSectionRelations }],
  exports: [UsersService, SECTION_RELATIONS],
})
export class UsersModule {}
