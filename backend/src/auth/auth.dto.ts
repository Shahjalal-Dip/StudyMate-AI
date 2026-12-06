import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { Transform } from 'class-transformer';

const lower = () => Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value));

export class RegisterDto {
  @ApiProperty() @lower() @IsEmail() @MaxLength(254) email: string;
  @ApiProperty({ minLength: 8 }) @IsString() @MinLength(8, { message: 'Password must be at least 8 characters.' }) @MaxLength(128) password: string;
  @ApiProperty({ required: false }) @IsOptional() @IsString() @MaxLength(80) name?: string;
}

export class LoginDto {
  @ApiProperty() @lower() @IsEmail() email: string;
  @ApiProperty() @IsString() @MaxLength(128) password: string;
}
