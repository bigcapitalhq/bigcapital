import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiNoContentResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiCommonHeaders } from '@/common/decorators/ApiCommonHeaders';
import { AuthThrottle } from '../App/AppThrottle.throttlers';
import { AuthorizationGuard } from '../Roles/Authorization.guard';
import { FeedbackService } from './Feedback.service';
import { SubmitFeedbackDto } from './SubmitFeedback.dto';

@Controller('feedback')
@ApiTags('Feedback')
@ApiCommonHeaders()
@UseGuards(AuthorizationGuard)
export class FeedbackController {
  /**
   * Bind the feedback submitter for the signed-in workspace.
   */
  constructor(private readonly feedback: FeedbackService) {}

  /**
   * Accept one piece of product feedback from a workspace member.
   */
  @Post()
  @AuthThrottle()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Submit product feedback' })
  @ApiNoContentResponse({ description: 'The feedback was accepted.' })
  submitFeedback(@Body() input: SubmitFeedbackDto): Promise<void> {
    return this.feedback.submit(input);
  }
}
