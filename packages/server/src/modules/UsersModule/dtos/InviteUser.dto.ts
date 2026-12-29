import {
  IsEmail,
  IsNotEmpty,
  IsNumber,
  IsString,
  IsArray,
  ValidateNested,
} from 'class-validator';
import { ApiProperty, ApiExtraModels } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { trimText } from '@/utils/trim-text';
import { IsValidPassword } from '@/modules/Auth/password.policy';

@ApiExtraModels()
export class InviteUserDto {
  @ApiProperty({
    description: 'First name of the user to invite',
    example: 'John',
  })
  @Transform(trimText)
  @IsString()
  @IsNotEmpty()
  firstName: string;

  @ApiProperty({
    description: 'Last name of the user to invite',
    example: 'Doe',
  })
  @Transform(trimText)
  @IsString()
  @IsNotEmpty()
  lastName: string;

  @ApiProperty({
    description: 'Password for the invited user',
    example: 'StrongPassword123!',
  })
  @IsValidPassword()
  password: string;
}

@ApiExtraModels()
export class SendInviteUserDto {
  @ApiProperty({
    description: 'Email address of the user to invite',
    example: 'john.doe@example.com',
  })
  @IsString()
  @IsNotEmpty()
  @IsEmail()
  email: string;

  @ApiProperty({
    description: 'Role ID to assign to the invited user',
    example: 2,
  })
  @IsNumber()
  @IsNotEmpty()
  roleId: number;
}

export class BulkInviteItemDto extends SendInviteUserDto {}

@ApiExtraModels()
export class BulkSendInviteUserDto {
  @ApiProperty({
    description: 'List of users to invite',
    type: [BulkInviteItemDto],
  })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BulkInviteItemDto)
  invites: BulkInviteItemDto[];
}

class InvitedUserDto extends SendInviteUserDto {
  @ApiProperty()
  id: number;

  @ApiProperty()
  active: boolean;

  @ApiProperty()
  invitedAt: Date;
}

class FailedInviteDto {
  @ApiProperty()
  email: string;

  @ApiProperty()
  error: string;
}

export class BulkInviteResponseDto {
  @ApiProperty({ type: [InvitedUserDto] })
  invitedUsers: InvitedUserDto[];

  @ApiProperty({ type: [FailedInviteDto] })
  failedInvites: FailedInviteDto[];

  @ApiProperty({ example: 'Bulk invitations processed.' })
  message: string;
}
