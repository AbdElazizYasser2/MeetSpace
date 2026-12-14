import { Paginated } from '../../../common/dtos/paginated.dto';
import { AdminUserDto } from './user-profile.dto';

export class PaginatedUsersDto extends Paginated(AdminUserDto) {}
