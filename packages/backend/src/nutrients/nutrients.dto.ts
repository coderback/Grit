import { IsIn, IsOptional } from 'class-validator';
import { DateQueryDto } from '../common/dto';

export class NutrientsDayDto extends DateQueryDto {
  /** '1' from apps that show estimates as "≈" */
  @IsOptional()
  @IsIn(['0', '1'])
  estimates?: string;
}
