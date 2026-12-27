import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsString, Length, ValidateIf } from 'class-validator';

const TOPICS = [
  'bug_report',
  'feature_request',
  'improvement',
  'praise',
  'other',
] as const;
const RATINGS = [1, 2, 3, 4] as const;

export class SubmitFeedbackDto {
  static readonly forbidNonWhitelisted = true;
  static readonly redactValidationValues = true;

  @ApiProperty({ enum: [...TOPICS] })
  @IsIn(TOPICS)
  topic: (typeof TOPICS)[number];

  @ApiProperty({ minLength: 1, maxLength: 2000 })
  @Transform(
    /** Trim surrounding whitespace without coercing non-text inputs. */
    ({ value }) => (typeof value === 'string' ? value.trim() : value),
  )
  @IsString()
  @Length(1, 2000)
  message: string;

  @ApiPropertyOptional({
    enum: [...RATINGS],
    description: 'Optional face rating from terrible (1) to great (4).',
  })
  @ValidateIf(
    /** Only an omitted rating represents an unanswered question. */
    (_, value) => value !== undefined,
  )
  @IsIn(RATINGS)
  rating?: (typeof RATINGS)[number];
}
