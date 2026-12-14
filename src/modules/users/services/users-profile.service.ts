import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { UserMessages } from '../../../common/constants/messages.constant';
import { UpdateProfileDto } from '../dtos/update-profile.dto';
import type { ProfileChanges } from '../helpers/users.types';
import { toUserView } from '../helpers/users.utils';
import { UsersRepository } from '../users.repository';

@Injectable()
export class UsersProfileService {
  constructor(private readonly usersRepository: UsersRepository) {}

  async getMe(userId: string) {
    const user = await this.usersRepository.findProfile(userId);

    if (!user) {
      throw new NotFoundException(UserMessages.NOT_FOUND);
    }

    return toUserView(user);
  }

  async update(userId: string, dto: UpdateProfileDto) {
    const data: ProfileChanges = {};

    if (dto.firstName != null) data.firstName = dto.firstName;
    if (dto.lastName != null) data.lastName = dto.lastName;
    if (dto.timezone != null) data.timezone = dto.timezone;

    if (dto.avatar !== undefined) data.avatar = dto.avatar;

    if (Object.keys(data).length === 0) {
      throw new BadRequestException(UserMessages.NOTHING_TO_UPDATE);
    }

    const updated = await this.usersRepository.updateProfile(userId, data);

    if (!updated) {
      throw new NotFoundException(UserMessages.NOT_FOUND);
    }

    return toUserView(updated);
  }
}
