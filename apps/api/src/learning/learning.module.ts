import { Module } from '@nestjs/common';
import { ChatModule } from '../chat/chat.module';
import { DocumentsModule } from '../documents/documents.module';
import { UsersModule } from '../users/users.module';
import { LearningController } from './learning.controller';
import { LearningService } from './learning.service';

/** Hỏi đáp và kinh nghiệm môn học. ClassesService, SafetyService, NotificationsService là toàn cục. */
@Module({
  imports: [UsersModule, ChatModule, DocumentsModule],
  controllers: [LearningController],
  providers: [LearningService],
  exports: [LearningService],
})
export class LearningModule {}
