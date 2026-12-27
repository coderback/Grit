import { Module } from '@nestjs/common';
import { AIController } from './ai.controller';
import { AIService } from './ai.service';
import { azureOpenAIProviders } from './azure-openai';
import { ProgressModule } from '../progress/progress.module';
import { ExercisesModule } from '../exercises/exercises.module';
import { SuggestionsService } from './suggestions.service';
import { WorkoutsModule } from '../workouts/workouts.module';

@Module({
  imports: [ProgressModule, WorkoutsModule, ExercisesModule],
  controllers: [AIController],
  providers: [...azureOpenAIProviders, AIService, SuggestionsService],
})
export class AIModule {}
