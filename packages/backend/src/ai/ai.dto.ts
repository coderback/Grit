import { IsBoolean, IsOptional, IsString, Length } from 'class-validator';

export class SendMessageDto {
  @IsString()
  @Length(1, 2000)
  message: string;

  /** The app can show cards for suggested changes; older versions can't */
  @IsOptional()
  @IsBoolean()
  suggestions?: boolean;
}

export class AddMemoryDto {
  @IsString()
  @Length(3, 160)
  text: string;
}
