import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Query,
} from '@nestjs/common';
import { Auth } from '../../common/decorators/auth.decorator';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ParseIdPipe } from '../../common/pipes/parse-id.pipe';
import { ChatService } from './chat.service';
import { ChatHistoryQueryDto } from './dtos/chat-history-query.dto';

@Controller('meetings')
export class ChatController {
  constructor(private readonly chatService: ChatService) {}

  @Get(':id/chat/messages')
  @Auth()
  history(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIdPipe) id: string,
    @Query() query: ChatHistoryQueryDto,
  ) {
    return this.chatService.history(user.id, id, {
      limit: query.limit,
      before: query.before,
    });
  }

  @Delete(':id/chat/messages/:messageId')
  @Auth()
  @HttpCode(HttpStatus.OK)
  async remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIdPipe) id: string,
    @Param('messageId', ParseIdPipe) messageId: string,
  ) {
    await this.chatService.remove(user.id, id, messageId);

    return { deleted: true };
  }
}
