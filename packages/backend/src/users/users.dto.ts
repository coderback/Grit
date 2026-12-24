import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsISO8601,
  IsNumber,
  IsOptional,
  IsString,
  IsUrl,
  Length,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export const PRIMARY_GOALS = [
  'lose_weight',
  'build_muscle',
  'maintain',
  'recomp',
  'build_strength',
  'build_habits',
  'just_track',
] as const;

export const ACTIVITY_LEVELS = [
  'sedentary',
  'lightly_active',
  'active',
  'very_active',
] as const;

export const GENDERS = ['male', 'female', 'other'] as const;
export const PACES = ['slow', 'moderate', 'aggressive'] as const;
export const GOAL_FOCUSES = ['high_protein', 'balanced', 'low_carb'] as const;
export const DIET_TYPES = [
  'none',
  'vegetarian',
  'vegan',
  'halal_kosher',
] as const;
export const AIMS = [
  'fat_loss',
  'muscle_gain',
  'energy',
  'discipline',
] as const;
export const FRICTIONS = [
  'consistency',
  'time',
  'diet',
  'motivation',
  'plan',
] as const;

export const ED_SCREEN_ANSWERS = ['no', 'yes', 'prefer_not'] as const;

/** Fields a user may change on their own profile. Anything else is rejected. */
export class UpdateUserDto {
  @IsOptional()
  @IsString()
  @Length(1, 50)
  displayName?: string;

  // A photo in the app's avatars storage bucket (checked in the service), or
  // null to remove it
  @IsOptional()
  @IsUrl({ protocols: ['https'], require_protocol: true })
  @MaxLength(500)
  avatarUrl?: string | null;

  @IsOptional()
  @IsInt()
  @Min(800)
  @Max(10000)
  calorieGoal?: number;

  @IsOptional()
  @IsNumber()
  @Min(20)
  @Max(400)
  weightKg?: number;

  @IsOptional()
  @IsNumber()
  @Min(50)
  @Max(300)
  heightCm?: number;

  @IsOptional()
  @IsIn(PRIMARY_GOALS)
  primaryGoal?: string;

  @IsOptional()
  @IsIn(ACTIVITY_LEVELS)
  activityLevel?: string;

  @IsOptional()
  @IsIn(GENDERS)
  gender?: string;

  // Accepts a date ("1990-01-01") or a full timestamp; stored as a DateTime
  @IsOptional()
  @IsISO8601({ strict: true })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
      ? `${value}T00:00:00.000Z`
      : value,
  )
  dateOfBirth?: string;

  @IsOptional()
  @IsNumber()
  @Min(20)
  @Max(400)
  goalWeightKg?: number;

  @IsOptional()
  @IsIn(PACES)
  pace?: string;

  @IsOptional()
  @IsIn(GOAL_FOCUSES)
  goalFocus?: string;

  @IsOptional()
  @IsIn(DIET_TYPES)
  dietType?: string;

  @IsOptional()
  @IsIn(AIMS)
  aim?: string;

  @IsOptional()
  @IsIn(FRICTIONS)
  friction?: string;

  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(600)
  activeMinutesGoal?: number;

  @IsOptional()
  @IsBoolean()
  earnbackCalories?: boolean;

  @IsOptional()
  @IsBoolean()
  rolloverCalories?: boolean;

  @IsOptional()
  @IsIn(['kg', 'lb'])
  weightUnit?: string;

  @IsOptional()
  @IsIn(['cm', 'ft'])
  heightUnit?: string;

  @IsOptional()
  @IsBoolean()
  notifWorkout?: boolean;

  @IsOptional()
  @IsBoolean()
  notifMeal?: boolean;

  @IsOptional()
  @IsBoolean()
  notifProgress?: boolean;

  @IsOptional()
  @IsBoolean()
  notifStreak?: boolean;

  @IsOptional()
  @IsBoolean()
  notifOffTrackOnly?: boolean;

  @IsOptional()
  @IsBoolean()
  notifSocial?: boolean;

  @IsOptional()
  @IsBoolean()
  isPrivate?: boolean;

  // The onboarding eating-disorder question; "yes" turns off weight-loss targets
  @IsOptional()
  @IsIn(ED_SCREEN_ANSWERS)
  edScreen?: string;

  // Separate permissions, all off by default
  @IsOptional()
  @IsBoolean()
  consentFoodData?: boolean;

  @IsOptional()
  @IsBoolean()
  consentHealthTraining?: boolean;

  @IsOptional()
  @IsBoolean()
  consentWorkoutTraining?: boolean;

  @IsOptional()
  @IsBoolean()
  consentOffSharing?: boolean;

  // Reading menstrual data from the health app; turning it off deletes it
  @IsOptional()
  @IsBoolean()
  consentCycleData?: boolean;

  // Compare lifts with people who compete
  @IsOptional()
  @IsBoolean()
  showStrengthLevels?: boolean;
}

export class SyncUserDto {
  @IsOptional()
  @IsString()
  @Length(1, 50)
  displayName?: string;
}
