import { BadRequestException } from '@nestjs/common';

/** Signals that a connector needs a smaller scan window to return complete results. */
export class ChannelScanLimit extends BadRequestException {}
