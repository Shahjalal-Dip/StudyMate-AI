import { ApiProperty } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { Transform } from 'class-transformer';

export class ChatDto {
  @ApiProperty({ maxLength: 1000 })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString() @MinLength(2, { message: 'Ask a longer question.' }) @MaxLength(1000)
  question: string;

  @ApiProperty({ required: false, description: 'Omit to start a new conversation.' })
  @IsOptional() @IsUUID() conversationId?: string;
}
