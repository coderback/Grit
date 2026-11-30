import {
  BadRequestException,
  Body,
  Controller,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AuthGuard } from '../auth/auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import { UtcOffset } from '../common/utc-offset.decorator';
import { ContributionsService } from './contributions.service';
import {
  ContributeDto,
  ReadLabelDto,
  ReportFoodDto,
} from './contributions.dto';

@Controller('food')
@UseGuards(AuthGuard)
export class ContributionsController {
  constructor(private contributions: ContributionsService) {}

  /** Photos of a label as a draft to confirm (an AI reading; nothing saved). */
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('contribute/read')
  read(
    @CurrentUser() user: { supabaseId: string },
    @Body() body: ReadLabelDto,
    @UtcOffset() offset: number,
  ) {
    return this.contributions.readLabel(user.supabaseId, body, offset);
  }

  /** A product's label as confirmed: adds it, or checks an existing one. */
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('contribute')
  contribute(
    @CurrentUser() user: { supabaseId: string },
    @Body() body: ContributeDto,
  ) {
    return this.contributions.contribute(user.supabaseId, body);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('item/:id/report')
  report(
    @CurrentUser() user: { supabaseId: string },
    @Param('id') id: string,
    @Body() body: ReportFoodDto,
  ) {
    if (!/^[\w:.-]{1,60}$/.test(id)) {
      throw new BadRequestException('Unknown food');
    }
    return this.contributions.report(user.supabaseId, id, body);
  }
}
