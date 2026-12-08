import { Global, Module } from '@nestjs/common';
import { SECTION_RELATIONS } from '../users/section-relations';
import { UsersModule } from '../users/users.module';
import { ClassesService } from './classes.service';
import { LifecycleProcessor } from './lifecycle.processor';
import { LifecycleService } from './lifecycle.service';
import { CoursesController, RostersController, SectionsController } from './classes.controller';
import { RosterService } from './roster.service';

/** Toàn cục để UsersService (module users) nhận được SECTION_RELATIONS mà không phải import ngược. */
@Global()
@Module({
  imports: [UsersModule],
  controllers: [RostersController, SectionsController, CoursesController],
  providers: [ClassesService, RosterService, LifecycleService, LifecycleProcessor, { provide: SECTION_RELATIONS, useExisting: ClassesService }],
  exports: [ClassesService, RosterService, LifecycleService, SECTION_RELATIONS],
})
export class ClassesModule {}
