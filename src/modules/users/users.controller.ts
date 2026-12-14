import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Auth } from '../../common/decorators/auth.decorator';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ChangePasswordDto } from './../auth/dtos/change-password.dto';
import { VerifyEmailDto } from './../auth/dtos/verify-email.dto';
import { DeleteAccountDto } from './dtos/delete-account.dto';
import { UpdateProfileDto } from './dtos/update-profile.dto';
import { UsersService } from './users.service';

@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('me')
  @Auth()
  me(@CurrentUser() user: AuthenticatedUser) {
    return this.usersService.getMe(user.id);
  }

  @Patch('me')
  @Auth()
  updateMe(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateProfileDto,
  ) {
    return this.usersService.updateProfile(user.id, dto);
  }

  @Put('me/password')
  @Auth()
  @HttpCode(HttpStatus.OK)
  @Throttle({ short: { ttl: 60_000, limit: 5 } })
  changePassword(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ChangePasswordDto,
  ) {
    return this.usersService.changePassword(user.id, dto);
  }

  @Post('me/email-verification')
  @Auth()
  @HttpCode(HttpStatus.ACCEPTED)
  @Throttle({ short: { ttl: 60_000, limit: 3 } })
  async requestEmailVerification(@CurrentUser() user: AuthenticatedUser) {
    return {
      message: await this.usersService.requestEmailVerification(user.id),
    };
  }

  @Post('verify-email')
  @HttpCode(HttpStatus.OK)
  @Throttle({ short: { ttl: 60_000, limit: 10 } })
  async verifyEmail(@Body() dto: VerifyEmailDto) {
    return { message: await this.usersService.verifyEmail(dto.token) };
  }

  @Delete('me')
  @Auth()
  @Throttle({ short: { ttl: 60_000, limit: 3 } })
  async deleteMe(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: DeleteAccountDto,
  ) {
    return {
      message: await this.usersService.deleteMine(user.id, dto.password),
    };
  }
}
