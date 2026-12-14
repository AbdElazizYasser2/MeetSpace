import { Type } from '@nestjs/common';

import { PaginationMetaDto } from './pagination-meta.dto';

export function Paginated<T>(ItemType: Type<T>) {
  class PaginatedDto {
    items: T[];

    meta: PaginationMetaDto;
  }

  return PaginatedDto;
}
