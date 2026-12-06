import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsInt, IsOptional, Min } from 'class-validator';

export class SummaryDto {
  @ApiProperty({ enum: ['brief', 'standard', 'detailed'], required: false })
  @IsOptional() @IsIn(['brief', 'standard', 'detailed']) level?: 'brief' | 'standard' | 'detailed';
  @ApiProperty({ required: false, description: 'First page to include' })
  @IsOptional() @IsInt() @Min(1) pageFrom?: number;
  @ApiProperty({ required: false, description: 'Last page to include' })
  @IsOptional() @IsInt() @Min(1) pageTo?: number;
}
