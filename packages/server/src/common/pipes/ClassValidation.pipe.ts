import {
  PipeTransform,
  Injectable,
  ArgumentMetadata,
  BadRequestException,
} from '@nestjs/common';
import { validate } from 'class-validator';
import { plainToInstance } from 'class-transformer';

type ValidatedDto = NonNullable<ArgumentMetadata['metatype']> & {
  forbidNonWhitelisted?: boolean;
  redactValidationValues?: boolean;
};

@Injectable()
export class ValidationPipe implements PipeTransform<any> {
  async transform(value: any, { metatype, type }: ArgumentMetadata) {
    if (type === 'custom' || !metatype || !this.toValidate(metatype)) {
      return value;
    }
    const dto: ValidatedDto = metatype;
    const object = plainToInstance(metatype, value);
    const errors = await validate(object, {
      // Strip validated object of any properties that do not have any decorators.
      whitelist: true,
      ...(dto.redactValidationValues && {
        validationError: { target: false, value: false },
      }),
      forbidNonWhitelisted: dto.forbidNonWhitelisted,
    });

    if (errors.length > 0) {
      throw new BadRequestException(errors);
    }
    return object;
  }

  private toValidate(metatype: new (...args: any[]) => any): boolean {
    const types: Array<new (...args: any[]) => any> = [
      String,
      Boolean,
      Number,
      Array,
      Object,
    ];
    return !types.includes(metatype);
  }
}
