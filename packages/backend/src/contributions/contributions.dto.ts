import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

const BASE64 = /^[A-Za-z0-9+/=\s]+$/;

/** Photos of a nutrition panel and, optionally, the ingredients. */
export class ReadLabelDto {
  // JPEG, PNG or WebP as base64 (no data: prefix), resized by the app to
  // about 1024 px like Smart log's photos
  @IsString()
  @Length(1, 4_000_000)
  @Matches(BASE64, { message: 'panelBase64 must be base64' })
  panelBase64: string;

  @IsOptional()
  @IsString()
  @Length(1, 4_000_000)
  @Matches(BASE64, { message: 'ingredientsBase64 must be base64' })
  ingredientsBase64?: string;

  @IsOptional()
  @IsIn(['image/jpeg', 'image/png', 'image/webp'])
  imageType?: string;
}

// Bounds only stop nonsense; whether the numbers are plausible is for the
// checks, which explain what's wrong instead of refusing
export class LabelNutrientsDto {
  @IsNumber() @Min(0) @Max(100_000) kcal: number;
  @IsNumber() @Min(0) @Max(100_000) protein_g: number;
  @IsNumber() @Min(0) @Max(100_000) carbs_g: number;
  @IsNumber() @Min(0) @Max(100_000) fat_g: number;
  @IsOptional() @IsNumber() @Min(0) @Max(100_000) sugars_g?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(100_000) sat_fat_g?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(100_000) fibre_g?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(1_000_000) sodium_mg?: number;
}

/** A product's label as the user confirmed it, per 100 g. */
export class ContributeDto {
  @Matches(/^\d{8,14}$/, { message: 'barcode must be 8–14 digits' })
  barcode: string;

  @IsString()
  @Length(2, 200)
  name: string;

  @IsOptional()
  @IsString()
  @Length(0, 200)
  brand?: string;

  @IsOptional()
  @IsString()
  @Length(1, 120)
  servingLabel?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100_000)
  servingGrams?: number;

  // The label's energy for one serving, if it has a serving column
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100_000)
  servingKcal?: number;

  @ValidateNested()
  @Type(() => LabelNutrientsDto)
  nutrients: LabelNutrientsDto;

  @IsOptional()
  @IsString()
  @Length(0, 4000)
  ingredients?: string;

  // The user agreed to share it with Open Food Facts; without it, their
  // privacy setting decides
  @IsOptional()
  @IsBoolean()
  shareOff?: boolean;

  // From the phone's locale: where the product is sold
  @IsOptional()
  @Matches(/^[A-Z]{2}$/)
  country?: string;
}

export const REPORT_REASONS = [
  'wrong_values',
  'wrong_product',
  'not_food',
  'other',
] as const;

export class ReportFoodDto {
  @IsIn(REPORT_REASONS)
  reason: (typeof REPORT_REASONS)[number];

  @IsOptional()
  @IsString()
  @Length(0, 500)
  note?: string;
}
