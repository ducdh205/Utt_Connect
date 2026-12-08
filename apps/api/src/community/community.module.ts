import { Module } from '@nestjs/common';
import { ChatModule } from '../chat/chat.module';
import { DocumentsModule } from '../documents/documents.module';
import { UsersModule } from '../users/users.module';
import { BoardService } from './board.service';
import { CommunityController } from './community.controller';
import { PointsService } from './points.service';

/** Điểm uy tín, huy hiệu, bạn học, gia sư, rao vặt. ClassesService, SafetyService, ModerationService là toàn cục. */
@Module({
  imports: [UsersModule, ChatModule, DocumentsModule],
  controllers: [CommunityController],
  providers: [PointsService, BoardService],
  exports: [PointsService, BoardService],
})
export class CommunityModule {}
