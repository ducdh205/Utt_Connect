import { Global, Module } from '@nestjs/common';
import { ChatModule } from '../chat/chat.module';
import { SECTION_RELATIONS } from '../users/section-relations';
import { UsersModule } from '../users/users.module';
import { ClassToolsController } from './class-tools.controller';
import { ClassesService } from './classes.service';
import { DeadlinesService } from './deadlines.service';
import { GroupsService } from './groups.service';
import { LifecycleProcessor } from './lifecycle.processor';
import { LifecycleService } from './lifecycle.service';
import { CoursesController, RostersController, SectionsController } from './classes.controller';
import { RosterService } from './roster.service';

/** Toàn cục để UsersService (module users) nhận được SECTION_RELATIONS mà không phải import ngược. */
@Global()
@Module({
  imports: [UsersModule, ChatModule],
  controllers: [RostersController, SectionsController, CoursesController, ClassToolsController],
  providers: [ClassesService, RosterService, LifecycleService, LifecycleProcessor, GroupsService, DeadlinesService, { provide: SECTION_RELATIONS, useExisting: ClassesService }],
  exports: [ClassesService, RosterService, LifecycleService, GroupsService, DeadlinesService, SECTION_RELATIONS],
})
export class ClassesModule {}
