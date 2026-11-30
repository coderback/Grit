import { Module } from '@nestjs/common';
import { FoodService } from './food.service';
import { FoodDbService } from './food-db.service';
import { FoodDuplicatesService } from './food-duplicates.service';
import { FoodQualityService } from './food-quality.service';
import { FoodController } from './food.controller';
import { QuickFoodsController } from './quick-foods.controller';
import { QuickFoodsService } from './quick-foods.service';

@Module({
  providers: [
    FoodService,
    FoodDbService,
    FoodQualityService,
    FoodDuplicatesService,
    QuickFoodsService,
  ],
  controllers: [QuickFoodsController, FoodController],
  exports: [
    FoodService,
    FoodDbService,
    FoodQualityService,
    FoodDuplicatesService,
  ],
})
export class FoodModule {}
