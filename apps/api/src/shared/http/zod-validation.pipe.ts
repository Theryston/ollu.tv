import { BadRequestException, type PipeTransform } from "@nestjs/common";
import type { ZodType } from "zod";

export class ZodValidationPipe<T> implements PipeTransform<unknown, Promise<T>> {
  constructor(private readonly schema: ZodType<T>) {}

  async transform(value: unknown): Promise<T> {
    const result = await this.schema.safeParseAsync(value);
    if (!result.success) throw new BadRequestException("Invalid request data.");
    return result.data;
  }
}
