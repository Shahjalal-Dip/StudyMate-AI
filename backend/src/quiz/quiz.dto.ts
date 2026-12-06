import { ApiProperty } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class CreateQuizDto {
  @ApiProperty({ required: false, minimum: 3, maximum: 15, default: 5 })
  @IsOptional() @IsInt() @Min(3) @Max(15) numQuestions?: number;
  @ApiProperty({ enum: ['easy', 'medium', 'hard'], required: false })
  @IsOptional() @IsIn(['easy', 'medium', 'hard']) difficulty?: 'easy' | 'medium' | 'hard';
  @ApiProperty({ required: false, description: 'Focus the quiz on one topic from the document.' })
  @IsOptional() @IsString() @MaxLength(200) topic?: string;
}

export class SubmitQuizDto {
  @ApiProperty({ type: [Number], description: 'Selected option index per question, or -1 if skipped.' })
  @IsArray() @ArrayMaxSize(15) @IsInt({ each: true }) @Min(-1, { each: true }) @Max(3, { each: true })
  answers: number[];
}
