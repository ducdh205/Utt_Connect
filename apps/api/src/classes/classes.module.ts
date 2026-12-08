import { Global, Module } from '@nestjs/common';
import { SECTION_RELATIONS } from '../users/section-relations';
import { UsersModule } from '../users/users.module';
import { ClassesService } from './classes.service';
import { RostersController, SectionsController } from './classes.controller';
import { RosterService } from './roster.service';

/** Toàn cục để UsersService (module users) nhận được SECTION_RELATIONS mà không phải import ngược. */
@Global()
@Module({
  imports: [UsersModule],
  controllers: [RostersController, SectionsController],
  providers: [ClassesService, RosterService, { provide: SECTION_RELATIONS, useExisting: ClassesService }],
  exports: [ClassesService, RosterService, SECTION_RELATIONS],
})
export class ClassesModule {}
