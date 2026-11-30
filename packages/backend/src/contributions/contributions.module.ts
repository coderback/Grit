import { Module } from '@nestjs/common';
import { azureOpenAIProviders } from '../ai/azure-openai';
import { FoodModule } from '../food/food.module';
import { ContributionsController } from './contributions.controller';
import { ContributionsService } from './contributions.service';
import { FoodMaintenanceService } from './food-maintenance.service';
import { FoodReviewController } from './food-review.controller';
import { FoodReviewService } from './food-review.service';

/** Products users add, reports, and the review list (Phase 8). */
@Module({
  imports: [FoodModule],
  controllers: [ContributionsController, FoodReviewController],
  providers: [
    ...azureOpenAIProviders,
    ContributionsService,
    FoodReviewService,
    FoodMaintenanceService,
  ],
})
export class ContributionsModule {}
