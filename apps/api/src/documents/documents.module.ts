import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module';
import { DocumentsController } from './documents.controller';
import { DocumentsService } from './documents.service';

/** ClassesService (module classes, toàn cục) trả lời quan hệ lớp; tài liệu không truy vấn bảng lớp. */
@Module({
  imports: [UsersModule],
  controllers: [DocumentsController],
  providers: [DocumentsService],
  exports: [DocumentsService],
})
export class DocumentsModule {}
