import { Module } from '@nestjs/common';
import { ChatModule } from '../chat/chat.module';
import { UsersModule } from '../users/users.module';
import { MarketController } from './market.controller';
import { MarketService } from './market.service';

/** Chợ. ClassesService, SafetyService, ModerationService là toàn cục. */
@Module({
  imports: [UsersModule, ChatModule],
  controllers: [MarketController],
  providers: [MarketService],
  exports: [MarketService],
})
export class MarketModule {}
