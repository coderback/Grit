import {
  BadRequestException,
  Controller,
  Get,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import { AdminGuard } from '../common/admin.guard';
import { FoodReviewService } from './food-review.service';

const ID = /^[\w:.-]{1,60}$/;
const checked = (id: string) => {
  if (!ID.test(id)) throw new BadRequestException('Unknown id');
  return id;
};

/**
 * The food review list, for the people in ADMIN_USER_IDS: likely
 * duplicates, and foods users reported.
 */
@Controller('admin/food-review')
@UseGuards(AuthGuard, AdminGuard)
export class FoodReviewController {
  constructor(private review: FoodReviewService) {}

  @Get()
  list() {
    return this.review.list();
  }

  @Post('duplicates/:id/merge')
  merge(@Param('id') id: string) {
    return this.review.merge(checked(id));
  }

  @Post('duplicates/:id/distinct')
  distinct(@Param('id') id: string) {
    return this.review.distinct(checked(id));
  }

  @Post('foods/:id/restore')
  restore(@Param('id') id: string) {
    return this.review.restore(checked(id));
  }

  @Post('foods/:id/remove')
  remove(@Param('id') id: string) {
    return this.review.remove(checked(id));
  }
}
